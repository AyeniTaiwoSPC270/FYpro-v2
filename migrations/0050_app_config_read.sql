-- 0050_app_config_read.sql
-- app_config holds switches for the server. The browser only needs the founder's photo (About page and admin).
-- Safe to run again.

DROP POLICY IF EXISTS "app_config_select" ON public.app_config;
DROP POLICY IF EXISTS "public can read founder_photo" ON public.app_config;
DROP POLICY IF EXISTS "read founder_photo" ON public.app_config;

CREATE POLICY "read founder_photo" ON public.app_config
  FOR SELECT TO anon, authenticated
  USING (key = 'founder_photo');
