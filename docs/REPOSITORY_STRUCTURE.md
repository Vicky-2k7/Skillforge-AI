# SkillForge AI — Repository Structure Review

**Review Status:** Historical Phase 0/1 baseline; current tree includes later backend and connected-frontend implementation.
**Workspace Root:** shared SkillForge AI worktree
**Git Status:** Branch `main` tracks `origin/main`; current worktree contains uncommitted changes.

---

## 1. Initial Folder & File Tree (Created vs. Planned at the original baseline)

Legend:
- **`[CREATED]`** — File or artifact exists on disk; its implementation status is described separately.
- **`[PLACEHOLDER]`** — Structural stub or `.gitkeep`; it is not a functional implementation.
- **`[PLANNED - Phase N]`** — Not yet created; scheduled for implementation in Phase `N`.

**Current backend status:** FastAPI routes, core configuration/security, repositories, schemas, AI/document services, worker, tests, requirements, and `backend/Dockerfile` are present. These are locally tested with deterministic fakes; live database, storage, AI, and deployment verification remain pending. The tree and role descriptions below preserve the initial target layout and may not enumerate every later file.

```text
skillforge-ai/
├── .env.example                                  [CREATED] Environment variable template (no real secrets)
├── .gitignore                                    [CREATED] Ignore rules for Python, Node, Vite, .env, logs
├── README.md                                     [CREATED] Project overview & documentation index
├── docker-compose.yml                            [CREATED] Local orchestration blueprint (backend Dockerfile and worker are pending)
│
├── docs/                                         [CREATED] Architecture & specification review suite
│   ├── .gitkeep                                  [PLACEHOLDER]
│   ├── PRODUCT_SPEC.md                           [CREATED] Product vision, 9 modules, dark UI design tokens
│   ├── ARCHITECTURE.md                           [CREATED] Layer overview, components, dependencies, topology
│   ├── ARCHITECTURE_AND_SECURITY.md              [CREATED] E2E flows, RAG, security controls, risks & open decisions
│   ├── REPOSITORY_STRUCTURE.md                   [CREATED] This document (created vs planned audit)
│   ├── DATABASE.md                               [CREATED] Initial 20-table schema plus five intelligence/worker tables and private Storage policy
│   ├── API.md                                    [CREATED] Full /api/v1/ contracts & FE-BE communication
│   ├── AI_SYSTEM.md                              [CREATED] AI interfaces, 13-step RAG, Tutor, Quiz, Mastery, SM-2
│   ├── SECURITY.md                               [CREATED] Auth, RLS, storage, validation, quotas, redaction
│   ├── TESTING.md                                [CREATED] Vitest, Pytest, RLS, AI grounding, Playwright plan
│   └── DEVELOPMENT_PLAN.md                       [CREATED] Granular Phase 0–10 tasks, criteria & exit gates
│
├── supabase/
│   ├── migrations/
│   │   ├── .gitkeep                              [PLACEHOLDER]
│   │   └── 0001_initial_schema.sql               [CREATED] Complete DDL for 20 tables, pgvector RPC, RLS (not yet applied)
│   └── seed.sql                                  [CREATED] Storage bucket SQL seed template (deviation: file vs seed.sql/)
│
├── frontend/
│   ├── package.json                              [CREATED] Vite, React, TS, Tailwind, shadcn/ui, TanStack Query, etc.
│   ├── package-lock.json                         [CREATED] Locked npm dependency tree
│   ├── tsconfig.json                             [CREATED] Strict TypeScript configuration
│   ├── vite.config.ts                            [CREATED] Vite + Vitest configuration
│   ├── tailwind.config.ts                        [CREATED] Dark zinc/violet/cyan theme tokens
│   ├── postcss.config.js                         [CREATED] Tailwind + Autoprefixer config
│   ├── components.json                           [CREATED] shadcn/ui configuration
│   ├── index.html                                [CREATED] SPA HTML entry + Inter/JetBrains Mono fonts
│   ├── vercel.json                               [PLANNED - Phase 10] SPA fallback rewrite rules
│   ├── src/
│   │   ├── main.tsx                              [CREATED] React root mount
│   │   ├── app/
│   │   │   ├── App.tsx                           [CREATED] Root React component
│   │   │   ├── config.ts                         [CREATED] Zod-validated VITE_* env config
│   │   │   ├── providers.tsx                     [CREATED] QueryClient, ToastProvider, Toaster
│   │   │   ├── router.tsx                        [CREATED] React Router routes across Auth + all 9 modules
│   │   │   └── queryKeys.ts                      [CREATED] Centralized TanStack Query key factory
│   │   ├── components/
│   │   │   ├── ui/                               [CREATED] 12 dark shadcn/ui primitives (Button, Card, Dialog, Tabs, etc.)
│   │   │   ├── layout/                           [CREATED] AppShell, Sidebar, TopNav, AuthLayout
│   │   │   └── common/                           [CREATED] 12 shared components (DashboardCard, UploadInterface, ChatMessage, etc.)
│   │   ├── features/
│   │   │   ├── auth/                             [CREATED] LoginPage, RegisterPage, ForgotPasswordPage (Zod-validated shells; live Auth Phase 2)
│   │   │   ├── dashboard/                        [CREATED] DashboardPage with honest zero-data KPIs & empty states
│   │   │   ├── library/                          [CREATED] LibraryPage (Subject Dialog + UploadInterface validator)
│   │   │   ├── learning/                         [CREATED] LearningStudioPage (split pane + depth selector)
│   │   │   ├── tutor/                            [CREATED] TutorPage (mode tabs, hint badge, Zod composer)
│   │   │   ├── quizzes/                          [CREATED] QuizzesPage (Zod Quiz Configurator + empty list)
│   │   │   ├── analytics/                        [CREATED] AnalyticsPage & WeaknessesPage (zeroed charts & severity filters)
│   │   │   ├── revision/                         [CREATED] RevisionPage (bucket tabs + Zod Schedule Dialog)
│   │   │   └── settings/                         [CREATED] SettingsPage (Zod Profile & Learning Preferences forms)
│   │   ├── hooks/                                [CREATED] useDebounce, useMediaQuery, useToast
│   │   ├── services/                             [CREATED] API client, Supabase REST auth, and feature API services
│   │   ├── styles/                               [CREATED] globals.css, CSS custom properties
│   │   ├── types/                                [CREATED] domain.ts TypeScript interfaces
│   │   └── utils/                                [CREATED] cn.ts, formatters.ts, fileValidation.ts
│   └── tests/
│       ├── setup.ts                              [CREATED] Vitest + jest-dom setup
│       ├── unit/                                 [CREATED] 4 Vitest + RTL suites (12 passing tests)
│       └── e2e/                                  [PLACEHOLDER/.gitkeep] Playwright browser specs [Phase 10]
│
└── backend/
    ├── pyproject.toml                            [PLANNED - Phase 2] FastAPI, Pydantic, SQLAlchemy, asyncpg, AI SDKs, Pytest
    ├── Dockerfile                                [PLANNED - Phase 2/10] Non-root Python 3.12/3.13 API & worker image
    ├── app/
    │   ├── main.py                               [PLACEHOLDER] Docstring stub only; FastAPI app built in Phase 2
    │   ├── api/
    │   │   └── v1/                               [PLACEHOLDER/.gitkeep] deps.py, router.py, health, auth, subjects, documents, learning, tutor, quizzes, analytics, revision [Phase 2–9]
    │   ├── core/                                 [PLACEHOLDER/.gitkeep] config.py, security.py, exceptions.py, logging.py, rate_limit.py [Phase 2]
    │   ├── db/                                   [PLACEHOLDER/.gitkeep] session.py, supabase.py [Phase 2]
    │   ├── models/                               [PLACEHOLDER/.gitkeep] SQLAlchemy ORM models mirroring 20 tables [Phase 2]
    │   ├── schemas/                              [PLACEHOLDER/.gitkeep] Pydantic v2 request/response DTOs [Phase 2–9]
    │   ├── repositories/                         [PLACEHOLDER/.gitkeep] User-scoped PostgreSQL repositories [Phase 2–9]
    │   ├── services/
    │   │   ├── ai/
    │   │   │   ├── prompts/                      [PLACEHOLDER/.gitkeep] Versioned prompt templates [Phase 4–7]
    │   │   │   └── providers/                    [PLACEHOLDER/.gitkeep] gemini_provider.py, openai_provider.py [Phase 4]
    │   │   ├── analytics/                        [PLACEHOLDER/.gitkeep] Mastery calculation & weakness classification [Phase 8]
    │   │   ├── documents/                        [PLACEHOLDER/.gitkeep] Validator, storage, extractors, OCR, cleaner, chunker [Phase 3–4]
    │   │   ├── learning/                         [PLACEHOLDER/.gitkeep] Grounded lesson generation & study sessions [Phase 5]
    │   │   ├── quizzes/                          [PLACEHOLDER/.gitkeep] Adaptive generator & short-answer evaluator [Phase 7]
    │   │   ├── revision/                         [PLACEHOLDER/.gitkeep] SM-2 spaced repetition scheduler [Phase 9]
    │   │   └── tutor/                            [PLACEHOLDER/.gitkeep] Socratic dialogue state machine & hints [Phase 6]
    │   └── workers/                              [PLACEHOLDER/.gitkeep] document_worker.py (SKIP LOCKED runner) [Phase 4]
    └── tests/
        ├── unit/                                 [PLACEHOLDER/.gitkeep] Validator, chunker, SM-2, mastery math tests [Phase 2–9]
        ├── integration/                          [PLACEHOLDER/.gitkeep] FastAPI endpoint & RLS isolation tests [Phase 2–9]
        └── ai_grounding/                         [PLACEHOLDER/.gitkeep] Citation validity & anti-spoiler tests [Phase 5–7]
```

