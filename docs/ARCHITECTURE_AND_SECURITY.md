# SkillForge AI — Architecture & Security Review

This consolidated review synthesizes the target end-to-end data flow, RAG pipeline, security architecture, **Proposed vs. Implemented** boundaries, and **Missing Decisions, Contradictions & Technical Risks** as the project moves from Phase 1 toward Phase 2.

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
| **File & URL Security** | Private bucket `study-materials` (`public = false`); duplicate active checksums rejected (`409`); Storage uploads execute compensating delete cleanup if DB transaction fails; PDF.js loads documents only via 15-minute backend-generated signed URLs after ownership check. |
| **Abuse & Cost Limits** | `SlowAPI` rate limits per user/IP + pre-call `AIOrchestrator` daily budget enforcement (`250k` tokens / `$2.00` per user/day) via `ai_usage`. |
| **Logging & Errors** | Structured JSON logs redact `Authorization`, `apikey`, cookies, and credentials; production responses return clean error envelopes without stack traces. |

---

## 4. Proposed Designs vs. Currently Implemented Functionality

| Component | Status Today | Concrete Evidence |
| :--- | :--- | :--- |
| **Documentation & Specifications** | **Implemented (Created)** | 10 docs in `docs/` + `README.md` |
| **PostgreSQL Schema SQL** | **20-table Proposed SQL Written (Not Applied)** | `supabase/migrations/0001_initial_schema.sql` defines 20 tables, including backend-only `quiz_question_answers`; migration and seed have not been applied |
| **Backend API, Auth, Worker, AI** | **Scaffold only (not functional)** | `backend/app/main.py` is a docstring placeholder; 18 `.gitkeep` files mark empty module/test directories; no `pyproject.toml`, Dockerfile, routes, DB layer, services, AI providers, or worker exist |
| **Frontend React App & UI** | **Phase 1 foundation implemented** | React/Vite UI shells, forms, local validation, and unit tests exist; `apiClient.ts` is only a fetch scaffold, with no Supabase provider registered and no feature API calls |
| **Supabase, Gemini, OpenAI, GitHub, Vercel** | **Not Connected** | `.env.example` contains blank secret fields; no GitHub remote created |

---

## 5. Audit: Missing Decisions, Contradictions & Technical Risks

### Current Plan vs. Repository Mismatches
1. **`docker-compose.yml` vs. Missing Backend Artifacts:** The frontend package now exists, but `docker-compose.yml` still references the missing `backend/Dockerfile` and `app.workers.document_worker` module. The backend and worker services cannot run until their Phase 2+ scaffolding is implemented.
2. **Storage RLS Policy Location (`0001_initial_schema.sql` vs. `seed.sql`):** `seed.sql` inserts the `study-materials` bucket into `storage.buckets`, whereas the `storage.objects` RLS policy is currently only a SQL comment at the bottom of `0001_initial_schema.sql` (because plain PostgreSQL without Supabase's `storage` schema cannot execute it). It must be applied explicitly during Phase 2 Supabase Cloud setup.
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
