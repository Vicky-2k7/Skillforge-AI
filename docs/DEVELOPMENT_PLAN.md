# SkillForge AI — Phased Development Roadmap

**Rule of Execution:** The phase order describes dependencies. Implementation may exist before live acceptance gates are verified; a phase is complete only when every listed exit criterion passes. Current gate status is maintained in [`COMPLETION_TRACKER.md`](COMPLETION_TRACKER.md).

---

## Phase 0: Architecture & Repository Foundation — `[COMPLETED]`

- **Dependencies:** User product requirements, local workspace inspection.
- **Files Created:** `.gitignore`, `.env.example`, `docker-compose.yml`, `README.md`, `backend/app/main.py` (placeholder), `supabase/migrations/0001_initial_schema.sql`, `supabase/seed.sql`, `docs/*.md` (10 documents), directory `.gitkeep` layout.
- **Tasks:**
  - `0.1` Inspect local workspace & toolchain (`git`, `node`, `npm`, `python`, `uv`, `docker`).
  - `0.2` Initialize local Git repository and full monorepo directory skeleton.
  - **Phase 0:** `0.3` Author PostgreSQL + `pgvector` + RLS migration covering all 20 tables (including backend-only `quiz_question_answers` and composite cross-tenant FKs).
  - `0.4` Produce architecture, database, API contract, AI/RAG, security, testing, and roadmap review documents.
- **Acceptance Criteria:** Every module, endpoint, DB constraint, security boundary, and risk is documented without fabricated secrets or fake metrics.
- **Testing Requirements:** Verify directory layout, Git repository state, and completeness of the 20-table schema, including backend-only `quiz_question_answers`.
- **Exit Gate (Before Phase 1):** **Explicit user approval of Phase 0 architecture review documents.**

---

## Phase 1: Design System & Complete Frontend Foundation — `[COMPLETED]`

- **Dependencies:** Phase 0 approval; supported **Node.js 22 LTS** (`>=22.0.0`, CI/Docker target `node:22-alpine`; verified locally on installed Node runtime) & `npm`.
- **Files Affected:** `frontend/package.json`, `vite.config.ts`, `tsconfig.json`, `tailwind.config.ts`, `postcss.config.js`, `components.json`, `index.html`, `src/styles/globals.css`, `src/app/*`, `src/components/ui/*`, `src/components/layout/*`, `src/components/common/*`, `src/features/*` (UI shells), `src/hooks/*`, `src/services/apiClient.ts`, `src/types/domain.ts`, `src/utils/*`, `frontend/tests/setup.ts`, `frontend/tests/unit/*`.
- **Tasks:**
  - `1.1` Initialize Vite + React + TypeScript + Tailwind CSS + `shadcn/ui` CLI setup.
  - `1.2` Configure dark zinc/violet/cyan design system CSS tokens, `Inter` + `JetBrains Mono` typography.
  - `1.3` Build `AppShell`, responsive `Sidebar`, `TopNav`, and `AuthLayout`.
  - `1.4` Build all 14 shared components (`DashboardCard`, `ProgressIndicator`, `DocumentCard`, `UploadInterface`, `ChatMessage`, `TutorHintBadge`, `QuizQuestionCard`, `AnalyticsChart`, `RevisionTaskRow`, `ConfirmDialog`, `NotificationToast`, `LoadingState`/`EmptyState`/`ErrorState`).
  - `1.5` Create React Router routes and honest empty-state module shells for all 9 modules (zero hardcoded fake analytics or dead buttons).
- **Acceptance Criteria:** Dark UI compiles cleanly, adapts across desktop/tablet/mobile, and displays clean empty/loading states across all 9 routes.
- **Testing Requirements:** Vitest + React Testing Library tests covering navigation, theme components, form shells, and empty/error state rendering.
- **Integration Status:** Auth REST/session handling, bearer token attachment, refresh/retry, feature API services, and connected-mode screens now exist. Their live behavior still requires Supabase and backend configuration; see the completion tracker.
- **Exit Gate (Before Phase 2):** `tsc --noEmit`, `npm run build`, and Vitest suite pass with 0 errors.

---

## Phase 2: Authentication & Database Integration — `[IN PROGRESS: EXIT GATE NOT SATISFIED]`

