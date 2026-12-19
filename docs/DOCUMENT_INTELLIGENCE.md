# SkillForge AI — Document Intelligence Architecture

**Implementation status (2026-12-17):** Backend document services and connected-mode Studio routes exist. External storage, database, OCR, and AI provider flows have not been verified live. See [`COMPLETION_TRACKER.md`](COMPLETION_TRACKER.md) for current evidence; the requirements and design below remain the acceptance contract.

This document describes how SkillForge AI turns one processed document into many learning tools **without reprocessing the document for each tool**. It is a design contract for Phase 4–8 backend work. It does not describe code that runs today.

---

## 1. Product idea

> Upload your learning material. SkillForge transforms it into an organized knowledge system that helps you understand, practise and retain what you learn.

The uploaded document is the starting point, not the final artefact. One ingestion run creates structured, reusable knowledge. Fourteen tools read from that knowledge.

---

## 2. Process once, reuse everywhere

```text
Uploaded document
  → File validation (extension, MIME, empty, 25 MB; server re-checks magic bytes)
  → Private storage + checksum
  → Text extraction / OCR fallback
  → Chapter and topic identification
  → Chunking with source metadata (document_id, chapter_id, topic_id, page_number)
  → Keyword and concept extraction
  → Embedding generation (one embedding per chunk, stored in pgvector)
  → Structured knowledge storage (one row set per document, not per tool)
  → Retrieval and AI-powered learning tools
```

**Processing rule:** a document is parsed and embedded **once**. Tools then read stored knowledge or run retrieval over existing chunks. A tool never re-extracts the file.

### 2.1 Shared knowledge objects

| Object | Reused by |
| :--- | :--- |
| Extracted page text + chunks + embeddings | Ask your PDF, Explain this passage, summaries, practice questions, tutor context, study guide |
| Chapters and topics with page ranges | Search, filters, summaries by chapter/topic, revision, weakness detection, quizzes |
| Keywords and concepts (term, frequency, page refs, chunk refs) | Keywords tool, concept map, glossary, search, study guide |
| Glossary terms (term, short definition, long explanation, page ref) | Glossary tool, exam prep, study guide, flashcards |
| Formula entries (expression, symbols, explanation, page ref) | Formulas tool, exam prep |
| Comparison tables (caption, rows, page ref) | Tables tool, exam prep |
| Concept relations (source concept, target concept, relation kind) | Concept map, knowledge gap detection |
| Concept coverage (explained vs only referenced) | Knowledge gaps, weakness diagnostics |
| Unified document summary (short / medium / detailed) | Dashboard context, Studio header, exam prep |
| Study guide (editable, per document) | Study guide tool, exam prep, user export |

### 2.2 Storage changes (planned, minimal, not applied)

Existing schema objects are kept: `documents`, `chapters`, `topics`, `document_chunks` (with `embedding vector(1536)` and `page_number`), `lessons`, `quiz_sets`, `quiz_questions`, backend-only `quiz_question_answers`, `quiz_attempts`, `topic_mastery`, `revision_tasks`, `user_preferences`.

Only four additions are justified:

| Table | Why it is separate | Notes |
| :--- | :--- | :--- |
| `document_insights` | Holds extraction artefacts that are not chunks or questions: summaries, keywords, glossary terms, formulas, tables, concept edges, knowledge gaps. | `document_id`, `kind`, `payload jsonb`, `source_pages jsonb`, `provider`, `model`, `created_at`. One row per kind is enough; re-analysis replaces rows for that kind. |
| `flashcards` | User-editable, per-document recall cards with manual or generated origin. | `document_id`, `front`, `back`, `source_page`, `origin` (`manual` / `generated`), `updated_at`. |
| `study_guides` | Editable generated guide, separate from user's private study notes. | `document_id`, `content_markdown`, `provider`, `model`, `updated_at`. |
| `document_comparisons` | Two-document report with source references. | `left_document_id`, `right_document_id`, `payload jsonb`, `created_at`. |

Practice questions reuse the existing quiz tables. Practice answers stay in the backend-only `quiz_question_answers` table. No table is added for search.

---

## 3. The fourteen tools

Each tool declares its group, its inputs, what it reads from shared knowledge, and whether part of it works locally in the current frontend.

