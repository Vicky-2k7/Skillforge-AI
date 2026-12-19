# SkillForge AI — Full-Stack Audit (backend, data, frontend connection)

Date: 16 December 2026. Base commit: `d1a87f2` (worktree changes not committed yet).

Historical snapshot: this audit was written against base commit `d1a87f2` on 16 December 2026. Subsequent uncommitted work added backend services and connected-mode screens. Use [`COMPLETION_TRACKER.md`](COMPLETION_TRACKER.md) for current implementation and verification status; this audit retains the original requirements and records the earlier baseline.
Status labels: *implemented and tested locally (test doubles)* · *implemented but not deployed* ·
*blocked by missing credentials/configuration* · *not implemented*.

## 1. Runtime environment checked on this machine

| Check | Result |
| :--- | :--- |
| Python | 3.14.5, backend virtualenv at `backend/.venv`, dependencies installed |
| Node / npm | Node v25.8.0, npm 11.11.0, frontend dependencies installed |
| Supabase credentials in environment | **None.** No `.env` exists; no `SUPABASE_*` variables are set |
| AI provider keys in environment | **None.** No `GEMINI_API_KEY` or `OPENAI_API_KEY` |
| Database (`DATABASE_URL`) | **None.** No psql client; Docker daemon is not running, so no local PostgreSQL |
| Supabase CLI / Vercel CLI | Not installed |
| FastAPI server | Starts with `uvicorn app.main:app`. `/api/v1/health` returns `503 needs_configuration` ("DATABASE_URL is not configured"), `/api/v1/health/ready` returns `503`, `/api/v1/diagnostics` returns `401` without a token, `/api/v1/openapi.json` returns `200` with 42 paths / 53 routes |
| Worker process | Starts as `python -m app.workers.document_worker`; it needs `DATABASE_URL` and storage credentials to claim jobs |
| Migration `0001` / `0002` | **Not applied.** SQL files exist; none was run against a live database |
| Private storage bucket | **Not verified** (no Supabase project access) |
| Deployed backend URL | **Does not exist yet**; only the Vercel frontend URL is known |
| Frontend backend URL config | Default `http://localhost:8000/api/v1` from `VITE_API_BASE_URL` |

Because credentials and a database are missing, **no real Supabase Auth, Storage, PostgreSQL
or AI-provider call has been tested**. All backend tests use clearly labelled deterministic test
doubles (`backend/tests/fakes.py`: `MemoryStore`, `FakeStorage`, `FakeProvider`).

## 2. Backend implemented in this worktree

- FastAPI app with lifespan, CORS allowlist, request IDs, JSON logs with redaction, error envelope,
  rate limiting, health/readiness/diagnostics.
- Supabase JWT verification (HS256 secret or JWKS), user id taken only from `sub`; `service_role`
  tokens are rejected. Every protected route depends on the verified user; only `/health` and
  `/health/ready` are public (route audit confirmed 53 routes).
- PostgreSQL repository with user-scoped SQL, dual sessions (RLS `authenticated` role with JWT
  subject for normal queries; privileged session for answer keys, jobs, usage, heartbeats).
- Documents: multipart upload with extension, size, magic-byte validation, SHA-256, private
  Supabase Storage upload, storage cleanup on DB failure, duplicate protection, status, retry,
  signed URL, authenticated file proxy, delete with storage cleanup.
- Worker: claim with `FOR UPDATE SKIP LOCKED`, lease and retry backoff, PDF/PPTX/DOCX extraction,
  OCR fallback (pytesseract if available, else AI vision), outline/chapters/topics, chunking with
  page metadata, embeddings (1536 dimensions enforced), summary, honest failed state, heartbeat.
  Production loop uses a short transaction per poll/job.
- AI layer: Gemini and OpenAI adapters over HTTPS, structured Pydantic output validation, retries,
  fallback provider, daily quota (tokens/cost), `ai_usage` logging, no secrets in responses.
- Document intelligence tools (summary, chapter summary, keywords, glossary, formulas, tables,
  concept map, knowledge gaps, study guide, flashcards, Ask your PDF with page/chunk citations,
  explain passage, compare documents), all persisted and owner-scoped.
- Socratic tutor with session history, modes, hint ladder, source citations, and verification.
- Quiz generation, learner-safe question delivery (answer keys never returned before submission),
  atomic submission, MCQ grading, AI short-answer rubric grading, mastery updates, revision scheduling,
  attempt history, and evaluated-attempt detail.
- Analytics overview/topics/trends/weak topics, revision SM-2 complete/reschedule/delete.
- Migration `0002_document_intelligence.sql`: `document_insights`, `flashcards`, `study_guides`,
  `document_comparisons`, `worker_heartbeats`, nullable topic on general revision tasks; RLS enabled.
- Migration `0003_private_storage_policies.sql` provisions private `study-materials` bucket settings
  and an owner-folder access policy. It is present but has not been applied to a Supabase project.
- Tests: **44 passed** (`pytest -q`), ruff `E9,F` checks pass. Tests cover flows with test doubles;
  no live-service integration test exists because no credentials are available.

## 3. What is blocked or not implemented

| Area | Status |
| :--- | :--- |
| Real Supabase Auth signup/login/refresh | Implemented in frontend and backend verification, **blocked by missing Supabase project keys** |
| Applying migrations and testing schema on real PostgreSQL | **Blocked** (no `DATABASE_URL`, no Docker daemon) |
| Real Supabase Storage bucket upload/download | Code implemented; **blocked** by missing service key/bucket |
| Real Gemini/OpenAI request | Adapters implemented; **blocked** by missing provider keys; diagnostics reports `not_configured` |
| End-to-end browser upload → worker → preview | **Not tested** against a live backend (frontend flow tested with mocked API only) |
| Dashboard, Studio, Tutor, Quizzes, Analytics, Weaknesses, Revision, Settings backend UI wiring | **Connected-mode screens present; live verification pending** ? `frontend/src/features/connected/ConnectedPages.tsx` calls the backend API. Live credentials and account-backed workflow tests are not available in this checkout; see `COMPLETION_TRACKER.md` |
| Backend and worker hosting | **Not deployed**; setup steps are in `backend/README.md` |
| Real PDF OCR via tesseract | Optional path; vision OCR fallback exists; not tested with real key |

## 4. Frontend integration state

- Registration/login/logout/recovery pages, session persistence, token refresh and automatic JWT
  attachment are implemented for configured Supabase environments (see integration plan).
- My Library has a backend mode for real uploads, real status polling, retry, delete and PDF preview
  under private access. Without Supabase configuration the existing device-local Library stays active.
- Dashboard, Learning Studio, Tutor, Quizzes, Analytics, Weaknesses, Revision, and Settings now have connected-mode routes in `frontend/src/features/connected/ConnectedPages.tsx`; local routes remain available when Supabase browser configuration is absent. The API calls are present, but their live persistence and service behavior have not been verified. See `COMPLETION_TRACKER.md` for exact evidence and blockers.
