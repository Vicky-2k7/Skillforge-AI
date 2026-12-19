# SkillForge AI — Backend

FastAPI backend for auth verification, subjects, private document storage, document processing,
document-intelligence tools, Socratic tutor, quizzes, analytics and revision.

Status: implemented and verified with deterministic test doubles (44 tests). It has **not** been
run against a live Supabase project or PostgreSQL database in this worktree because no credentials
or Docker daemon were available.

## 1. Local setup

```bash
cd backend
python -m venv .venv
# Windows (Git Bash): ./.venv/Scripts/python.exe -m pip install -r requirements-dev.txt
# macOS/Linux:        ./.venv/bin/python -m pip install -r requirements-dev.txt
cp ../.env.example ../.env   # then fill in values (never commit .env)
```

Copy the root `.env.example` to `.env` at the repository root (or `backend/.env`). Settings load
`backend/.env` first, then the root `.env`.

### Required values

| Variable | Purpose |
| :--- | :--- |
| `DATABASE_URL` | Supabase PostgreSQL connection string (pooler or direct, SSL required) |
| `SUPABASE_URL` | Project URL, e.g. `https://<ref>.supabase.co` |
| `SUPABASE_ANON_KEY` | Public anon key (used for storage signed URLs if needed) |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only key for private Storage bucket access. Never expose to the browser |
| `SUPABASE_JWT_SECRET` **or** `SUPABASE_JWKS_URL` | JWT verification. Use the project JWT secret or the JWKS URL |
| `SUPABASE_STORAGE_BUCKET` | Private bucket name (default `study-materials`) |
| `GEMINI_API_KEY` and/or `OPENAI_API_KEY` | AI features. Without keys, `/health` reports `not_configured`; AI routes return 503 |
| `CORS_ORIGINS` | Comma-separated exact frontend origins, e.g. `http://localhost:5173,<your-protected-frontend-origin>` |

Migration `0003_private_storage_policies.sql` provisions the **private** `study-materials` bucket
and an owner-folder policy. Do not add public read policies. The backend uploads and downloads
with the service role after checking document ownership.

## 2. Database migrations

Apply all three SQL migrations in order using the Supabase SQL editor or the Supabase CLI:

1. `supabase/migrations/0001_initial_schema.sql` (already in the repository)
2. `supabase/migrations/0002_document_intelligence.sql` (document intelligence tables)
3. `supabase/migrations/0003_private_storage_policies.sql` (private bucket settings and owner-scoped object policy)

Both migrations enable Row Level Security and owner-scoped policies. The signup trigger creates
`profiles` and `learning_preferences` rows for new `auth.users`.

## 3. Run the API

```bash
cd backend
./.venv/Scripts/python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Checks:

- `GET http://127.0.0.1:8000/api/v1/health` — returns 200 when configuration is complete, otherwise
  503 with `status: "needs_configuration"` and a list of missing items.
- `GET http://127.0.0.1:8000/api/v1/health/ready` — database readiness.
- `GET http://127.0.0.1:8000/api/v1/diagnostics` — protected (Bearer token); reports configured
  services without secret values.
- `GET http://127.0.0.1:8000/api/v1/openapi.json` — OpenAPI schema (42 paths).

## 4. Run the document worker

The worker is a separate process. It needs the same `.env` and `DATABASE_URL`:

```bash
cd backend
./.venv/Scripts/python.exe -m app.workers.document_worker
```

The worker polls `processing_jobs` with `FOR UPDATE SKIP LOCKED`, leases jobs, retries with
backoff up to `WORKER_MAX_ATTEMPTS`, writes real `current_step` / `progress_percent` values, and
records heartbeats in `worker_heartbeats`. Start it in a second terminal during local development.
In production run it as a separate long-running process (for example a Fly.io/Render worker or a
container with the same image).

## 5. Tests and lint

```bash
cd backend
./.venv/Scripts/python.exe -m pytest -q
./.venv/Scripts/python.exe -m ruff check app tests --select E9,F
```

Tests use `MemoryStore`, `FakeStorage` and `FakeProvider` from `tests/fakes.py`; they do not call
Supabase or AI providers.

## 6. Deployment notes

- Deploy the API and worker behind HTTPS; do not expose them without TLS.
- Set `CORS_ORIGINS` to the exact deployed frontend origin.
- Keep `SUPABASE_SERVICE_ROLE_KEY` and AI keys on the server only.
- Set the same `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_API_BASE_URL` for the
  frontend build.

The production container image is defined by `backend/Dockerfile` and can serve both the API and
the worker. Build it from the repository root with `docker build -t skillforge-api ./backend`.
Run the API with the default image command; run a worker with
`docker run --env-file .env skillforge-api python -m app.workers.document_worker`. The Docker
engine was unavailable during this audit, so image build and container startup remain unverified.
