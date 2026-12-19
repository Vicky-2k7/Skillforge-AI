-- =============================================================================
-- SkillForge AI — Initial Database Schema Migration (PostgreSQL 15+ & pgvector)
-- Covers:
--   - 20 tables across User Management, Study Material, Learning, Quizzes
--     (including backend-only quiz_question_answers), AI Tutor, & Intelligence
--   - Composite Foreign Keys enforcing strict cross-user & parent-scope integrity
--   - PG 15+ column-level ON DELETE SET NULL (col) preserving historical metrics
--   - Partial unique index preventing duplicate non-failed uploads
--   - Vector search RPC, Triggers, Indexes & Least-Privilege RLS
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

-- -----------------------------------------------------------------------------
-- Utility Trigger: Automatic updated_at maintenance
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

-- =============================================================================
-- 1. USER MANAGEMENT
-- =============================================================================

CREATE TABLE public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    full_name TEXT,
    avatar_url TEXT,
    learner_category TEXT NOT NULL DEFAULT 'college'
        CHECK (learner_category IN ('school', 'college', 'competitive_exam', 'independent', 'professional')),
    timezone TEXT NOT NULL DEFAULT 'UTC',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.learning_preferences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
    default_explanation_depth TEXT NOT NULL DEFAULT 'intermediate'
        CHECK (default_explanation_depth IN ('beginner', 'intermediate', 'advanced', 'exam_focused')),
    preferred_quiz_difficulty TEXT NOT NULL DEFAULT 'adaptive'
        CHECK (preferred_quiz_difficulty IN ('easy', 'medium', 'hard', 'adaptive')),
    daily_study_goal_minutes INT NOT NULL DEFAULT 45
        CHECK (daily_study_goal_minutes BETWEEN 5 AND 720),
    tutor_hint_strictness TEXT NOT NULL DEFAULT 'socratic'
        CHECK (tutor_hint_strictness IN ('socratic', 'guided', 'concise')),
    preferred_ai_provider TEXT
        CHECK (preferred_ai_provider IS NULL OR preferred_ai_provider IN ('gemini', 'openai')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Automatically provision profile + default preferences upon Supabase Auth signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.profiles (id, email, full_name)
    VALUES (
        NEW.id,
        COALESCE(NEW.email, ''),
        NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')), '')
    )
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.learning_preferences (user_id)
    VALUES (NEW.id)
    ON CONFLICT (user_id) DO NOTHING;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- =============================================================================
-- 2. STUDY MATERIAL
-- =============================================================================

CREATE TABLE public.subjects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
    description TEXT,
    color_hex TEXT NOT NULL DEFAULT '#7C3AED' CHECK (color_hex ~ '^#[0-9A-Fa-f]{6}$'),
    target_exam_date DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, id)
);

CREATE UNIQUE INDEX uq_subjects_user_name_lower
    ON public.subjects (user_id, lower(trim(name)));

CREATE TABLE public.documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL,
    title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 255),
    original_filename TEXT NOT NULL,
    file_type TEXT NOT NULL CHECK (file_type IN ('pdf', 'pptx', 'docx')),
    mime_type TEXT NOT NULL,
    file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0),
    checksum_sha256 TEXT NOT NULL,
    storage_path TEXT NOT NULL UNIQUE,
    page_count INT CHECK (page_count IS NULL OR page_count >= 0),
    processing_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (processing_status IN ('pending', 'processing', 'completed', 'failed')),
    ocr_used BOOLEAN NOT NULL DEFAULT false,
    summary_markdown TEXT,
    embedding_provider TEXT,
    embedding_model TEXT,
    error_message TEXT,
    processed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, id),
    UNIQUE (user_id, subject_id, id),
    FOREIGN KEY (user_id, subject_id) REFERENCES public.subjects(user_id, id) ON DELETE CASCADE
);

-- Prevent duplicate active uploads of identical bytes inside the same subject
CREATE UNIQUE INDEX uq_documents_user_subject_checksum
    ON public.documents (user_id, subject_id, checksum_sha256)
    WHERE processing_status != 'failed';

CREATE TABLE public.chapters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    document_id UUID NOT NULL,
    chapter_index INT NOT NULL CHECK (chapter_index >= 0),
    title TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
    start_page INT CHECK (start_page IS NULL OR start_page >= 1),
    end_page INT CHECK (end_page IS NULL OR end_page >= 1),
    summary TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (document_id, chapter_index),
    UNIQUE (user_id, id),
    UNIQUE (user_id, document_id, id),
    FOREIGN KEY (user_id, document_id) REFERENCES public.documents(user_id, id) ON DELETE CASCADE
);

