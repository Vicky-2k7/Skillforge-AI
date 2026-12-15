# SkillForge AI — System Architecture

> **Review Companions:** See [`REPOSITORY_STRUCTURE.md`](REPOSITORY_STRUCTURE.md) for the complete Created vs. Planned file audit, and [`ARCHITECTURE_AND_SECURITY.md`](ARCHITECTURE_AND_SECURITY.md) for E2E sequence flows, open architectural decisions, contradictions, and technical risks.

**Implementation status:** This document describes the target architecture. Phase 1 provides the frontend UI foundation; backend modules remain scaffolding, with only `backend/app/main.py` (a docstring placeholder) and `.gitkeep` directories present. No backend API, database access, domain services, AI providers, or worker are functional. The SQL migration defines 20 tables, including backend-only `quiz_question_answers`, and has not been applied.

## 1. Architectural Principles

1. **Clear Separation of Concerns:** Frontend (presentation & client caching), Backend API (authorization, validation, orchestration), Background Worker (long-running extraction, OCR, chunking, embedding), and Database (persistent state, vector search, RLS enforcement).
2. **Strict Data Isolation:** All user data is scoped by `user_id` at both the FastAPI repository layer and PostgreSQL Row Level Security (RLS) layer.
3. **Provider Independence:** LLM and embedding calls run behind abstract Python interfaces (`LLMProvider`, `EmbeddingProvider`) so Gemini and OpenAI can be swapped or paired as primary/fallback without touching domain services.
4. **Zero Unnecessary Infrastructure:** Asynchronous document ingestion uses a PostgreSQL-backed transactional job queue (`processing_jobs` with `SELECT ... FOR UPDATE SKIP LOCKED`), avoiding premature Redis/Celery operational overhead while preserving atomic consistency between `documents` and job state.
5. **Source Grounding First:** Every generated lesson, tutor response, and quiz question retains explicit references to `document_chunks.id` and source `page_number`.

---

## 2. Monorepo Repository Structure

```text
skillforge-ai/
├── frontend/
│   ├── src/
│   │   ├── app/                  # App bootstrap, providers, React Router config, route guards
│   │   ├── components/
│   │   │   ├── ui/               # shadcn/ui base primitives (Button, Card, Dialog, Tabs, etc.)
│   │   │   ├── layout/           # AppShell, Sidebar, TopNav, AuthLayout
│   │   │   └── common/           # Shared domain-neutral & cross-module UI components
│   │   ├── features/
│   │   │   ├── auth/             # Login, Register, Password Reset, Auth hooks
│   │   │   ├── dashboard/        # Mission control cards & today's queue
│   │   │   ├── library/          # Subject manager, Uploader, Document list & job tracker
│   │   │   ├── learning/         # Learning Studio split pane, PDF.js viewer, Lesson panel
│   │   │   ├── tutor/            # Socratic chat interface, Hint ladder, Citation drawer
│   │   │   ├── quizzes/          # Quiz configurator, Runner, AI evaluation review
│   │   │   ├── analytics/        # Accuracy trends, Subject breakdown, Weakness drilldown
│   │   │   ├── revision/         # SM-2 spaced repetition queue & reschedule dialog
│   │   │   └── settings/         # Profile & learning preferences forms
│   │   ├── hooks/                # Shared React hooks (useDebounce, useMediaQuery, useToast)
│   │   ├── services/             # Phase 1 fetch scaffold; Supabase auth session and API modules planned for Phase 2+
│   │   ├── types/                # Shared TypeScript interfaces aligned with backend Pydantic schemas
│   │   ├── utils/                # Formatters, date helpers, error normalizers, citation parsers
│   │   └── styles/               # Tailwind CSS entry & dark design system CSS variables
│   └── tests/
│       ├── unit/                 # Vitest + React Testing Library specs
│       └── e2e/                  # Playwright end-to-end specs
├── backend/
│   ├── app/
│   │   ├── api/
│   │   │   └── v1/               # Versioned FastAPI routers & dependency providers
│   │   ├── core/                 # Settings, JWT verification, logging, exceptions, rate limiter
│   │   ├── db/                   # Async SQLAlchemy/asyncpg engine, session factory, Supabase client
│   │   ├── models/               # SQLAlchemy ORM models mirroring PostgreSQL schema
│   │   ├── schemas/              # Pydantic v2 request/response DTOs
│   │   ├── repositories/         # Data access classes enforcing explicit user_id filtering
│   │   ├── services/
│   │   │   ├── ai/               # Provider interfaces, Gemini/OpenAI adapters, router, prompt registry
│   │   │   ├── documents/        # File validation, storage upload, extractors, OCR, chunker
│   │   │   ├── learning/         # RAG lesson generation, learning session tracking
│   │   │   ├── tutor/            # Socratic dialogue state machine, hints, misconception detection
│   │   │   ├── quizzes/          # Adaptive quiz generation & short-answer evaluation
│   │   │   ├── analytics/        # Mastery calculation, trend aggregation, weakness detection
│   │   │   └── revision/         # SM-2 scheduler, task completion & rescheduling
│   │   ├── workers/              # Long-running background job runner polling processing_jobs
│   │   └── main.py               # FastAPI app entrypoint
│   └── tests/
│       ├── unit/
│       ├── integration/
│       └── ai_grounding/
├── supabase/
│   ├── migrations/               # Proposed 20-table SQL schema (incl. quiz_question_answers), pgvector, indexes, RLS; not applied
│   └── seed.sql                  # Idempotent development seed template (SQL file)
├── docs/                         # Master architecture & operational documentation
├── .env.example
├── .gitignore
├── docker-compose.yml
└── README.md
```

