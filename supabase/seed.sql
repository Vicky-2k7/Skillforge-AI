-- =============================================================================
-- SkillForge AI — Development Seed Template
--
-- Note: By design (Strict Development Rule #5: "Do not fabricate data or
-- analytics"), this file does NOT seed synthetic quiz scores, fake analytics,
-- or mock student mastery histories.
--
-- Use this script during Phase 2+ local Supabase setup to ensure the private
-- storage bucket exists when running against local Supabase CLI.
-- =============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'study-materials',
    'study-materials',
    false,
    26214400, -- 25 MiB
    ARRAY[
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]
)
ON CONFLICT (id) DO NOTHING;
