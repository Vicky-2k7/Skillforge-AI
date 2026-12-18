# SkillForge AI — API Contracts Review (`/api/v1`)

**Implementation status (2026-12-17):** FastAPI routes and Pydantic schemas are implemented in the worktree. Local OpenAPI exposes 42 paths and 53 operations. Migrations have not been applied here, and live API behavior remains unverified. The tables below are the intended contract; use current OpenAPI and [`COMPLETION_TRACKER.md`](COMPLETION_TRACKER.md) for evidence.


---

## 1. Frontend-to-Backend Communication Architecture

The flow below is the connected-mode design. `supabaseAuth.ts`, `apiClient.ts`, and `backendApi.ts` provide Supabase REST session handling, bearer attachment, refresh/retry, and feature API calls. Live requests remain unverified because no Supabase project or backend database is configured in this checkout.

```text
React Component (Feature)
  │  uses TanStack Query hooks + React Hook Form + Zod
  ▼
Feature API Service (`backendApi.ts`; connected-mode resource calls)
  │  calls centralized `apiClient.ts`
  ▼
`apiClient.ts` (Fetch Wrapper)
  ├── Reads current session token from `supabase.auth.getSession()`
  ├── Attaches `Authorization: Bearer <access_token>`
  ├── On HTTP 401: performs single-flight `supabase.auth.refreshSession()` & retries once
  ├── For uploads: sends `FormData` without overriding `Content-Type` boundary
  ├── Tutor streaming uses `fetch` + `ReadableStream` to send Bearer headers and decode SSE frames, with a JSON fallback
  └── Normalizes FastAPI error envelope `{ error: { code, message, details, request_id } }`
  ▼
FastAPI Backend (`/api/v1/...`)
  └── Returns JSON, `202 Accepted` (async ingestion), private file bytes from the authenticated proxy, an optional signed URL, or a `text/event-stream` tutor reply.
```

### Key Communication Patterns
- **PDF Viewing:** Frontend requests `GET /api/v1/documents/{id}/file` with its Bearer JWT. The backend verifies document ownership and streams private Storage bytes with `Cache-Control: private, no-store`; PDF.js does not receive a Storage URL or key. `GET /download-url` remains available as an optional short-lived signed-URL contract.
- **Tutor streaming:** `POST /api/v1/tutor/sessions/{id}/messages/stream` returns `text/event-stream` (`start`, `delta`, `complete`, `error` events) from a provider stream. The frontend cancels with `AbortController` and falls back to JSON only before a stream body starts.
- **Ingestion Polling:** After `POST /api/v1/documents` (`202 Accepted`), TanStack Query polls `GET /api/v1/documents/{id}/status` every `2500ms` via `refetchInterval` only while `processing_status` is `'pending'` or `'processing'`, automatically stopping on `'completed'` or `'failed'` and invalidating `documents` and `topics`.
- **Cross-Module Cache Invalidation:** Mutating actions invalidate downstream query keys (e.g., submitting a quiz invalidates `quizzes`, `analytics.overview`, `analytics.weakTopics`, `analytics.trends`, and `revision.upcoming`).

---

## 2. Common Error Contract & Status Codes

Every non-2xx API response returns:
```json
{
  "error": {
    "code": "STRING_ENUM_CODE",
    "message": "Human-readable explanation safe for UI display.",
    "details": null,
    "request_id": "req_01J..."
  }
}
```

