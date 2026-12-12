-- 0040 — Reimbursement workflow columns (idempotent)
--
-- The Supabase baseline already creates these columns and the RMB request-code
-- trigger. Local/drizzle-only databases can be missing either, so every step is
-- guarded. `reviewed_by` / `paid_by` / `created_by` referenced auth.users in the
-- baseline; this app authenticates with Clerk and stores users in profiles, so
-- those cross-schema FKs are dropped (the uuid values are kept).

CREATE SEQUENCE IF NOT EXISTS public.reimbursement_seq START 1;

ALTER TABLE public.reimbursements
  ADD COLUMN IF NOT EXISTS category_id uuid,
  ADD COLUMN IF NOT EXISTS attachment_url text,
  ADD COLUMN IF NOT EXISTS remarks text,
  ADD COLUMN IF NOT EXISTS submitted_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS reviewed_by uuid,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS rejection_reason text,
  ADD COLUMN IF NOT EXISTS paid_at timestamptz,
  ADD COLUMN IF NOT EXISTS paid_by uuid,
  ADD COLUMN IF NOT EXISTS payment_method text,
  ADD COLUMN IF NOT EXISTS payment_reference text,
  ADD COLUMN IF NOT EXISTS created_by uuid,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.reimbursements
  DROP CONSTRAINT IF EXISTS reimbursements_created_by_fkey,
  DROP CONSTRAINT IF EXISTS reimbursements_reviewed_by_fkey,
  DROP CONSTRAINT IF EXISTS reimbursements_paid_by_fkey;

CREATE INDEX IF NOT EXISTS idx_reimbursements_employee
  ON public.reimbursements (employee_id, created_at DESC);

-- Request code: keep the baseline trigger if present, otherwise a default so a
-- plain INSERT can never violate the NOT NULL/UNIQUE constraint.
CREATE OR REPLACE FUNCTION public.tg_reimb_code()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.request_code IS NULL OR NEW.request_code = '' THEN
    NEW.request_code := 'RMB-' || to_char(now(), 'YYYY') || '-' ||
      lpad(nextval('public.reimbursement_seq')::text, 6, '0');
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.tg_reimb_code() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS reimb_set_code ON public.reimbursements;
CREATE TRIGGER reimb_set_code BEFORE INSERT ON public.reimbursements
FOR EACH ROW EXECUTE FUNCTION public.tg_reimb_code();