- **Dependencies:** Phase 1 complete; Supabase Cloud project provisioned (`SUPABASE_URL`, anon key, service-role key, JWT secret/JWKS, `DATABASE_URL`).
- **Files Affected:** `backend/pyproject.toml`, `backend/Dockerfile`, `backend/app/main.py`, `core/*`, `db/*`, `models/*`, `schemas/auth.py`, `repositories/profile_repo.py`, `api/v1/health.py`, `api/v1/auth.py`, `frontend/src/services/supabaseClient.ts`, `apiClient.ts`, `features/auth/*`, `features/settings/*`.
- **Tasks:**
  - `2.1` Apply migrations `0001_initial_schema.sql`, `0002_document_intelligence.sql`, and `0003_private_storage_policies.sql` in order to a development Supabase project. Migration 0003 provisions the private bucket and `storage.objects` owner policy; `seed.sql` remains available for local seed setup.
  - `2.2` Initialize FastAPI project, `pydantic-settings` config, async SQLAlchemy pool, structured JSON logging, rate limiter, and global exception handlers.
  - `2.3` Implement Supabase JWT verification (`JWKS` + `HS256`), `get_current_user` dependency, and `get_user_db` (`SET LOCAL ROLE authenticated`) vs narrowly scoped `get_privileged_db`.
  - `2.4` Implement `GET /health`, `GET /auth/me`, `PATCH /auth/profile`, `PATCH /auth/preferences`.
  - `2.5` Wire frontend Supabase Auth (login/signup/reset/protected routes), `apiClient.ts` bearer injection + 401 refresh, and Profile/Settings forms.
- **Acceptance Criteria:** Users sign up/log in, auto-provision `profiles` + `learning_preferences`, and persist Settings updates in PostgreSQL.
- **Testing Requirements:** Pytest integration tests for valid/expired/tampered JWTs, profile update validation, and cross-user PostgreSQL RLS isolation; Vitest auth form tests.
- **Exit Gate (Before Phase 3):** `pytest` auth/RLS tests and frontend login-to-settings flow pass.

---

## Phase 3: Subject & Document Management — `[IN PROGRESS: EXIT GATE NOT SATISFIED]`

- **Dependencies:** Phase 2 complete; private `study-materials` bucket configured.
- **Files Affected:** `backend/app/api/v1/subjects.py`, `documents.py`, `schemas/subject.py`, `document.py`, `repositories/subject_repo.py`, `document_repo.py`, `services/documents/validator.py`, `storage.py`, `frontend/src/features/library/*`, `services/subjectsApi.ts`, `documentsApi.ts`.
- **Tasks:**
  - `3.1` Implement Subject CRUD endpoints + case-insensitive duplicate handling.
  - `3.2` Implement file validator (extension, 25 MB size cap, PDF/OOXML magic-byte inspection) and path sanitizer.
  - `3.3` Implement `POST /documents` (Storage upload + atomic `documents`/`processing_jobs` insert + compensating Storage delete on DB failure + `409 DUPLICATE_DOCUMENT` checksum check), `GET /documents`, `GET /documents/{id}`, `GET /documents/{id}/download-url`, `DELETE /documents/{id}` (DB + Storage cleanup).
  - `3.4` Build Library UI (`SubjectManager`, `UploadInterface`, `DocumentCard`, delete confirmation).
- **Acceptance Criteria:** Users manage subjects, upload valid `.pdf`/`.pptx`/`.docx` safely into private Storage, preview/download through an ownership-checked file proxy or optional short-lived signed URL, and delete documents cleanly.
- **Testing Requirements:** Pytest unit tests for magic-byte validator/path sanitizer; integration tests verifying cross-user 404 isolation and Storage cleanup.
- **Exit Gate (Before Phase 4):** Subject + Document CRUD & upload security tests pass.

---

## Phase 4: Document Processing Worker & RAG Pipeline — `[IN PROGRESS: EXIT GATE NOT SATISFIED]`

- **Dependencies:** Phase 3 complete; `GEMINI_API_KEY` and/or `OPENAI_API_KEY`.
- **Files Affected:** `backend/app/services/ai/*`, `services/documents/extractors/*`, `ocr.py`, `cleaner.py`, `structure.py`, `chunker.py`, `workers/document_worker.py`, `api/v1/documents.py` (`/status`, `/process`), `frontend/src/features/library/` (status polling & chapter/topic inspector).
- **Tasks:**
  - `4.1` Build `LLMProvider` & `EmbeddingProvider` interfaces, Gemini + OpenAI adapters, `AIOrchestrator` (pre-call quota check + `ai_usage` logging + retry/fallback).
  - `4.2` Implement PDF (`PyMuPDF`), PPTX (`python-pptx`), and DOCX (`python-docx`) extractors preserving exact page/slide numbers.
  - `4.3` Implement page-level OCR fallback (`pytesseract` when present + multimodal vision OCR adapter) and text cleaner.
  - `4.4` Implement chapter detection, topic classification, recursive overlapping token chunker (`550` / `80`), and 1536-d batch embeddings -> pgvector upsert.
  - `4.5` Build `document_worker.py` with `FOR UPDATE SKIP LOCKED`, progress updates, lease recovery, exponential backoff, and Library status polling UI.
