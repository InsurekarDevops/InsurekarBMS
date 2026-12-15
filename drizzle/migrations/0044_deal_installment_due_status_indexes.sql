-- 0044 - Instalment "still owed" indexes cover every unpaid status (idempotent)
--
-- 0011/0012 built their partial indexes with
--   WHERE payment_status IN ('pending', 'partial', 'overdue')
-- but the application stores an unpaid instalment as 'due' (the value the
-- payment-status control shows) and only ever writes 'paid' / 'partial' / 'due'.
-- So the due-date sweeps and the outstanding drill-down did not match these
-- indexes at all - correct results, full table scans.
--
-- The predicate is now "anything that is not paid", which covers due, pending,
-- partial and overdue without having to rewrite stored values (doing that would
-- break the status control, which selects on 'due').
--
-- Safe to run more than once: the old indexes are dropped by name, then created
-- with the widened predicate.

DROP INDEX IF EXISTS public.idx_deal_installments_pending;
CREATE INDEX IF NOT EXISTS idx_deal_installments_pending
  ON public.deal_installments (due_date ASC)
  WHERE payment_status IS DISTINCT FROM 'paid';

DROP INDEX IF EXISTS public.idx_deal_installments_active_pending;
CREATE INDEX IF NOT EXISTS idx_deal_installments_active_pending
  ON public.deal_installments (deal_id, due_date ASC)
  WHERE deleted_at IS NULL
    AND payment_status IS DISTINCT FROM 'paid';
