-- Migration 0048: let the editor save the pages around the chapters.
-- 0046 allowed only the parts the editor had then. It now also has the title page, the front pages,
-- appendices, and up to 99 pages the student adds ('front-1' .. 'front-99').
-- Run in the Supabase SQL Editor.

BEGIN;

ALTER TABLE public.workspace_documents DROP CONSTRAINT workspace_documents_section_key_check;
ALTER TABLE public.workspace_documents ADD CONSTRAINT workspace_documents_section_key_check
  CHECK (section_key ~ '^(abstract|chapter-([1-9]|1[0-2])|front-[1-9][0-9]?|settings|sources|slides|endmatter|titlepage|declaration|certification|dedication|acknowledgements|abbreviations|appendices)$');

COMMIT;
