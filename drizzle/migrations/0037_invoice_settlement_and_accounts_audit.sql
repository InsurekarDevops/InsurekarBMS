-- 0037: Invoice settlement fields + accounts audit log
--
-- Idempotent on purpose: the invoices table evolved out-of-band (0017 changed
-- `status` to TEXT and added approval columns), so every statement is guarded.

-- Settlement state for the approval workflow: draft -> pending_approval ->
-- approved -> sent -> paid. `status` is TEXT, so no enum change is required.
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS paid_date date;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS payment_reference text;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS settled_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS settled_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_invoices_paid_date ON public.invoices(paid_date);

COMMENT ON COLUMN public.invoices.paid_date IS 'Date the client settled this invoice';
COMMENT ON COLUMN public.invoices.payment_reference IS 'Bank/cheque/transaction reference for the settlement';
COMMENT ON COLUMN public.invoices.settled_by IS 'User who recorded the settlement';

-- Accounts audit log. Migration 0002 already writes to this table from the
-- payment-correction trigger, so treat it as pre-existing where it is present.
CREATE TABLE IF NOT EXISTS public.accounts_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  action text NOT NULL,
  actor_id uuid,
  old_value jsonb,
  new_value jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.accounts_audit_log ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.accounts_audit_log ADD COLUMN IF NOT EXISTS old_value jsonb;
ALTER TABLE public.accounts_audit_log ADD COLUMN IF NOT EXISTS new_value jsonb;

-- The Supabase baseline points `actor_id` at auth.users. This app authenticates
-- with Clerk and stores users in public.profiles, so that FK would reject every
-- audit row. Keep the uuid (and the trail) without the cross-schema reference.
ALTER TABLE public.accounts_audit_log
  DROP CONSTRAINT IF EXISTS accounts_audit_log_actor_id_fkey;

CREATE INDEX IF NOT EXISTS idx_accounts_audit_entity
  ON public.accounts_audit_log(entity_type, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_accounts_audit_actor
  ON public.accounts_audit_log(actor_id, created_at DESC);

GRANT SELECT, INSERT ON public.accounts_audit_log TO authenticated;
GRANT ALL ON public.accounts_audit_log TO service_role;
ALTER TABLE public.accounts_audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS accounts_audit_read ON public.accounts_audit_log;
CREATE POLICY accounts_audit_read ON public.accounts_audit_log
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'management'));

DROP POLICY IF EXISTS accounts_audit_insert ON public.accounts_audit_log;
CREATE POLICY accounts_audit_insert ON public.accounts_audit_log
  FOR INSERT TO authenticated
  WITH CHECK (true);
