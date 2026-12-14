# SkillForge AI — Repository Structure Review

**Review Status:** Phase 0 + Phase 1 Complete (`[CREATED]` vs `[PLANNED]`)  
**Workspace Root:** `C:\Users\vigne\.gemini\antigravity\scratch\skillforge-ai`  
**Git Status:** Local Git repository initialized (`git init`); **no GitHub remote created**.

---

## 1. Complete Folder & File Tree (Created vs. Planned)

Legend:
- **`[CREATED]`** — File or artifact exists on disk; its implementation status is described separately.
- **`[PLACEHOLDER]`** — Structural stub or `.gitkeep`; it is not a functional implementation.
- **`[PLANNED - Phase N]`** — Not yet created; scheduled for implementation in Phase `N`.

**Current backend status:** Phase 2 has not started. `backend/app/main.py` is the only Python source file and contains a placeholder docstring. The API, core, database, models, schemas, repositories, services, worker, and backend test directories contain 18 `.gitkeep` placeholders; none has a functional implementation. `backend/pyproject.toml` and `backend/Dockerfile` are planned and are not present. The backend directory descriptions below document the target architecture.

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
│   ├── DATABASE.md                               [CREATED] Full 20-table schema including `quiz_question_answers`, ER diagram, RLS, storage & jobs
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
│   │   ├── services/                             [CREATED] apiClient.ts fetch scaffold; Supabase session/JWT integration is planned for Phase 2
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
| **Documentation (`docs/`, `README.md`)** | **Created** | 11 Markdown files (`README.md` + 10 files in `docs/`) |
| **Root Configs (`.env.example`, `.gitignore`, `docker-compose.yml`)** | **Created** | 3 files; `docker-compose.yml` is a blueprint that still references the missing backend Dockerfile and worker module |
| **Database SQL (`supabase/migrations/0001_initial_schema.sql`, `seed.sql`)** | **Created on disk (Not yet executed)** | Full 20-table schema (incl. `quiz_question_answers`), composite FKs, indexes, RPC & RLS written; no Supabase instance connected yet |
| **Backend Application Code (`backend/`)** | **Scaffold only** | `backend/app/main.py` docstring placeholder + 18 `.gitkeep` placeholders; no functional routes, dependencies, database layer, services, or worker; implementation planned Phases 2–9 |
| **Frontend Application Code (`frontend/`)** | **Phase 1 Foundation Built & Tested** | 68 TypeScript/React/UI/config/test files implemented; `tsc --noEmit`, 12 Vitest tests, and `vite build` pass; `tests/e2e/` planned Phase 10 |