| HTTP Status | Error Code | Trigger |
| :--- | :--- | :--- |
| `400` | `BAD_REQUEST` | Malformed query/state transition (e.g., submitting already evaluated attempt) |
| `401` | `UNAUTHORIZED` | Missing, expired, or invalid Supabase JWT |
| `403` | `FORBIDDEN` | Authenticated user blocked by explicit policy |
| `404` | `RESOURCE_NOT_FOUND` | Resource does not exist or belongs to another user |
| `409` | `CONFLICT` / `DUPLICATE_DOCUMENT` / `QUIZ_ATTEMPT_ALREADY_SUBMITTED` | Duplicate subject/file checksum or attempt already submitted/evaluated |
| `413` | `FILE_TOO_LARGE` | Upload exceeds `MAX_UPLOAD_SIZE_MB` (25 MB) |
| `415` | `UNSUPPORTED_MEDIA_TYPE` | File extension or magic bytes do not match PDF/PPTX/DOCX |
| `422` | `VALIDATION_ERROR` | Pydantic schema constraint violation (`details` lists field errors) |
| `429` | `RATE_LIMITED` / `AI_QUOTA_EXCEEDED` | Endpoint rate limit or daily user AI token/cost cap reached |
| `500` | `INTERNAL_SERVER_ERROR` | Unhandled server error (no stack trace leaked) |
| `502` | `AI_PROVIDER_ERROR` | Upstream Gemini/OpenAI failure after retry/fallback |

---

## 3. Complete Planned Endpoints (`/api/v1`)

### 3.1 Health (`Phase 2`)
| Method | Path | Auth | Request | Response (`200`) | Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Public | — | `{"status":"ok","database":"connected"}` | `503` (DB unreachable) |

### 3.2 Authentication & Profile (`Phase 2`)
| Method | Path | Auth | Request Body | Response (`200`) | Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/auth/me` | Bearer JWT | — | `{ profile, preferences, quota: { tokens_used_today, daily_token_limit, estimated_cost_today_usd } }` | `401` |
| `PATCH` | `/api/v1/auth/profile` | Bearer JWT | `{ full_name?, avatar_url?, learner_category?, timezone? }` | Updated `profile` object | `401`, `422` |
| `PATCH` | `/api/v1/auth/preferences` | Bearer JWT | `{ default_explanation_depth?, preferred_quiz_difficulty?, daily_study_goal_minutes?, tutor_hint_strictness?, preferred_ai_provider? }` | Updated `preferences` object | `401`, `422` |

### 3.3 Subjects (`Phase 3`)
| Method | Path | Auth | Request Body | Response | Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/subjects` | Bearer JWT | Query: `page?`, `page_size?` | `200`: `{ items: SubjectSummary[], total, page, page_size }` | `401` |
| `POST` | `/api/v1/subjects` | Bearer JWT | `{ name, description?, color_hex?, target_exam_date? }` | `201`: `SubjectSummary` | `401`, `409`, `422` |
| `GET` | `/api/v1/subjects/{subject_id}` | Bearer JWT | — | `200`: `SubjectDetail` (includes document & topic counts, avg mastery) | `401`, `404` |
| `PATCH` | `/api/v1/subjects/{subject_id}` | Bearer JWT | `{ name?, description?, color_hex?, target_exam_date? }` | `200`: `SubjectSummary` | `401`, `404`, `409`, `422` |
| `DELETE` | `/api/v1/subjects/{subject_id}` | Bearer JWT | — | `204 No Content` | `401`, `404` |

