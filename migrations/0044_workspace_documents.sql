-- Migration 0044: workspace_documents
-- What a student writes in the editor (/write). One row per section of a project:
--   'abstract', 'chapter-1' .. 'chapter-12'  the text, as TipTap JSON
--   'settings'                               page font, size and spacing
--   'sources'                                papers cited in the project
-- version goes up by one on every save. A save only lands if the row still holds the
-- version the browser started from, so a second device can never overwrite silently.
-- Safe to run before or after the code ships: until it exists the editor keeps work
-- on the device and says so.
-- Run in Supabase SQL Editor. Verify RLS check at the bottom.

CREATE TABLE public.workspace_documents (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id   uuid        NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id      uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  section_key  text        NOT NULL CHECK (section_key ~ '^[a-z]{2,20}(-[0-9]{1,2})?$'),
  title        text        CHECK (char_length(title) <= 300),
  content      jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (octet_length(content::text) <= 3000000),
  comments     jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (octet_length(comments::text) <= 200000),
  words        integer     NOT NULL DEFAULT 0 CHECK (words >= 0),
  version      integer     NOT NULL DEFAULT 1,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, section_key)
);

CREATE INDEX workspace_documents_user_idx ON public.workspace_documents(user_id);

CREATE TRIGGER trg_workspace_documents_updated_at
  BEFORE UPDATE ON public.workspace_documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.workspace_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "workspace_documents select own"
  ON public.workspace_documents FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY "workspace_documents insert own"
  ON public.workspace_documents FOR INSERT TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND project_id IN (SELECT id FROM public.projects WHERE user_id = (select auth.uid()))
  );

CREATE POLICY "workspace_documents update own"
  ON public.workspace_documents FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK (
    (select auth.uid()) = user_id
    AND project_id IN (SELECT id FROM public.projects WHERE user_id = (select auth.uid()))
  );

CREATE POLICY "workspace_documents delete own"
  ON public.workspace_documents FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- Verify: must return zero rows
-- SELECT tablename FROM pg_tables WHERE schemaname='public' AND rowsecurity = false;
