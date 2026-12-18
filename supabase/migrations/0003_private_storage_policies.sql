-- =============================================================================
-- SkillForge AI - Migration 0003: Private document storage and owner policies
-- Adds/locks the private study-materials bucket and restricts direct Storage
-- access to objects whose first path segment is the authenticated user's UUID.
-- The API uses the service role only after checking database ownership.
-- =============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'study-materials',
    'study-materials',
    false,
    26214400,
    ARRAY[
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users access own study material objects" ON storage.objects;
CREATE POLICY "Users access own study material objects"
    ON storage.objects
    FOR ALL
    TO authenticated
    USING (
        bucket_id = 'study-materials'
        AND (storage.foldername(name))[1] = auth.uid()::text
    )
    WITH CHECK (
        bucket_id = 'study-materials'
        AND (storage.foldername(name))[1] = auth.uid()::text
    );
