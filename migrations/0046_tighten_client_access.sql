-- Migration 0046: what a signed-in browser may write, and how much of it
-- The browser talks to these tables directly, so every limit has to be here and not only in the page.
-- Service role (our server) is not affected by any of it.

BEGIN;

-- 1. Functions ----------------------------------------------------------------------------------------------------------
-- New functions start closed, and each one is opened to whoever needs it.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;

REVOKE EXECUTE ON FUNCTION
  public.get_eligible_nurture_users(text, integer),
  public.increment_daily_usage(integer, integer, numeric, integer),
  public.reject_client_defense_session_score_change(),
  public.reject_client_defense_turn_scores(),
  public.generate_referral_code(),
  public.generate_cert_number(),
  public.enforce_defense_ready(),
  public.handle_new_user(),
  public.set_updated_at()
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.get_eligible_nurture_users(text, integer),
  public.increment_daily_usage(integer, integer, numeric, integer)
TO service_role;

-- is_admin() stays open to signed-in people because the admin policies call it for them.
ALTER FUNCTION public.is_admin() SET search_path = public;
ALTER FUNCTION public.set_updated_at() SET search_path = public;
ALTER FUNCTION public.reject_client_defense_session_score_change() SET search_path = public;
ALTER FUNCTION public.reject_client_defense_turn_scores() SET search_path = public;

-- 2. Certificate numbers ------------------------------------------------------------------------------------------------
-- Random, not a counter. Letters that look like digits are left out. Certificates already given keep their number.
CREATE OR REPLACE FUNCTION public.generate_cert_number()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  letters constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  bytes   bytea;
BEGIN
  LOOP
    bytes := uuid_send(gen_random_uuid());
    SELECT 'FYP-' || to_char(now(), 'YYYY') || '-' || string_agg(substr(letters, get_byte(bytes, i) % 32 + 1, 1), '' ORDER BY i)
      INTO NEW.certificate_number
      FROM unnest(ARRAY[0, 1, 2, 3, 4, 5]) AS i;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM defense_certificates WHERE certificate_number = NEW.certificate_number);
  END LOOP;
  RETURN NEW;
END;
$$;

-- 3. Defences are saved by the server only ------------------------------------------------------------------------------
CREATE UNIQUE INDEX defense_turns_one_per_question ON public.defense_turns (session_id, turn_number);

DROP POLICY "defense_turns insert own" ON public.defense_turns;
DROP POLICY "defense_sessions update own" ON public.defense_sessions;
ALTER POLICY "defense_sessions insert own" ON public.defense_sessions WITH CHECK (
  (SELECT auth.uid()) = user_id
  AND project_id IN (SELECT id FROM public.projects WHERE user_id = (SELECT auth.uid()))
  AND status = 'in_progress' AND total_score IS NULL AND completed_at IS NULL AND certificate_requested_at IS NULL
);

-- 4. Doors nothing uses -------------------------------------------------------------------------------------------------
-- Reports and payment problems go through the server. Ratings and web push were removed from the app.
DROP POLICY "user inserts own reports" ON public.user_reports;
DROP POLICY "users insert own payment issues" ON public.payment_issues;
DROP POLICY "user inserts own rating" ON public.user_ratings;
DROP POLICY "users manage own subscription" ON public.push_subscriptions;

ALTER POLICY "insert own failures" ON public.generation_failures WITH CHECK ((SELECT auth.uid()) = user_id);

-- A step stays in the student's own projects.
ALTER POLICY "project_steps update own" ON public.project_steps WITH CHECK (
  (SELECT auth.uid()) = user_id
  AND project_id IN (SELECT id FROM public.projects WHERE user_id = (SELECT auth.uid()))
);

-- A second lock behind the policies: a visitor can write nothing, and nobody signed in can write what only we write.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON
  public.admin_users, public.ai_call_log, public.app_config, public.auth_attempts, public.daily_usage, public.dead_letter_queue,
  public.defense_certificates, public.defense_credits, public.defense_turns, public.email_log, public.helper_sales, public.helpers,
  public.institutions, public.payment_issues, public.payments, public.push_subscriptions, public.referrals, public.response_times,
  public.system_logs, public.user_achievements, public.user_entitlements, public.user_ratings, public.user_reports
FROM authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLES FROM anon;

-- The bell only marks a message as read.
REVOKE UPDATE ON public.notifications FROM authenticated;
GRANT UPDATE (read) ON public.notifications TO authenticated;

-- 5. Fields only we set -------------------------------------------------------------------------------------------------
-- They are put back quietly instead of refused, because the app sends whole rows. The email is the one they signed in with.
CREATE FUNCTION public.keep_server_fields()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'users' THEN
    NEW.email := coalesce(nullif(auth.jwt() ->> 'email', ''), CASE WHEN TG_OP = 'UPDATE' THEN OLD.email ELSE NEW.email END);
    IF TG_OP = 'UPDATE' THEN
      NEW.role           := OLD.role;
      NEW.referral_code  := OLD.referral_code;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.supervisor_id := OLD.supervisor_id;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    NEW.institution_id := OLD.institution_id;
    NEW.created_at     := OLD.created_at;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER keep_server_fields BEFORE INSERT OR UPDATE ON public.users    FOR EACH ROW EXECUTE FUNCTION public.keep_server_fields();