### 3.4 Documents (`Phase 3–4`)
| Method | Path | Auth | Request | Response | Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/documents` | Bearer JWT | `multipart/form-data`: `file` (`.pdf`/`.pptx`/`.docx`), `subject_id` (UUID), `title?` | `202`: `{ document: DocumentItem, job: ProcessingJobSummary }` (cleans up Storage object if DB commit fails) | `401`, `404` (subject), `409` (`DUPLICATE_DOCUMENT`), `413`, `415`, `422`, `429` |
| `GET` | `/api/v1/documents` | Bearer JWT | Query: `subject_id?`, `processing_status?`, `page?`, `page_size?` | `200`: `{ items: DocumentItem[], total, page, page_size }` | `401`, `422` |
| `GET` | `/api/v1/documents/{document_id}` | Bearer JWT | — | `200`: `{ document, chapters[], topics[], latest_job }` | `401`, `404` |
| `GET` | `/api/v1/documents/{document_id}/status` | Bearer JWT | — | `200`: `{ document_id, processing_status, current_step, progress_percent, ocr_used, error_message, attempt_count }` | `401`, `404` |
| `POST` | `/api/v1/documents/{document_id}/process` | Bearer JWT | Optional `{ job_type?: "ingest_document" \| "reembed_document" }` | `202`: `{ job: ProcessingJobSummary }` | `401`, `404`, `409` (already active) |
| `GET` | `/api/v1/documents/{document_id}/file` | Bearer JWT | — | `200`: original document bytes (`private, no-store`) | `401`, `404` |
| `GET` | `/api/v1/documents/{document_id}/download-url` | Bearer JWT | — | `200`: `{ signed_url, expires_in_seconds: 900 }` | `401`, `404` |
| `DELETE` | `/api/v1/documents/{document_id}` | Bearer JWT | — | `204 No Content` (deletes DB row + Storage object) | `401`, `404` |

### 3.5 Learning Studio (`Phase 5`)
| Method | Path | Auth | Request | Response | Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/learning/topics` | Bearer JWT | Query: `subject_id?`, `document_id?` | `200`: `{ items: TopicWithMastery[] }` | `401`, `422` |
| `GET` | `/api/v1/learning/topics/{topic_id}/lessons` | Bearer JWT | — | `200`: `{ items: LessonSummary[] }` | `401`, `404` |
| `POST` | `/api/v1/learning/explanations` | Bearer JWT | `{ topic_id, difficulty_level?, focus_question? }` | `201`: `{ lesson_id, topic_id, title, difficulty_level, structured_sections, content_markdown, citations[] }` | `401`, `404`, `422`, `429`, `502` |
| `POST` | `/api/v1/learning/sessions` | Bearer JWT | `{ subject_id, document_id?, topic_id?, lesson_id? }` | `201`: `LearningSession` | `401`, `404`, `422` |
| `PATCH` | `/api/v1/learning/sessions/{session_id}` | Bearer JWT | `{ status?, duration_seconds?, notes?, comprehension_rating? }` | `200`: `LearningSession` | `400`, `401`, `404`, `422` |

### 3.6 Socratic AI Tutor (`Phase 6`)
| Method | Path | Auth | Request | Response | Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/tutor/sessions` | Bearer JWT | `{ subject_id, document_id?, topic_id?, mode?: "socratic" \| "concept_check" \| "exam_prep", initial_question? }` | `201`: `{ session: TutorSession, initial_message: TutorMessage }` | `401`, `404`, `422`, `429`, `502` |
| `GET` | `/api/v1/tutor/sessions` | Bearer JWT | Query: `subject_id?`, `status?`, `page?`, `page_size?` | `200`: `{ items: TutorSession[], total, page, page_size }` | `401` |
| `GET` | `/api/v1/tutor/sessions/{session_id}` | Bearer JWT | — | `200`: `{ session: TutorSession, messages: TutorMessage[] }` | `401`, `404` |
| `POST` | `/api/v1/tutor/sessions/{session_id}/messages` | Bearer JWT | `{ content, stream?: boolean }` | `201`: `{ student_message, tutor_message, session_state }` OR `text/event-stream` (`token`, `metadata`, `done` events) | `400`, `401`, `404`, `422`, `429`, `502` |
| `POST` | `/api/v1/tutor/sessions/{session_id}/hints` | Bearer JWT | `{ target_hint_level?: 1 \| 2 \| 3 }` | `201`: `{ hint_message: TutorMessage }` | `400`, `401`, `404`, `429`, `502` |
| `PATCH` | `/api/v1/tutor/sessions/{session_id}` | Bearer JWT | `{ status?: "active" \| "completed" \| "archived", title? }` | `200`: `TutorSession` | `401`, `404`, `422` |

### 3.7 Adaptive Quiz Engine (`Phase 7`)
| Method | Path | Auth | Request | Response | Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/quizzes/generate` | Bearer JWT | `{ subject_id, document_id?, topic_id?, difficulty?, quiz_type?, question_count? }` | `201`: `{ quiz_set, questions[] }` (answer keys stored separately in `quiz_question_answers`; never returned) | `400` (no processed material), `401`, `404`, `422`, `429`, `502` |
| `GET` | `/api/v1/quizzes` | Bearer JWT | Query: `subject_id?`, `page?`, `page_size?` | `200`: `{ items: QuizSetSummary[], total, page, page_size }` | `401` |
| `GET` | `/api/v1/quizzes/{quiz_set_id}` | Bearer JWT | — | `200`: `{ quiz_set, questions[] }` (learner-safe view; `correct_answer` & `explanation` absent) | `401`, `404` |
| `POST` | `/api/v1/quizzes/{quiz_set_id}/attempts` | Bearer JWT | — | `201`: `{ attempt: QuizAttempt }` | `401`, `404` |
| `POST` | `/api/v1/quizzes/attempts/{attempt_id}/submit` | Bearer JWT | `{ duration_seconds?, responses: [{ question_id, user_answer, response_time_seconds? }] }` (optional `Idempotency-Key` header) | `200`: `{ attempt, responses_evaluated[], updated_topic_mastery[], scheduled_revisions[] }` (atomic `FOR UPDATE` lock transitions `in_progress -> submitted -> evaluated`) | `400`, `401`, `404`, `409` (`QUIZ_ATTEMPT_ALREADY_SUBMITTED`), `422`, `429`, `502` |
| `GET` | `/api/v1/quizzes/attempts/{attempt_id}` | Bearer JWT | — | `200`: `{ attempt, quiz_set, breakdown[] }` (joins `quiz_question_answers` ONLY when `attempt.status == 'evaluated'`) | `400` (not evaluated yet), `401`, `404` |

