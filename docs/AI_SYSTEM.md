# SkillForge AI — AI Orchestration & RAG Architecture

**Implementation status (2026-12-17):** Backend AI provider adapters, orchestration, document processing and retrieval, intelligence, tutor, quiz, analytics, revision, and worker modules are present in the worktree. Local tests use deterministic fakes; no live provider call, database-backed retrieval, or production workflow has been verified because credentials and services are not configured. This document preserves the target contracts and design requirements; use [`COMPLETION_TRACKER.md`](COMPLETION_TRACKER.md) for current implementation and verification evidence.

## 1. Provider-Independent AI Orchestration

All AI interactions flow through `backend/app/services/ai/`. Domain services (`learning`, `tutor`, `quizzes`, `documents`) never import `google-genai` or `openai` directly.

### 1.1 Core Provider Interfaces (`services/ai/interfaces.py`)

```python
class LLMProvider(Protocol):
    provider_name: Literal["gemini", "openai"]

    async def generate_text(self, req: TextGenerationRequest) -> TextGenerationResponse: ...
    async def generate_structured(
        self, req: StructuredOutputRequest[TModel]
    ) -> StructuredOutputResponse[TModel]: ...
    async def stream_text(self, req: TextGenerationRequest) -> AsyncIterator[StreamChunk]: ...

class EmbeddingProvider(Protocol):
    provider_name: Literal["gemini", "openai"]
    model_name: str
    dimensions: int  # Canonical 1536

    async def embed_documents(self, texts: list[str]) -> EmbeddingBatchResponse: ...
    async def embed_query(self, query: str) -> EmbeddingQueryResponse: ...
```

### 1.2 Adapters, Routing & Prompt Management
- **Adapters (`services/ai/providers/`):**
  - `gemini_provider.py`: Uses `google-genai` async client (`response_schema` for structured JSON, `output_dimensionality=1536` for embeddings, multimodal image-to-text helper for OCR fallback).
  - `openai_provider.py`: Uses `AsyncOpenAI` (`responses`/`chat.completions.parse` with Pydantic schemas, `dimensions=1536` for `text-embedding-3-small`/`large`).
- **Orchestrator / Router (`services/ai/orchestrator.py`):**
  1. Checks `ai_usage` daily token & cost budget for `user_id` **before** calling any model (`QuotaExceededError` -> HTTP `429`).
  2. Resolves primary provider (from user preference or `AI_DEFAULT_PROVIDER`) and retries transient `429`/`5xx` errors with exponential backoff + jitter.
  3. Optionally fails over to `AI_FALLBACK_PROVIDER` on persistent upstream outage for text/structured generation (**never** cross-switches embedding providers mid-document without re-indexing).
  4. Persists an `ai_usage` audit row (`feature`, `provider`, `model`, `operation`, `input_tokens`, `output_tokens`, `estimated_cost_usd`, `latency_ms`, `status`) after every call.
- **Prompt Registry (`services/ai/prompts/`):**
  - Versioned prompt templates (e.g., `lesson_v1`, `tutor_socratic_v1`, `quiz_gen_v1`, `short_answer_eval_v1`, `doc_outline_v1`).
  - `prompt_version` is saved on generated `lessons` and logged for deterministic debugging and regression testing.

---

## 2. 13-Step Document Intelligence & RAG Pipeline

```text
[Upload] -> 1. File Validation -> 2. Private Storage -> 3. Create processing_job (pending)
                                                               │
                                                               ▼ (Worker claims via SKIP LOCKED)
4. Text Extraction (PDF/PPTX/DOCX) -> 5. Page-level OCR Fallback (if text density < threshold)
   -> 6. Text Cleaning -> 7. Chapter Detection -> 8. Topic Classification
   -> 9. Token Chunking w/ Overlap -> 10. Batch 1536-d Embeddings -> 11. pgvector Upsert
                                                               │
                                                               ▼ (Query time)
                  12. Semantic Retrieval (match_document_chunks) -> 13. Citation-Verified Generation
```

### Step-by-Step Specification