CREATE TABLE public.topics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL,
    document_id UUID NOT NULL,
    chapter_id UUID,
    name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
    slug TEXT NOT NULL CHECK (char_length(trim(slug)) > 0),
    description TEXT,
    start_page INT CHECK (start_page IS NULL OR start_page >= 1),
    end_page INT CHECK (end_page IS NULL OR end_page >= 1),
    importance_weight NUMERIC(4,2) NOT NULL DEFAULT 1.00 CHECK (importance_weight > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (document_id, slug),
    UNIQUE (user_id, id),
    UNIQUE (user_id, subject_id, id),
    UNIQUE (user_id, document_id, id),
    FOREIGN KEY (user_id, subject_id, document_id)
        REFERENCES public.documents(user_id, subject_id, id) ON DELETE CASCADE,
    FOREIGN KEY (user_id, document_id, chapter_id)
        REFERENCES public.chapters(user_id, document_id, id) ON DELETE SET NULL (chapter_id)
);

CREATE TABLE public.document_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL,
    document_id UUID NOT NULL,
    chapter_id UUID,
    topic_id UUID,
    chunk_index INT NOT NULL CHECK (chunk_index >= 0),
    page_number INT NOT NULL CHECK (page_number >= 1),
    page_end INT CHECK (page_end IS NULL OR page_end >= page_number),
    content TEXT NOT NULL CHECK (char_length(content) > 0),
    token_count INT NOT NULL CHECK (token_count >= 0),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    embedding vector(1536) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (document_id, chunk_index),
    UNIQUE (user_id, document_id, id),
    FOREIGN KEY (user_id, subject_id, document_id)
        REFERENCES public.documents(user_id, subject_id, id) ON DELETE CASCADE,
    FOREIGN KEY (user_id, document_id, chapter_id)
        REFERENCES public.chapters(user_id, document_id, id) ON DELETE SET NULL (chapter_id),
    FOREIGN KEY (user_id, document_id, topic_id)
        REFERENCES public.topics(user_id, document_id, id) ON DELETE SET NULL (topic_id)
);

-- =============================================================================
-- 3. LEARNING
-- =============================================================================

CREATE TABLE public.lessons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL,
    document_id UUID NOT NULL,
    topic_id UUID NOT NULL,
    title TEXT NOT NULL,
    difficulty_level TEXT NOT NULL
        CHECK (difficulty_level IN ('beginner', 'intermediate', 'advanced', 'exam_focused')),
    content_markdown TEXT NOT NULL,
    structured_sections JSONB NOT NULL DEFAULT '{}'::jsonb,
    source_chunk_ids UUID[] NOT NULL DEFAULT '{}',
    source_citations JSONB NOT NULL DEFAULT '[]'::jsonb,
    ai_provider TEXT NOT NULL,
    ai_model TEXT NOT NULL,
    prompt_version TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, id),
    UNIQUE (user_id, subject_id, id),
    FOREIGN KEY (user_id, subject_id, document_id)
        REFERENCES public.documents(user_id, subject_id, id) ON DELETE CASCADE,
    FOREIGN KEY (user_id, document_id, topic_id)
        REFERENCES public.topics(user_id, document_id, id) ON DELETE CASCADE
);

CREATE TABLE public.learning_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL,
    document_id UUID,
    topic_id UUID,
    lesson_id UUID,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'abandoned')),
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at TIMESTAMPTZ,
    duration_seconds INT NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
    notes TEXT,
    comprehension_rating INT CHECK (comprehension_rating IS NULL OR comprehension_rating BETWEEN 1 AND 5),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (user_id, subject_id)
        REFERENCES public.subjects(user_id, id) ON DELETE CASCADE,
    FOREIGN KEY (user_id, subject_id, document_id)
        REFERENCES public.documents(user_id, subject_id, id) ON DELETE SET NULL (document_id),
    FOREIGN KEY (user_id, subject_id, topic_id)
        REFERENCES public.topics(user_id, subject_id, id) ON DELETE SET NULL (topic_id),
    FOREIGN KEY (user_id, subject_id, lesson_id)
        REFERENCES public.lessons(user_id, subject_id, id) ON DELETE SET NULL (lesson_id)
);

