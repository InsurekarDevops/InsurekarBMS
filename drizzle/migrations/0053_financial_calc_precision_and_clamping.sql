-- Premium & Commission calculation hardening (2026-12-17):
--
-- 1. Rounding consistency: each displayed component is rounded to 2dp and
--    downstream values are derived from those rounded amounts, so the ledger
--    always adds up exactly:
--      Commission Before Tax = round(Commission % x Gross / 100, 2)
--      Commission Tax        = round(Commission Before Tax x 0.17, 2)
--      Commission After Tax  = Commission Before Tax - Commission Tax
--      Marketing Before Tax  = round(Marketing % x Gross / 100, 2)
--      Marketing Tax         = round(Marketing Before Tax x 0.09, 2)
--      Marketing After Tax   = Marketing Before Tax - Marketing Tax
--      Total Income          = Commission After Tax + Marketing After Tax
--                              + Loading + B2B Commission
--      Income Percentage     = round(Total Income / Gross x 100, 6)
--      Tagged Premium %      = round(Income Percentage / Base % x 100, 6)
--      Tagged Premium        = Tagged Premium % < 100
--                              ? round(Tagged Premium % x Gross / 100, 2)
--                              : round(Gross, 2)
--    Tax rates stay fixed at 17% / 9% per client specification.
--
-- 2. Precision: income_percentage and tagged_premium_percentage are stored at
--    6 decimals (matching calc.ts); percentage input columns are widened to
--    numeric(7,4) to match the app writes and Drizzle schema.
--
-- 3. Remove stale app_settings rows for commission_tax_percentage and
--    marketing_tax_percentage: no code ever read them (taxes are fixed).
--
-- 4. Clamp non-negative inputs in the database triggers (gross premium,
--    loading, commission/marketing/B2B percentages) to mirror calc.ts.
--
-- Idempotent: columns/view are dropped and recreated; functions use
-- CREATE OR REPLACE; DELETE is naturally idempotent.

-- 1. Drop dependent view and generated columns.
DROP VIEW IF EXISTS public.active_deals;

ALTER TABLE public.deals DROP COLUMN IF EXISTS tagged_premium;
ALTER TABLE public.deals DROP COLUMN IF EXISTS tagged_premium_percentage;
ALTER TABLE public.deals DROP COLUMN IF EXISTS income_percentage;
ALTER TABLE public.deals DROP COLUMN IF EXISTS total_income;
ALTER TABLE public.deals DROP COLUMN IF EXISTS commission_after_tax;
ALTER TABLE public.deals DROP COLUMN IF EXISTS marketing_after_tax;
ALTER TABLE public.deals DROP COLUMN IF EXISTS commission_before_tax;
ALTER TABLE public.deals DROP COLUMN IF EXISTS marketing_before_tax;
ALTER TABLE public.deals DROP COLUMN IF EXISTS commission_tax;
ALTER TABLE public.deals DROP COLUMN IF EXISTS marketing_tax;

-- 2. Widen percentage inputs to match app writes (4dp) / Drizzle schema.
ALTER TABLE public.deals
  ALTER COLUMN commission_percentage TYPE numeric(7, 4),
  ALTER COLUMN marketing_budget_percentage TYPE numeric(7, 4),
  ALTER COLUMN base_percentage TYPE numeric(7, 4),
  ALTER COLUMN b2b_commission_percentage TYPE numeric(7, 4),
  ALTER COLUMN b2b_tax_rate TYPE numeric(7, 4);