- **Acceptance Criteria:** Uploading PDF/PPTX/DOCX progresses `pending -> processing -> completed` with accurate chapters, topics, page numbers, and `match_document_chunks` retrieval; failed jobs display actionable messages and retry cleanly.
- **Testing Requirements:** Unit tests for extractors, OCR trigger threshold, chunk overlap/page preservation; worker retry/lease recovery tests; pgvector `user_id` isolation tests.
- **Exit Gate (Before Phase 5):** Real sample PDF, PPTX, and DOCX ingest end-to-end with verified semantic retrieval.

---

## Phase 5: Learning Studio — `[IN PROGRESS: EXIT GATE NOT SATISFIED]`

- **Dependencies:** Phase 4 complete.
- **Files Affected:** `backend/app/api/v1/learning.py`, `services/learning/*`, `repositories/learning_repo.py`, `schemas/learning.py`, `frontend/src/features/learning/*` (`PdfViewer`, `LessonPanel`, `SessionTimer`), `services/learningApi.ts`.
- **Tasks:**
  - `5.1` Implement `GET /learning/topics`, `GET /learning/topics/{id}/lessons`, and `POST /learning/explanations` across 4 difficulty levels with citation ID verification.
  - `5.2` Implement `POST /learning/sessions` and `PATCH /learning/sessions/{id}` for study duration, notes, and rating persistence.
  - `5.3` Integrate `PDF.js` viewer fetching bytes through the authenticated document file proxy and supporting programmatic jump-to-page on citation clicks (`[p. N]`).
- **Acceptance Criteria:** Learners inspect topics alongside original PDFs, generate lessons at chosen depth, click citations to jump pages, and record real study time.
- **Testing Requirements:** AI grounding tests verifying lesson citations match retrieved chunks; frontend tests for PDF page navigation; API session persistence tests.
- **Exit Gate (Before Phase 6):** Learning Studio end-to-end flow and grounding tests pass.

---

## Phase 6: Socratic AI Tutor — `[IN PROGRESS: EXIT GATE NOT SATISFIED]`

- **Dependencies:** Phase 4 & Phase 5 complete.
- **Files Affected:** `backend/app/api/v1/tutor.py`, `services/tutor/*`, `repositories/tutor_repo.py`, `schemas/tutor.py`, `frontend/src/features/tutor/*`, `services/tutorApi.ts`.
- **Tasks:**
  - `6.1` Implement `POST /tutor/sessions`, `GET /tutor/sessions`, `GET /tutor/sessions/{id}`, `PATCH /tutor/sessions/{id}`.
  - `6.2` Implement Socratic dialogue state machine (`exploring -> developing -> verified`), progressive hint endpoint (`/hints` levels 1–3), misconception detection, and SSE streaming + JSON fallback (`/messages`).
  - `6.3` Build Tutor chat UI (`ChatMessage`, `TutorHintBadge`, `ReadableStream` SSE consumer, cited excerpt drawer).
- **Acceptance Criteria:** Tutor avoids premature full-answer dumps in Socratic mode, persists ordered history, escalates hints progressively, and cites uploaded material.
- **Testing Requirements:** Anti-spoiler & citation grounding tests; session persistence integration tests; SSE streaming UI tests.
- **Exit Gate (Before Phase 7):** Tutor tests and multi-turn conversation reload verification pass.

---

## Phase 7: Adaptive Quiz Engine — `[IN PROGRESS: EXIT GATE NOT SATISFIED]`

- **Dependencies:** Phase 4 & Phase 5 complete.
- **Files Affected:** `backend/app/api/v1/quizzes.py`, `services/quizzes/*`, `repositories/quiz_repo.py`, `schemas/quiz.py`, `frontend/src/features/quizzes/*`, `services/quizzesApi.ts`.
- **Tasks:**
  - `7.1` Implement `POST /quizzes/generate` (MCQs + short answers stored in `quiz_questions`, answer keys/rubrics isolated in backend-only `quiz_question_answers`).
  - `7.2` Implement `GET /quizzes`, `GET /quizzes/{id}` (learner-safe question columns only), `POST /quizzes/{id}/attempts`, `GET /quizzes/attempts/{id}` (joins answer keys only when `status == 'evaluated'`).
  - `7.3` Implement `POST /quizzes/attempts/{id}/submit` with `SELECT ... FOR UPDATE` atomic transition (`in_progress -> submitted -> evaluated`), deterministic MCQ grading, structured AI short-answer evaluation, misconception tagging, and `409` duplicate-submit rejection.
  - `7.4` Build Quiz Configurator, Runner, and Post-Attempt Review UI.
