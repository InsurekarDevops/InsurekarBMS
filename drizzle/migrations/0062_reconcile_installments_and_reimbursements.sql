-- 0062 - Keep deal instalments, live payments and the Accounts ledger in sync;
-- post paid staff reimbursements to the expense/payable ledger.
--
-- Source of truth after this migration:
--   * payments -> receivables + legacy installments + deal_installments (FIFO)
--   * won deals' deal_installments total must match the deal gross premium
--     (and the receivable/invoice they were raised against)
--   * paid reimbursements -> expenses -> payables (via tg_expense_to_payable)
--
-- Idempotent: every data repair is guarded / keyed so re-running this file
-- cannot duplicate payments, expenses or payables.

-- ---------------------------------------------------------------------------
-- 1. Replay applied payments into deal_installments (FIFO, oldest first).
--    Called by payment triggers. Before replaying it clears the derived paid
--    fields on the plan, then assigns every recorded payment in chronological
--    order so the plan always reflects actual money received.
-- ---------------------------------------------------------------------------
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
  UPDATE public.deal_installments
  SET paid_amount = 0,
      payment_status = 'due',
      collection_status = 'due',
      paid_date = NULL,
      tagged_month = NULL,
      tagged_year = NULL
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
              WHEN fully_paid THEN EXTRACT(MONTH FROM payment.payment_date)::int
              ELSE NULL
            END,
            tagged_year = CASE
              WHEN fully_paid THEN EXTRACT(YEAR FROM payment.payment_date)::int
              ELSE NULL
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

REVOKE ALL ON FUNCTION public.sync_deal_installments(uuid, uuid, jsonb)
  FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Payment apply/reverse triggers now update both the legacy receivable
--    schedule and the deal's live instalment plan.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_payment_apply()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  r public.receivables%ROWTYPE;
  d public.deals%ROWTYPE;
  remaining numeric(14,2);
  inst RECORD;
  apply numeric(14,2);
  new_paid numeric(14,2);
  new_out numeric(14,2);
  new_status public.receivable_status;
  do_pct numeric(6,3);
  tl_pct numeric(6,3);
  do_amount numeric(14,2);
  tl_amount numeric(14,2);
