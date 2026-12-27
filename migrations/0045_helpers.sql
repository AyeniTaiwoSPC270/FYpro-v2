-- Migration 0045: helpers and helper_sales
-- People who tell students about FYPro and earn a share of each plan bought with their code.
-- The old referral tables (referrals, defense_credits) are not used by this.
-- The on/off switch is the app_config row 'helpers_enabled'. No row means off.
-- Written only by the server (service role): api/_lib/helpers.js. No client policies on purpose.

CREATE TABLE public.helpers (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  whatsapp    text        CHECK (char_length(whatsapp) <= 30),
  email       text        CHECK (char_length(email) <= 200),
  code        text        NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9]{3,12}$'),
  active      boolean     NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- One row each time a student starts paying with a code. It only counts once confirmed_at is set.
CREATE TABLE public.helper_sales (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  helper_id          uuid        NOT NULL REFERENCES public.helpers(id) ON DELETE RESTRICT,
  user_id            uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  payment_reference  text        NOT NULL UNIQUE,
  tier               text        NOT NULL,
  amount_kobo        integer     NOT NULL CHECK (amount_kobo > 0),
  owed_kobo          integer     NOT NULL CHECK (owed_kobo >= 0 AND owed_kobo <= amount_kobo),
  status             text        NOT NULL DEFAULT 'owed' CHECK (status IN ('owed', 'paid', 'cancelled')),
  confirmed_at       timestamptz,
  settled_at         timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX helper_sales_helper_idx    ON public.helper_sales(helper_id);
CREATE INDEX helper_sales_user_idx      ON public.helper_sales(user_id);
CREATE INDEX helper_sales_confirmed_idx ON public.helper_sales(confirmed_at DESC);

ALTER TABLE public.helpers      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.helper_sales ENABLE ROW LEVEL SECURITY;

-- Verify: must return zero rows
-- SELECT tablename FROM pg_tables WHERE schemaname='public' AND rowsecurity = false;
