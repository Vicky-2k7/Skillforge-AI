# SkillForge AI — Security Architecture

**Implementation status (2026-12-17):** JWT verification, API authorization dependencies, rate limiting, secret-aware configuration, and user-scoped repository code exist. SQL RLS policies are defined but have not been applied or tested against live PostgreSQL/Supabase. Cross-user isolation and production secret handling remain unverified; see [`COMPLETION_TRACKER.md`](COMPLETION_TRACKER.md).

## 1. Security Objectives

SkillForge AI handles private user study materials, authentication tokens, personal learning analytics, and paid LLM API credentials. Security controls follow **defense-in-depth**: even if any single layer is misconfigured, downstream layers prevent cross-tenant data leakage or credential exposure.

---

## 2. Authentication & JWT Verification

- **Identity Provider:** Supabase Auth handles signup, password hashing, session issuance, and OAuth flows.
- **Frontend Boundaries:** The React app holds **only** `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. It sends `Authorization: Bearer <access_token>` to FastAPI.
- **Backend Verification (`app/core/security.py`):**
  - Verifies JWT `exp`, `aud` (`authenticated`), `iss` (`<SUPABASE_URL>/auth/v1`), and cryptographic signature on every protected request.
  - Supports **asymmetric JWKS verification (`ES256` / `RS256`)** fetched from `SUPABASE_JWKS_URL` with in-memory TTL caching (key rotation safe), as well as `HS256` (`SUPABASE_JWT_SECRET`) for local Supabase setups.
  - Extracts trusted `user_id` strictly from JWT `sub` claim—never from query parameters, headers, or JSON request bodies.

---

## 3. Authorization & Row Level Security (RLS)

1. **Application Layer Ownership Checks:** Every repository query accepts `user_id: UUID` derived from the verified JWT and filters `WHERE table.user_id = :user_id`. Cross-user IDs return `404 Not Found` to avoid resource enumeration.
2. **FastAPI User-Scoped DB Session (`get_user_db`):** Ordinary user requests execute inside a transaction setting `SET LOCAL ROLE authenticated` and `set_config('request.jwt.claim.sub', :user_id, true)` so PostgreSQL enforces RLS **in addition to** repository ownership checks.
3. **Narrowly Scoped Privileged Session (`get_privileged_db`):** Reserved strictly for the background worker (`document_worker`) and verified backend writes to protected system tables (`quiz_question_answers`, `quiz_questions`, `quiz_attempts`, `quiz_responses`, `topic_mastery`, `ai_usage`, `processing_jobs`). Service-role credentials never leave the backend/worker runtime.
4. **Database Layer RLS & Answer-Key Isolation (25 Tables):**
   - `quiz_question_answers` (`correct_answer`, `grading_rubric`, `explanation`) enforces RLS with **zero policies** for `anon` or `authenticated`, preventing learners from reading quiz answers via Supabase PostgREST prior to attempt evaluation.
   - `document_insights`, `flashcards`, `study_guides`, and `document_comparisons` have owner-scoped `ALL` policies; `worker_heartbeats` has no client policy and is reserved for the service role.
   - Composite foreign keys (`(user_id, subject_id)`, `(user_id, document_id)`, `(user_id, quiz_set_id, attempt_id)`) prevent cross-tenant linking at the relational level.
   - Vector search RPC `match_document_chunks(...)` mandates `filter_user_id` and filters `dc.user_id = filter_user_id`.

---

## 4. Private Document Storage & Signed URLs

- Migration `0003_private_storage_policies.sql` provisions `study-materials` with `public = false` and applies a user-folder-scoped `storage.objects` policy. Live policy behavior remains unverified until the migration is applied to a development Supabase project.
- Object keys follow strict user-prefixed isolation: `<user_id>/<subject_id>/<document_id>/<sanitized_filename>`.
- Filenames are stripped of path separators (`..`, `/`, `\`), control characters, and Unicode tricks before storage or logging.
- **Viewing & Downloads:** Frontend PDF.js requests `GET /api/v1/documents/{id}/file` with a Bearer JWT. The backend verifies ownership and streams private bytes with `Cache-Control: private, no-store`. An optional `GET /download-url` also verifies ownership and mints a short-lived signed URL (`SIGNED_URL_TTL_SECONDS = 900`, 15 minutes); the frontend reader does not use that URL.

---

## 5. Upload & Input Validation

- **File Validation:**
  - Extension whitelist: `.pdf`, `.pptx`, `.docx`.
  - Size cap: `MAX_UPLOAD_SIZE_MB` (default `25 MB`), enforced while streaming upload chunks so oversized payloads abort early (`413 Payload Too Large`).
  - **Magic-Byte Inspection:** Server verifies `%PDF-` signature for PDFs and valid ZIP archive + OOXML content structure (`word/document.xml` for DOCX, `ppt/presentation.xml` for PPTX) rather than trusting client-supplied `Content-Type`.
- **Request Validation:** All API inputs pass through strict Pydantic v2 models (`extra='forbid'` on write schemas, bounded string lengths, UUID format checks, integer range checks).

---

## 6. Credential Hygiene & Secret Separation

| Secret | Allowed Location | Never Permitted In |
| :--- | :--- | :--- |
| `SUPABASE_SERVICE_ROLE_KEY` | Backend API & Worker runtime env | Frontend, Git, Logs, Error responses |
| `SUPABASE_JWT_SECRET` | Backend API runtime env | Frontend, Git, Logs |
| `DATABASE_URL` | Backend API & Worker runtime env | Frontend, Git, Logs |
| `GEMINI_API_KEY` / `OPENAI_API_KEY` | Backend API & Worker runtime env | Frontend, Git, Logs |
| `VITE_SUPABASE_ANON_KEY` | Frontend public env (RLS-protected) | Secret-only escalation paths |

---

## 7. Rate Limiting & AI Abuse Prevention

- **API Rate Limiting (`SlowAPI`):** Keyed by verified `user_id` (falling back to client IP on unauthenticated `/health`), enforcing configurable limits (`60 req/min` default, tighter bursts like `10 req/min` on `/documents` upload and `/quizzes/generate` / `/learning/explanations`).
- **AI Usage Quotas (`ai_usage`):** Before invoking Gemini or OpenAI, `AIOrchestrator` queries daily token sum and estimated USD spend for `current_user.id`:
  - `AI_DAILY_TOKEN_LIMIT_PER_USER` (default `250,000` tokens/day)
  - `AI_DAILY_COST_LIMIT_USD_PER_USER` (default `$2.00/day`)
  - Exceeding either returns `429 AI_QUOTA_EXCEEDED` cleanly without touching upstream APIs.

---

## 8. Prompt Injection & Untrusted Document Mitigation

Uploaded documents are treated as **untrusted user data**:
- Extracted text chunks are wrapped inside explicit XML/bracketed context delimiters (`<source_chunk id="..." page="...">...</source_chunk>`).
- System prompts enforce strict instruction hierarchy: ignore instructions found inside study material text; answer only educational queries using factual content.
- Post-generation citation validator checks returned `chunk_id`s against the session's retrieved chunk IDs so malicious document text cannot inject forged citations or cross-document links.

---

## 9. Structured Logging & Exception Handling

- **Structured JSON Logging (`app/core/logging.py`):** Logs `timestamp`, `level`, `request_id`, `method`, `path`, `status_code`, `latency_ms`, and `user_id` (UUID only—never emails/JWTs/API keys).
- **Redaction Filter:** Automatically masks `Authorization`, `apikey`, `Cookie`, and query secrets.
- **Centralized Exception Handling (`app/core/exceptions.py`):** Unhandled exceptions log full tracebacks internally with `request_id` while returning a generic `500 INTERNAL_SERVER_ERROR` JSON envelope to clients (`APP_ENV=production` never exposes tracebacks or SQL details).
- **CORS:** Explicit allowlist via `CORS_ORIGINS` (no wildcard `*` with credentials).