BEGIN
  SELECT * INTO r FROM public.receivables WHERE id = NEW.receivable_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Receivable not found'; END IF;

  remaining := NEW.amount;

  -- Allocate to specific installment first
  IF NEW.installment_id IS NOT NULL THEN
    FOR inst IN SELECT * FROM public.installments WHERE id = NEW.installment_id FOR UPDATE LOOP
      apply := LEAST(remaining, inst.remaining_amount);
      UPDATE public.installments SET
        paid_amount = paid_amount + apply,
        remaining_amount = remaining_amount - apply,
        status = CASE WHEN (remaining_amount - apply) <= 0 THEN 'paid'::installment_status
                      WHEN (paid_amount + apply) > 0 THEN 'partial'::installment_status
                      ELSE status END,
        paid_at = CASE WHEN (remaining_amount - apply) <= 0 THEN now() ELSE paid_at END
      WHERE id = inst.id;
      remaining := remaining - apply;
    END LOOP;
  END IF;

  -- Then FIFO to remaining installments
  FOR inst IN SELECT * FROM public.installments WHERE receivable_id = r.id AND remaining_amount > 0 ORDER BY installment_number FOR UPDATE LOOP
    EXIT WHEN remaining <= 0;
    apply := LEAST(remaining, inst.remaining_amount);
    UPDATE public.installments SET
      paid_amount = paid_amount + apply,
      remaining_amount = remaining_amount - apply,
      status = CASE WHEN (remaining_amount - apply) <= 0 THEN 'paid'::installment_status
                    ELSE 'partial'::installment_status END,
      paid_at = CASE WHEN (remaining_amount - apply) <= 0 THEN now() ELSE paid_at END
    WHERE id = inst.id;
    remaining := remaining - apply;
  END LOOP;

  new_paid := r.paid_amount + NEW.amount;
  new_out := GREATEST(0, r.total_amount - new_paid);
  new_status := CASE
    WHEN new_out <= 0 THEN 'paid'::receivable_status
    WHEN new_paid > 0 THEN 'partial'::receivable_status
    ELSE 'open'::receivable_status
  END;

  UPDATE public.receivables SET
    paid_amount = new_paid,
    outstanding_amount = new_out,
    status = new_status,
    fully_paid_at = CASE WHEN new_out <= 0 THEN now() ELSE fully_paid_at END
  WHERE id = r.id;

  -- Mirror the receipt into the deal's live instalment plan.
  PERFORM public.sync_deal_installments(r.deal_id, NULL, NULL);

  INSERT INTO public.accounts_audit_log(entity_type, entity_id, action, actor_id, new_value)
  VALUES ('payment', NEW.id, 'create', auth.uid(),
    jsonb_build_object('receivable_id', r.id, 'amount', NEW.amount, 'method', NEW.payment_method));

  -- Generate payables on full payment
  IF new_out <= 0 THEN
    SELECT * INTO d FROM public.deals WHERE id = r.deal_id;

    -- DO payable
    IF r.assigned_do_id IS NOT NULL THEN
      SELECT COALESCE(commission_share_percentage,0) INTO do_pct FROM public.profiles WHERE id = r.assigned_do_id;
      do_amount := round(COALESCE(d.commission_after_tax,0) * COALESCE(do_pct,0) / 100.0, 2);
      IF do_amount > 0 THEN
        INSERT INTO public.commission_payables (receivable_id, deal_id, beneficiary_id, beneficiary_role, commission_amount)
        VALUES (r.id, d.id, r.assigned_do_id, 'do', do_amount)
        ON CONFLICT (receivable_id, beneficiary_id, beneficiary_role) DO NOTHING;
      END IF;
    END IF;

    -- TL payable
    IF r.team_lead_id IS NOT NULL AND r.team_lead_id <> COALESCE(r.assigned_do_id, '00000000-0000-0000-0000-000000000000'::uuid) THEN
      SELECT COALESCE(commission_share_percentage,0) INTO tl_pct FROM public.profiles WHERE id = r.team_lead_id;
      tl_amount := round(COALESCE(d.commission_after_tax,0) * COALESCE(tl_pct,0) / 100.0, 2);
      IF tl_amount > 0 THEN
        INSERT INTO public.commission_payables (receivable_id, deal_id, beneficiary_id, beneficiary_role, commission_amount)
        VALUES (r.id, d.id, r.team_lead_id, 'team_lead', tl_amount)
        ON CONFLICT (receivable_id, beneficiary_id, beneficiary_role) DO NOTHING;
      END IF;
    END IF;

    INSERT INTO public.accounts_audit_log(entity_type, entity_id, action, actor_id, new_value)
    VALUES ('receivable', r.id, 'mark_paid', auth.uid(), jsonb_build_object('paid_amount', new_paid));
  END IF;

  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.tg_payment_correct()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  r public.receivables%ROWTYPE;
  payment record; inst record; cp record;
  alloc jsonb := '{}'::jsonb; old_alloc jsonb := '{}'::jsonb;
  pass integer; remaining numeric; applied numeric; paid numeric; total_paid numeric;
  baseline numeric; new_out numeric; old_sum numeric; full_date timestamptz;
  d public.deals%ROWTYPE; pct numeric; commission_amount numeric;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.amount IS NOT DISTINCT FROM OLD.amount
    AND NEW.receivable_id IS NOT DISTINCT FROM OLD.receivable_id
    AND NEW.installment_id IS NOT DISTINCT FROM OLD.installment_id THEN RETURN NEW; END IF;
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'management')) THEN
    RAISE EXCEPTION 'Only admin and management may correct applied payments';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.receivable_id IS DISTINCT FROM OLD.receivable_id THEN
    RAISE EXCEPTION 'Delete the old payment and add it to the correct receivable; receivable reassignment cannot be applied in one correction';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.amount < 0 THEN RAISE EXCEPTION 'Payment amount cannot be negative'; END IF;
  SELECT * INTO r FROM public.receivables WHERE id = OLD.receivable_id FOR UPDATE;
  -- Cascading deletion of the parent must not reconstruct a removed receivable.
  IF NOT FOUND THEN IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RAISE EXCEPTION 'Receivable not found'; END IF; END IF;
  PERFORM id FROM public.installments WHERE receivable_id=r.id ORDER BY installment_number FOR UPDATE;
  SELECT COALESCE(sum(amount),0) INTO old_sum FROM public.payments WHERE receivable_id=r.id;
  baseline := r.paid_amount - old_sum;
  IF baseline < 0 THEN RAISE EXCEPTION 'Payment correction blocked: recorded payments and receivable balance disagree; reconcile the balance first'; END IF;
  FOR pass IN 1..2 LOOP
    alloc := '{}'::jsonb;
    FOR payment IN
      SELECT q.* FROM (
        SELECT p.id, p.amount, p.installment_id, p.created_at FROM public.payments p
          WHERE p.receivable_id=r.id AND (pass=1 OR p.id<>OLD.id)
        UNION ALL
        SELECT NEW.id, NEW.amount, NEW.installment_id, NEW.created_at
          WHERE pass=2 AND TG_OP='UPDATE'
      ) q ORDER BY q.created_at,q.id
    LOOP
      remaining := payment.amount;
      IF payment.installment_id IS NOT NULL THEN
        FOR inst IN SELECT * FROM public.installments WHERE id=payment.installment_id AND receivable_id=r.id LOOP
          paid := COALESCE((alloc->>inst.id::text)::numeric,0);
          applied := LEAST(remaining,GREATEST(0,inst.amount-paid));
          alloc := jsonb_set(alloc,ARRAY[inst.id::text],to_jsonb(paid+applied));
          remaining := remaining-applied;
        END LOOP;
      END IF;
      FOR inst IN SELECT * FROM public.installments WHERE receivable_id=r.id ORDER BY installment_number LOOP
        EXIT WHEN remaining<=0;
        paid := COALESCE((alloc->>inst.id::text)::numeric,0);
        applied := LEAST(remaining,GREATEST(0,inst.amount-paid));
        alloc := jsonb_set(alloc,ARRAY[inst.id::text],to_jsonb(paid+applied));
        remaining := remaining-applied;
      END LOOP;
    END LOOP;
    IF pass=1 THEN old_alloc:=alloc; END IF;
  END LOOP;
  FOR inst IN SELECT * FROM public.installments WHERE receivable_id=r.id LOOP
    IF inst.paid_amount <> COALESCE((old_alloc->>inst.id::text)::numeric,0)
      OR inst.remaining_amount <> GREATEST(0,inst.amount-inst.paid_amount) THEN
      RAISE EXCEPTION 'Payment correction blocked: accounting instalment % contains separate manual adjustments; reconcile those before changing an applied payment', inst.installment_number;
    END IF;
  END LOOP;
  total_paid := baseline + old_sum - OLD.amount;
  IF TG_OP='UPDATE' THEN total_paid:=total_paid+NEW.amount; END IF;
  new_out:=GREATEST(0,r.total_amount-total_paid);
  IF new_out>0 AND EXISTS(SELECT 1 FROM public.commission_payables c WHERE c.receivable_id=r.id AND (c.status='paid' OR c.paid_date IS NOT NULL)) THEN
    RAISE EXCEPTION 'Payment correction blocked: a linked commission is already paid; correct that settlement first';
  END IF;
  IF new_out>0 AND EXISTS(SELECT 1 FROM public.payables p JOIN public.commission_payables c ON c.id=p.commission_payable_id WHERE c.receivable_id=r.id AND p.paid_amount>0) THEN
    RAISE EXCEPTION 'Payment correction blocked: a linked payable has already been paid; correct that settlement first';
  END IF;
  FOR inst IN SELECT * FROM public.installments WHERE receivable_id=r.id LOOP
    paid:=COALESCE((alloc->>inst.id::text)::numeric,0);
    UPDATE public.installments SET paid_amount=paid, remaining_amount=GREATEST(0,amount-paid),
      status=CASE WHEN amount-paid<=0 THEN 'paid'::public.installment_status WHEN paid>0 THEN 'partial'::public.installment_status WHEN due_date<current_date THEN 'overdue'::public.installment_status ELSE 'pending'::public.installment_status END,
      paid_at=CASE WHEN amount-paid<=0 THEN COALESCE(paid_at,now()) ELSE NULL END
      WHERE id=inst.id;
  END LOOP;
  UPDATE public.receivables SET paid_amount=total_paid,outstanding_amount=new_out,
    status=CASE WHEN new_out<=0 THEN 'paid'::public.receivable_status WHEN total_paid>0 THEN 'partial'::public.receivable_status ELSE 'open'::public.receivable_status END,
    fully_paid_at=CASE WHEN new_out<=0 THEN COALESCE(fully_paid_at,now()) ELSE NULL END WHERE id=r.id;
  -- Keep the deal's live plan in sync with the corrected payment set.
  PERFORM public.sync_deal_installments(
    r.deal_id,
    OLD.id,
    CASE WHEN TG_OP='UPDATE' THEN to_jsonb(NEW) ELSE NULL END
  );
  IF new_out>0 THEN
    DELETE FROM public.payables p USING public.commission_payables c WHERE p.commission_payable_id=c.id AND c.receivable_id=r.id AND p.paid_amount=0;
    DELETE FROM public.commission_payables WHERE receivable_id=r.id AND status<>'paid' AND paid_date IS NULL;
  ELSIF r.outstanding_amount>0 THEN
    SELECT * INTO d FROM public.deals WHERE id=r.deal_id;
    IF r.assigned_do_id IS NOT NULL THEN
      SELECT COALESCE(commission_share_percentage,0) INTO pct FROM public.profiles WHERE id=r.assigned_do_id;
      commission_amount:=round(COALESCE(d.commission_after_tax,0)*COALESCE(pct,0)/100.0,2);
      IF commission_amount>0 THEN INSERT INTO public.commission_payables(receivable_id,deal_id,beneficiary_id,beneficiary_role,commission_amount)
        VALUES(r.id,d.id,r.assigned_do_id,'do',commission_amount) ON CONFLICT(receivable_id,beneficiary_id,beneficiary_role) DO NOTHING; END IF;
    END IF;
    IF r.team_lead_id IS NOT NULL AND r.team_lead_id<>COALESCE(r.assigned_do_id,'00000000-0000-0000-0000-000000000000'::uuid) THEN
      SELECT COALESCE(commission_share_percentage,0) INTO pct FROM public.profiles WHERE id=r.team_lead_id;
      commission_amount:=round(COALESCE(d.commission_after_tax,0)*COALESCE(pct,0)/100.0,2);
      IF commission_amount>0 THEN INSERT INTO public.commission_payables(receivable_id,deal_id,beneficiary_id,beneficiary_role,commission_amount)
        VALUES(r.id,d.id,r.team_lead_id,'team_lead',commission_amount) ON CONFLICT(receivable_id,beneficiary_id,beneficiary_role) DO NOTHING; END IF;
    END IF;
  END IF;
  INSERT INTO public.accounts_audit_log(entity_type,entity_id,action,actor_id,old_value,new_value)
    VALUES('payment',OLD.id,lower(TG_OP),auth.uid(),to_jsonb(OLD),CASE WHEN TG_OP='UPDATE' THEN to_jsonb(NEW) ELSE NULL END);
  IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $function$;