-- 3. Re-add computed columns with chained rounding and aligned precision.
ALTER TABLE public.deals
  ADD COLUMN commission_before_tax numeric(14, 2) GENERATED ALWAYS AS (
    round(((COALESCE(commission_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2)
  ) STORED;

ALTER TABLE public.deals
  ADD COLUMN commission_tax numeric(14, 2) GENERATED ALWAYS AS (
    round((
      round(((COALESCE(commission_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2) * 0.17
    ), 2)
  ) STORED;

ALTER TABLE public.deals
  ADD COLUMN commission_after_tax numeric(14, 2) GENERATED ALWAYS AS (
    round(((COALESCE(commission_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2)
    - round((
        round(((COALESCE(commission_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2) * 0.17
      ), 2)
  ) STORED;

ALTER TABLE public.deals
  ADD COLUMN marketing_before_tax numeric(14, 2) GENERATED ALWAYS AS (
    round(((COALESCE(marketing_budget_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2)
  ) STORED;

ALTER TABLE public.deals
  ADD COLUMN marketing_tax numeric(14, 2) GENERATED ALWAYS AS (
    round((
      round(((COALESCE(marketing_budget_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2) * 0.09
    ), 2)
  ) STORED;

ALTER TABLE public.deals
  ADD COLUMN marketing_after_tax numeric(14, 2) GENERATED ALWAYS AS (
    round(((COALESCE(marketing_budget_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2)
    - round((
        round(((COALESCE(marketing_budget_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2) * 0.09
      ), 2)
  ) STORED;

ALTER TABLE public.deals
  ADD COLUMN total_income numeric(14, 2) GENERATED ALWAYS AS (
    round(
      (
        round(((COALESCE(commission_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2)
        - round((
            round(((COALESCE(commission_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2) * 0.17
          ), 2)
      )
      + (
        round(((COALESCE(marketing_budget_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2)
        - round((
            round(((COALESCE(marketing_budget_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2) * 0.09
          ), 2)
      )
      + COALESCE(loading, 0)
      + COALESCE(b2b_commission, 0)
    , 2)
  ) STORED;

ALTER TABLE public.deals
  ADD COLUMN income_percentage numeric(14, 6) GENERATED ALWAYS AS (
    CASE
      WHEN COALESCE(gross_premium, 0) > 0 THEN round(
        (
          (
            (
              round(((COALESCE(commission_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2)
              - round((
                  round(((COALESCE(commission_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2) * 0.17
                ), 2)
            )
            + (
              round(((COALESCE(marketing_budget_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2)
              - round((
                  round(((COALESCE(marketing_budget_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2) * 0.09
                ), 2)
            )
            + COALESCE(loading, 0)
            + COALESCE(b2b_commission, 0)
          )
          / COALESCE(gross_premium, 0)
        ) * 100.0
      , 6)
      ELSE 0::numeric
    END
  ) STORED;

ALTER TABLE public.deals
  ADD COLUMN tagged_premium_percentage numeric(14, 6) GENERATED ALWAYS AS (
    CASE
      WHEN COALESCE(gross_premium, 0) > 0 AND COALESCE(base_percentage, 13) > 0 THEN round(
        (
          (
            CASE
              WHEN COALESCE(gross_premium, 0) > 0 THEN round(
                (
                  (
                    (
                      round(((COALESCE(commission_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2)
                      - round((
                          round(((COALESCE(commission_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2) * 0.17
                        ), 2)
                    )
                    + (
                      round(((COALESCE(marketing_budget_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2)
                      - round((
                          round(((COALESCE(marketing_budget_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2) * 0.09
                        ), 2)
                    )
                    + COALESCE(loading, 0)
                    + COALESCE(b2b_commission, 0)
                  )
                  / COALESCE(gross_premium, 0)
                ) * 100.0
              , 6)
              ELSE 0::numeric
            END
          )
          / COALESCE(base_percentage, 13)
        ) * 100.0
      , 6)
      ELSE 0::numeric
    END
  ) STORED;

ALTER TABLE public.deals
  ADD COLUMN tagged_premium numeric(14, 2) GENERATED ALWAYS AS (
    CASE
      WHEN COALESCE(gross_premium, 0) > 0 AND COALESCE(base_percentage, 13) > 0 THEN
        CASE
          WHEN round(
            (
              CASE
                WHEN COALESCE(gross_premium, 0) > 0 THEN round(
                  (
                    (
                      (
                        round(((COALESCE(commission_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2)
                        - round((
                            round(((COALESCE(commission_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2) * 0.17
                          ), 2)
                      )
                      + (
                        round(((COALESCE(marketing_budget_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2)
                        - round((
                            round(((COALESCE(marketing_budget_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2) * 0.09
                          ), 2)
                      )
                      + COALESCE(loading, 0)
                      + COALESCE(b2b_commission, 0)
                    )
                    / COALESCE(gross_premium, 0)
                  ) * 100.0
                , 6)
                ELSE 0::numeric
              END
            ) / COALESCE(base_percentage, 13) * 100.0
          , 6) < 100 THEN round(
            (
              round(
                (
                  CASE
                    WHEN COALESCE(gross_premium, 0) > 0 THEN round(
                      (
                        (
                          (
                            round(((COALESCE(commission_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2)
                            - round((
                                round(((COALESCE(commission_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2) * 0.17
                              ), 2)
                          )
                          + (
                            round(((COALESCE(marketing_budget_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2)
                            - round((
                                round(((COALESCE(marketing_budget_percentage, 0) * COALESCE(gross_premium, 0)) / 100.0), 2) * 0.09
                              ), 2)
                          )
                          + COALESCE(loading, 0)
                          + COALESCE(b2b_commission, 0)
                        )
                        / COALESCE(gross_premium, 0)
                      ) * 100.0
                    , 6)
                    ELSE 0::numeric
                  END
                ) / COALESCE(base_percentage, 13) * 100.0
              , 6) / 100.0
            ) * COALESCE(gross_premium, 0)
          , 2)
          ELSE round(COALESCE(gross_premium, 0), 2)
        END
      ELSE 0::numeric
    END
  ) STORED;

-- 4. Restore the soft-delete-filtered view with the same column order/grants.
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

-- 5. Clamp non-negative inputs in triggers (parity with calc.ts).
CREATE OR REPLACE FUNCTION public.tg_deals_autofill()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  is_do boolean;
  is_tl boolean;
  creator_team uuid;
  team_lead uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT team_id INTO creator_team FROM public.profiles WHERE id = NEW.created_by;
    SELECT public.has_role(NEW.created_by, 'do'::app_role) INTO is_do;
    SELECT public.has_role(NEW.created_by, 'team_lead'::app_role) INTO is_tl;

    IF is_do THEN
      NEW.assigned_do_id := NEW.created_by;
      IF NEW.team_id IS NULL THEN NEW.team_id := creator_team; END IF;
      SELECT lead_id INTO team_lead FROM public.teams WHERE id = COALESCE(NEW.team_id, creator_team);
      NEW.team_lead_id := team_lead;
    ELSIF is_tl THEN
      NEW.team_lead_id := NEW.created_by;
      IF NEW.team_id IS NULL THEN NEW.team_id := creator_team; END IF;
      -- Team Lead deals default to the Team Lead; another assignee must belong to their team.
      IF NEW.assigned_do_id IS NULL THEN
        NEW.assigned_do_id := NEW.created_by;
      ELSIF NEW.assigned_do_id <> NEW.created_by AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = NEW.assigned_do_id
          AND p.team_id IS NOT NULL
          AND (p.team_id = creator_team OR p.team_id IN (SELECT t.id FROM public.teams t WHERE t.lead_id = NEW.created_by))
      ) THEN
        RAISE EXCEPTION 'The selected assignee is not in your team.' USING ERRCODE = '42501';
      END IF;
    ELSE
      IF NEW.assigned_do_id IS NOT NULL THEN
        SELECT team_id INTO creator_team FROM public.profiles WHERE id = NEW.assigned_do_id;
        IF NEW.team_id IS NULL THEN NEW.team_id := creator_team; END IF;
      END IF;
      IF NEW.team_id IS NOT NULL THEN
        SELECT lead_id INTO team_lead FROM public.teams WHERE id = NEW.team_id;
        NEW.team_lead_id := team_lead;
      END IF;
    END IF;
  END IF;

  NEW.gross_premium := GREATEST(0, COALESCE(NEW.gross_premium, 0));
  NEW.net_premium := GREATEST(0, COALESCE(NEW.net_premium, 0));
  NEW.loading := GREATEST(0, COALESCE(NEW.loading, 0));
  NEW.commission_percentage := GREATEST(0, COALESCE(NEW.commission_percentage, 0));
  NEW.marketing_budget_percentage := GREATEST(0, COALESCE(NEW.marketing_budget_percentage, 0));
  NEW.b2b_commission := GREATEST(0, COALESCE(NEW.b2b_commission, 0));
  RETURN NEW;
END; $function$;

CREATE OR REPLACE FUNCTION public.tg_deals_b2b_calc()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.b2b_commission_percentage := GREATEST(0, COALESCE(NEW.b2b_commission_percentage, 0));
  IF NEW.b2b_commission_type = 'percentage' THEN
    NEW.b2b_commission := round(COALESCE(NEW.gross_premium,0) * COALESCE(NEW.b2b_commission_percentage,0) / 100.0, 2);
  END IF;
  NEW.b2b_commission := GREATEST(0, COALESCE(NEW.b2b_commission,0));
  IF NEW.b2b_tax_deduct THEN
    NEW.b2b_tax_amount := round(NEW.b2b_commission * COALESCE(NEW.b2b_tax_rate,0) / 100.0, 2);
  ELSE
    NEW.b2b_tax_amount := 0;
  END IF;
  NEW.b2b_net_amount := GREATEST(0, NEW.b2b_commission - NEW.b2b_tax_amount);
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.tg_deals_base_percentage()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.base_percentage IS NULL OR NEW.base_percentage <= 0 THEN
    SELECT COALESCE((value #>> '{}')::numeric, 13) INTO NEW.base_percentage
    FROM public.app_settings WHERE key = 'tagged_premium_base_percentage';
    NEW.base_percentage := COALESCE(NEW.base_percentage, 13);
    IF NEW.base_percentage <= 0 THEN
      NEW.base_percentage := 13;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS deals_base_percentage ON public.deals;
CREATE TRIGGER deals_base_percentage
  BEFORE INSERT OR UPDATE ON public.deals
  FOR EACH ROW EXECUTE FUNCTION public.tg_deals_base_percentage();

-- 6. Remove stale settings (tax rates are fixed at 17% / 9% per spec).
DELETE FROM public.app_settings
WHERE key IN ('commission_tax_percentage', 'marketing_tax_percentage');