| Step | Component | Details |
| :--- | :--- | :--- |
| **1. File Validation** | `documents/validator.py` | Verify `.pdf`/`.pptx`/`.docx` extension, max size (`25 MB`), and inspect file magic bytes (`%PDF`, OOXML ZIP structure containing `[Content_Types].xml`). |
| **2. Private Storage** | `documents/storage.py` | Compute SHA-256 checksum; upload bytes to private Supabase Storage bucket `study-materials/<user_id>/<subject_id>/<document_id>/<sanitized_filename>`. |
| **3. Job Creation** | `documents/service.py` | Single PostgreSQL transaction inserts `documents(processing_status='pending')` and `processing_jobs(status='pending')`. |
| **4. Text Extraction** | `documents/extractors/` | **PDF:** `PyMuPDF` (`fitz`) extracts per-page text + font-size heading spans. **PPTX:** `python-pptx` extracts slide titles, body text, and speaker notes (`page_number = slide_index`). **DOCX:** `python-docx` extracts heading hierarchy and paragraph blocks into logical page segments. |
| **5. OCR Fallback** | `documents/ocr.py` | For PDF pages where extracted text `< OCR_TEXT_MIN_CHARS_PER_PAGE` (40 chars) or image area dominates, render page PNG via `PyMuPDF` (`200 DPI`, no Poppler required). Run `pytesseract` if binary is installed; otherwise delegate page image to configured multimodal vision OCR adapter. Sets `documents.ocr_used = true`. |
| **6. Text Cleaning** | `documents/cleaner.py` | Unicode `NFKC` normalization, soft-hyphen & line-wrap repair, repeated header/footer detection across pages, whitespace normalization. |
| **7. Chapter Detection** | `documents/structure.py` | Combine extracted TOC/bookmarks, heading font heuristics, and a structured LLM outline pass to produce ordered `chapters` with `start_page` / `end_page`. |
| **8. Topic Classification** | `documents/structure.py` | Structured LLM output identifies distinct learnable `topics` inside each chapter/document with concise summaries and page spans. |
| **9. Chunking w/ Overlap** | `documents/chunker.py` | Recursive structure-aware chunker (`tiktoken` counts) targeting `550` tokens per chunk with `80`-token overlap. Never crosses chapter boundaries; preserves `page_number`, `page_end`, `chapter_id`, `topic_id`. |
| **10. Embedding Gen** | `ai/orchestrator.py` | Batch chunks (e.g., 64/batch) through `EmbeddingProvider` at `1536` dimensions. Tracks `embedding_provider` & `embedding_model` on `documents`. |
| **11. pgvector Storage** | `repositories/chunks.py` | Atomically write `chapters`, `topics`, `document_chunks` and mark `documents.processing_status = 'completed'`, `processing_jobs.status = 'completed'`. |
| **12. Semantic Retrieval** | `ai/rag.py` | Embed user query/topic prompt -> call SQL `match_document_chunks(filter_user_id, filter_subject_id, filter_document_id, filter_topic_id, similarity_threshold=0.35, match_count=8)`. |
| **13. Grounded Generation** | `ai/grounding.py` | Context chunks injected as `[CHUNK:<uuid> | PAGE:<n>]`. Post-processor validates that every returned citation `chunk_id` is in the retrieved set; if retrieval returns 0 chunks above threshold, returns explicit insufficient-material guidance instead of fabricating facts. |

### Job States & Retry Policy
- States: `pending` -> `processing` -> `completed` | `failed`.
- Transient errors (rate limits, temporary network failures) schedule exponential backoff (`next_run_at = now() + 30s * 2^attempt`) up to `max_attempts = 3`.
- Permanent errors (corrupted/encrypted PDF, unsupported structure) transition directly to `failed` with a clear learner-facing `error_message` and manual retry option via `POST /documents/{id}/process`.

---

## 3. Independent AI Domain Services

### A. Document Intelligence (`services/documents/`)
Produces structural chapters, topic taxonomy, document-level `summary_markdown`, and page-indexed vector chunks.

### B. Personalized Learning (`services/learning/`)
Generates structured lessons tailored to `difficulty_level`:
- `beginner`: Intuition-first analogies, everyday examples, zero assumed jargon.
- `intermediate`: Balanced formal definitions, mechanisms, worked step-by-step examples.
- `advanced`: Edge cases, theoretical tradeoffs, mathematical/technical rigor.
- `exam_focused`: High-yield rules, common traps, concise comparison tables, recall cues.
Every structured section stores `source_chunk_ids` and `citations` (`page_number` + `excerpt`) linking directly into the Learning Studio PDF viewer.

