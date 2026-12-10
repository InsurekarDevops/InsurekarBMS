-- ============================================================================
-- 0035 — Fix deals.posting_status constraint vs. travel posting recalculation
--
-- tg_travel_posting_recalc / tg_travel_posting_amt_change mirror the travel
-- posting status ('balanced' | 'excess' | 'deficit') onto public.deals.
-- public.deals.chk_posting_status was created with an older vocabulary that
-- rejected all three values, so inserting the first travel posting row always
-- failed with:
--   new row for relation "deals" violates check constraint "chk_posting_status"
--
-- This migration is idempotent: it drops and recreates the constraint with the
-- superset of both vocabularies.
-- ============================================================================

ALTER TABLE public.deals DROP CONSTRAINT IF EXISTS chk_posting_status;

ALTER TABLE public.deals
  ADD CONSTRAINT chk_posting_status
  CHECK (
    posting_status = ANY (
      ARRAY[
        'not_required',
        'pending',
        'matched',
        'posted',
        'failed',
        'balanced',
        'excess',
        'deficit'
      ]::text[]
    )
  );