### 3.8 Learning Analytics & Weakness Detection (`Phase 8`)
| Method | Path | Auth | Query Params | Response (`200`) | Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/analytics/overview` | Bearer JWT | `subject_id?` | `{ has_activity, overall_mastery_score, average_accuracy_percent, total_study_minutes, quizzes_completed, due_revisions_count, active_subjects_count }` | `401` |
| `GET` | `/api/v1/analytics/topics` | Bearer JWT | `subject_id?` | `{ items: TopicMasteryDetail[] }` | `401`, `422` |
| `GET` | `/api/v1/analytics/trends` | Bearer JWT | `window=7d\|30d\|90d`, `subject_id?` | `{ points: [{ date, accuracy_percent, study_minutes, quizzes_taken }] }` | `401`, `422` |
| `GET` | `/api/v1/analytics/weak-topics` | Bearer JWT | `subject_id?`, `severity=all\|critical\|moderate` | `{ items: [{ topic_id, topic_name, subject_name, mastery_score, accuracy_rate, weakness_level, misconception_tags[], recommended_action }] }` | `401`, `422` |

### 3.9 Smart Revision Planner (`Phase 9`)
| Method | Path | Auth | Request | Response | Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/revision` | Bearer JWT | `{ topic_id, scheduled_for, title?, priority? }` | `201`: `RevisionTask` | `401`, `404`, `422` |
| `GET` | `/api/v1/revision/upcoming` | Bearer JWT | Query: `subject_id?`, `include_completed?: boolean` | `200`: `{ overdue: RevisionTask[], due_today: RevisionTask[], upcoming: RevisionTask[], completed: RevisionTask[] }` | `401`, `422` |
| `POST` | `/api/v1/revision/{task_id}/complete` | Bearer JWT | `{ recall_quality: 0..5, notes? }` | `200`: `{ completed_task, next_scheduled_task }` | `400`, `401`, `404`, `422` |
| `PATCH` | `/api/v1/revision/{task_id}/reschedule` | Bearer JWT | `{ scheduled_for?, status?: "pending" \| "skipped", notes? }` | `200`: `RevisionTask` | `400`, `401`, `404`, `422` |