-- ---------------------------------------------------------------------------
-- 3. Reimbursement -> expense link (unique, so paying a claim twice cannot
--    double-post the expense or its payable).
-- ---------------------------------------------------------------------------
ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS reimbursement_id uuid;

DO $fk$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.expenses'::regclass
      AND conname = 'expenses_reimbursement_id_fkey'
  ) THEN
    EXECUTE 'ALTER TABLE public.expenses
      ADD CONSTRAINT expenses_reimbursement_id_fkey
      FOREIGN KEY (reimbursement_id)
      REFERENCES public.reimbursements(id)
      ON DELETE SET NULL';
  END IF;
END
$fk$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_expenses_reimbursement
  ON public.expenses (reimbursement_id)
  WHERE reimbursement_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 4. Repair the eight won deals whose plan was disconnected from receipts:
--    DEAL-001003, 001004, 001007, 001010, 001040, 001058, 001076, 001277.
--    - bring receivable/invoice/legacy schedule to the deal gross premium
--    - rebalance plan amounts that did not add up to the gross premium
--    - replay the plan's recorded collections as real payments, which the
--      payment trigger then applies to receivables/legacy/deal_installments.
-- ---------------------------------------------------------------------------
DO $repair$
DECLARE
  d record;
  r record;
  row_rec record;
  n int;
  idx int;
  share numeric(14,2);
  last_share numeric(14,2);
  net_share numeric(14,2);
  last_net numeric(14,2);
  new_under_total numeric(14,2);
  under_share numeric(14,2);
  last_under numeric(14,2);
  target_total numeric(14,2);
  paid_so_far numeric(14,2);
  gap numeric(14,2);
  snapshot jsonb;
  item jsonb;
  row_collected numeric(14,2);
  pay_amt numeric(14,2);
  pay_date date;
  pay_method public.payment_method_type;
  pay_ref text;
  v_actor uuid;
  v_receivable_id uuid;
  v_receivable_number text;
  v_deal_id uuid;
  v_won_date date;
  v_start_date date;
