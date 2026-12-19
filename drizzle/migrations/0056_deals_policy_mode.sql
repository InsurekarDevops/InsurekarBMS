-- Migration 0056: Add Conventional / Takaful classification to deals for reporting bifurcation
ALTER TABLE public.deals
  ADD COLUMN IF NOT EXISTS policy_mode text NOT NULL DEFAULT 'conventional';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_deals_policy_mode'
      AND conrelid = 'public.deals'::regclass
  ) THEN
    ALTER TABLE public.deals
      ADD CONSTRAINT chk_deals_policy_mode
      CHECK (policy_mode IN ('conventional', 'takaful'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_deals_policy_mode ON public.deals (policy_mode);