### Documented Deviations from Initial Folder Outline
1. **`supabase/seed.sql` (File vs Directory):** The outline listed `supabase/seed.sql/`. Because PostgreSQL and Supabase CLI (`supabase db reset`) treat `seed.sql` as a SQL script file rather than a directory, `supabase/seed.sql` is implemented as a regular file.
2. **Subdirectory Refinement:** `frontend/src/components/` is subdivided into `ui/`, `layout/`, and `common/` to satisfy Section 4's separation between UI primitives, layouts, and shared components while preserving the exact top-level `components/` root. Similarly, `backend/app/services/ai/` includes `providers/` and `prompts/` subdirectories, and test folders include `unit/`, `integration/`, `ai_grounding/`, and `e2e/` splits.

---

## 3. High-Level System Topology

```text
┌──────────────────────────────────────────────────────────────────────┐
│                         Vercel (Static + Edge)                       │
│     React + TypeScript + Vite + TanStack Query + PDF.js + Recharts   │
└───────────────┬──────────────────────────────────┬───────────────────┘
                │ Auth (PKCE/JWT)                  │ HTTPS REST + SSE
                ▼                                  ▼
┌───────────────────────────────┐      ┌───────────────────────────────┐
│        Supabase Auth          │      │   FastAPI Backend (Hosted)    │
│  Email/Password + OAuth JWTs  │◄────►│  JWT Verify · Validation      │
└───────────────────────────────┘      │  Rate Limits · AI Router      │
                                       │  Business Services · Repos    │
┌───────────────────────────────┐      └──────┬───────────────┬────────┘
│       Supabase Storage        │◄────────────┘               │
│  Private Bucket:              │                             │ SQL / pgvector
│  study-materials (Signed URL) │◄───────────┐                ▼
└───────────────────────────────┘            │     ┌───────────────────┐
                                             │     │   Supabase Cloud  │
┌───────────────────────────────┐            │     │   PostgreSQL 15+  │
│  Background Document Worker   │────────────┴────►│   pgvector (1536) │
│  (Independent Python Process) │  SKIP LOCKED     │   RLS Policies    │
│  Extract · OCR · Chunk · Embed│  Job Claims      └───────────────────┘
└───────────────┬───────────────┘
                │ Backend-only Credentials
                ▼
┌───────────────────────────────┐
│   External AI Providers       │
│  Gemini API  │  OpenAI API    │
└───────────────────────────────┘
```