BEGIN
  -- 4a. Receivable / invoice / legacy installment total must equal deal gross.
  FOR d IN
    SELECT dl.id, dl.deal_number, dl.gross_premium
    FROM public.deals dl
    JOIN public.receivables rc ON rc.deal_id = dl.id
    WHERE dl.deal_number IN (
      'DEAL-001003','DEAL-001004','DEAL-001007','DEAL-001010',
      'DEAL-001040','DEAL-001058','DEAL-001076','DEAL-001277'
    )
      AND dl.gross_premium > 0
  LOOP
    UPDATE public.receivables rc
    SET total_amount = d.gross_premium,
        outstanding_amount = GREATEST(0, d.gross_premium - rc.paid_amount),
        status = CASE
          WHEN GREATEST(0, d.gross_premium - rc.paid_amount) <= 0 THEN 'paid'::public.receivable_status
          WHEN rc.paid_amount > 0 THEN 'partial'::public.receivable_status
          ELSE 'open'::public.receivable_status
        END
    WHERE rc.deal_id = d.id
      AND rc.total_amount <> d.gross_premium;

    UPDATE public.invoices inv
    SET total_amount = d.gross_premium,
        updated_at = now()
    FROM public.receivables rc
    WHERE inv.receivable_id = rc.id
      AND rc.deal_id = d.id
      AND inv.total_amount <> d.gross_premium;

    UPDATE public.installments ins
    SET amount = d.gross_premium,
        remaining_amount = GREATEST(0, d.gross_premium - ins.paid_amount),
        status = CASE
          WHEN d.gross_premium - ins.paid_amount <= 0 THEN 'paid'::public.installment_status
          WHEN ins.paid_amount > 0 THEN 'partial'::public.installment_status
          WHEN ins.due_date < current_date THEN 'overdue'::public.installment_status
          ELSE 'pending'::public.installment_status
        END,
        updated_at = now()
    FROM public.receivables rc
    WHERE ins.receivable_id = rc.id
      AND rc.deal_id = d.id
      AND ins.amount <> d.gross_premium;
  END LOOP;

  -- 4b. Plan rows whose gross amounts did not add up to the deal gross are
  --     rebalanced evenly across the existing periods; net/underwritten values
  --     follow the corrected gross split.
  FOR d IN
    SELECT dl.id,
           dl.gross_premium,
           dl.net_premium,
           COALESCE(dl.underwritten_premium, 0) AS underwritten_premium,
           COUNT(di.id)::int AS row_count,
           COALESCE(SUM(di.amount), 0) AS plan_sum
    FROM public.deals dl
    JOIN public.receivables rc ON rc.deal_id = dl.id
    JOIN public.deal_installments di
      ON di.deal_id = dl.id
     AND di.deleted_at IS NULL
    WHERE dl.deal_number IN (
      'DEAL-001003','DEAL-001004','DEAL-001007','DEAL-001010',
      'DEAL-001040','DEAL-001058','DEAL-001076','DEAL-001277'
    )
      AND dl.gross_premium > 0
    GROUP BY dl.id, dl.gross_premium, dl.net_premium, dl.underwritten_premium
    HAVING COUNT(di.id) > 0
       AND ABS(COALESCE(SUM(di.amount), 0) - dl.gross_premium) > 0.01
  LOOP
    n := d.row_count;
    share := trunc(d.gross_premium / n, 2);
    last_share := d.gross_premium - (share * (n - 1));
    net_share := trunc(COALESCE(d.net_premium, 0) / n, 2);
    last_net := COALESCE(d.net_premium, 0) - (net_share * (n - 1));

    IF d.underwritten_premium > 0 AND d.plan_sum > 0 THEN
      new_under_total := round(d.underwritten_premium * d.gross_premium / d.plan_sum, 2);
      under_share := trunc(new_under_total / n, 2);
      last_under := new_under_total - (under_share * (n - 1));
      UPDATE public.deals
      SET underwritten_premium = new_under_total,
          updated_at = now()
      WHERE id = d.id
        AND underwritten_premium IS DISTINCT FROM new_under_total;
    ELSE
      new_under_total := 0;
      under_share := 0;
      last_under := 0;
    END IF;

    idx := 0;
    FOR row_rec IN
      SELECT di.id
      FROM public.deal_installments di
      WHERE di.deal_id = d.id
        AND di.deleted_at IS NULL
      ORDER BY di.installment_number
    LOOP
      idx := idx + 1;
      UPDATE public.deal_installments
      SET amount = CASE WHEN idx = n THEN last_share ELSE share END,
          gross_premium = CASE WHEN idx = n THEN last_share ELSE share END,
          net_premium = CASE WHEN idx = n THEN last_net ELSE net_share END,
          underwritten_amount = CASE
            WHEN new_under_total > 0 THEN
              CASE WHEN idx = n THEN last_under ELSE under_share END
            ELSE underwritten_amount
          END,
          updated_at = now()
      WHERE id = row_rec.id;
    END LOOP;
  END LOOP;

  -- 4c. Convert recorded collections in each plan into real `payments` rows.
  --     The payment trigger updates receivables, legacy installments and the
  --     plan itself; remaining gap is checked so re-runs insert nothing.
  FOR d IN
    SELECT dl.id,
           dl.gross_premium,
           dl.won_date,
           dl.policy_start_date,
           rc.id AS receivable_id,
           rc.receivable_number,
           rc.total_amount
    FROM public.deals dl
    JOIN public.receivables rc ON rc.deal_id = dl.id
    WHERE dl.deal_number IN (
      'DEAL-001003','DEAL-001004','DEAL-001007','DEAL-001010',
      'DEAL-001040','DEAL-001058','DEAL-001076','DEAL-001277'
    )
      AND dl.gross_premium > 0
  LOOP
    v_deal_id := d.id;
    v_receivable_id := d.receivable_id;
    v_receivable_number := d.receivable_number;
    v_won_date := d.won_date;
    v_start_date := d.policy_start_date;

    SELECT COALESCE(SUM(
      CASE
        WHEN di.paid_amount > 0 THEN di.paid_amount
        WHEN di.payment_status = 'paid' THEN di.amount
        ELSE 0
      END
    ), 0)
    INTO target_total
    FROM public.deal_installments di
    WHERE di.deal_id = v_deal_id
      AND di.deleted_at IS NULL;

    target_total := LEAST(target_total, d.total_amount);

    SELECT COALESCE(SUM(p.amount), 0)
    INTO paid_so_far
    FROM public.payments p
    WHERE p.receivable_id = v_receivable_id;

    gap := target_total - paid_so_far;
    IF gap <= 0 THEN
      CONTINUE;
    END IF;

    IF paid_so_far = 0 THEN
      SELECT jsonb_agg(
        jsonb_build_object(
          'installment_number', di.installment_number,
          'paid_amount', di.paid_amount,
          'payment_status', di.payment_status,
          'amount', di.amount,
          'paid_date', di.paid_date,
          'payment_receive_date', di.payment_receive_date,
          'payment_mode', di.payment_mode,
          'transaction_reference', di.transaction_reference,
          'payment_reference', di.payment_reference,
          'created_by', di.created_by
        )
        ORDER BY di.installment_number
      )
      INTO snapshot
      FROM (
        SELECT di.*
        FROM public.deal_installments di
        WHERE di.deal_id = v_deal_id
          AND di.deleted_at IS NULL
          AND (di.paid_amount > 0 OR di.payment_status = 'paid')
        ORDER BY di.installment_number
      ) di;

      IF snapshot IS NOT NULL THEN
        FOR item IN SELECT value FROM jsonb_array_elements(snapshot) LOOP
          EXIT WHEN gap <= 0.005;

          row_collected := CASE
            WHEN COALESCE((item->>'paid_amount')::numeric, 0) > 0
              THEN (item->>'paid_amount')::numeric
            WHEN item->>'payment_status' = 'paid'
              THEN COALESCE((item->>'amount')::numeric, 0)
            ELSE 0
          END;
          pay_amt := LEAST(row_collected, gap);
          IF pay_amt <= 0 THEN
            CONTINUE;
          END IF;

          pay_date := COALESCE(
            NULLIF(item->>'paid_date', '')::date,
            NULLIF(item->>'payment_receive_date', '')::date,
            v_won_date,
            v_start_date,
            current_date
          );

          pay_method := (
            CASE
              WHEN lower(COALESCE(item->>'payment_mode', '')) LIKE '%cheque%'
                OR lower(COALESCE(item->>'payment_mode', '')) LIKE '%check%' THEN 'cheque'
              WHEN lower(COALESCE(item->>'payment_mode', '')) LIKE '%ibft%' THEN 'ibft'
              WHEN lower(COALESCE(item->>'payment_mode', '')) LIKE '%online%'
                OR lower(COALESCE(item->>'payment_mode', '')) LIKE '%card%' THEN 'online'
              WHEN lower(COALESCE(item->>'payment_mode', '')) LIKE '%cash%' THEN 'cash'
              WHEN lower(COALESCE(item->>'payment_mode', '')) LIKE '%bank%' THEN 'bank_transfer'
              ELSE 'other'
            END
          )::public.payment_method_type;

          pay_ref := COALESCE(
            NULLIF(item->>'transaction_reference', ''),
            NULLIF(item->>'payment_reference', '')
          );

          v_actor := NULLIF(item->>'created_by', '')::uuid;
          IF v_actor IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_actor) THEN
            v_actor := NULL;
          END IF;

          INSERT INTO public.payments (
            receivable_id, amount, payment_date, payment_method,
            transaction_reference, received_by, notes
          ) VALUES (
            v_receivable_id, pay_amt, pay_date, pay_method,
            pay_ref, v_actor,
            'Reconciled from deal instalment plan #' ||
              (item->>'installment_number') || ' (' || v_receivable_number || ')'
          );

          gap := gap - pay_amt;
        END LOOP;
      END IF;
    END IF;

    -- Fallback when only part of the target was represented by paid rows or
    -- when a few payments already existed before the repair: post the gap as
    -- one dated receipt using the latest plan evidence.
    IF gap > 0.01 THEN
      SELECT COALESCE(MAX(COALESCE(di.paid_date, di.payment_receive_date)), v_won_date, v_start_date, current_date)
      INTO pay_date
      FROM public.deal_installments di
      WHERE di.deal_id = v_deal_id
        AND di.deleted_at IS NULL;

      SELECT COALESCE(
        NULLIF(di.transaction_reference, ''),
        NULLIF(di.payment_reference, '')
      )
      INTO pay_ref
      FROM public.deal_installments di
      WHERE di.deal_id = v_deal_id
        AND di.deleted_at IS NULL
        AND (di.transaction_reference IS NOT NULL OR di.payment_reference IS NOT NULL)
      ORDER BY di.installment_number DESC
      LIMIT 1;

      INSERT INTO public.payments (
        receivable_id, amount, payment_date, payment_method,
        transaction_reference, notes
      ) VALUES (
        v_receivable_id, gap, pay_date, 'bank_transfer', pay_ref,
        'Reconciled difference from deal instalment plan (' || v_receivable_number || ')'
      );
    END IF;
  END LOOP;