-- =============================================================================
-- 4. QUIZZES (Learner questions separated from Backend-only answer keys)
-- =============================================================================

CREATE TABLE public.quiz_sets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL,
    document_id UUID,
    topic_id UUID,
    title TEXT NOT NULL,
    difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard', 'adaptive')),
    quiz_type TEXT NOT NULL CHECK (quiz_type IN ('mcq', 'short_answer', 'mixed')),
    question_count INT NOT NULL CHECK (question_count BETWEEN 1 AND 50),
    source_chunk_ids UUID[] NOT NULL DEFAULT '{}',
    ai_provider TEXT NOT NULL,
    ai_model TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, id),
    UNIQUE (user_id, subject_id, id),
    FOREIGN KEY (user_id, subject_id)
        REFERENCES public.subjects(user_id, id) ON DELETE CASCADE,
    FOREIGN KEY (user_id, subject_id, document_id)
        REFERENCES public.documents(user_id, subject_id, id) ON DELETE SET NULL (document_id),
    FOREIGN KEY (user_id, subject_id, topic_id)
        REFERENCES public.topics(user_id, subject_id, id) ON DELETE SET NULL (topic_id)
);

-- Learner-safe question table (correct_answer & explanation intentionally excluded)
CREATE TABLE public.quiz_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quiz_set_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    topic_id UUID,
    question_index INT NOT NULL CHECK (question_index >= 0),
    question_type TEXT NOT NULL CHECK (question_type IN ('mcq', 'short_answer')),
    difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
    prompt TEXT NOT NULL,
    options JSONB,
    source_chunk_ids UUID[] NOT NULL DEFAULT '{}',
    source_page_numbers INT[] NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (quiz_set_id, question_index),
    UNIQUE (user_id, id),
    UNIQUE (user_id, quiz_set_id, id),
    FOREIGN KEY (user_id, quiz_set_id)
        REFERENCES public.quiz_sets(user_id, id) ON DELETE CASCADE,
    FOREIGN KEY (user_id, topic_id)
        REFERENCES public.topics(user_id, id) ON DELETE SET NULL (topic_id)
);

-- Backend-only answer key & rubric table (zero client RLS policies)
CREATE TABLE public.quiz_question_answers (
    question_id UUID PRIMARY KEY,
    quiz_set_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    correct_answer TEXT NOT NULL,
    grading_rubric TEXT,
    explanation TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (user_id, quiz_set_id, question_id)
        REFERENCES public.quiz_questions(user_id, quiz_set_id, id) ON DELETE CASCADE
);

CREATE TABLE public.quiz_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quiz_set_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'in_progress'
        CHECK (status IN ('in_progress', 'submitted', 'evaluated')),
    total_questions INT NOT NULL CHECK (total_questions >= 1),
    correct_count NUMERIC(6,2) NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
    score_percentage NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (score_percentage BETWEEN 0 AND 100),
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    submitted_at TIMESTAMPTZ,
    duration_seconds INT CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, id),
    UNIQUE (user_id, quiz_set_id, id),
    FOREIGN KEY (user_id, quiz_set_id)
        REFERENCES public.quiz_sets(user_id, id) ON DELETE CASCADE
);

CREATE TABLE public.quiz_responses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id UUID NOT NULL,
    quiz_set_id UUID NOT NULL,
    question_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    topic_id UUID,
    user_answer TEXT NOT NULL,
    is_correct BOOLEAN NOT NULL,
    score_awarded NUMERIC(4,2) NOT NULL CHECK (score_awarded BETWEEN 0 AND 1),
    ai_feedback TEXT,
    misconception_detected TEXT,
    response_time_seconds INT CHECK (response_time_seconds IS NULL OR response_time_seconds >= 0),
    evaluated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (attempt_id, question_id),
    FOREIGN KEY (user_id, quiz_set_id, attempt_id)
        REFERENCES public.quiz_attempts(user_id, quiz_set_id, id) ON DELETE CASCADE,
    FOREIGN KEY (user_id, quiz_set_id, question_id)
        REFERENCES public.quiz_questions(user_id, quiz_set_id, id) ON DELETE CASCADE,
    FOREIGN KEY (user_id, topic_id)
        REFERENCES public.topics(user_id, id) ON DELETE SET NULL (topic_id)
);

-- =============================================================================
-- 5. AI TUTOR
-- =============================================================================