---

## 4. Frontend Architecture

### 4.1 Directory Responsibilities
- `app/`: `App.tsx`, `providers.tsx` (QueryClientProvider, AuthProvider, ToastProvider), `router.tsx` (lazy-loaded route definitions wrapped in `ProtectedRoute`), `config.ts` (typed runtime `import.meta.env` validation with Zod).
- `components/layout/`: `AppShell` (collapsible sidebar + sticky top bar + main content outlet), `Sidebar`, `TopNav`, `AuthLayout`.
- `components/ui/`: `shadcn/ui` primitives styled with the Midnight Teal CSS tokens in `styles/globals.css` (`#0B1220` canvas, `#0F1928` surface, `#2DD4BF` primary, `#55E6C1` mint).
- `components/common/`: Reusable domain components shared across multiple features.
- `features/*/`: Self-contained vertical modules containing feature pages, feature-specific components, TanStack Query hooks (`useDocuments.ts`, `useTutorChat.ts`), and Zod schemas.
- `services/`: The current `apiClient.ts` is a fetch scaffold with an optional token-provider hook and structured error handling. Supabase session integration, automatic JWT attachment, 401 refresh/retry, and authenticated feature requests are Phase 2 work; resource API modules and SSE support are planned, not implemented.
- `types/`: Domain interfaces matching `/api/v1/` JSON schemas (`UserProfile`, `Subject`, `DocumentItem`, `Topic`, `Lesson`, `TutorSession`, `QuizSet`, `TopicMastery`, `RevisionTask`).

### 4.2 Reusable Component Inventory

| Component | Location | Responsibility |
| :--- | :--- | :--- |
| `Sidebar` | `components/layout/Sidebar.tsx` | Primary module navigation, active route state, mobile drawer toggle, compact user summary |
| `TopNav` | `components/layout/TopNav.tsx` | Page breadcrumb/title, quick action trigger, daily revision count badge, AI quota indicator |
| `DashboardCard` | `components/common/DashboardCard.tsx` | Standardized dark charcoal container with header, optional action link, loading/empty states |
| `ProgressIndicator` | `components/common/ProgressIndicator.tsx` | Mastery bar, processing step indicator, circular/linear quiz completion indicator |
| `DocumentCard` | `components/common/DocumentCard.tsx` | File type badge, status pill (`pending`/`processing`/`completed`/`failed`), page count, actions |
| `UploadInterface` | `components/common/UploadInterface.tsx` | Drag-and-drop zone, client-side MIME/size check (`.pdf`, `.pptx`, `.docx`), upload progress bar |
| `ChatMessage` | `components/common/ChatMessage.tsx` | Student vs Socratic Tutor bubbles, markdown rendering, clickable source citation chips |
| `TutorHintBadge` | `components/common/TutorHintBadge.tsx` | Progressive hint level indicator (1–3) + reveal/request-next-hint controls |
| `QuizQuestionCard` | `components/common/QuizQuestionCard.tsx` | Unified renderer for MCQ options and short-answer text areas, validation, post-eval feedback |
| `AnalyticsChart` | `components/common/AnalyticsChart.tsx` | Responsive Recharts wrappers (Line/Area accuracy trends, Bar mastery breakdown) with dark tooltips |
| `RevisionTaskRow` | `components/common/RevisionTaskRow.tsx` | Due status indicator, topic/subject badges, recall rating actions, reschedule trigger |
| `ConfirmDialog` | `components/common/ConfirmDialog.tsx` | Accessible destructive/confirmation modal built on shadcn `AlertDialog` |
| `NotificationToast` | `components/common/NotificationToast.tsx` | Non-blocking feedback toasts for upload, quiz submit, reschedule, and error states |
| `StateViews` | `components/common/StateViews.tsx` | `LoadingState` (skeleton cards/rows), `EmptyState` (icon + clear CTA), `ErrorState` (retry trigger) |