| Tool | Group | Reads | Local part that works now | Blocked by |
| :--- | :--- | :--- | :--- | :--- |
| Smart summary | Understand | Summary insight, chapters/topics, chunks | Format, scope and takeaways controls update the planned-output line | Extraction + AI |
| Keywords & concepts | Extract | Keyword/concept insight | Search and order controls | Keyword extraction |
| Smart glossary | Extract | Glossary insight | Search and definition-style control | Extraction + AI |
| Formulas & equations | Extract | Formula insight | Group-by and search controls | Layout-aware extraction |
| Concept map | Understand | Concept edges, concepts | Focus control | Concept relation extraction |
| Tables & comparisons | Extract | Tables insight | Search control | Table detection |
| Study guide | Understand | `study_guides`, notes | Per-document editable guide saved in this browser (shared with study notes) | AI generation |
| Flashcards | Practise | `flashcards` | Create, reveal, edit and delete cards saved in this browser, tied to the selected document | AI card generation |
| Practice questions | Practise | Topics, chunks, quiz tables | Format, difficulty and count controls update the planned set | Topic extraction + quiz engine + AI |
| Ask your PDF | Ask | Chunks + embeddings | Question draft checked; submit states that nothing was sent and keeps the draft | Retrieval + AI |
| Compare documents | Ask | Processed text for two documents | Document pickers and swap work when two documents exist | Processing + AI |
| Exam preparation | Understand | Glossary, practice, guide, flashcards | Links open each tool; states it never predicts exam questions | Processing + AI |
| Explain this passage | Ask | Selected passage + AI | Passage draft and style control; submit states nothing was generated and keeps the draft | AI provider |
| Knowledge gaps | Practise | Concept coverage insight | None (honest empty state) | Full-document analysis |

**Tool output contract**

- Every result carries `document_id`, page numbers and chunk ids where available.
- Ask your PDF answers only from retrieved chunks. If retrieval finds no supporting chunk, the tool must refuse instead of guessing.
- Knowledge gaps are emitted only from measured coverage (concept referenced N times, explained M times, M < threshold). AI guesses are labelled as suggestions, not gaps.
- Exam preparation never claims to predict real examination questions.

---

## 4. Planned API surface (design only)

All routes sit under `/api/v1`, require a verified Supabase JWT and scope queries by `user_id`.

| Method | Route | Purpose |
| :--- | :--- | :--- |
| `POST` | `/documents/{id}/analysis` | Queue one analysis run; body selects kinds (`summary`, `keywords`, ...). Idempotent per document + kind. |
| `GET` | `/documents/{id}/insights?kind=` | Read stored insights for one document. |
| `POST` | `/documents/{id}/ask` | Grounded question answering over stored chunks; returns answer + citations or a refusal. |
| `POST` | `/documents/{id}/explain` | Explain a pasted passage with source reference. |
| `POST` | `/documents/compare` | Compare two owned documents. |
| `POST` | `/documents/{id}/practice` | Generate practice questions into the existing quiz tables. |
| `GET`/`POST`/`PATCH`/`DELETE` | `/flashcards` | User-managed cards, scoped by owner. |
| `GET`/`PUT` | `/documents/{id}/study-guide` | Read or save the generated guide. |

Reliability rules stay the same as the rest of the backend: usage rows in `ai_usage`, structured JSON outputs validated by Pydantic, provider keys only on the server, repository-layer ownership filtering plus RLS, and atomic writes.

---

## 5. Current frontend implementation

| File | Role |
| :--- | :--- |
| `frontend/src/features/learning/intelligence.ts` | Tool registry: id, group, icon, description, dependency text, `availability` (`backend` or `local-part`). |
| `frontend/src/features/learning/IntelligenceTools.tsx` | One panel per tool. Controls are real React state; backend-only actions are disabled with written reasons or keep the draft and state that nothing was sent. |
| `frontend/src/features/learning/LearningStudioPage.tsx` | Three-panel workspace: source navigation + tool list, active tool, context panel (selected source, study notes, extracted knowledge counts). Panels collapse on desktop. State lives in the URL (`?doc=<id>&tool=<id>`), so links from the Dashboard and My Library open a specific document and tool. |

**Local persistence (browser only):** flashcards (`skillforge.local.v1.flashcards`) and study notes/guide (`skillforge.local.v1.studyNotes`) are written by `localWorkspace.ts`. Removing a document removes its notes and cards.

**Honesty rules used in the UI**

1. A teal dot marks a tool with a working local part; the pill reads `Partly local` or `Needs backend`.
2. A backend-only action is disabled and shows the exact missing dependency in the footer.
3. `Ask your PDF`, `Explain this passage`, and the Tutor keep the draft and show a warning notice that nothing was sent.
4. No sample summaries, keywords, definitions, formulas, maps, tables, questions, answers, or gap reports are generated from file names.
5. No file bytes are stored in the browser, so there is no page preview yet. That limit is written next to the pipeline stages in My Library and Learning Studio.

---

## 6. Status summary

| State | Items |
| :--- | :--- |
| **Implemented and working now** | 14-tool workspace navigation, source selection, per-document study notes/guide, manual flashcards (create, reveal, edit, delete), URL deep links, collapsible panels, all tool controls, honest disabled states. |
| **Implemented locally only** | Study notes, study guide draft, flashcards, mock pipeline indicators. |
| **Implemented in code; awaiting external verification** | Document validation and processing, extraction/chunking/embedding services, retrieval, generation routes, comparisons, practice and measured knowledge gaps; real service behavior remains unverified. |
| **Not verified against live services** | Real Storage, OCR on scanned files, embeddings, AI calls, migrations, and persistent knowledge storage require configured services and test documents. |