CREATE TABLE public.tutor_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL,
    document_id UUID,
    topic_id UUID,
    title TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'socratic'
        CHECK (mode IN ('socratic', 'concept_check', 'exam_prep')),
    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'completed', 'archived')),
    understanding_level TEXT NOT NULL DEFAULT 'exploring'
        CHECK (understanding_level IN ('exploring', 'developing', 'verified')),
    message_count INT NOT NULL DEFAULT 0 CHECK (message_count >= 0),
    last_message_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, id),
    FOREIGN KEY (user_id, subject_id)
        REFERENCES public.subjects(user_id, id) ON DELETE CASCADE,
    FOREIGN KEY (user_id, subject_id, document_id)
        REFERENCES public.documents(user_id, subject_id, id) ON DELETE SET NULL (document_id),
    FOREIGN KEY (user_id, subject_id, topic_id)
        REFERENCES public.topics(user_id, subject_id, id) ON DELETE SET NULL (topic_id)
);

CREATE TABLE public.tutor_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    sequence_number INT NOT NULL CHECK (sequence_number >= 1),
    role TEXT NOT NULL CHECK (role IN ('student', 'tutor', 'system')),
    content TEXT NOT NULL,
    is_hint BOOLEAN NOT NULL DEFAULT false,
    hint_level INT NOT NULL DEFAULT 0 CHECK (hint_level BETWEEN 0 AND 3),
    detected_misconception TEXT,
    understanding_verified BOOLEAN NOT NULL DEFAULT false,
    source_citations JSONB NOT NULL DEFAULT '[]'::jsonb,
    ai_provider TEXT,
    ai_model TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (session_id, sequence_number),
    FOREIGN KEY (user_id, session_id)
        REFERENCES public.tutor_sessions(user_id, id) ON DELETE CASCADE
);

-- =============================================================================
-- 6. LEARNING INTELLIGENCE
-- =============================================================================

CREATE TABLE public.topic_mastery (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL,
    topic_id UUID NOT NULL,
    mastery_score NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (mastery_score BETWEEN 0 AND 100),
    accuracy_rate NUMERIC(5,4) NOT NULL DEFAULT 0 CHECK (accuracy_rate BETWEEN 0 AND 1),
    attempts_count INT NOT NULL DEFAULT 0 CHECK (attempts_count >= 0),
    correct_count INT NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
    incorrect_count INT NOT NULL DEFAULT 0 CHECK (incorrect_count >= 0),
    streak_count INT NOT NULL DEFAULT 0 CHECK (streak_count >= 0),
    weakness_level TEXT NOT NULL DEFAULT 'moderate'
        CHECK (weakness_level IN ('none', 'moderate', 'critical')),
    misconception_tags TEXT[] NOT NULL DEFAULT '{}',
    last_assessed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, topic_id),
    FOREIGN KEY (user_id, subject_id, topic_id)
        REFERENCES public.topics(user_id, subject_id, id) ON DELETE CASCADE
);

CREATE TABLE public.revision_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL,
    topic_id UUID NOT NULL,
    source_quiz_attempt_id UUID,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'completed', 'skipped')),
    priority INT NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 3),
    scheduled_for DATE NOT NULL,
    completed_at TIMESTAMPTZ,
    rescheduled_count INT NOT NULL DEFAULT 0 CHECK (rescheduled_count >= 0),
    interval_days INT NOT NULL DEFAULT 1 CHECK (interval_days >= 1),
    ease_factor NUMERIC(4,2) NOT NULL DEFAULT 2.50 CHECK (ease_factor >= 1.30),
    repetition_number INT NOT NULL DEFAULT 0 CHECK (repetition_number >= 0),
    last_recall_quality INT CHECK (last_recall_quality IS NULL OR last_recall_quality BETWEEN 0 AND 5),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (user_id, subject_id, topic_id)
        REFERENCES public.topics(user_id, subject_id, id) ON DELETE CASCADE,
    FOREIGN KEY (user_id, source_quiz_attempt_id)
        REFERENCES public.quiz_attempts(user_id, id) ON DELETE SET NULL (source_quiz_attempt_id)
);