---

## 2. Purpose of Each Major Folder

The backend rows below describe planned responsibilities; the corresponding modules are currently placeholders, as summarized above.

| Folder | Responsibility |
| :--- | :--- |
| `frontend/src/app/` | Application entry, Zod env validation, TanStack Query client, global providers, and React Router route tree. Authentication and protected-route guards are planned for Phase 2. |
| `frontend/src/components/` | Purely reusable UI split into `ui/` (shadcn primitives), `layout/` (`AppShell`, `Sidebar`, `TopNav`), and `common/` (shared cards, uploaders, chat bubbles, quiz cards, empty/loading/error states). |
| `frontend/src/features/` | Nine feature page shells with local UI composition and Zod form schemas; live data hooks and API integration are planned. |
| `frontend/src/services/` | Current `apiClient.ts` provides a generic fetch wrapper, error handling, and an optional token-provider hook. No Supabase provider is registered and no feature calls `apiRequest`; Supabase JWT attachment, token refresh/retry, authenticated API requests, and resource clients are planned for Phase 2 or later. |
| `frontend/src/hooks/`, `types/`, `utils/`, `styles/` | Cross-feature React hooks, backend-mirrored TypeScript interfaces, pure utility functions, and dark-theme CSS tokens. |
| `frontend/tests/` | Frontend unit/component tests use Vitest + RTL; Playwright end-to-end coverage is planned and currently has only a placeholder directory. |
| `backend/app/api/v1/` | Planned versioned FastAPI route handlers, request parsing, and dependency injection (`get_current_user`, `get_db`). |
| `backend/app/core/` | Planned environment settings, Supabase JWT verification, structured JSON logging, exception mapping, and rate limiting. |
| `backend/app/db/` | Async SQLAlchemy engine/pool management and server-side Supabase Storage client initialization. |
| `backend/app/models/` & `schemas/` | Separation of persistence ORM definitions (`models/`) from external API DTO contracts (`schemas/`) so internal columns never leak. |
| `backend/app/repositories/` | Data access layer enforcing explicit `user_id` ownership filtering on every query and vector RPC call. |
| `backend/app/services/` | Domain business logic and centralized provider-independent AI orchestration (`services/ai/`). |
| `backend/app/workers/` | Standalone async worker polling `processing_jobs` via PostgreSQL `FOR UPDATE SKIP LOCKED` for extraction, OCR, chunking, and embedding. |
| `backend/tests/` | Unit tests, FastAPI integration & RLS tests, and AI source-grounding/citation faithfulness suites. |
| `supabase/` | Authoritative PostgreSQL + pgvector + RLS SQL migrations (`migrations/`) and non-fabricated storage bucket seed (`seed.sql`). |
| `docs/` | Master architectural blueprints, contracts, security policies, test plans, and phase exit gates. |

---

## 3. Summary Audit: Created vs. Planned

| Category | Status Today | Count / Scope |
| :--- | :--- | :--- |
| **Documentation (`docs/`, `README.md`)** | **Present** | Current status tracker is maintained; some legacy architecture and audit documents still require reconciliation |
| **Root Configs (`.env.example`, `.gitignore`, `docker-compose.yml`)** | **Present** | Compose references the backend Dockerfile and worker; Docker engine is unavailable for validation |
| **Database SQL (`supabase/migrations/`, `seed.sql`)** | **Created on disk (Not yet executed)** | 25 tables across migrations 0001/0002; migration 0003 provisions the private Storage bucket and owner-folder policy. SQL remains unapplied because no Supabase instance is connected |
| **Backend Application Code (`backend/`)** | **Implemented locally; external verification pending** | FastAPI routes, security/auth, repositories, document/AI services, worker, and fake-backed tests exist; database, storage, provider, and Docker behavior are unverified |
| **Frontend Application Code (`frontend/`)** | **Foundation and connected routes present** | Typecheck, 32 frontend tests, and production build pass; live backend flows remain unverified |
