-- 0068_preserve_explicit_installment_tags.sql
-- Idempotent update to public.sync_deal_installments so replaying payments
-- preserves any manually set tagged_month / tagged_year on deal_installments
-- instead of wiping and overwriting them with payment.payment_date.

CREATE OR REPLACE FUNCTION public.sync_deal_installments(
  p_deal_id uuid,
  p_exclude_payment_id uuid DEFAULT NULL::uuid,
  p_new_payment jsonb DEFAULT NULL::jsonb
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

  -- Derived collection fields are rebuilt from the payment ledger below,
  -- while preserving any explicit manual tagged_month / tagged_year.
  UPDATE public.deal_installments
  SET paid_amount = 0,
      payment_status = 'due',
      collection_status = 'due',
      paid_date = NULL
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
              WHEN fully_paid THEN COALESCE(inst.tagged_month, EXTRACT(MONTH FROM payment.payment_date)::int)
              ELSE inst.tagged_month
            END,
            tagged_year = CASE
              WHEN fully_paid THEN COALESCE(inst.tagged_year, EXTRACT(YEAR FROM payment.payment_date)::int)
              ELSE inst.tagged_year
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
END;
$function$;
