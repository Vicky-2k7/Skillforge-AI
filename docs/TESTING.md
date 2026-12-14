# SkillForge AI — Testing Strategy

Testing is mandatory in every phase (Strict Rule #8). No phase is marked complete until its test suite runs and passes cleanly after final edits.

---

## 1. Test Pyramid & Tooling

| Layer | Tools | Scope | Location |
| :--- | :--- | :--- | :--- |
| **Frontend Unit & Component** | Vitest, React Testing Library, `@testing-library/user-event` | Form validation (Zod), hooks, state components, citation click handlers, quiz UI | `frontend/tests/unit/` |
| **Backend Unit** | Pytest, `pytest-asyncio` | Chunker, cleaner, file validator, SM-2 calculator, mastery formula, prompt/citation validator | `backend/tests/unit/` |
| **Backend API Integration** | Pytest, FastAPI `TestClient`/`AsyncClient`, mocked AI providers (`FakeAIProvider`) | Auth JWT verification, route validation, ownership checks, DB persistence, rate limits | `backend/tests/integration/` |
| **AI Grounding & Contract** | Pytest + deterministic fixture chunks + optional live provider smoke suite | Structured schema adherence, citation ID validity, anti-spoiler Socratic check, insufficient-context refusal | `backend/tests/ai_grounding/` |
| **End-to-End (E2E)** | Playwright | Full browser workflows from login -> library upload -> Learning Studio -> Tutor -> Quiz -> Analytics -> Revision | `frontend/tests/e2e/` |

---

## 2. Core Test Matrix by Capability

### 2.1 Authentication & Authorization
- Valid Supabase JWT authenticates `/api/v1/auth/me` and provisions/returns profile + preferences.
- Expired, malformed, or tampered JWT returns `401 UNAUTHORIZED`.
- Cross-tenant isolation: User B attempting `GET`/`PATCH`/`DELETE` on User A's subject, document, lesson, tutor session, quiz set, or revision task receives `404` / `403`.
- PostgreSQL RLS test verifying direct `authenticated` role queries with `request.jwt.claim.sub = User B` return zero rows belonging to User A.

### 2.2 Document Upload & Processing Pipeline
- Rejects disallowed file extensions (`.exe`, `.sh`), disguised MIME types (non-PDF bytes renamed `.pdf`), and files exceeding `MAX_UPLOAD_SIZE_MB`.
- Valid PDF, PPTX, and DOCX uploads sanitize filenames, store privately, create `documents` + `processing_jobs` atomically, and return `202 Accepted`.
- Worker job test verifies state transitions `pending -> processing -> completed`, page numbers preserved on chunks, OCR fallback triggered on low-text PDF fixture, and retry/backoff on simulated transient failure -> `failed` after `max_attempts`.

### 2.3 AI Response Validation & Source Grounding Tests
- **Citation Validity Test:** Every `chunk_id` in generated `lessons`, `tutor_messages`, and `quiz_questions` MUST be a subset of the retrieved `chunk_ids` passed to the prompt; fabricated UUIDs are rejected/stripped by the citation validator.
- **Insufficient Evidence Test:** When `match_document_chunks` returns empty results (query outside uploaded study material), the service refuses to fabricate unsupported document claims and indicates lack of source evidence.
- **Structured Output Schema Test:** Simulated malformed AI JSON triggers validation error handling or structured retry without crashing API endpoints.
- **Socratic Non-Spoiler Test:** In `socratic` mode on turn 1 with an incomplete student answer, the tutor asks a guiding question or gives a level-1 hint rather than outputting a direct solution dump.

### 2.4 Tutor Persistence, Quiz Evaluation, Analytics & Revision
- **Tutor Persistence:** Sending messages increments `sequence_number`, saves citations and `detected_misconception`, and restores exact order on `GET /tutor/sessions/{id}`.
- **Quiz Evaluation & Idempotency:** Submitting answers grades MCQs deterministically, grades short answers via structured evaluator, writes `quiz_responses`, updates `topic_mastery`, and rejects duplicate re-submission of an already `evaluated` attempt.
- **Analytics Accuracy:** With zero activity, `/analytics/overview` returns zeroed metrics and `has_activity: false` (never fabricated numbers). After evaluated quiz attempts and completed learning sessions, totals, accuracy trend points, and `weakness_level` match exact SQL aggregations.
- **SM-2 Revision Scheduling:** Completing a task with `recall_quality = 4` advances `repetition_number` and schedules `interval_days` (`1 -> 6 -> round(6 * EF)`). Completing with `recall_quality = 1` resets `repetition_number = 0` and schedules `+1 day`. Manual reschedule updates `scheduled_for` and increments `rescheduled_count`.

### 2.5 Playwright End-to-End Scenarios
1. **Onboarding & Library Flow:** Sign in -> Create Subject -> Upload sample PDF -> Watch status transition to `completed` -> Inspect detected chapters & topics.
2. **Learning Studio Flow:** Open document -> PDF.js renders page 1 -> Generate explanation -> Click citation `[p. 2]` -> Verify PDF viewer navigates to page 2 -> Log learning session.
3. **Tutor -> Quiz -> Weakness -> Revision Loop:** Ask Socratic Tutor question -> Request hint -> Generate & submit quiz with intentional wrong answer -> Verify topic appears in Weakness Detection -> Schedule/complete revision task -> Verify updated schedule.

---

## 3. CI Verification Gate

Every Pull Request and release candidate must pass:
1. `ruff check backend/` and `pytest backend/tests/unit backend/tests/integration backend/tests/ai_grounding`
2. `npm --prefix frontend run typecheck` (`tsc --noEmit`)
3. `npm --prefix frontend run test` (Vitest)
4. `npx playwright test` (E2E suite against test environment)