CREATE TABLE public.ai_usage (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    feature TEXT NOT NULL
        CHECK (feature IN ('document_intel', 'learning_studio', 'tutor', 'quiz_gen', 'quiz_eval', 'embedding')),
    provider TEXT NOT NULL CHECK (provider IN ('gemini', 'openai')),
    model TEXT NOT NULL,
    operation TEXT NOT NULL CHECK (operation IN ('generate', 'structured', 'embed', 'stream')),
    input_tokens INT NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
    output_tokens INT NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
    total_tokens INT GENERATED ALWAYS AS (input_tokens + output_tokens) STORED,
    estimated_cost_usd NUMERIC(10,6) NOT NULL DEFAULT 0 CHECK (estimated_cost_usd >= 0),
    latency_ms INT CHECK (latency_ms IS NULL OR latency_ms >= 0),
    status TEXT NOT NULL CHECK (status IN ('success', 'error', 'rate_limited')),
    reference_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.processing_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    document_id UUID NOT NULL,
    job_type TEXT NOT NULL DEFAULT 'ingest_document'
        CHECK (job_type IN ('ingest_document', 'reembed_document')),
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
    current_step TEXT NOT NULL DEFAULT 'queued',
    progress_percent INT NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
    attempt_count INT NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
    max_attempts INT NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 10),
    next_run_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    locked_by TEXT,
    locked_at TIMESTAMPTZ,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    error_code TEXT,
    error_message TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (user_id, document_id)
        REFERENCES public.documents(user_id, id) ON DELETE CASCADE
);

-- =============================================================================
-- 7. INDEXES & VECTOR SEARCH
-- =============================================================================

CREATE INDEX idx_subjects_user_id ON public.subjects (user_id);
CREATE INDEX idx_documents_user_subject ON public.documents (user_id, subject_id, created_at DESC);
CREATE INDEX idx_documents_status ON public.documents (processing_status);
CREATE INDEX idx_chapters_document ON public.chapters (document_id, chapter_index);
CREATE INDEX idx_topics_subject ON public.topics (user_id, subject_id);
CREATE INDEX idx_topics_document ON public.topics (document_id);

CREATE INDEX idx_chunks_user_doc_page ON public.document_chunks (user_id, document_id, page_number);
CREATE INDEX idx_chunks_topic ON public.document_chunks (topic_id);
CREATE INDEX idx_chunks_embedding_hnsw
    ON public.document_chunks USING hnsw (embedding vector_cosine_ops);

CREATE INDEX idx_lessons_user_topic ON public.lessons (user_id, topic_id, created_at DESC);
CREATE INDEX idx_learning_sessions_user_started ON public.learning_sessions (user_id, started_at DESC);
CREATE INDEX idx_quiz_sets_user_subject ON public.quiz_sets (user_id, subject_id, created_at DESC);
CREATE INDEX idx_quiz_questions_set ON public.quiz_questions (quiz_set_id, question_index);
CREATE INDEX idx_quiz_answers_set ON public.quiz_question_answers (quiz_set_id);
CREATE INDEX idx_quiz_attempts_user_created ON public.quiz_attempts (user_id, created_at DESC);
CREATE INDEX idx_quiz_responses_attempt ON public.quiz_responses (attempt_id);
CREATE INDEX idx_quiz_responses_user_topic ON public.quiz_responses (user_id, topic_id);
CREATE INDEX idx_tutor_sessions_user_updated ON public.tutor_sessions (user_id, updated_at DESC);
CREATE INDEX idx_tutor_messages_session_seq ON public.tutor_messages (session_id, sequence_number);

CREATE INDEX idx_topic_mastery_user_weakness ON public.topic_mastery (user_id, weakness_level, mastery_score);
CREATE INDEX idx_revision_tasks_user_schedule ON public.revision_tasks (user_id, status, scheduled_for);
CREATE INDEX idx_ai_usage_user_created ON public.ai_usage (user_id, created_at DESC);
CREATE INDEX idx_processing_jobs_claimable
    ON public.processing_jobs (status, next_run_at, created_at)
    WHERE status IN ('pending', 'processing');
CREATE INDEX idx_processing_jobs_document ON public.processing_jobs (document_id, created_at DESC);

