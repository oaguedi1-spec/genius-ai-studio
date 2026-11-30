-- Only the service role may read/write generated videos. Owners receive 90 s download URLs after access checks.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('studio-video-results', 'studio-video-results', false, 25165824, ARRAY['video/mp4'])
ON CONFLICT (id) DO NOTHING;
