# SkillForge AI — Database Design Review

**Implementation Status:** `[SQL MIGRATION WRITTEN — NOT YET APPLIED]`  
Authoritative DDL: [`0001_initial_schema.sql`](../supabase/migrations/0001_initial_schema.sql), [`0002_document_intelligence.sql`](../supabase/migrations/0002_document_intelligence.sql), and [`0003_private_storage_policies.sql`](../supabase/migrations/0003_private_storage_policies.sql)
Seed Template: [`supabase/seed.sql`](../supabase/seed.sql)  
Target Engine: **Supabase PostgreSQL 15+ with `pgcrypto` and `pgvector` extensions** (no Supabase project connected yet).

---

## 1. Entity-Relationship (ER) Diagram

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "1:1 via trigger"
    PROFILES ||--|| LEARNING_PREFERENCES : "1:1"
    PROFILES ||--o{ SUBJECTS : "owns"
    PROFILES ||--o{ AI_USAGE : "tracks"

    SUBJECTS ||--o{ DOCUMENTS : "contains"
    SUBJECTS ||--o{ TOPICS : "organizes"
    SUBJECTS ||--o{ TOPIC_MASTERY : "measures"
    SUBJECTS ||--o{ REVISION_TASKS : "schedules"

    DOCUMENTS ||--o{ CHAPTERS : "segments"
    DOCUMENTS ||--o{ TOPICS : "extracts"
    DOCUMENTS ||--o{ DOCUMENT_CHUNKS : "chunks + embeds"
    DOCUMENTS ||--o{ PROCESSING_JOBS : "queues"

    CHAPTERS ||--o{ TOPICS : "groups (nullable)"
    CHAPTERS ||--o{ DOCUMENT_CHUNKS : "anchors (nullable)"
    TOPICS ||--o{ DOCUMENT_CHUNKS : "tags (nullable)"

    TOPICS ||--o{ LESSONS : "generates"
    TOPICS ||--o{ LEARNING_SESSIONS : "studies"
    LESSONS ||--o{ LEARNING_SESSIONS : "linked to"

    TOPICS ||--o{ QUIZ_QUESTIONS : "tests"
    QUIZ_SETS ||--o{ QUIZ_QUESTIONS : "contains"
    QUIZ_QUESTIONS ||--|| QUIZ_QUESTION_ANSWERS : "answer key (backend-only)"
    QUIZ_SETS ||--o{ QUIZ_ATTEMPTS : "attempted via"
    QUIZ_ATTEMPTS ||--o{ QUIZ_RESPONSES : "records"
    QUIZ_QUESTIONS ||--o{ QUIZ_RESPONSES : "answered in"

    PROFILES ||--o{ DOCUMENT_INSIGHTS : "owns"
    DOCUMENTS ||--o{ DOCUMENT_INSIGHTS : "analyzes"
    DOCUMENTS ||--o{ FLASHCARDS : "teaches with"
    DOCUMENTS ||--o| STUDY_GUIDES : "guides"
    PROFILES ||--o{ DOCUMENT_COMPARISONS : "owns"
    DOCUMENTS ||--o{ DOCUMENT_COMPARISONS : "compares"
    WORKER_HEARTBEATS {
        text worker_id PK
        timestamptz last_seen_at
    }

    TOPICS ||--o{ TUTOR_SESSIONS : "guides"
    TUTOR_SESSIONS ||--o{ TUTOR_MESSAGES : "persists"

    TOPICS ||--o{ TOPIC_MASTERY : "aggregates"
    TOPICS ||--o{ REVISION_TASKS : "schedules"
    QUIZ_ATTEMPTS ||--o{ REVISION_TASKS : "triggers"
```

---

## 2. Initial Schema Table Definitions (20 Tables)

> **Cross-User & Parent-Scope Integrity (Composite Foreign Keys):** Parent tables declare `UNIQUE (user_id, id)` (and `UNIQUE (user_id, subject_id, id)` / `UNIQUE (user_id, quiz_set_id, id)` where applicable). Child tables enforce composite foreign keys—making it impossible at the PostgreSQL constraint layer for a record owned by User B to reference User A's subject, document, topic, lesson, quiz set, attempt, question, or tutor session. Nullable relationships (`document_id`, `chapter_id`, `topic_id`, `lesson_id`, `source_quiz_attempt_id`) use PostgreSQL 15+ column-level `ON DELETE SET NULL (<col>)` so deleting an optional reference preserves `user_id` and historical study metrics.

### 2.1 User Management

#### `public.profiles`
| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY`, `FK -> auth.users(id) ON DELETE CASCADE` | Mirrors Supabase Auth user UUID |
| `email` | `TEXT` | `NOT NULL` | User email copied on signup |
| `full_name` | `TEXT` | `NULL` | Display name |
| `avatar_url` | `TEXT` | `NULL` | Optional avatar URL |
| `learner_category` | `TEXT` | `NOT NULL DEFAULT 'college'`, `CHECK IN ('school','college','competitive_exam','independent','professional')` | Persona tailoring |
| `timezone` | `TEXT` | `NOT NULL DEFAULT 'UTC'` | IANA timezone for revision dates & daily quotas |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Row creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Maintained by `trg_profiles_updated_at` |

#### `public.learning_preferences`
| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Preference record ID |
| `user_id` | `UUID` | `NOT NULL UNIQUE`, `FK -> profiles(id) ON DELETE CASCADE` | 1:1 owner |
| `default_explanation_depth` | `TEXT` | `NOT NULL DEFAULT 'intermediate'`, `CHECK IN ('beginner','intermediate','advanced','exam_focused')` | Studio default depth |
| `preferred_quiz_difficulty` | `TEXT` | `NOT NULL DEFAULT 'adaptive'`, `CHECK IN ('easy','medium','hard','adaptive')` | Quiz generator default |
| `daily_study_goal_minutes` | `INT` | `NOT NULL DEFAULT 45`, `CHECK BETWEEN 5 AND 720` | Daily study target |
| `tutor_hint_strictness` | `TEXT` | `NOT NULL DEFAULT 'socratic'`, `CHECK IN ('socratic','guided','concise')` | Socratic withholding behavior |
| `preferred_ai_provider` | `TEXT` | `NULL`, `CHECK IN ('gemini','openai')` | Optional provider override |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Auto-updated via trigger |

---

### 2.2 Study Material

#### `public.subjects`
| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Subject ID |
| `user_id` | `UUID` | `NOT NULL`, `FK -> profiles(id) ON DELETE CASCADE` | Owner |
| `name` | `TEXT` | `NOT NULL`, `CHECK char_length(trim(name)) BETWEEN 1 AND 120` | Subject title |
| `description` | `TEXT` | `NULL` | Syllabus or goal summary |
| `color_hex` | `TEXT` | `NOT NULL DEFAULT '#7C3AED'`, `CHECK ~ '^#[0-9A-Fa-f]{6}$'` | UI badge color |
| `target_exam_date` | `DATE` | `NULL` | Optional exam deadline |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Auto-updated via trigger |

*Unique Index:* `uq_subjects_user_name_lower (user_id, lower(trim(name)))` prevents case-insensitive duplicate subjects per user.

#### `public.documents`
| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Document ID |
| `user_id` | `UUID` | `NOT NULL`, `FK -> profiles(id) ON DELETE CASCADE` | Owner |
| `subject_id` | `UUID` | `NOT NULL`, `FK -> subjects(id) ON DELETE CASCADE` | Parent subject |
| `title` | `TEXT` | `NOT NULL`, `CHECK char_length(trim(title)) BETWEEN 1 AND 255` | Display title |
| `original_filename` | `TEXT` | `NOT NULL` | Sanitized source filename |
| `file_type` | `TEXT` | `NOT NULL`, `CHECK IN ('pdf','pptx','docx')` | Validated document format |
| `mime_type` | `TEXT` | `NOT NULL` | Verified MIME type |
| `file_size_bytes` | `BIGINT` | `NOT NULL`, `CHECK > 0` | File byte count |
| `checksum_sha256` | `TEXT` | `NOT NULL` | SHA-256 content hash |
| `storage_path` | `TEXT` | `NOT NULL UNIQUE` | Private Storage object key |
| `page_count` | `INT` | `NULL`, `CHECK >= 0` | Extracted page/slide count |
| `processing_status` | `TEXT` | `NOT NULL DEFAULT 'pending'`, `CHECK IN ('pending','processing','completed','failed')` | Synced pipeline state |
| `ocr_used` | `BOOLEAN` | `NOT NULL DEFAULT false` | True if any page required OCR fallback |
| `summary_markdown` | `TEXT` | `NULL` | Generated document overview |
| `embedding_provider` | `TEXT` | `NULL` | Tracks vector provider space |
| `embedding_model` | `TEXT` | `NULL` | Tracks exact embedding model |
| `error_message` | `TEXT` | `NULL` | Learner-safe failure explanation |
| `processed_at` | `TIMESTAMPTZ` | `NULL` | Completion timestamp |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Upload timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Auto-updated via trigger |

#### `public.chapters`
| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Chapter ID |
| `user_id` | `UUID` | `NOT NULL`, `FK -> profiles(id) ON DELETE CASCADE` | Owner (denormalized for fast RLS) |
| `document_id` | `UUID` | `NOT NULL`, `FK -> documents(id) ON DELETE CASCADE` | Parent document |
| `chapter_index` | `INT` | `NOT NULL`, `CHECK >= 0` | Ordered index (`UNIQUE (document_id, chapter_index)`) |
| `title` | `TEXT` | `NOT NULL`, `CHECK char_length(trim(title)) > 0` | Chapter title |
| `start_page` | `INT` | `NULL`, `CHECK >= 1` | Starting page/slide |
| `end_page` | `INT` | `NULL`, `CHECK >= 1` | Ending page/slide |
| `summary` | `TEXT` | `NULL` | Brief chapter summary |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Creation timestamp |

#### `public.topics`
| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Topic ID |
| `user_id` | `UUID` | `NOT NULL`, `FK -> profiles(id) ON DELETE CASCADE` | Owner |
| `subject_id` | `UUID` | `NOT NULL`, `FK -> subjects(id) ON DELETE CASCADE` | Parent subject |
| `document_id` | `UUID` | `NOT NULL`, `FK -> documents(id) ON DELETE CASCADE` | Source document |
| `chapter_id` | `UUID` | `NULL`, `FK -> chapters(id) ON DELETE SET NULL` | Optional parent chapter |
| `name` | `TEXT` | `NOT NULL`, `CHECK char_length(trim(name)) > 0` | Topic display name |
| `slug` | `TEXT` | `NOT NULL`, `CHECK char_length(trim(slug)) > 0` | Normalized identifier (`UNIQUE (document_id, slug)`) |
| `description` | `TEXT` | `NULL` | Scope of topic |
| `start_page` | `INT` | `NULL`, `CHECK >= 1` | First page reference |
| `end_page` | `INT` | `NULL`, `CHECK >= 1` | Last page reference |
| `importance_weight` | `NUMERIC(4,2)` | `NOT NULL DEFAULT 1.00`, `CHECK > 0` | Syllabus priority weighting |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Auto-updated via trigger |

#### `public.document_chunks`
| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Chunk ID cited by RAG outputs |
| `user_id` | `UUID` | `NOT NULL`, `FK -> profiles(id) ON DELETE CASCADE` | Owner |
| `subject_id` | `UUID` | `NOT NULL`, `FK -> subjects(id) ON DELETE CASCADE` | Parent subject |
| `document_id` | `UUID` | `NOT NULL`, `FK -> documents(id) ON DELETE CASCADE` | Parent document |
| `chapter_id` | `UUID` | `NULL`, `FK -> chapters(id) ON DELETE SET NULL` | Chapter link |
| `topic_id` | `UUID` | `NULL`, `FK -> topics(id) ON DELETE SET NULL` | Topic link |
| `chunk_index` | `INT` | `NOT NULL`, `CHECK >= 0` | Sequential chunk order (`UNIQUE (document_id, chunk_index)`) |
| `page_number` | `INT` | `NOT NULL`, `CHECK >= 1` | Starting source page/slide |
| `page_end` | `INT` | `NULL`, `CHECK >= page_number` | Ending page if chunk spans page boundary |
| `content` | `TEXT` | `NOT NULL`, `CHECK char_length(content) > 0` | Cleaned chunk text |
| `token_count` | `INT` | `NOT NULL`, `CHECK >= 0` | `tiktoken` count |
| `metadata` | `JSONB` | `NOT NULL DEFAULT '{}'::jsonb` | Heading breadcrumbs, OCR flag |
| `embedding` | `vector(1536)` | `NOT NULL` | Normalized 1536-d vector (HNSW cosine indexed) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Creation timestamp |

---

### 2.3 Learning

#### `public.lessons`
| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Lesson ID |
| `user_id` | `UUID` | `NOT NULL`, `FK -> profiles(id) ON DELETE CASCADE` | Owner |
| `subject_id` | `UUID` | `NOT NULL`, `FK -> subjects(id) ON DELETE CASCADE` | Subject |
| `document_id` | `UUID` | `NOT NULL`, `FK -> documents(id) ON DELETE CASCADE` | Document |
| `topic_id` | `UUID` | `NOT NULL`, `FK -> topics(id) ON DELETE CASCADE` | Target topic |
| `title` | `TEXT` | `NOT NULL` | Lesson title |
| `difficulty_level` | `TEXT` | `NOT NULL`, `CHECK IN ('beginner','intermediate','advanced','exam_focused')` | Explanation depth |
| `content_markdown` | `TEXT` | `NOT NULL` | Rendered lesson narrative |
| `structured_sections` | `JSONB` | `NOT NULL DEFAULT '{}'::jsonb` | Intuition, principles, examples, pitfalls, takeaways |
| `source_chunk_ids` | `UUID[]` | `NOT NULL DEFAULT '{}'` | Grounding chunk UUIDs |
| `source_citations` | `JSONB` | `NOT NULL DEFAULT '[]'::jsonb` | Page numbers + verified excerpts |
| `ai_provider` | `TEXT` | `NOT NULL` | Provider used |
| `ai_model` | `TEXT` | `NOT NULL` | Model ID used |
| `prompt_version` | `TEXT` | `NOT NULL` | Reproducibility tag |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Auto-updated via trigger |

#### `public.learning_sessions`
| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Session ID |
| `user_id` | `UUID` | `NOT NULL`, `FK -> profiles(id) ON DELETE CASCADE` | Owner |
| `subject_id` | `UUID` | `NOT NULL`, `FK -> subjects(id) ON DELETE CASCADE` | Subject |
| `document_id` | `UUID` | `NULL`, `FK -> documents(id) ON DELETE SET NULL` | Preserves study time if file deleted |
| `topic_id` | `UUID` | `NULL`, `FK -> topics(id) ON DELETE SET NULL` | Topic studied |
| `lesson_id` | `UUID` | `NULL`, `FK -> lessons(id) ON DELETE SET NULL` | Lesson studied |
| `status` | `TEXT` | `NOT NULL DEFAULT 'active'`, `CHECK IN ('active','completed','abandoned')` | Session lifecycle |
| `started_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Start time |
| `ended_at` | `TIMESTAMPTZ` | `NULL` | End time |
| `duration_seconds` | `INT` | `NOT NULL DEFAULT 0`, `CHECK >= 0` | Active study time tracked |
| `notes` | `TEXT` | `NULL` | Learner notes |
| `comprehension_rating` | `INT` | `NULL`, `CHECK BETWEEN 1 AND 5` | Self-assessment |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Auto-updated via trigger |

---

### 2.4 Quizzes

#### `public.quiz_sets`
| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Quiz set ID |
| `user_id` | `UUID` | `NOT NULL`, `FK -> profiles(id) ON DELETE CASCADE` | Owner |
| `subject_id` | `UUID` | `NOT NULL`, `FK -> subjects(id) ON DELETE CASCADE` | Subject |
| `document_id` | `UUID` | `NULL`, `FK -> documents(id) ON DELETE SET NULL` | Optional document scope |
| `topic_id` | `UUID` | `NULL`, `FK -> topics(id) ON DELETE SET NULL` | Optional topic scope |
| `title` | `TEXT` | `NOT NULL` | Quiz title |
| `difficulty` | `TEXT` | `NOT NULL`, `CHECK IN ('easy','medium','hard','adaptive')` | Requested difficulty |
| `quiz_type` | `TEXT` | `NOT NULL`, `CHECK IN ('mcq','short_answer','mixed')` | Question mix |
| `question_count` | `INT` | `NOT NULL`, `CHECK BETWEEN 1 AND 50` | Number of questions |
| `source_chunk_ids` | `UUID[]` | `NOT NULL DEFAULT '{}'` | Grounding chunk IDs |
| `ai_provider` | `TEXT` | `NOT NULL` | Provider used |
| `ai_model` | `TEXT` | `NOT NULL` | Model ID used |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Creation timestamp |

#### `public.quiz_questions` *(Learner-Safe Question Bank)*
| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Question ID (`UNIQUE (user_id, id)`, `UNIQUE (user_id, quiz_set_id, id)`) |
| `quiz_set_id` | `UUID` | `NOT NULL`, `FK (user_id, quiz_set_id) -> quiz_sets(user_id, id) ON DELETE CASCADE` | Parent quiz set |
| `user_id` | `UUID` | `NOT NULL`, `FK -> profiles(id) ON DELETE CASCADE` | Owner |
| `topic_id` | `UUID` | `NULL`, `FK (user_id, topic_id) -> topics(user_id, id) ON DELETE SET NULL (topic_id)` | Linked topic for mastery |
| `question_index` | `INT` | `NOT NULL`, `CHECK >= 0` | Order (`UNIQUE (quiz_set_id, question_index)`) |
| `question_type` | `TEXT` | `NOT NULL`, `CHECK IN ('mcq','short_answer')` | Format |
| `difficulty` | `TEXT` | `NOT NULL`, `CHECK IN ('easy','medium','hard')` | Difficulty weight |
| `prompt` | `TEXT` | `NOT NULL` | Question stem |
| `options` | `JSONB` | `NULL` | `[{"id":"A","text":"..."}, ...]` for MCQs |
| `source_chunk_ids` | `UUID[]` | `NOT NULL DEFAULT '{}'` | Grounding chunk IDs |
| `source_page_numbers` | `INT[]` | `NOT NULL DEFAULT '{}'` | Cited source page numbers |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Creation timestamp |

#### `public.quiz_question_answers` *(Backend-Only Answer Key & Rubric)*
| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `question_id` | `UUID` | `PRIMARY KEY`, `FK (user_id, quiz_set_id, question_id) -> quiz_questions(user_id, quiz_set_id, id) ON DELETE CASCADE` | 1:1 with `quiz_questions` |
| `quiz_set_id` | `UUID` | `NOT NULL` | Parent quiz set |
| `user_id` | `UUID` | `NOT NULL`, `FK -> profiles(id) ON DELETE CASCADE` | Owner |
| `correct_answer` | `TEXT` | `NOT NULL` | Option ID or reference answer (never exposed pre-evaluation) |
| `grading_rubric` | `TEXT` | `NULL` | Short-answer evaluation rubric |
| `explanation` | `TEXT` | `NOT NULL` | Grounded post-submit explanation |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Creation timestamp |

#### `public.quiz_attempts`
| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Attempt ID |
| `quiz_set_id` | `UUID` | `NOT NULL`, `FK -> quiz_sets(id) ON DELETE CASCADE` | Parent quiz set |
| `user_id` | `UUID` | `NOT NULL`, `FK -> profiles(id) ON DELETE CASCADE` | Owner |
| `status` | `TEXT` | `NOT NULL DEFAULT 'in_progress'`, `CHECK IN ('in_progress','submitted','evaluated')` | Prevents duplicate evaluation |
| `total_questions` | `INT` | `NOT NULL`, `CHECK >= 1` | Question count snapshot |
| `correct_count` | `NUMERIC(6,2)` | `NOT NULL DEFAULT 0`, `CHECK >= 0` | Sum of `score_awarded` (supports partial 0.5 credit) |
| `score_percentage` | `NUMERIC(5,2)` | `NOT NULL DEFAULT 0`, `CHECK BETWEEN 0 AND 100` | Final score % |
| `started_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Attempt start |
| `submitted_at` | `TIMESTAMPTZ` | `NULL` | Submission timestamp |
| `duration_seconds` | `INT` | `NULL`, `CHECK >= 0` | Total time taken |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Auto-updated via trigger |

#### `public.quiz_responses`
| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Response ID |
| `attempt_id` | `UUID` | `NOT NULL`, `FK (user_id, quiz_set_id, attempt_id) -> quiz_attempts(user_id, quiz_set_id, id) ON DELETE CASCADE` | Parent attempt |
| `quiz_set_id` | `UUID` | `NOT NULL` | Ensures attempt and question belong to identical quiz set |
| `question_id` | `UUID` | `NOT NULL`, `FK (user_id, quiz_set_id, question_id) -> quiz_questions(user_id, quiz_set_id, id) ON DELETE CASCADE` | Question (`UNIQUE (attempt_id, question_id)`) |
| `user_id` | `UUID` | `NOT NULL`, `FK -> profiles(id) ON DELETE CASCADE` | Owner |
| `topic_id` | `UUID` | `NULL`, `FK (user_id, topic_id) -> topics(user_id, id) ON DELETE SET NULL (topic_id)` | Topic evaluated |
| `user_answer` | `TEXT` | `NOT NULL` | Student submission |
| `is_correct` | `BOOLEAN` | `NOT NULL` | Binary pass flag (`score_awarded >= 0.75`) |
| `score_awarded` | `NUMERIC(4,2)` | `NOT NULL`, `CHECK BETWEEN 0 AND 1` | `0.0`, `0.5`, or `1.0` |
| `ai_feedback` | `TEXT` | `NULL` | Short-answer feedback |
| `misconception_detected` | `TEXT` | `NULL` | Extracted misconception tag |
| `response_time_seconds` | `INT` | `NULL`, `CHECK >= 0` | Per-question timing |
| `evaluated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Evaluation timestamp |

---

### 2.5 AI Tutor

#### `public.tutor_sessions`
| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Tutor session ID |
| `user_id` | `UUID` | `NOT NULL`, `FK -> profiles(id) ON DELETE CASCADE` | Owner |
| `subject_id` | `UUID` | `NOT NULL`, `FK -> subjects(id) ON DELETE CASCADE` | Subject |
| `document_id` | `UUID` | `NULL`, `FK -> documents(id) ON DELETE SET NULL` | Optional document filter |
| `topic_id` | `UUID` | `NULL`, `FK -> topics(id) ON DELETE SET NULL` | Optional topic filter |
| `title` | `TEXT` | `NOT NULL` | Session title |
| `mode` | `TEXT` | `NOT NULL DEFAULT 'socratic'`, `CHECK IN ('socratic','concept_check','exam_prep')` | Pedagogical mode |
| `status` | `TEXT` | `NOT NULL DEFAULT 'active'`, `CHECK IN ('active','completed','archived')` | Session state |
| `understanding_level` | `TEXT` | `NOT NULL DEFAULT 'exploring'`, `CHECK IN ('exploring','developing','verified')` | State machine progression |
| `message_count` | `INT` | `NOT NULL DEFAULT 0`, `CHECK >= 0` | Total turns |
| `last_message_at` | `TIMESTAMPTZ` | `NULL` | Last turn timestamp |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Auto-updated via trigger |

#### `public.tutor_messages`
| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Message ID |
| `session_id` | `UUID` | `NOT NULL`, `FK -> tutor_sessions(id) ON DELETE CASCADE` | Parent session |
| `user_id` | `UUID` | `NOT NULL`, `FK -> profiles(id) ON DELETE CASCADE` | Owner |
| `sequence_number` | `INT` | `NOT NULL`, `CHECK >= 1` | Ordered turn (`UNIQUE (session_id, sequence_number)`) |
| `role` | `TEXT` | `NOT NULL`, `CHECK IN ('student','tutor','system')` | Speaker |
| `content` | `TEXT` | `NOT NULL` | Message body |
| `is_hint` | `BOOLEAN` | `NOT NULL DEFAULT false` | Progressive hint flag |
| `hint_level` | `INT` | `NOT NULL DEFAULT 0`, `CHECK BETWEEN 0 AND 3` | Escalation level |
| `detected_misconception` | `TEXT` | `NULL` | Misconception identified on student turn |
| `understanding_verified` | `BOOLEAN` | `NOT NULL DEFAULT false` | True when student proves comprehension |
| `source_citations` | `JSONB` | `NOT NULL DEFAULT '[]'::jsonb` | Verified `chunk_id` + `page_number` refs |
| `ai_provider` | `TEXT` | `NULL` | Provider used (null for student turns) |
| `ai_model` | `TEXT` | `NULL` | Model used |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Creation timestamp |

---

### 2.6 Learning Intelligence

#### `public.topic_mastery`
| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Mastery record ID |
| `user_id` | `UUID` | `NOT NULL`, `FK -> profiles(id) ON DELETE CASCADE` | Owner |
| `subject_id` | `UUID` | `NOT NULL`, `FK -> subjects(id) ON DELETE CASCADE` | Subject |
| `topic_id` | `UUID` | `NOT NULL`, `FK -> topics(id) ON DELETE CASCADE` | Topic (`UNIQUE (user_id, topic_id)`) |
| `mastery_score` | `NUMERIC(5,2)` | `NOT NULL DEFAULT 0`, `CHECK BETWEEN 0 AND 100` | Weighted mastery score |
| `accuracy_rate` | `NUMERIC(5,4)` | `NOT NULL DEFAULT 0`, `CHECK BETWEEN 0 AND 1` | Cumulative accuracy ratio |
| `attempts_count` | `INT` | `NOT NULL DEFAULT 0`, `CHECK >= 0` | Total assessed items |
| `correct_count` | `INT` | `NOT NULL DEFAULT 0`, `CHECK >= 0` | Total items scored correct |
| `incorrect_count` | `INT` | `NOT NULL DEFAULT 0`, `CHECK >= 0` | Total items scored incorrect |
| `streak_count` | `INT` | `NOT NULL DEFAULT 0`, `CHECK >= 0` | Consecutive correct items |
| `weakness_level` | `TEXT` | `NOT NULL DEFAULT 'moderate'`, `CHECK IN ('none','moderate','critical')` | Weakness severity |
| `misconception_tags` | `TEXT[]` | `NOT NULL DEFAULT '{}'` | Aggregated misconception tags |
| `last_assessed_at` | `TIMESTAMPTZ` | `NULL` | Last quiz/tutor assessment time |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Auto-updated via trigger |

#### `public.revision_tasks`
| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Task ID |
| `user_id` | `UUID` | `NOT NULL`, `FK -> profiles(id) ON DELETE CASCADE` | Owner |
| `subject_id` | `UUID` | `NOT NULL`, `FK -> subjects(id) ON DELETE CASCADE` | Subject |
| `topic_id` | `UUID` | `NOT NULL`, `FK -> topics(id) ON DELETE CASCADE` | Target topic |
| `source_quiz_attempt_id` | `UUID` | `NULL`, `FK -> quiz_attempts(id) ON DELETE SET NULL` | Originating attempt if auto-scheduled |
| `title` | `TEXT` | `NOT NULL` | Task label |
| `status` | `TEXT` | `NOT NULL DEFAULT 'pending'`, `CHECK IN ('pending','completed','skipped')` | Overdue derived dynamically vs `CURRENT_DATE` |
| `priority` | `INT` | `NOT NULL DEFAULT 2`, `CHECK BETWEEN 1 AND 3` | 1 = High (weak), 2 = Normal, 3 = Low |
| `scheduled_for` | `DATE` | `NOT NULL` | Scheduled calendar date |
| `completed_at` | `TIMESTAMPTZ` | `NULL` | Completion timestamp |
| `rescheduled_count` | `INT` | `NOT NULL DEFAULT 0`, `CHECK >= 0` | Number of manual shifts |
| `interval_days` | `INT` | `NOT NULL DEFAULT 1`, `CHECK >= 1` | Current SM-2 interval |
| `ease_factor` | `NUMERIC(4,2)` | `NOT NULL DEFAULT 2.50`, `CHECK >= 1.30` | SM-2 ease multiplier |
| `repetition_number` | `INT` | `NOT NULL DEFAULT 0`, `CHECK >= 0` | Successful repetition streak |
| `last_recall_quality` | `INT` | `NULL`, `CHECK BETWEEN 0 AND 5` | User recall rating on completion |
| `notes` | `TEXT` | `NULL` | Optional notes |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Auto-updated via trigger |

#### `public.ai_usage`
| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Usage audit ID |
| `user_id` | `UUID` | `NOT NULL`, `FK -> profiles(id) ON DELETE CASCADE` | Owner |
| `feature` | `TEXT` | `NOT NULL`, `CHECK IN ('document_intel','learning_studio','tutor','quiz_gen','quiz_eval','embedding')` | Originating module |
| `provider` | `TEXT` | `NOT NULL`, `CHECK IN ('gemini','openai')` | AI vendor |
| `model` | `TEXT` | `NOT NULL` | Model identifier |
| `operation` | `TEXT` | `NOT NULL`, `CHECK IN ('generate','structured','embed','stream')` | Call type |
| `input_tokens` | `INT` | `NOT NULL DEFAULT 0`, `CHECK >= 0` | Prompt/input tokens |
| `output_tokens` | `INT` | `NOT NULL DEFAULT 0`, `CHECK >= 0` | Completion tokens |
| `total_tokens` | `INT` | `GENERATED ALWAYS AS (input_tokens + output_tokens) STORED` | Computed sum |
| `estimated_cost_usd` | `NUMERIC(10,6)` | `NOT NULL DEFAULT 0`, `CHECK >= 0` | Backend-computed USD estimate |
| `latency_ms` | `INT` | `NULL`, `CHECK >= 0` | Upstream latency |
| `status` | `TEXT` | `NOT NULL`, `CHECK IN ('success','error','rate_limited')` | Call outcome |
| `reference_id` | `UUID` | `NULL` | Related document/lesson/session/attempt ID |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Event timestamp (daily quota window) |

#### `public.processing_jobs`
| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Job ID |
| `user_id` | `UUID` | `NOT NULL`, `FK -> profiles(id) ON DELETE CASCADE` | Owner |
| `document_id` | `UUID` | `NOT NULL`, `FK -> documents(id) ON DELETE CASCADE` | Target document |
| `job_type` | `TEXT` | `NOT NULL DEFAULT 'ingest_document'`, `CHECK IN ('ingest_document','reembed_document')` | Pipeline mode |
| `status` | `TEXT` | `NOT NULL DEFAULT 'pending'`, `CHECK IN ('pending','processing','completed','failed')` | Job state |
| `current_step` | `TEXT` | `NOT NULL DEFAULT 'queued'` | Human-readable pipeline stage |
| `progress_percent` | `INT` | `NOT NULL DEFAULT 0`, `CHECK BETWEEN 0 AND 100` | Progress bar percentage |
| `attempt_count` | `INT` | `NOT NULL DEFAULT 0`, `CHECK >= 0` | Retry attempt counter |
| `max_attempts` | `INT` | `NOT NULL DEFAULT 3`, `CHECK BETWEEN 1 AND 10` | Retry ceiling |
| `next_run_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Backoff eligibility timestamp |
| `locked_by` | `TEXT` | `NULL` | Worker instance ID holding lease |
| `locked_at` | `TIMESTAMPTZ` | `NULL` | Lease acquisition timestamp |
| `started_at` | `TIMESTAMPTZ` | `NULL` | First execution timestamp |
| `completed_at` | `TIMESTAMPTZ` | `NULL` | Terminal completion timestamp |
| `error_code` | `TEXT` | `NULL` | Machine-readable failure tag |
| `error_message` | `TEXT` | `NULL` | User-friendly failure guidance |
| `metadata` | `JSONB` | `NOT NULL DEFAULT '{}'::jsonb` | Step timings, page/chunk stats |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Enqueue timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Auto-updated via trigger |

---

### Additional tables in migration 0002

Migration `0002_document_intelligence.sql` adds five tables to the initial 20-table schema:

| Table | Purpose and ownership controls |
| :--- | :--- |
| `document_insights` | Structured, scoped document analysis payloads; unique per user, document, insight type, and scope; composite ownership FK to the document. |
| `flashcards` | Manual or AI-generated cards with optional source page/chunk; owner-scoped and deleted with the source document. |
| `study_guides` | Editable Markdown guides, structured sections, and source citations; one per user/document. |
| `document_comparisons` | Persisted comparisons between two distinct documents owned by the same user. |
| `worker_heartbeats` | Worker liveness and current job metadata; RLS is enabled and no client policies are granted. |

The complete schema therefore contains 25 tables across migrations 0001 and 0002. Migration
`0003_private_storage_policies.sql` provisions the private Storage bucket and owner-folder policy.

## 3. Indexes & Vector Search

| Index Name | Table & Definition | Purpose |
| :--- | :--- | :--- |
| `uq_subjects_user_name_lower` | `subjects (user_id, lower(trim(name)))` | Prevent duplicate subject names case-insensitively |
| `idx_subjects_user_id` | `subjects (user_id)` | Fast subject listing |
| `uq_documents_user_subject_checksum` | `documents (user_id, subject_id, checksum_sha256) WHERE processing_status != 'failed'` | Prevent duplicate non-failed file uploads per subject |
| `idx_documents_user_subject` | `documents (user_id, subject_id, created_at DESC)` | Library filtered document queries |
| `idx_documents_status` | `documents (processing_status)` | Status filter & monitoring |
| `idx_chapters_document` | `chapters (document_id, chapter_index)` | Ordered TOC lookup |
| `idx_topics_subject`, `idx_topics_document` | `topics (user_id, subject_id)`, `(document_id)` | Learning Studio & Quiz filters |
| `idx_chunks_user_doc_page` | `document_chunks (user_id, document_id, page_number)` | Fast page-ordered inspection |
| `idx_chunks_topic` | `document_chunks (topic_id)` | Topic-filtered retrieval |
| `idx_chunks_embedding_hnsw` | `document_chunks USING hnsw (embedding vector_cosine_ops)` | Fast approximate cosine similarity search |
| `idx_lessons_user_topic` | `lessons (user_id, topic_id, created_at DESC)` | Recent lessons per topic |
| `idx_learning_sessions_user_started` | `learning_sessions (user_id, started_at DESC)` | Study duration trends |
| `idx_quiz_sets_user_subject`, `idx_quiz_questions_set`, `idx_quiz_answers_set` | `quiz_sets (user_id, subject_id, created_at DESC)`, `quiz_questions (quiz_set_id, question_index)`, `quiz_question_answers (quiz_set_id)` | Quiz listing, runner & backend answer evaluation |
| `idx_quiz_attempts_user_created` | `quiz_attempts (user_id, created_at DESC)` | Accuracy timeline queries |
| `idx_quiz_responses_attempt`, `idx_quiz_responses_user_topic` | `quiz_responses (attempt_id)`, `(user_id, topic_id)` | Attempt review & mastery recomputation |
| `idx_tutor_sessions_user_updated`, `idx_tutor_messages_session_seq` | `tutor_sessions (user_id, updated_at DESC)`, `tutor_messages (session_id, sequence_number)` | Chat history sorting |
| `idx_topic_mastery_user_weakness` | `topic_mastery (user_id, weakness_level, mastery_score)` | Dashboard & Weakness spotlights |
| `idx_revision_tasks_user_schedule` | `revision_tasks (user_id, status, scheduled_for)` | Due/overdue planner queries |
| `idx_ai_usage_user_created` | `ai_usage (user_id, created_at DESC)` | Daily quota enforcement |
| `idx_processing_jobs_claimable` | `processing_jobs (status, next_run_at, created_at) WHERE status IN ('pending','processing')` | Partial index keeping worker polling O(pending) |
| `idx_processing_jobs_document` | `processing_jobs (document_id, created_at DESC)` | Latest job status lookup |

**Vector Search Function (`public.match_document_chunks`):**
Filters strictly by `dc.user_id = filter_user_id` plus optional `subject_id`, `document_id`, `topic_id`, and `similarity_threshold` (default `0.35`), returning top `1..25` chunks ordered by `dc.embedding <=> query_embedding`.

---

## 4. Supabase Row Level Security (RLS) & Isolation Design

`ENABLE ROW LEVEL SECURITY` is enabled on all **25 tables** created across migrations 0001 and 0002. The backend-only answer and worker tables have no client read policies.

| Table(s) | `authenticated` Policy | Protection Guarantee |
| :--- | :--- | :--- |
| `profiles` | `SELECT` & `UPDATE` where `auth.uid() = id`; `INSERT` only via `SECURITY DEFINER` trigger `handle_new_user()` | Prevents user impersonation or profile creation spoofing |
| `learning_preferences`, `subjects`, `documents`, `lessons`, `learning_sessions`, `quiz_sets`, `tutor_sessions`, `tutor_messages`, `revision_tasks` | `ALL` (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) where `auth.uid() = user_id` (`USING` + `WITH CHECK`) | User A can never read, modify, or reassign rows to User B |
| `document_insights`, `flashcards`, `study_guides`, `document_comparisons` | `ALL` where `auth.uid() = user_id` (`USING` + `WITH CHECK`) | Owner-scoped generated content, additionally constrained to the user's source documents |
| `chapters`, `topics`, `document_chunks`, `quiz_questions`, `quiz_attempts`, `quiz_responses`, `topic_mastery`, `ai_usage`, `processing_jobs` | `SELECT` only (`auth.uid() = user_id`) | Prevents clients from altering chunks, forging quiz grades/attempts, inflating mastery, clearing AI usage, or hijacking worker jobs |
| **`quiz_question_answers`** | **ZERO policies for `anon` or `authenticated`** (deny-by-default) | **Database-enforced answer-key isolation:** learners cannot fetch `correct_answer`, `grading_rubric`, or `explanation` via PostgREST before evaluation |
| `worker_heartbeats` | **ZERO client policies** (service role only) | Worker liveness data is not exposed to learners |

### FastAPI Database Session Strategy (Dual-Role Defense-in-Depth)
- **User-Scoped Session (`get_user_db`):** Ordinary user requests execute inside a transaction setting `SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', :uid, true); SELECT set_config('request.jwt.claim.role', 'authenticated', true);`. Because `SET LOCAL` is transaction-scoped, it works safely with PgBouncer transaction pooling and enforces PostgreSQL RLS **in addition to** repository `WHERE user_id = :uid` checks.
- **Privileged Backend Session (`get_privileged_db`):** Narrowly scoped exclusively to background workers (`document_worker`) and verified backend writes to protected system tables (`quiz_question_answers`, `quiz_questions`, `quiz_attempts`, `quiz_responses`, `topic_mastery`, `ai_usage`, `processing_jobs`) after the request's JWT and resource ownership are validated.

---

## 5. Document Storage, Upload Reliability & Processing-Job Design

### Private Storage Design
- **Bucket:** `study-materials` (`public = false`, `file_size_limit = 26214400` [25 MiB], allowed MIME types for PDF/PPTX/DOCX), provisioned by migration 0003 and the development seed template.
- **Object Key Convention:** `<user_id>/<subject_id>/<document_id>/<sanitized_filename>`.
- **Storage RLS Policy:** Migration 0003 restricts `storage.objects` to `bucket_id = 'study-materials' AND (storage.foldername(name))[1] = auth.uid()::text`. The policy has not been applied or tested against a Supabase project in this worktree.
- **Viewer Access:** PDF.js uses `GET /api/v1/documents/{id}/file`; the API validates ownership and streams private bytes with `Cache-Control: private, no-store`. `GET /download-url` is an optional 15-minute signed-URL endpoint and is not used by the current reader.

### Upload Reliability: Compensating Cleanup, Duplicates & Retries
1. **Duplicate Detection:** Compute SHA-256 while streaming upload. Partial unique index `uq_documents_user_subject_checksum` prevents active duplicate uploads inside the same subject (`409 DUPLICATE_DOCUMENT`), while permitting re-upload if a previous upload `failed`.
2. **Compensating Storage Cleanup:** Upload binary to Storage first; then commit `documents` + `processing_jobs` in PostgreSQL. If the database transaction fails, the backend immediately deletes `storage_path` from Supabase Storage inside the rollback/exception handler (emitting a structured `ORPHAN_STORAGE_CLEANUP_FAILED` alert if cleanup itself fails).
3. **Atomic Enqueue & Worker Claim (`SKIP LOCKED`):** Background worker claims jobs using:
   ```sql
   SELECT id FROM public.processing_jobs
   WHERE (status = 'pending' AND next_run_at <= now())
      OR (status = 'processing' AND locked_at < now() - interval '300 seconds')
   ORDER BY created_at ASC
   FOR UPDATE SKIP LOCKED
   LIMIT 1;
   ```
   updating `status='processing'`, `locked_by`, `locked_at`, and `attempt_count = attempt_count + 1`.
4. **Progress & Retries:** Transient exceptions reschedule `next_run_at = now() + (30s * 2^attempt_count)` up to `max_attempts = 3`; manual retry on `failed` documents is exposed via `POST /api/v1/documents/{id}/process`.

### Quiz Submission Concurrency & Idempotency
- `POST /api/v1/quizzes/attempts/{attempt_id}/submit` acquires `SELECT ... FROM quiz_attempts WHERE id = :id AND user_id = :uid FOR UPDATE`, verifies `status = 'in_progress'`, transitions immediately to `status = 'submitted'`, and commits **before** executing AI short-answer evaluation. Concurrent/duplicate submissions see `status != 'in_progress'` and return `409 QUIZ_ATTEMPT_ALREADY_SUBMITTED`, preventing double-evaluation and `topic_mastery` corruption.
