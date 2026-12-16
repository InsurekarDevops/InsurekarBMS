-- Client Premium & Commission formula (2026-12-16):
--
--   Commission Before Tax   = Commission % x Gross Premium
--   Commission After Tax    = Commission Before Tax - 17%
--   Marketing Before Tax   = Marketing % x Gross Premium
--   Marketing After Tax     = Marketing Before Tax - 9%
--   Total Income            = Commission After Tax + Marketing After Tax
--                             + Loading + B2B Commission
--   Income Percentage       = (Total Income / Gross Premium) x 100
--   Tagged Premium %        = (Income Percentage / Base Percentage) x 100
--   Tagged Premium          = Tagged Premium % < 100
--                             ? (Tagged Premium % / 100) x Gross Premium
--                             : Gross Premium
--
-- B2B commission is ADDED to Total Income (previously subtracted). PostgreSQL
-- cannot alter a generated expression in place, so the four dependent
-- generated columns are rebuilt and the dependent `active_deals` view is
-- re-created. Existing rows are recomputed automatically when the columns are
-- added back.
--
-- Idempotent: safe to re-run (view and columns are dropped if present first).

-- 1. Drop the dependent view so the generated columns can be rebuilt.
DROP VIEW IF EXISTS public.active_deals;

-- 2. Drop the generated columns that depend on Total Income.
ALTER TABLE public.deals DROP COLUMN IF EXISTS tagged_premium;
ALTER TABLE public.deals DROP COLUMN IF EXISTS tagged_premium_percentage;
ALTER TABLE public.deals DROP COLUMN IF EXISTS income_percentage;
ALTER TABLE public.deals DROP COLUMN IF EXISTS total_income;

-- 3. Re-add them with the client formula (B2B commission added).
ALTER TABLE public.deals
  ADD COLUMN total_income numeric(14, 2) GENERATED ALWAYS AS (
    round(
      ((COALESCE(commission_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0) * 0.83
      + ((COALESCE(marketing_budget_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0) * 0.91
      + COALESCE(loading, 0)
      + COALESCE(b2b_commission, 0)
    , 2)
  ) STORED;

ALTER TABLE public.deals
  ADD COLUMN income_percentage numeric(14, 4) GENERATED ALWAYS AS (
    CASE
      WHEN COALESCE(gross_premium, 0) > 0 THEN round(
        (
          (
            ((COALESCE(commission_percentage, 0) * gross_premium) / 100.0) * 0.83
            + ((COALESCE(marketing_budget_percentage, 0) * gross_premium) / 100.0) * 0.91
            + COALESCE(loading, 0)
            + COALESCE(b2b_commission, 0)
          ) / gross_premium
        ) * 100.0
      , 4)
      ELSE 0::numeric
    END
  ) STORED;

ALTER TABLE public.deals
  ADD COLUMN tagged_premium_percentage numeric(14, 6) GENERATED ALWAYS AS (
    CASE
      WHEN COALESCE(gross_premium, 0) > 0 AND COALESCE(base_percentage, 13) > 0 THEN round(
        (
          (
            (
              ((COALESCE(commission_percentage, 0) * gross_premium) / 100.0) * 0.83
              + ((COALESCE(marketing_budget_percentage, 0) * gross_premium) / 100.0) * 0.91
              + COALESCE(loading, 0)
              + COALESCE(b2b_commission, 0)
            ) / gross_premium
          ) * 100.0
        ) / COALESCE(base_percentage, 13) * 100.0
      , 6)
      ELSE 0::numeric
    END
  ) STORED;

ALTER TABLE public.deals
  ADD COLUMN tagged_premium numeric(14, 2) GENERATED ALWAYS AS (
    CASE
      WHEN COALESCE(gross_premium, 0) > 0 AND COALESCE(base_percentage, 13) > 0 THEN
        CASE
          WHEN (
            (
              (
                (
                  ((COALESCE(commission_percentage, 0) * gross_premium) / 100.0) * 0.83
                  + ((COALESCE(marketing_budget_percentage, 0) * gross_premium) / 100.0) * 0.91
                  + COALESCE(loading, 0)
                  + COALESCE(b2b_commission, 0)
                ) / gross_premium
              ) * 100.0
            ) / COALESCE(base_percentage, 13) * 100.0
          ) < 100 THEN round(
            (
              (
                (
                  (
                    (
                      ((COALESCE(commission_percentage, 0) * gross_premium) / 100.0) * 0.83
                      + ((COALESCE(marketing_budget_percentage, 0) * gross_premium) / 100.0) * 0.91
                      + COALESCE(loading, 0)
                      + COALESCE(b2b_commission, 0)
                    ) / gross_premium
                  ) * 100.0
                ) / COALESCE(base_percentage, 13) * 100.0
              ) / 100.0
            ) * gross_premium
          , 2)
          ELSE round(gross_premium, 2)
        END
      ELSE 0::numeric
    END
  ) STORED;

-- 4. Restore the soft-delete-filtered view exactly as before (RLS still applies
-- through security_invoker). Column order matches the previous view.
CREATE OR REPLACE VIEW public.active_deals WITH (security_invoker = true) AS
SELECT
  id,
  deal_number,
  client_id,
  cover_note_number,
  policy_number,
  source_id,
  insurance_company_id,
  insurance_type_id,
  stage_id,
  assigned_do_id,
  team_id,
  gross_premium,
  net_premium,
  commission_percentage,
  marketing_budget_percentage,
  loading,
  b2b_commission,
  commission_before_tax,
  commission_after_tax,
  marketing_before_tax,
  marketing_after_tax,
  policy_start_date,
  policy_end_date,
  notes,
  created_by,
  created_at,
  updated_at,
  base_premium,
  team_lead_id,
  payment_receive_date,
  payment_schedule,
  payment_mode,
  transaction_reference,
  received_by,
  payment_remarks,
  deal_type,
  policy_type,
  posting_status,
  insurance_company_id_payment,
  base_percentage,
  commission_tax,
  marketing_tax,
  total_income,
  income_percentage,
  tagged_premium_percentage,
  tagged_premium,
  b2b_taker_id,
  b2b_commission_type,
  b2b_commission_percentage,
  b2b_tax_deduct,
  b2b_tax_rate,
  b2b_tax_amount,
  b2b_net_amount,
  b2b_transfer_status,
  b2b_transfer_date,
  payment_destination,
  payment_proof_url,
  payment_year,
  underwritten_premium,
  b2b_taker_name,
  submission_key,
  deleted_at,
  deleted_by,
  delete_reason
FROM public.deals
WHERE deleted_at IS NULL;

GRANT ALL PRIVILEGES ON public.active_deals TO anon, authenticated, service_role;
