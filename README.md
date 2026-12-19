# SkillForge AI

> **Don't just study. Understand.**

SkillForge AI is a learning workspace for turning a learner's own study material into grounded summaries, concepts, study guides, flashcards, questions, tutoring, assessments, analytics, and revision plans. The product supports PDF, PPTX, and DOCX ingestion through a TypeScript frontend and a Python API/worker, with PostgreSQL/Supabase and Gemini or OpenAI for connected operation.

## Project scope and development

The backend demonstrates Python API design, relational data modeling and document retrieval. Study material comes from users. The development seed script provides setup guidance and leaves learner histories and scores empty. Generated study aids should be checked against their source documents.

AI-assisted development included the React and TypeScript interface, Supabase integration and document-processing libraries. Earlier commits also credit Codebuff. The connected-service verification limits below apply to these integrations.

## Implementation status

The repository contains the frontend, FastAPI services, document worker, SQL migrations, and connected-mode screens for the nine product modules and 14 document-intelligence tools. The frontend and backend have local automated coverage, but connected operation is **not verified end-to-end** in this checkout: Supabase, PostgreSQL, private Storage, and AI credentials are not configured. Without those services, the frontend runs in honest local mode and AI/document actions that require backend data remain unavailable.

See [the completion tracker](docs/COMPLETION_TRACKER.md) for acceptance status, exact verification evidence, and the remaining configuration checklist. Do not treat local fake-backed tests as live provider or production evidence.

## Product modules

- Dashboard and My Library for subjects, documents, processing status, and source access.
- Learning Studio with Smart Summary, Keywords and Concepts, Smart Glossary, Formula Extraction, Concept Maps, Tables and Comparisons, Study Guide, Flashcards, Practice Questions, Ask Your PDF, Document Comparison, Exam Preparation, Explain This Passage, and Knowledge Gap Detection.
- Socratic AI Tutor with Socratic, Concept Check, and Exam Prep modes.
- Adaptive Quizzes with generation, answer submission, grading, review, and mastery updates.
- Learning Analytics and Weakness Detection based on recorded assessments and sessions.
- Revision Planner with manual tasks and spaced-repetition scheduling.
- Profile and Settings for account and learning preferences.

These are implemented in the frontend/backend code. Live authentication, document processing, AI generation, persistence, and user-isolation flows still require connected services and dedicated test accounts.

## Repository structure

```text
frontend/                 React + TypeScript + Vite application
backend/                  FastAPI API, services, and document worker
supabase/migrations/      PostgreSQL, pgvector, constraints, and RLS migrations
docs/                     Product, architecture, API, database, security, testing, audit, and status documents
.env.example              Environment reference with empty secret values
docker-compose.yml        Local API, worker, and optional frontend orchestration
```

## Technology

- **Frontend:** TypeScript, React, Vite, Tailwind CSS, React Router, TanStack Query, Zod, Recharts, PDF.js.
- **Backend:** Python, FastAPI, Pydantic, SQLAlchemy, PostgreSQL, private Supabase Storage, background document worker.
- **AI:** Provider abstraction for Gemini and OpenAI text generation and embeddings. Keys are backend-only.
- **Deployment:** Vercel frontend, separately hosted FastAPI and worker containers, Supabase Auth/PostgreSQL/Storage. No protected deployment URL is published here.

## Local setup

Prerequisites: Node.js 22.13+, Python 3.11+, and pip. The combined [`.env.example`](.env.example) is a reference, not a ready-to-run configuration.

1. Configure backend values in a root `.env` or `backend/.env`. Set `DATABASE_URL`, Supabase URL and backend keys, CORS origins, and at least one server-side AI key. Migration 0003 provisions the private `study-materials` Storage bucket and owner policy. Never place service-role or AI keys in the frontend.
2. Create `frontend/.env.local` with these public browser settings. Replace `<local API origin>` with the origin printed by Uvicorn, without a trailing slash.

   ```dotenv
   VITE_API_BASE_URL=<local API origin>/api/v1
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_KEY
   ```

3. Apply [`0001_initial_schema.sql`](supabase/migrations/0001_initial_schema.sql), [`0002_document_intelligence.sql`](supabase/migrations/0002_document_intelligence.sql), and [`0003_private_storage_policies.sql`](supabase/migrations/0003_private_storage_policies.sql) in order to a development database. Do not apply migrations to production until they have been reviewed for that environment.
4. Start the frontend:

   ```bash
   cd frontend
   npm ci
   npm run dev
   ```

5. Start the API and worker in separate terminals:

   ```bash
   cd backend
   python -m venv .venv
   # Windows PowerShell
   .\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
   ```

   In another terminal, from `backend/`:

   ```bash
   .\.venv\Scripts\python.exe -m app.workers.document_worker
   ```

   On macOS/Linux, use `./.venv/bin/python` in place of `./.venv/Scripts/python.exe`.

With missing backend configuration, health/readiness endpoints return an explicit configuration error and connected features are not available. Do not count that state as successful AI or storage operation.

## Verification commands

Frontend (`frontend/`):

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm audit --audit-level=moderate
```

Backend (`backend/`):

```bash
./.venv/Scripts/python.exe -m pytest -q
./.venv/Scripts/python.exe -m ruff check app tests
./.venv/Scripts/python.exe -m pip_audit -r requirements.txt
```

The current backend suite uses deterministic fakes. It does not call a real Supabase project or AI provider. Docker-based checks require a running Docker engine:

```bash
docker compose up --build
```

## Deployment

Build the frontend with the Vercel project’s protected access settings preserved. The repository includes a [`render.yaml` Blueprint](render.yaml) for a free, sleeping API and a separate Starter worker; the worker is a paid recurring service. Review the current provider price before creating it. Deploy the API and worker from the shared [`backend/Dockerfile`](backend/Dockerfile), configure secrets only in host secret settings, use HTTPS and exact CORS origins, and keep production data separate from test data. The current deployment and live-service status is **not verified**. Follow the ordered [external configuration guide](docs/EXTERNAL_CONFIGURATION_GUIDE.md) after reviewing the [completion tracker](docs/COMPLETION_TRACKER.md).

## Documentation

- [Product Specification](docs/PRODUCT_SPEC.md)
- [Development Plan](docs/DEVELOPMENT_PLAN.md)
- [Architecture](docs/ARCHITECTURE.md) and [Architecture & Security](docs/ARCHITECTURE_AND_SECURITY.md)
- [Document Intelligence](docs/DOCUMENT_INTELLIGENCE.md)
- [API](docs/API.md) and [Frontend/Backend Integration](docs/FRONTEND_BACKEND_INTEGRATION.md)
- [Database](docs/DATABASE.md), [AI System](docs/AI_SYSTEM.md), and [Security](docs/SECURITY.md)
- [Functionality Audit](docs/FUNCTIONALITY_AUDIT.md), [Full Stack Audit](docs/FULL_STACK_AUDIT.md), and [Testing](docs/TESTING.md)
- [External Configuration Guide](docs/EXTERNAL_CONFIGURATION_GUIDE.md) — ordered Supabase, AI provider, hosting, cost, and live verification steps.
- [Backend setup and operations](backend/README.md)
- [Completion Tracker](docs/COMPLETION_TRACKER.md)
