-- Migration 0047: how many files one account can upload
-- Apart from 0046 because these tables belong to Supabase Storage.

BEGIN;

-- One picture each, with the name the app uses.
ALTER POLICY "Users can upload own avatar" ON storage.objects
  WITH CHECK (bucket_id = 'avatars' AND name = (SELECT auth.uid())::text || '.jpg');
ALTER POLICY "Users can update own avatar" ON storage.objects
  USING (bucket_id = 'avatars' AND name = (SELECT auth.uid())::text || '.jpg')
  WITH CHECK (bucket_id = 'avatars' AND name = (SELECT auth.uid())::text || '.jpg');

-- The server deletes a project file once it is reviewed, so 20 waiting at once is plenty.
CREATE FUNCTION public.has_upload_room()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*) < 20 FROM storage.objects WHERE bucket_id = 'project-uploads' AND name LIKE auth.uid()::text || '/%';
$$;
REVOKE EXECUTE ON FUNCTION public.has_upload_room() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_upload_room() TO authenticated;

ALTER POLICY "Users can upload own reviewer PDFs" ON storage.objects
  WITH CHECK (bucket_id = 'project-uploads' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text AND public.has_upload_room());

COMMIT;