### 4.2a Document Intelligence Workspace (Phase 1 frontend)

- `features/learning/intelligence.ts` is the registry for the fourteen document-intelligence tools (id, group, icon, description, dependency text, `availability: "backend" | "local-part"`). The tools are grouped as Understand, Extract, Practise and Ask.
- `features/learning/IntelligenceTools.tsx` renders one panel per tool. Controls are real local state. Backend-only actions are disabled with a written reason; `Ask your PDF` and `Explain this passage` keep the user's draft and state that nothing was sent. No sample output is generated.
- `features/learning/LearningStudioPage.tsx` composes three collapsible panels (sources + chapters + tool list, active tool, context + study notes + extracted-knowledge summary). Document and tool selection live in the URL (`?doc=<id>&tool=<id>`), so Dashboard and Library deep links open a specific tool. Mobile uses stacked panels and a scrolling tool strip.
- Local data uses the same `localWorkspace.ts` store through React Query hooks: per-document study notes/guide and manual flashcards (`skillforge.local.v1.flashcards`). Removing a document removes its notes and cards. Tutor mode/source/topic use `sessionStorage` (`skillforge.session.tutor`).
- No extraction, embedding, retrieval or generation runs in the browser. The backend design that will power these panels is in [`DOCUMENT_INTELLIGENCE.md`](DOCUMENT_INTELLIGENCE.md).

### 4.3 State Management Rules
- **Server State:** Exclusively managed by **TanStack Query** with centralized query keys (`queryKeys.subjects.all`, `queryKeys.documents.detail(id)`, `queryKeys.analytics.overview(range)`). Mutations explicitly invalidate affected downstream keys (e.g., submitting a quiz invalidates `quizzes`, `analytics`, `mastery`, and `revision`).
- **Forms:** **React Hook Form** paired with **Zod** resolvers for inline validation (Auth, Subject creation, Quiz generator settings, Reschedule form, Settings).
- **Client UI State:** Kept minimal and local (or URL search params for selected subject/document/page in Learning Studio) to ensure shareable deep links and zero stale duplication.

---

## 5. Backend Architecture

### 5.1 Layered Flow (`api -> service -> repository -> db`)

1. **API Routes (`app/api/v1/*.py`):**
   - HTTP method mapping, path/query/body parsing via Pydantic v2 schemas, rate-limit enforcement, dependency injection (`get_current_user`, `get_db_session`).
   - Zero SQL queries and zero direct LLM SDK calls in route handlers.
2. **Core (`app/core/`):**
   - `config.py`: Pydantic `BaseSettings` loading and validating `.env` (fails fast on missing critical backend secrets).
   - `security.py`: Supabase JWT verification (JWKS asymmetric cache + HS256 secret support), extracting `AuthenticatedUser(id, email, role)`.
   - `exceptions.py`: Typed domain exceptions (`NotFoundError`, `ForbiddenError`, `ValidationError`, `QuotaExceededError`, `ExternalAIError`) mapped to standardized JSON error envelopes.
   - `logging.py`: Structured JSON logs (`request_id`, `user_id`, `duration_ms`, `status`) with automatic secret/header redaction.
3. **Services (`app/services/`):**
   - Domain logic across `documents`, `learning`, `tutor`, `quizzes`, `analytics`, `revision`, plus `subjects` and `profile` services.
   - Orchestrates repositories and `app/services/ai/`.
4. **Repositories (`app/repositories/`):**
   - Async SQLAlchemy 2.0 / `asyncpg` queries. Every query on user-owned tables mandates `user_id == current_user_id` as an explicit parameter.
