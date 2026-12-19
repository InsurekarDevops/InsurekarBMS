-- 1. Per-installment payment_destination on deal_installments
ALTER TABLE public.deal_installments
  ADD COLUMN IF NOT EXISTS payment_destination text NOT NULL DEFAULT 'company';

-- 2. Payment proof & partial_reason on expenses and reimbursements
ALTER TABLE public.reimbursements
  ADD COLUMN IF NOT EXISTS partial_reason text;

ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS payment_proof_url text,
  ADD COLUMN IF NOT EXISTS partial_reason text;

-- 3. Align travel_posting_rows.commission_approval from text ('pending'/NULL) to boolean
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'travel_posting_rows'
      AND column_name = 'commission_approval'
      AND data_type = 'text'
  ) THEN
    ALTER TABLE public.travel_posting_rows
      ALTER COLUMN commission_approval DROP DEFAULT;
    ALTER TABLE public.travel_posting_rows
      ALTER COLUMN commission_approval TYPE boolean
      USING CASE
        WHEN commission_approval IS NOT NULL
         AND btrim(commission_approval) <> ''
         AND lower(btrim(commission_approval)) NOT IN ('false', '0', 'no')
        THEN true
        ELSE false
      END;
    ALTER TABLE public.travel_posting_rows
      ALTER COLUMN commission_approval SET DEFAULT false,
      ALTER COLUMN commission_approval SET NOT NULL;
  END IF;
END $$;
