-- 0067 - Keep instalment Tagged Month/Year in step with the payment date.
--
-- Paid rows now always derive tagged_month/tagged_year from paid_date in the
-- server actions, and the 0062 payment replay trigger already does the same.
-- This repairs rows saved before that fix (for example Paid Date edited from
-- December to June while the old December tag remained).
--
-- Idempotent: a second run updates zero rows.

-- 1. Fully paid rows with a payment date: derive the tag from that date.
UPDATE public.deal_installments
SET tagged_month = EXTRACT(MONTH FROM paid_date)::integer,
    tagged_year = EXTRACT(YEAR FROM paid_date)::integer,
    updated_at = now()
WHERE deleted_at IS NULL
  AND paid_date IS NOT NULL
  AND payment_status = 'paid'
  AND (
    tagged_month IS DISTINCT FROM EXTRACT(MONTH FROM paid_date)::integer
    OR tagged_year IS DISTINCT FROM EXTRACT(YEAR FROM paid_date)::integer
  );

-- 2. Rows that are not fully paid, or have no payment date, must not keep a tag.
UPDATE public.deal_installments
SET tagged_month = NULL,
    tagged_year = NULL,
    updated_at = now()
WHERE deleted_at IS NULL
  AND (paid_date IS NULL OR payment_status <> 'paid')
  AND (tagged_month IS NOT NULL OR tagged_year IS NOT NULL);