5. **Models & Schemas (`app/models/`, `app/schemas/`):**
   - Strict separation between ORM persistence models (`models/`) and API transport DTOs (`schemas/`), preventing accidental exposure of internal DB columns (`storage_path`, `locked_by`, internal metadata).

### 5.2 Background Worker Architecture

- **Why PostgreSQL `SKIP LOCKED` over Redis/Celery:**
  - `processing_jobs` already exists in PostgreSQL. Enqueueing a job when uploading a document occurs in the **same ACID transaction** as creating the `documents` row—eliminating dual-write inconsistencies.
  - Worker polls using `SELECT ... FROM processing_jobs WHERE status = 'pending' AND next_run_at <= now() ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1`, sets `status = 'processing'`, `locked_by`, `locked_at`, and updates `current_step` + `progress_percent` at each pipeline stage.
  - **Stale Lease Recovery:** If a worker crashes mid-job, another worker reclaims jobs where `status = 'processing' AND locked_at < now() - interval '300 seconds'`, incrementing `attempt_count` up to `max_attempts` (3) with exponential backoff before marking `failed`.
  - **Upgrade Path:** If horizontal worker throughput ever exceeds ~50 concurrent ingestions/sec, the `JobQueue` interface in `workers/` can swap to Redis/ARQ without altering `DocumentProcessingPipeline`.

### 5.3 Document Intelligence Pipeline (planned, Phase 4–8)

The worker processes each document once and stores reusable knowledge for all learning tools:

```text
Validate → Store privately → Extract text / OCR → Detect chapters & topics
→ Chunk with metadata (document, chapter, topic, page) → Extract keywords & concepts
→ Embed chunks (pgvector) → Store structured insights → Serve retrieval-based tools
```

- **Reuse rule:** tools read stored chunks, embeddings and insights. A tool never re-extracts the file.
- **Existing tables reused:** `documents`, `chapters`, `topics`, `document_chunks` (text, embedding, page), `lessons`, `quiz_sets`, `quiz_questions`, backend-only `quiz_question_answers`, `quiz_attempts`, `topic_mastery`, `revision_tasks`.
- **Four planned additions (not applied in Phase 1):** `document_insights` (typed JSON payloads with source pages for summaries, keywords, glossary, formulas, tables, concept edges and knowledge gaps), `flashcards`, `study_guides`, `document_comparisons`. Practice questions reuse the quiz tables; no new search table is added. Rationale is in [`DOCUMENT_INTELLIGENCE.md`](DOCUMENT_INTELLIGENCE.md).
- **Tools powered:** Smart summary, keywords & concepts, smart glossary, formulas & equations, concept map, tables & comparisons, study guide, flashcards, practice questions, Ask your PDF, compare documents, exam preparation, explain this passage, knowledge gaps. These feed the existing modules (Learning Studio, Tutor context, Quizzes, Revision, Dashboard/Analytics summaries).
- **Security and reliability preserved:** all analysis calls pass through the provider-independent AI layer, write `ai_usage`, validate structured outputs with Pydantic and keep provider keys server-side only. Every read and write is owner-scoped by repository filters plus RLS. The frontend never receives service-role credentials. Grounded answers require retrieved chunks or are refused; knowledge gaps require measured coverage; exam preparation never claims to predict real questions.

---

## 6. Approved Dependencies & Purpose Matrix

Every dependency aligns with the approved technology stack—no extraneous frameworks are introduced.

### 6.1 Frontend (`frontend/package.json` — initialized in Phase 1)

