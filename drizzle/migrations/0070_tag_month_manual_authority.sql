-- 0070 - Make manual Tag Month authoritative over paid-date derivation.
--
-- Tag Month used to be re-derived from paid_date by the payment replay trigger
-- (0062) and by the 0067 repair, so a user-chosen tag could be overwritten and
-- deals stopped routing in the selected month on the Dashboard.
--
-- Rules after this migration:
--   * tagged_manually = true means the user explicitly chose the tag; payment
--     replay and paid-date changes preserve it.
--   * tagged_manually = false means the tag is derived from paid_date; payment
--     replay and paid-date corrections continue to update it.
--   * Unpaid/partial rows never carry a tag.
--
-- Idempotent: safe to re-run; backfills only touch rows not already flagged.

ALTER TABLE public.deals
  ADD COLUMN IF NOT EXISTS tagged_manually boolean NOT NULL DEFAULT false;

ALTER TABLE public.deal_installments
  ADD COLUMN IF NOT EXISTS tagged_manually boolean NOT NULL DEFAULT false;

-- Existing tags that disagree with their date are intentional manual overrides.
UPDATE public.deals d
SET tagged_manually = true
WHERE d.tagged_manually = false
  AND d.tagged_month IS NOT NULL
  AND d.tagged_year IS NOT NULL
  AND (
    d.payment_receive_date IS NULL
    OR d.tagged_month <> EXTRACT(MONTH FROM d.payment_receive_date)::integer
    OR d.tagged_year <> EXTRACT(YEAR FROM d.payment_receive_date)::integer
  );

UPDATE public.deal_installments i
SET tagged_manually = true
WHERE i.tagged_manually = false
  AND i.tagged_month IS NOT NULL
  AND i.tagged_year IS NOT NULL
  AND (
    i.paid_date IS NULL
    OR i.tagged_month <> EXTRACT(MONTH FROM i.paid_date)::integer
    OR i.tagged_year <> EXTRACT(YEAR FROM i.paid_date)::integer
  );

CREATE OR REPLACE FUNCTION public.sync_deal_installments(
  p_deal_id uuid,
  p_exclude_payment_id uuid DEFAULT NULL,
  p_new_payment jsonb DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  payment record;
  inst record;
  remaining numeric(14,2);
  due_amount numeric(14,2);
  applied numeric(14,2);
  new_paid numeric(14,2);
  fully_paid boolean;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.deal_installments
    WHERE deal_id = p_deal_id AND deleted_at IS NULL
  ) THEN
    RETURN;
  END IF;

  -- Derived collection fields are rebuilt from the payment ledger below.
  -- Manual tags are kept until the loop decides whether the row is still paid.
  UPDATE public.deal_installments
  SET paid_amount = 0,
      payment_status = 'due',
      collection_status = 'due',
      paid_date = NULL,
      tagged_month = CASE WHEN tagged_manually THEN tagged_month ELSE NULL END,
      tagged_year = CASE WHEN tagged_manually THEN tagged_year ELSE NULL END
  WHERE deal_id = p_deal_id
    AND deleted_at IS NULL;

  FOR payment IN
    SELECT q.id, q.amount, q.payment_date, q.created_at, q.payment_method,
           q.transaction_reference, q.ibft_reference, q.cheque_number
    FROM (
      SELECT p.id, p.amount, p.payment_date, p.created_at, p.payment_method,
             p.transaction_reference, p.ibft_reference, p.cheque_number
      FROM public.payments p
      JOIN public.receivables r ON r.id = p.receivable_id
      WHERE r.deal_id = p_deal_id
        AND (p_exclude_payment_id IS NULL OR p.id <> p_exclude_payment_id)
      UNION ALL
      SELECT (p_new_payment->>'id')::uuid,
             (p_new_payment->>'amount')::numeric(14,2),
             (p_new_payment->>'payment_date')::date,
             COALESCE((p_new_payment->>'created_at')::timestamptz, now()),
             (p_new_payment->>'payment_method')::public.payment_method_type,
             p_new_payment->>'transaction_reference',
             p_new_payment->>'ibft_reference',
             p_new_payment->>'cheque_number'
      WHERE p_new_payment IS NOT NULL
    ) q
    ORDER BY q.payment_date, q.created_at, q.id
  LOOP
    remaining := payment.amount;

    FOR inst IN
      SELECT *
      FROM public.deal_installments
      WHERE deal_id = p_deal_id
        AND deleted_at IS NULL
      ORDER BY installment_number
      FOR UPDATE
    LOOP
      EXIT WHEN remaining <= 0;

      due_amount := GREATEST(0, inst.amount - inst.paid_amount);
      applied := LEAST(remaining, due_amount);
      IF applied > 0 THEN
        new_paid := inst.paid_amount + applied;
        fully_paid := new_paid >= inst.amount;

        UPDATE public.deal_installments
        SET paid_amount = new_paid,
            payment_status = CASE
              WHEN fully_paid THEN 'paid'
              WHEN new_paid > 0 THEN 'partial'
              ELSE 'due'
            END,
            collection_status = CASE
              WHEN fully_paid THEN 'paid'
              WHEN new_paid > 0 THEN 'partial'
              ELSE 'due'
            END,
            paid_date = payment.payment_date,
            payment_receive_date = COALESCE(inst.payment_receive_date, payment.payment_date),
            tagged_month = CASE
              WHEN fully_paid THEN
                CASE
                  WHEN inst.tagged_manually THEN inst.tagged_month
                  ELSE EXTRACT(MONTH FROM payment.payment_date)::int
                END
              ELSE NULL
            END,
            tagged_year = CASE
              WHEN fully_paid THEN
                CASE
                  WHEN inst.tagged_manually THEN inst.tagged_year
                  ELSE EXTRACT(YEAR FROM payment.payment_date)::int
                END
              ELSE NULL
            END,
            tagged_manually = CASE
              WHEN fully_paid THEN inst.tagged_manually
              ELSE false
            END,
            payment_mode = COALESCE(
              NULLIF(inst.payment_mode, ''),
              CASE payment.payment_method
                WHEN 'ibft' THEN 'IBFT'
                WHEN 'bank_transfer' THEN 'Bank Transfer'
                WHEN 'cheque' THEN 'Cheque'
                WHEN 'cash' THEN 'Cash'
                WHEN 'online' THEN 'Online Transfer'
                ELSE 'Other'
              END
            ),
            transaction_reference = COALESCE(
              NULLIF(inst.transaction_reference, ''),
              NULLIF(payment.transaction_reference, ''),
              NULLIF(payment.ibft_reference, ''),
              NULLIF(payment.cheque_number, '')
            ),
            payment_reference = COALESCE(
              NULLIF(inst.payment_reference, ''),
              NULLIF(payment.transaction_reference, ''),
              NULLIF(payment.ibft_reference, ''),
              NULLIF(payment.cheque_number, '')
            ),
            updated_at = now()
        WHERE id = inst.id;

        remaining := remaining - applied;
      END IF;
    END LOOP;
  END LOOP;

  -- A tag only belongs to a fully paid row. Clear any stale manual tag left on
  -- rows that were reset but did not receive enough payment to be fully paid.
  UPDATE public.deal_installments
  SET tagged_month = NULL,
      tagged_year = NULL,
      tagged_manually = false
  WHERE deal_id = p_deal_id
    AND deleted_at IS NULL
    AND payment_status <> 'paid'
    AND (
      tagged_month IS NOT NULL
      OR tagged_year IS NOT NULL
      OR tagged_manually
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.sync_deal_installments(uuid, uuid, jsonb)
  FROM PUBLIC, anon, authenticated;
