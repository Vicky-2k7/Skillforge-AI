# SkillForge AI — Frontend / Backend Integration Plan

Mode rule: remote mode turns on when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set.
Without them the app keeps the current device-local behaviour (used by tests and offline demos).

## 1. Feature → endpoint map

| Frontend feature | Backend endpoint(s) | Notes |
| :--- | :--- | :--- |
| Sign up / sign in / sign out / recovery | Supabase Auth REST (`/auth/v1/signup`, `/auth/v1/token?grant_type=password`, `/auth/v1/token?grant_type=refresh_token`, `/auth/v1/logout`, `/auth/v1/recover`) | No backend call; frontend stores the session and registers token provider |
| Protected routes | `RequireAuth` / `GuestOnly` | Redirect to `/login` with return path when not signed in |
| Profile and session quota | `GET /auth/me` | Returns `{profile, preferences, quota}` |
| Save profile / preferences | `PATCH /auth/profile`, `PATCH /auth/preferences` | Invalidates `auth.me` |
| Dashboard | `GET /analytics/overview`, `GET /documents`, `GET /revision/upcoming`, `GET /subjects`, `GET /analytics/weak-topics` | Connected through the remote Dashboard route; real recorded data still needs live verification |
| My Library subjects | `GET /subjects`, `POST /subjects`, `PATCH /subjects/{id}`, `DELETE /subjects/{id}` | Connected in this step (remote mode) |
| My Library documents | `GET /documents`, `POST /documents` (multipart `file`, `subject_id`, `title?`), `GET /documents/{id}`, `GET /documents/{id}/status`, `POST /documents/{id}/process`, `DELETE /documents/{id}` | Connected in this step; status polled every 2500 ms while `pending`/`processing` |
| PDF preview | `GET /documents/{id}/file` (Bearer, streams private bytes) or `GET /documents/{id}/download-url` | `GET /file` used so no public URL is ever created; PDF.js renders the bytes. Preview is PDF-only |
| Learning Studio summary / chapters | `POST /documents/{id}/intelligence/summary`, `POST .../chapter-summary`, `GET /documents/{id}/intelligence` | Response payloads match the tool schemas in `backend/app/services/ai/schemas.py` |
| Keywords, glossary, formulas, tables, concept map | `POST /documents/{id}/intelligence/{keywords\|glossary\|formulas\|tables\|concept-map}` | Cached results returned unless `{regenerate:true}` |
| Study guide | `POST /documents/{id}/intelligence/study-guide`, `GET`/`PUT /documents/{id}/study-guide` | Editable persisted guide |
| Flashcards | `POST /documents/{id}/intelligence/flashcards`, `POST /documents/{id}/flashcards`, `GET /documents/{id}/flashcards`, `POST /documents/{id}/flashcards/generate`, `PATCH`/`DELETE /flashcards/{id}` | Manual + AI cards |
| Ask your PDF | `POST /documents/{id}/ask` `{question, top_k}` | Returns `{answer_markdown, sufficient_information, citations[]}`; page/chunk citations filtered to retrieved chunks |
| Explain this passage | `POST /documents/{id}/explain-passage` `{passage, style}` | Styles: `simpler`, `example`, `exam`, `deeper` |
| Compare documents | `POST /documents/{id}/compare` `{document_b_id}` | Persisted in `document_comparisons` |
| Knowledge gaps | `POST /documents/{id}/intelligence/knowledge-gaps` | Uses measured mastery only |
| Tutor | `POST /tutor/sessions`, `GET /tutor/sessions/{id}`, `POST /tutor/sessions/{id}/messages`, `POST /tutor/sessions/{id}/hints`, `PATCH /tutor/sessions/{id}` | Response shape `{student_message, tutor_message, session}`; messages include `source_citations` |
| Quiz generation | `POST /quizzes/generate` `{subject_id, document_id?, topic_id?, difficulty, quiz_type, question_count}` | Learner view only; no `correct_answer` or `explanation` |
| Quiz attempt | `POST /quizzes/{id}/attempts`, `POST /quizzes/attempts/{attempt_id}/submit`, `GET /quizzes/attempts/{attempt_id}`, `GET /quizzes/{id}/attempts`, `GET /quizzes` | Submit returns `{attempt, responses_evaluated[], updated_topic_mastery[], scheduled_revisions[]}`; duplicate submit returns 409 |
| Analytics | `GET /analytics/overview`, `GET /analytics/topics`, `GET /analytics/trends?window=7d\|30d\|90d`, `GET /analytics/weak-topics?severity=all\|critical\|moderate` | Connected Analytics and Weaknesses routes call these APIs; real data remains unverified |
| Revision | `GET /revision/upcoming`, `POST /revision`, `POST /revision/{id}/complete`, `PATCH /revision/{id}/reschedule`, `DELETE /revision/{id}` | Buckets `{overdue, due_today, upcoming, completed}` |
| Health and diagnostics | `GET /health`, `GET /health/ready`, `GET /diagnostics` | Diagnostics is protected and returns no secret values |

Error envelope: `{"error": {"code", "message", "details", "request_id"}}`; the frontend maps it to
`ApiClientError` with `status`, `code`, `details`, `requestId`.

## 2. Client rules

- `apiClient.ts` attaches the bearer token, refreshes once on HTTP 401, retries once, and turns
  network failures into a clear `NETWORK_ERROR` message.
- TanStack Query keys: `queryKeys.subjects`, `queryKeys.documents.all()`,
  `queryKeys.documents.status(id)`; mutations invalidate the keys they change.
- No fake progress: upload shows "Uploading…" only while the request is open. Real processing
  percent and step come from `GET /documents/{id}/status` (worker values).
- No PDF bytes or AI keys are stored in localStorage. Only auth session tokens are kept in
  localStorage (same as the Supabase JavaScript client).
- Local browser data is never deleted when remote mode starts.

## 3. Implementation and verification status

Auth, protected routes, API client token handling, Library uploads and preview, Learning Studio tools, Tutor sessions, Quiz generation and grading, Dashboard, Analytics, Weaknesses, Revision, and Settings have connected-mode implementations in this worktree. The endpoint map above describes those connections. Their current tests use local mocks or deterministic backend fakes; account-backed persistence, real storage and AI calls, cross-user isolation, and production operation remain unverified. See [`COMPLETION_TRACKER.md`](COMPLETION_TRACKER.md) for the current acceptance gates and configuration checklist.