- **Acceptance Criteria:** Quizzes reflect selected scope/difficulty, hide answers until submission, grade MCQs + short answers accurately, and resist double-submission.
- **Testing Requirements:** Scoring unit/integration tests, idempotent submit tests, AI short-answer rubric contract & grounding tests.
- **Exit Gate (Before Phase 8):** Quiz generation, submission, and evaluation tests pass.

---

## Phase 8: Learning Analytics & Weakness Detection — `[IN PROGRESS: EXIT GATE NOT SATISFIED]`

- **Dependencies:** Phase 5 & Phase 7 complete.
- **Files Affected:** `backend/app/api/v1/analytics.py`, `services/analytics/*`, `repositories/analytics_repo.py`, `schemas/analytics.py`, `frontend/src/features/analytics/*`, `frontend/src/features/dashboard/*`.
- **Tasks:**
  - `8.1` Wire `topic_mastery` recalculation service directly into quiz attempt evaluation (`mastery_score`, `accuracy_rate`, `weakness_level`, `misconception_tags`).
  - `8.2` Implement `/analytics/overview`, `/analytics/topics`, `/analytics/trends`, and `/analytics/weak-topics`.
  - `8.3` Connect real Recharts charts on Dashboard & Analytics, plus direct remediation links from Weak Topics into Studio, Tutor, and Quiz Generator.
- **Acceptance Criteria:** Metrics strictly reflect real user sessions and quiz evaluations (clean empty states when zero data exists); weak topics accurately surface misconceptions.
- **Testing Requirements:** Mathematical unit tests for mastery scoring & weakness thresholds; SQL aggregation integration tests; Recharts empty/populated render tests.
- **Exit Gate (Before Phase 9):** Mastery calculation & analytics API/UI tests pass.

---

## Phase 9: Smart Revision Planner — `[IN PROGRESS: EXIT GATE NOT SATISFIED]`

- **Dependencies:** Phase 8 complete.
- **Files Affected:** `backend/app/api/v1/revision.py`, `services/revision/*`, `repositories/revision_repo.py`, `schemas/revision.py`, `frontend/src/features/revision/*`, `frontend/src/features/dashboard/*`.
- **Tasks:**
  - `9.1` Implement SM-2 interval & ease-factor engine and auto-task triggers on weak quiz results / lesson completion.
  - `9.2` Implement `POST /revision`, `GET /revision/upcoming` (timezone-aware `overdue`/`due_today`/`upcoming`), `POST /revision/{id}/complete`, `PATCH /revision/{id}/reschedule`.
  - `9.3` Build Revision Planner UI (`RevisionTaskRow`, recall rating modal, reschedule date picker) and Dashboard due-today widget.
- **Acceptance Criteria:** Completing tasks generates mathematically accurate next-interval tasks; manual rescheduling adjusts dates without breaking SM-2 state.
- **Testing Requirements:** SM-2 unit tests (`q < 3` reset, `q >= 3` progression, `EF >= 1.30`); API & UI tests for complete/reschedule workflows.
- **Exit Gate (Before Phase 10):** Revision Planner unit, integration, and UI tests pass.

---

## Phase 10: Testing, Security Hardening & Deployment — `[IN PROGRESS: EXIT GATE NOT SATISFIED]`

- **Dependencies:** Phases 1–9 complete; target hosting accounts configured.
- **Files Affected:** `backend/Dockerfile`, `frontend/vercel.json`, `.github/workflows/ci.yml`, `frontend/tests/e2e/*.spec.ts`.
- **Tasks:**
  - `10.1` Author and execute full Playwright E2E suite across all 9 modules.
  - `10.2` Security audit: verify CORS allowlist, non-root Docker image, secret scanning, log redaction, rate limits, and AI quotas.
  - `10.3` Configure GitHub Actions CI (`ruff`, `pytest`, `tsc`, `vitest`, `playwright`).
  - `10.4` Deploy Frontend to Vercel, Backend API + Worker containers independently, and verify against Supabase Cloud production.
- **Acceptance Criteria:** Zero critical/high security gaps; full CI suite green; live `/api/v1/health` and end-to-end smoke flow succeed.
- **Testing Requirements:** Full regression across all test layers after final deployment configuration edits.
- **Exit Gate:** Production launch sign-off.
