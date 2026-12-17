-- Employee yearly target (2026-12-17):
--
-- Stores the annual target set for an employee in the Employee Profile. Saving
-- it (server action) splits the amount evenly across the 12 monthly rows in
-- `user_targets` for the chosen year, which the Targets screen and Dashboard
-- pending-target popup read.
--
-- Idempotent: columns and constraint checks are guarded by IF NOT EXISTS.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS yearly_target numeric(14, 2);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS yearly_target_year integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_yearly_target_non_negative'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_yearly_target_non_negative
      CHECK (yearly_target IS NULL OR yearly_target >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_yearly_target_year_valid'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_yearly_target_year_valid
      CHECK (yearly_target_year IS NULL OR (yearly_target_year BETWEEN 2000 AND 2100));
  END IF;
END $$;
