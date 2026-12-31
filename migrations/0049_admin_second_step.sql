-- Migration 0049: the admin's live tables need the authenticator code too
-- api/_lib/admin-auth.js asks for the same thing. Run it after the code has been set up on /admin.

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT COALESCE(auth.jwt() ->> 'aal', '') = 'aal2'
     AND EXISTS (SELECT 1 FROM admin_users WHERE user_id = auth.uid());
$$;