### C. Socratic AI Tutor (`services/tutor/`)
Implemented as an explicit pedagogical state machine (`exploring` -> `developing` -> `verified`):
- **Core Rule:** In `socratic` mode, the system prompt and structured response schema forbid giving away the complete final answer on initial turns unless the student reaches `hint_level = 3` or demonstrates correct reasoning.
- **Turn Evaluation:** Each student reply triggers structured evaluation producing:
  - `assessment`: `'correct' | 'partial' | 'misconception' | 'off_track'`
  - `detected_misconception`: optional short tag/explanation persisted to `tutor_messages`
  - `understanding_verified`: boolean (updates `tutor_sessions.understanding_level`)
  - `guiding_reply`: Socratic follow-up question grounded in retrieved chunks
- **Progressive Hint Ladder:**
  - Level 1: Conceptual nudge pointing to the relevant principle.
  - Level 2: Structural clue narrowing down the mechanism or page reference.
  - Level 3: Guided walkthrough step leaving the final synthesis to the learner.

### D. Adaptive Quiz Engine (`services/quizzes/`)
- **Generation:** Retrieves chunks for target topic(s)/document and produces Pydantic-validated `QuizGenerationOutput` (`mcq` with 4 distinct plausible distractors + `short_answer` with grading rubric, `difficulty`, `explanation`, `source_chunk_ids`, `source_page_numbers`).
- **Adaptive Selection:** When `difficulty = 'adaptive'`, queries `topic_mastery`:
  - `mastery_score < 50`: biases toward `easy`/`medium` foundational checks.
  - `50 <= mastery_score < 75`: targets `medium` application items.
  - `mastery_score >= 75`: challenges with `hard` synthesis questions.
- **Evaluation:**
  - MCQs are graded deterministically in Python (exact option match).
  - Short-answer questions are evaluated via structured AI rubric (`score_awarded` in `0.0, 0.5, 1.0`, `is_correct`, `ai_feedback`, `misconception_detected`), strictly grounded against retrieved source chunks.

### E. Weakness Detection (`services/analytics/`)
Every quiz submission (`POST /quizzes/attempts/{id}/submit`) recalculates `topic_mastery` deterministically:
1. Update `attempts_count`, `correct_count`, `incorrect_count`, `accuracy_rate = correct_count / attempts_count`, `streak_count`.
2. Compute recency-weighted difficulty-adjusted `mastery_score` (`0–100`):
   - `new_score = 0.65 * previous_mastery + 0.35 * (attempt_topic_accuracy * 100 * difficulty_multiplier)` (bounded `[0, 100]`; for first attempt, initialized directly from `attempt_topic_accuracy * 100 * difficulty_multiplier`).
3. Aggregate unique `misconception_tags` from `quiz_responses.misconception_detected` and verified `tutor_messages`.
4. Classify `weakness_level`:
   - `critical`: `mastery_score < 50` OR (`attempts_count >= 2` AND latest topic accuracy `< 0.55`).
   - `moderate`: `50 <= mastery_score < 75`.
   - `none`: `mastery_score >= 75`.

### F. Smart Revision Engine (`services/revision/`)
Implements an adapted **SM-2 Spaced Repetition** algorithm:
- **Triggering:** Completing a lesson schedules an initial revision for `+1 day` if none exists; scoring `< 75%` on a topic in a quiz immediately schedules/resets a high-priority (`priority=1`) revision for `+1 day`.
- **Completion Update (`recall_quality` `q` in `0..5`):**
  - If `q < 3` (failed recall): `repetition_number = 0`, `interval_days = 1`.
  - If `q >= 3`:
    - `repetition_number == 0` -> `interval_days = 1`
    - `repetition_number == 1` -> `interval_days = 6`
    - `repetition_number >= 2` -> `interval_days = round(previous_interval * ease_factor)`
  - Ease factor update: `EF' = max(1.30, EF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)))`.
  - Automatically inserts the next `pending` `revision_tasks` row for `today + interval_days`.
- **Manual Rescheduling:** Learners can shift `scheduled_for` to any future date (`PATCH /revision/{id}/reschedule`), incrementing `rescheduled_count` without corrupting `ease_factor` or `interval_days`.