-- Vector similarity retrieval function scoped strictly to filter_user_id
CREATE OR REPLACE FUNCTION public.match_document_chunks(
    query_embedding vector(1536),
    match_count INT,
    filter_user_id UUID,
    filter_subject_id UUID DEFAULT NULL,
    filter_document_id UUID DEFAULT NULL,
    filter_topic_id UUID DEFAULT NULL,
    similarity_threshold FLOAT DEFAULT 0.35
)
RETURNS TABLE (
    chunk_id UUID,
    document_id UUID,
    subject_id UUID,
    chapter_id UUID,
    topic_id UUID,
    page_number INT,
    page_end INT,
    content TEXT,
    metadata JSONB,
    similarity FLOAT
)
LANGUAGE sql
STABLE
AS $$
    SELECT
        dc.id AS chunk_id,
        dc.document_id,
        dc.subject_id,
        dc.chapter_id,
        dc.topic_id,
        dc.page_number,
        dc.page_end,
        dc.content,
        dc.metadata,
        1 - (dc.embedding <=> query_embedding) AS similarity
    FROM public.document_chunks dc
    WHERE dc.user_id = filter_user_id
      AND (filter_subject_id IS NULL OR dc.subject_id = filter_subject_id)
      AND (filter_document_id IS NULL OR dc.document_id = filter_document_id)
      AND (filter_topic_id IS NULL OR dc.topic_id = filter_topic_id)
      AND (1 - (dc.embedding <=> query_embedding)) >= similarity_threshold
    ORDER BY dc.embedding <=> query_embedding ASC
    LIMIT GREATEST(1, LEAST(match_count, 25));
$$;

-- =============================================================================
-- 8. UPDATED_AT TRIGGERS
-- =============================================================================

CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_learning_prefs_updated_at BEFORE UPDATE ON public.learning_preferences FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_subjects_updated_at BEFORE UPDATE ON public.subjects FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_documents_updated_at BEFORE UPDATE ON public.documents FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_topics_updated_at BEFORE UPDATE ON public.topics FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_lessons_updated_at BEFORE UPDATE ON public.lessons FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_learning_sessions_updated_at BEFORE UPDATE ON public.learning_sessions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_quiz_attempts_updated_at BEFORE UPDATE ON public.quiz_attempts FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_tutor_sessions_updated_at BEFORE UPDATE ON public.tutor_sessions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_topic_mastery_updated_at BEFORE UPDATE ON public.topic_mastery FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_revision_tasks_updated_at BEFORE UPDATE ON public.revision_tasks FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_processing_jobs_updated_at BEFORE UPDATE ON public.processing_jobs FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- =============================================================================
-- 9. ROW LEVEL SECURITY (RLS) POLICIES
-- =============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_question_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutor_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutor_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topic_mastery ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.revision_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.processing_jobs ENABLE ROW LEVEL SECURITY;

-- Profiles (owner keyed by id)
CREATE POLICY "Users select own profile" ON public.profiles FOR SELECT TO authenticated USING (auth.uid() = id);
CREATE POLICY "Users update own profile" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- Full CRUD owner policies on user-managed tables
CREATE POLICY "Users manage own preferences" ON public.learning_preferences FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users manage own subjects" ON public.subjects FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users manage own documents" ON public.documents FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users manage own lessons" ON public.lessons FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users manage own learning sessions" ON public.learning_sessions FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users manage own quiz sets" ON public.quiz_sets FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users manage own tutor sessions" ON public.tutor_sessions FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users manage own tutor messages" ON public.tutor_messages FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users manage own revision tasks" ON public.revision_tasks FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Read-only for authenticated users; inserts/updates performed strictly via backend/worker
CREATE POLICY "Users select own chapters" ON public.chapters FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users select own topics" ON public.topics FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users select own chunks" ON public.document_chunks FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users select own quiz questions" ON public.quiz_questions FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users select own quiz attempts" ON public.quiz_attempts FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users select own quiz responses" ON public.quiz_responses FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users select own topic mastery" ON public.topic_mastery FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users select own ai usage" ON public.ai_usage FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users select own processing jobs" ON public.processing_jobs FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- Backend-only table: quiz_question_answers intentionally defines ZERO policies for
-- `anon` or `authenticated`, preventing client access to answer keys before evaluation.

-- =============================================================================
-- 10. PRIVATE STORAGE BUCKET REFERENCE POLICY (Supabase Storage)
-- Apply during Phase 2 Supabase project provisioning:
--   CREATE POLICY "Users access own study material objects"
--   ON storage.objects FOR ALL TO authenticated
--   USING (bucket_id = 'study-materials' AND (storage.foldername(name))[1] = auth.uid()::text)
--   WITH CHECK (bucket_id = 'study-materials' AND (storage.foldername(name))[1] = auth.uid()::text);
-- =============================================================================
