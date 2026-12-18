-- =============================================================================
-- SkillForge AI — Migration 0002: Document Intelligence & Operational Heartbeat
-- Adds the four planned document-intelligence tables plus a small worker
-- heartbeat table used by the backend diagnostic endpoint.
-- Safe to re-run: uses IF NOT EXISTS and DROP POLICY IF EXISTS guards.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

-- 1. Structured document insights generated from extracted chunks.
CREATE TABLE IF NOT EXISTS public.document_insights (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    document_id UUID NOT NULL,
    insight_type TEXT NOT NULL CHECK (insight_type IN (
        'summary', 'chapter_summary', 'keywords', 'glossary', 'formulas',
        'tables', 'concept_map', 'knowledge_gaps', 'exam_prep'
    )),
    scope_key TEXT NOT NULL DEFAULT 'full',
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    ai_provider TEXT,
    ai_model TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, document_id, insight_type, scope_key),
    FOREIGN KEY (user_id, document_id)
        REFERENCES public.documents(user_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_document_insights_document
    ON public.document_insights (user_id, document_id, insight_type);

-- 2. User-managed and AI-generated flashcards.
CREATE TABLE IF NOT EXISTS public.flashcards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    document_id UUID NOT NULL,
    front TEXT NOT NULL CHECK (char_length(trim(front)) BETWEEN 1 AND 400),
    back TEXT NOT NULL CHECK (char_length(trim(back)) BETWEEN 1 AND 2000),
    source_page INT CHECK (source_page IS NULL OR source_page >= 1),
    source_chunk_id UUID,
    origin TEXT NOT NULL DEFAULT 'manual' CHECK (origin IN ('manual', 'ai')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, id),
    FOREIGN KEY (user_id, document_id, source_chunk_id)
        REFERENCES public.document_chunks(user_id, document_id, id) ON DELETE SET NULL (source_chunk_id),
    FOREIGN KEY (user_id, document_id)
        REFERENCES public.documents(user_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_flashcards_user_document
    ON public.flashcards (user_id, document_id, updated_at DESC);

-- 3. Generated study guides, editable and persisted per document.
CREATE TABLE IF NOT EXISTS public.study_guides (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    document_id UUID NOT NULL,
    title TEXT NOT NULL,
    content_markdown TEXT NOT NULL,
    structured_sections JSONB NOT NULL DEFAULT '[]'::jsonb,
    source_citations JSONB NOT NULL DEFAULT '[]'::jsonb,
    ai_provider TEXT,
    ai_model TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, document_id),
    FOREIGN KEY (user_id, document_id)
        REFERENCES public.documents(user_id, id) ON DELETE CASCADE
);

-- 4. Persisted document comparisons.
CREATE TABLE IF NOT EXISTS public.document_comparisons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    document_a_id UUID NOT NULL,
    document_b_id UUID NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    ai_provider TEXT,
    ai_model TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (document_a_id <> document_b_id),
    FOREIGN KEY (user_id, document_a_id)
        REFERENCES public.documents(user_id, id) ON DELETE CASCADE,
    FOREIGN KEY (user_id, document_b_id)
        REFERENCES public.documents(user_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_document_comparisons_user
    ON public.document_comparisons (user_id, created_at DESC);

-- 5. Worker heartbeat for the operations diagnostics endpoint (no user data).
CREATE TABLE IF NOT EXISTS public.worker_heartbeats (
    worker_id TEXT PRIMARY KEY,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    current_job_id UUID
);

ALTER TABLE public.document_insights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flashcards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_guides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_comparisons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.worker_heartbeats ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own document insights" ON public.document_insights;
CREATE POLICY "Users manage own document insights" ON public.document_insights
    FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own flashcards" ON public.flashcards;
CREATE POLICY "Users manage own flashcards" ON public.flashcards
    FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own study guides" ON public.study_guides;
CREATE POLICY "Users manage own study guides" ON public.study_guides
    FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own document comparisons" ON public.document_comparisons;
CREATE POLICY "Users manage own document comparisons" ON public.document_comparisons
    FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- worker_heartbeats has no client policies; only the service role can read or write it.

DROP TRIGGER IF EXISTS trg_document_insights_updated_at ON public.document_insights;
CREATE TRIGGER trg_document_insights_updated_at BEFORE UPDATE ON public.document_insights
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
DROP TRIGGER IF EXISTS trg_flashcards_updated_at ON public.flashcards;
CREATE TRIGGER trg_flashcards_updated_at BEFORE UPDATE ON public.flashcards
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
DROP TRIGGER IF EXISTS trg_study_guides_updated_at ON public.study_guides;
CREATE TRIGGER trg_study_guides_updated_at BEFORE UPDATE ON public.study_guides
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 6. Allow general revision tasks (title + date) without a topic, while keeping
--    the composite ownership foreign key for topic-based tasks.
ALTER TABLE public.revision_tasks ALTER COLUMN subject_id DROP NOT NULL;
ALTER TABLE public.revision_tasks ALTER COLUMN topic_id DROP NOT NULL;
