# SkillForge AI — Architecture & Security Review

This consolidated review preserves the end-to-end data flow, RAG pipeline, security requirements, and open risks. The implementation status has advanced beyond the original Phase 1 baseline; see [`COMPLETION_TRACKER.md`](COMPLETION_TRACKER.md) for current code and verification evidence.

Companion specs: [`ARCHITECTURE.md`](ARCHITECTURE.md) | [`AI_SYSTEM.md`](AI_SYSTEM.md) | [`SECURITY.md`](SECURITY.md)

---

## 1. End-to-End Request & Data Flow (`Frontend -> FastAPI -> Database/Storage -> Worker -> AI`)

### 1.1 Synchronous Request Flow (Auth, Studio, Tutor, Quiz, Analytics, Revision)

```mermaid
sequenceDiagram
    autonumber
    actor Learner
    participant React as Frontend (React + TanStack Query)
    participant SupaAuth as Supabase Auth
    participant API as FastAPI Backend (/api/v1)
    participant DB as Supabase PostgreSQL + pgvector
    participant AI as AIOrchestrator (Gemini / OpenAI)

    Learner->>React: Sign in
    React->>SupaAuth: Authenticate (PKCE / Password)
    SupaAuth-->>React: Access JWT + Refresh Token

    Learner->>React: Request lesson / tutor reply / quiz
    React->>API: HTTPS Request + Bearer JWT
    API->>API: Verify JWT (JWKS / HS256) -> extract user_id
    API->>API: Check SlowAPI rate limit & daily ai_usage quota
    API->>AI: Embed query (1536-d)
    API->>DB: match_document_chunks(embedding, filter_user_id=user_id)
    DB-->>API: Top-K chunks (with page_number & UUIDs)
    API->>AI: Generate structured output with chunk context
    AI-->>API: Structured JSON + token usage
    API->>API: Verify returned chunk_ids subset of retrieved chunks
    API->>DB: Persist lesson/message/quiz + log ai_usage
    API-->>React: Typed JSON (or SSE stream) + verified citations
```

### 1.2 Asynchronous Document Ingestion Flow

```mermaid
sequenceDiagram
    autonumber
    participant React as Library UI
    participant API as FastAPI (/api/v1/documents)
    participant Storage as Supabase Storage (Private Bucket)
    participant DB as PostgreSQL (documents + processing_jobs)
    participant Worker as Background Document Worker
    participant AI as Embedding & Structure AI Providers

    React->>API: POST /documents (multipart PDF/PPTX/DOCX)
    API->>API: Check extension, <=25MB size, magic bytes, subject ownership
    API->>Storage: Upload to <user_id>/<subject_id>/<doc_id>/<filename>
    API->>DB: Single TX: INSERT documents('pending') + processing_jobs('pending')
    API-->>React: 202 Accepted (document + job)

    loop Every 2.5s while pending/processing
        React->>API: GET /documents/{id}/status
        API->>DB: SELECT latest job & status WHERE user_id = current_user
        API-->>React: { processing_status, current_step, progress_percent }
    end

    Worker->>DB: Claim job via SELECT ... FOR UPDATE SKIP LOCKED
    Worker->>Storage: Download private binary
    Worker->>Worker: Extract text + Page OCR fallback + Clean text
    Worker->>AI: Detect chapters/topics + Batch 1536-d embeddings
    Worker->>DB: Atomic upsert chapters, topics, chunks + mark 'completed'
```

---

## 2. Document Processing & RAG Pipeline Summary

1. **Validation & Private Storage:** Validates `.pdf`, `.pptx`, `.docx`, `<= 25 MB`, magic-byte signatures (`%PDF-` / OOXML ZIP entries), computes SHA-256 checksum, sanitizes filename, and uploads privately.
2. **Extraction & OCR Fallback:** `PyMuPDF` (`fitz`), `python-pptx`, and `python-docx` extract text with exact page/slide metadata. PDF pages below `40` extracted characters trigger page rasterization (`200 DPI` via `PyMuPDF`) -> `pytesseract` (if installed) or multimodal vision OCR fallback.
3. **Cleaning & Structure:** Normalizes Unicode (`NFKC`), de-hyphenates line breaks, strips repeated headers/footers, detects `chapters`, and classifies `topics`.
4. **Chunking & Embeddings:** Recursive token-aware splitter (~`550` tokens, `80`-token overlap, respecting chapter bounds) generates chunks tagged with `page_number`, `chapter_id`, `topic_id`, embedded into canonical **`1536`-dimensional** vectors and indexed via `HNSW (vector_cosine_ops)`.
5. **Source-Grounded Retrieval & Verification:** Semantic queries execute `match_document_chunks` filtered strictly by `user_id`. Context chunks are wrapped in `<source_chunk id="..." page="...">` delimiters to mitigate prompt injection. Post-generation verification confirms every cited `chunk_id` exists in the retrieved set; empty retrieval triggers an explicit insufficient-evidence response instead of hallucination.

---

## 3. API Key Management, Authentication, Authorization & File Security