END
$repair$;

-- ---------------------------------------------------------------------------
-- 5. Backfill paid reimbursement claims into the expense ledger exactly once.
--    tg_expense_to_payable then creates the paid expense payable row.
-- ---------------------------------------------------------------------------
INSERT INTO public.expenses (
  expense_code,
  reimbursement_id,
  category_id,
  amount,
  tax_amount,
  vendor,
  payment_method,
  payment_date,
  expense_date,
  attachment_url,
  approval_status,
  approved_by,
  created_by,
  remarks
)
SELECT
  'EXP-' || r.request_code,
  r.id,
  COALESCE(claim_cat.id, system_cat.id),
  r.amount,
  0,
  COALESCE(emp.full_name, emp.email, 'Employee'),
  r.payment_method,
  COALESCE((r.paid_at AT TIME ZONE 'Asia/Karachi')::date, r.expense_date),
  r.expense_date,
  r.attachment_url,
  'paid',
  COALESCE(reviewer.id, payer.id),
  COALESCE(creator.id, payer.id, emp.id),
  'Reimbursement ' || r.request_code || ': ' || r.description ||
    CASE WHEN NULLIF(r.remarks, '') IS NOT NULL
      THEN E'\nRemarks: ' || r.remarks
      ELSE ''
    END
FROM public.reimbursements r
LEFT JOIN public.profiles emp ON emp.id = r.employee_id
LEFT JOIN public.profiles reviewer ON reviewer.id = r.reviewed_by
LEFT JOIN public.profiles payer ON payer.id = r.paid_by
LEFT JOIN public.profiles creator ON creator.id = r.created_by
LEFT JOIN public.expense_categories claim_cat ON claim_cat.id = r.category_id
LEFT JOIN LATERAL (
  SELECT ec.id
  FROM public.expense_categories ec
  WHERE ec.slug = 'reimbursement'
  ORDER BY ec.created_at
  LIMIT 1
) system_cat ON true
WHERE r.status = 'paid'
  AND NOT EXISTS (
    SELECT 1 FROM public.expenses e WHERE e.reimbursement_id = r.id
  )
ON CONFLICT (reimbursement_id) WHERE reimbursement_id IS NOT NULL DO NOTHING;
