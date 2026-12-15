-- 0043 - Backfill gross_premium on legacy instalment rows (idempotent)
--
-- The plan collects the deal's Gross Premium, but older rows were written with
-- net-based amounts and some carried gross_premium = 0 (a plan created before
-- the nightly import of policy gross). Reports read `gross_premium || amount`
-- for paid gross, so a zero gross understates collected premium and the
-- instalment tables show the net share instead of the premium that fell due.
--
-- Only rows with no recorded gross are touched - a row that already carries a
-- gross figure (correctly or not) is left for the user to re-save through the
-- deal page, where the plan/gross reconciliation reports the difference. Safe
-- to run more than once.

UPDATE public.deal_installments
SET gross_premium = amount,
    updated_at = now()
WHERE gross_premium = 0
  AND amount > 0;