CREATE TRIGGER keep_server_fields BEFORE INSERT OR UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.keep_server_fields();

-- 6. How much one account can store -------------------------------------------------------------------------------------
-- Arguments: biggest row in bytes, then for new rows: rows a day, rows in all, and the column with the date.
-- The limits are many times what any student has used.
CREATE FUNCTION public.limit_client_rows()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := auth.uid();
  today integer;
  everything integer;
BEGIN
  IF coalesce(auth.role(), '') NOT IN ('anon', 'authenticated') THEN RETURN NEW; END IF;

  IF octet_length(to_jsonb(NEW)::text) > TG_ARGV[0]::integer THEN
    RAISE EXCEPTION 'This is too long to save.' USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'INSERT' AND TG_NARGS > 1 THEN
    -- One at a time, so the count is right.
    PERFORM pg_advisory_xact_lock(hashtextextended(TG_TABLE_NAME || me::text, 0));
    NEW := jsonb_populate_record(NEW, jsonb_build_object(TG_ARGV[3], now()));
    EXECUTE format('SELECT count(*) FILTER (WHERE %I > now() - interval ''1 day''), count(*) FROM public.%I WHERE user_id = $1', TG_ARGV[3], TG_TABLE_NAME)
      INTO today, everything USING me;
    IF today >= TG_ARGV[1]::integer THEN
      RAISE EXCEPTION 'You have reached the limit for today. Try again tomorrow.' USING ERRCODE = 'check_violation';
    ELSIF everything >= TG_ARGV[2]::integer THEN
      RAISE EXCEPTION 'You have reached the most your account can keep.' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER limit_client_rows BEFORE INSERT OR UPDATE ON public.users             FOR EACH ROW EXECUTE FUNCTION public.limit_client_rows('10000');
CREATE TRIGGER limit_client_rows BEFORE INSERT OR UPDATE ON public.user_onboarding   FOR EACH ROW EXECUTE FUNCTION public.limit_client_rows('10000');
CREATE TRIGGER limit_client_rows BEFORE INSERT OR UPDATE ON public.project_steps     FOR EACH ROW EXECUTE FUNCTION public.limit_client_rows('1000000');
CREATE TRIGGER limit_client_rows BEFORE INSERT OR UPDATE ON public.projects          FOR EACH ROW EXECUTE FUNCTION public.limit_client_rows('10000', '20', '100', 'created_at');
CREATE TRIGGER limit_client_rows BEFORE INSERT           ON public.notifications     FOR EACH ROW EXECUTE FUNCTION public.limit_client_rows('5000', '100', '2000', 'created_at');
CREATE TRIGGER limit_client_rows BEFORE INSERT           ON public.generation_failures FOR EACH ROW EXECUTE FUNCTION public.limit_client_rows('10000', '100', '2000', 'created_at');
CREATE TRIGGER limit_client_rows BEFORE INSERT           ON public.feature_feedback  FOR EACH ROW EXECUTE FUNCTION public.limit_client_rows('5000', '50', '1000', 'created_at');
CREATE TRIGGER limit_client_rows BEFORE INSERT           ON public.defense_sessions  FOR EACH ROW EXECUTE FUNCTION public.limit_client_rows('5000', '50', '1000', 'started_at');

-- The writing: only the parts the editor has, and 50 MB in all for one account (the most so far is under 1 MB).
ALTER TABLE public.workspace_documents DROP CONSTRAINT workspace_documents_section_key_check;
ALTER TABLE public.workspace_documents ADD CONSTRAINT workspace_documents_section_key_check
  CHECK (section_key ~ '^(abstract|chapter-([1-9]|1[0-2])|settings|sources|slides|endmatter)$');

CREATE FUNCTION public.limit_client_writing()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  others bigint;
BEGIN
  IF coalesce(auth.role(), '') NOT IN ('anon', 'authenticated') THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('writing' || auth.uid()::text, 0));
  -- pg_column_size reads the stored size without opening the text, so this stays quick on every save.
  SELECT coalesce(sum(pg_column_size(content) + pg_column_size(comments)), 0) INTO others
    FROM workspace_documents WHERE user_id = auth.uid() AND id <> NEW.id;
  IF others + pg_column_size(NEW.content) + pg_column_size(NEW.comments) > 50000000 THEN
    RAISE EXCEPTION 'Your account is full. Delete an old project to make room.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER limit_client_writing BEFORE INSERT OR UPDATE OF content, comments ON public.workspace_documents
  FOR EACH ROW EXECUTE FUNCTION public.limit_client_writing();

REVOKE EXECUTE ON FUNCTION public.keep_server_fields(), public.limit_client_rows(), public.limit_client_writing() FROM PUBLIC, anon, authenticated;

COMMIT;