| Package | Category | Purpose |
| :--- | :--- | :--- |
| `react`, `react-dom` | Core UI | Component runtime |
| `typescript`, `vite`, `@vitejs/plugin-react` | Build & Types | Fast dev server, strict compile-time typing, production bundle |
| `tailwindcss`, `postcss`, `autoprefixer` | Styling | Dark-first utility design tokens |
| `clsx`, `tailwind-merge`, `class-variance-authority` | UI Utilities | Required by `shadcn/ui` variant composition |
| `lucide-react` | Icons | Crisp, consistent iconography |
| `react-router-dom` | Routing | Client-side module routing & protected routes |
| `@tanstack/react-query` | Server State | Caching, polling processing jobs, invalidation |
| `react-hook-form`, `@hookform/resolvers`, `zod` | Forms & Validation | Schema-driven form validation |
| `recharts` | Data Visualization | Accuracy trends & subject mastery charts |
| `pdfjs-dist` | Document Viewer | Client-side PDF rendering with page-jump citations |
| `@supabase/supabase-js` | Auth Client | Planned Phase 2 dependency for Supabase Auth session and token management; not present in the current Phase 1 frontend dependencies |
| `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom` | Unit/Component Tests | Fast frontend test execution |
| `@playwright/test` | E2E Tests | End-to-end browser verification |

### 6.2 Backend (`backend/pyproject.toml` — initialized in Phase 2)

| Package | Category | Purpose |
| :--- | :--- | :--- |
| `fastapi` | Web Framework | Async REST API + OpenAPI schema + SSE streaming |
| `uvicorn[standard]` | ASGI Server | High-performance local & production runtime |
| `pydantic`, `pydantic-settings` | Validation & Config | Strict request/response/AI structured schemas & `.env` validation |
| `sqlalchemy[asyncio]`, `asyncpg` | Database | Async PostgreSQL ORM & pooled driver |
| `pgvector` | Vector Driver | SQLAlchemy/asyncpg support for `vector(1536)` similarity queries |
| `supabase` | Cloud SDK | Server-side Supabase Storage (private uploads & signed URLs) and Admin Auth helpers |
| `pyjwt[crypto]`, `httpx` | Security & HTTP | Supabase JWKS/HS256 JWT verification & async HTTP client |
| `google-genai` | AI Provider | Official Gemini API SDK (chat, structured outputs, embeddings, multimodal OCR fallback) |
| `openai` | AI Provider | Official OpenAI API SDK (chat, structured outputs, embeddings) |
| `pymupdf` (`fitz`) | Document Extraction | Fast PDF text extraction, layout inspection & page image rendering for OCR |
| `python-pptx`, `python-docx` | Document Extraction | Native PPTX slide/notes and DOCX heading/paragraph extraction |
| `pytesseract`, `pillow` | OCR Fallback | Local OCR fallback for scanned PDF pages (with multimodal vision fallback when binary unavailable) |
| `tiktoken` | Tokenization | Accurate chunk sizing and pre-call token budget estimation |
| `slowapi` | Rate Limiting | FastAPI per-IP/user endpoint rate limiting |
| `pytest`, `pytest-asyncio`, `respx` | Testing | Unit, API integration, HTTP/AI mocking & grounding tests |
| `ruff` | Code Quality | Fast Python linting and formatting |

---

## 7. Deployment Topology

| Component | Target Host | Notes |
| :--- | :--- | :--- |
| **Frontend SPA** | Vercel | Auto-deploys from `main` branch (`frontend/`); receives only `VITE_*` public env vars |
| **FastAPI API** | Independently hosted container platform (e.g., Railway, Fly.io, Render, or Cloud Run) | Runs `uvicorn app.main:app`; holds DB, Storage service-role, and AI keys |
| **Background Worker** | Separate worker process/container on same host platform | Runs `python -m app.workers.document_worker`; shares Docker image with API, scales independently |
| **Database, Auth, Storage** | Supabase Cloud | Managed PostgreSQL + `pgvector`, Supabase Auth, private `study-materials` bucket |
| **CI/CD** | GitHub Actions | Runs Ruff + Pytest + TypeScript typecheck + Vitest + Playwright checks on PRs |