| Control Area | Design Mechanism |
| :--- | :--- |
| **API Key Isolation** | `GEMINI_API_KEY`, `OPENAI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, and `DATABASE_URL` exist **only** in Backend/Worker `.env`. Frontend receives only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. |
| **Authentication** | Supabase Auth manages identity. FastAPI verifies JWT `exp`, `aud`, `iss`, and signature (`JWKS` `ES256`/`RS256` with TTL cache + `HS256` support) on every non-health endpoint. |
| **Authorization & RLS** | Dual-layer defense: FastAPI `get_user_db` sets transaction-local `SET LOCAL ROLE authenticated` + `request.jwt.claim.sub` so PostgreSQL RLS enforces isolation alongside repository `user_id` filters. `get_privileged_db` is narrowly scoped to the worker and protected writes (`quiz_question_answers`, `topic_mastery`, `ai_usage`, `processing_jobs`). Composite FKs block cross-user references; `quiz_question_answers` has zero client RLS policies so answer keys cannot be read pre-evaluation. |
| **File & URL Security** | Private bucket `study-materials` (`public = false`); duplicate active checksums rejected (`409`); Storage uploads execute compensating delete cleanup if DB transaction fails; PDF.js uses the ownership-checked `/documents/{id}/file` proxy with `private, no-store` bytes. A 15-minute signed URL endpoint is optional. |
| **Abuse & Cost Limits** | `SlowAPI` rate limits per user/IP + pre-call `AIOrchestrator` daily budget enforcement (`250k` tokens / `$2.00` per user/day) via `ai_usage`. |
| **Logging & Errors** | Structured JSON logs redact `Authorization`, `apikey`, cookies, and credentials; production responses return clean error envelopes without stack traces. |

---

## 4. Proposed Designs vs. Currently Implemented Functionality

| Component | Status Today | Concrete Evidence |
| :--- | :--- | :--- |
| **Documentation & Specifications** | **Implemented (Created)** | 10 docs in `docs/` + `README.md` |
| **PostgreSQL Schema SQL** | **25-table SQL Written (Not Applied)** | Migrations `0001` and `0002` define 25 tables, including backend-only `quiz_question_answers`; migration and seed have not been applied. Migration `0003` provisions the private Storage bucket and owner-folder policy |
| **Backend API, Auth, Worker, AI** | **Implemented locally; live configuration pending** | FastAPI routes, JWT verification, storage/AI services, document worker, connected UI, and local fake-backed tests exist; database, storage, real AI, and production behavior are unverified |
| **Frontend React App & UI** | **Foundation and connected-mode screens implemented** | Local mode remains honest when configuration is absent; backend-backed routes use the authenticated API client when Supabase is configured. Live flows remain unverified |
| **Supabase, Gemini, OpenAI, GitHub, Vercel** | **Repository exists; external services not connected here** | `.env.example` is blank; no Supabase, AI, Vercel, or production connection has been verified |

---

## 5. Audit: Missing Decisions, Contradictions & Technical Risks

### Current Plan vs. Repository Mismatches
1. **`docker-compose.yml` and container runtime:** `backend/Dockerfile` and `app.workers.document_worker` now exist. Docker engine was unavailable, so image build and API/worker container startup remain unverified.
2. **Storage RLS Policy Location (`0001_initial_schema.sql` vs. `seed.sql`):** Resolved in this worktree by migration `0003_private_storage_policies.sql`, which provisions the private bucket and owner-folder policy. It has not yet been applied or tested against a Supabase project; apply it after migrations 0001 and 0002 in a development project.
3. **`reembed_document` Job vs. API Trigger Scope:** `processing_jobs.job_type` supports `'reembed_document'`, and `documents` tracks `embedding_provider`/`embedding_model`, but `API.md` currently only exposes single-document `POST /documents/{id}/process` without a bulk re-index endpoint if the platform changes embedding providers globally.
4. **`tutor_sessions.message_count` Maintenance:** `0001_initial_schema.sql` includes `message_count` and `last_message_at` on `tutor_sessions` without a SQL trigger—requiring the Phase 6 backend repository to maintain them transactionally whenever inserting `tutor_messages`.

### Open Architectural Decisions Remaining Before / During Phase 2–4
*(Resolved during Phase 0 review: Quiz answer-key isolation via `quiz_question_answers`, composite FKs for cross-user relational integrity, FastAPI `SET LOCAL ROLE authenticated` RLS session strategy, compensating Storage cleanup + duplicate checksum enforcement, atomic `FOR UPDATE` quiz submission lock, and standardized Node.js 22 LTS target runtime.)*

1. **Model Selection & Cost Pricing Table:** `.env.example` leaves model IDs blank; Phase 4 requires selecting exact Gemini/OpenAI model IDs and maintaining a static per-model token pricing map to calculate `ai_usage.estimated_cost_usd`.
2. **Auth Profile Email Sync & OAuth Callback Route:** `handle_new_user()` handles initial `INSERT` into `auth.users`; decide whether an `AFTER UPDATE` trigger should sync email changes to `public.profiles` and finalize the frontend OAuth callback path (`/auth/callback`).
3. **Backend Container Host Selection:** Choose the independent backend/worker host (Railway, Fly.io, Render, or Google Cloud Run) and add `frontend/vercel.json` SPA rewrites in Phase 10.

### Technical Risks Observed in Local Environment
1. **Python 3.14.5 Host Compatibility:** Local Python is `3.14.5`, which may lack prebuilt binary wheels for C/Rust packages (`asyncpg`, `pydantic-core`, `pymupdf`). **Mitigation:** Pin Python `3.12`/`3.13` in `backend/Dockerfile` and local `uv` venvs.
2. **Missing Local `tesseract` / `pdftoppm` / `supabase` CLI:** Verified not installed on PATH. **Mitigation:** `PyMuPDF` performs PDF page rasterization without `pdftoppm`; Docker worker will install `tesseract-ocr`, and Gemini Multimodal OCR acts as cloud fallback.
3. **SSE Streaming Behind Proxies:** Long tutor responses require `X-Accel-Buffering: no` headers and `fetch` + `ReadableStream` on the client so Bearer auth headers work cleanly across proxies.
4. **Short-Answer AI Grading Latency:** Evaluating quizzes with many short-answer questions sequentially can exceed HTTP timeouts. **Mitigation:** Bound quiz short-answer counts or batch-evaluate concurrently via `asyncio.gather` within provider rate limits.
