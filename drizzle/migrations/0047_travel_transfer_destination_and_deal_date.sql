-- 1. Per-transfer travel payment destination:
--    'company'           -> Paid to Company (receivable, linked to Accounts)
--    'insurance_company' -> Paid directly to Insurance Company (excluded from Accounts)
-- 2. Explicit deal date / month at deal creation and payment_year backfill.

ALTER TABLE public.travel_transfers
  ADD COLUMN IF NOT EXISTS payment_destination text NOT NULL DEFAULT 'company';

DO $$ BEGIN
  ALTER TABLE public.travel_transfers
    ADD CONSTRAINT travel_transfers_payment_destination_check
    CHECK (payment_destination IN ('company', 'insurance_company'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS deal_date date;

-- Backfill existing deals with their policy start date (or creation date in PKT).
UPDATE public.deals
SET deal_date = COALESCE(policy_start_date, (created_at AT TIME ZONE 'Asia/Karachi')::date)
WHERE deal_date IS NULL;

-- Old app derived payment_year from policy_start_date (fallback current year);
-- keep existing rows aligned with the same rule.
UPDATE public.deals
SET payment_year = EXTRACT(
  YEAR FROM COALESCE(policy_start_date, deal_date, (created_at AT TIME ZONE 'Asia/Karachi')::date)
)::int
WHERE payment_year IS NULL;

-- Ensure the Accounts exclusion flag exists before aligning it (present in
-- environments where the schema was applied manually, missing on fresh builds).
ALTER TABLE public.receivables
  ADD COLUMN IF NOT EXISTS excluded_from_receivable boolean NOT NULL DEFAULT false;

-- Align direct-payment exclusion on existing receivables with deal destination.
UPDATE public.receivables r
SET excluded_from_receivable = (COALESCE(d.payment_destination, 'company') = 'insurance_company')
FROM public.deals d
WHERE d.id = r.deal_id;
