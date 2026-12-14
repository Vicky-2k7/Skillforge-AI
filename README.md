# SkillForge AI

> **Don't just study. Understand.**

SkillForge AI is an AI-powered personalized learning platform that transforms uploaded study materials (PDF, PPTX, DOCX) into structured lessons, Socratic tutoring sessions, adaptive quizzes, weakness diagnostics, and spaced-repetition revision plans.

## Current Project Status

**Phases 0 and 1 are complete; Phase 2 has not started.** Phase 1 delivered the React/Vite frontend foundation, UI shells, client-side form and file validation, and shared components. The backend is still scaffolding: API routes, Supabase authentication/database integration, and document processing are not implemented. The SQL migration defines a proposed 20-table database, including backend-only `quiz_question_answers`, and has not been applied.

## Repository Structure

```text
skillforge-ai/
├── frontend/                  # React + TypeScript + Vite feature-based application
├── backend/                   # FastAPI and worker scaffolding; functional implementation is planned
├── supabase/
│   ├── migrations/            # Proposed 20-table PostgreSQL + pgvector + RLS schema
│   └── seed.sql               # Development seed template (regular SQL file; see deviation note)
├── docs/
│   ├── PRODUCT_SPEC.md              # Product vision, 9 core modules, dark UI design system
│   ├── REPOSITORY_STRUCTURE.md      # Complete folder tree & created vs planned audit
│   ├── ARCHITECTURE.md              # System, frontend, backend, worker & deployment architecture
│   ├── ARCHITECTURE_AND_SECURITY.md # E2E flows, RAG, security controls, open decisions & risks
│   ├── DATABASE.md                  # Complete schema, ER diagram, indexes & RLS policies
│   ├── API.md                       # Versioned /api/v1/ REST & streaming contract specifications
│   ├── AI_SYSTEM.md                 # Provider-independent AI orchestration, RAG, Tutor, Quiz & SM-2
│   ├── DEVELOPMENT_PLAN.md          # Phased implementation roadmap (Phases 0–10)
│   ├── SECURITY.md                  # Auth, RLS, storage, validation, quotas & threat model
│   └── TESTING.md                   # Frontend, backend, E2E & AI grounding verification strategy
├── .env.example               # Environment configuration template (no secrets)
├── .gitignore
├── docker-compose.yml         # Local backend, worker & optional frontend orchestration
└── README.md
```

### Structure Deviation Note
- `supabase/seed.sql` is created as a regular `.sql` file rather than a `seed.sql/` directory so it remains compatible with PostgreSQL and the Supabase CLI (`supabase db reset`).

## Documentation Index

| Document | Focus |
| :--- | :--- |
| [Product Specification](docs/PRODUCT_SPEC.md) | Vision, target learners, 9 integrated modules, dark design tokens |
| [Repository Structure](docs/REPOSITORY_STRUCTURE.md) | Complete tree, folder purposes, created vs. planned file audit |
| [System Architecture](docs/ARCHITECTURE.md) | Monorepo layout, frontend/backend layers, job queue, dependencies |
| [Architecture & Security Review](docs/ARCHITECTURE_AND_SECURITY.md) | End-to-end flows, RAG, security controls, open decisions & risks |
| [Database Design](docs/DATABASE.md) | ER diagram, 20 PostgreSQL/pgvector tables including backend-only `quiz_question_answers`, composite FKs, RLS policies |
| [API Specification](docs/API.md) | `/api/v1/` contracts, payloads, auth rules, SSE streaming, errors |
| [AI & RAG System](docs/AI_SYSTEM.md) | Provider abstraction, 13-step ingestion, Socratic tutor, SM-2 & mastery |
| [Security Architecture](docs/SECURITY.md) | JWT verification, RLS, signed URLs, quotas, rate limits, redaction |
| [Testing Strategy](docs/TESTING.md) | Vitest, Pytest, Playwright, AI source-grounding verification |
| [Development Plan](docs/DEVELOPMENT_PLAN.md) | Ordered Phases 0–10 with tasks, acceptance criteria & test gates |

## Technology Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, shadcn/ui, React Router, TanStack Query, React Hook Form, Zod, Recharts, Lucide React, PDF.js
- **Backend (planned):** Python, FastAPI, Pydantic, modular services, Pytest
- **Database & Infra (planned):** Supabase (PostgreSQL, pgvector, Auth, private storage, Row Level Security)
- **AI Layer:** Provider-independent orchestration supporting Gemini API and OpenAI API
- **Deployment:** Vercel (Frontend), Independently Hosted FastAPI + Background Worker, Supabase Cloud
