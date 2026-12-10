-- ============================================================================
-- 0036 — One active profile per email
--
-- `profiles.email` had no uniqueness guarantee, so user creation could insert
-- a second profile for an address that already belonged to an active account.
-- That made Clerk/email lookups ambiguous (and a password reset could target
-- the wrong identity).
--
-- Terminated rows are deliberately excluded: rehiring the same address should
-- reuse the historical profile, while the partial index still prevents two
-- active accounts from sharing an email.
--
-- Idempotent: normalises casing once, then creates the index if missing.
-- ============================================================================

UPDATE public.profiles
SET email = lower(btrim(email))
WHERE email <> lower(btrim(email));

CREATE UNIQUE INDEX IF NOT EXISTS uq_profiles_active_email
  ON public.profiles (lower(btrim(email)))
  WHERE employment_status IS DISTINCT FROM 'terminated';
