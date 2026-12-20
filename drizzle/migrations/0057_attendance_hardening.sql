-- Attendance hardening (append-only audit trail, chain integrity, role/RLS tightening).
--
-- Follow-up to 0054_attendance_system.sql. Idempotent: safe to re-run.
-- Legacy public.employee_attendance is frozen as a migration-era archive; payroll
-- now reads public.attendance_records + public.attendance_corrections.

-- 1) Corrections carry a canonical effective-status vocabulary and the audit
--    rows themselves are insert-only (no UPDATE / DELETE, ever).
ALTER TABLE public.attendance_corrections
  DROP CONSTRAINT IF EXISTS attendance_corrections_new_status_check;
ALTER TABLE public.attendance_corrections
  ADD CONSTRAINT attendance_corrections_new_status_check
  CHECK (new_status IN ('present', 'absent', 'half_day', 'leave'));

-- 2) Access log gains the manager sheet-view action alongside snapshot view / export.
ALTER TABLE public.attendance_access_logs
  DROP CONSTRAINT IF EXISTS attendance_access_logs_action_check;
ALTER TABLE public.attendance_access_logs
  ADD CONSTRAINT attendance_access_logs_action_check
  CHECK (action IN ('view_snapshot', 'view_records', 'export_sheet'));

-- 3) Shared append-only guard for audit tables (attendance_records keeps its own
--    trigger because the retention purge may clear the snapshot pointer).
CREATE OR REPLACE FUNCTION public.tg_attendance_audit_append_only()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Attendance audit records are append-only and cannot be modified or deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_attendance_corrections_immutable ON public.attendance_corrections;
CREATE TRIGGER trg_attendance_corrections_immutable
  BEFORE UPDATE OR DELETE ON public.attendance_corrections
  FOR EACH ROW EXECUTE FUNCTION public.tg_attendance_audit_append_only();

DROP TRIGGER IF EXISTS trg_attendance_access_logs_immutable ON public.attendance_access_logs;
CREATE TRIGGER trg_attendance_access_logs_immutable
  BEFORE UPDATE OR DELETE ON public.attendance_access_logs
  FOR EACH ROW EXECUTE FUNCTION public.tg_attendance_audit_append_only();

-- 4) A profile with attendance history must never cascade-delete the ledger.
--    deleteUserAction already falls back to soft-disable when the delete fails.
ALTER TABLE public.attendance_records
  DROP CONSTRAINT IF EXISTS attendance_records_employee_id_fkey;
ALTER TABLE public.attendance_records
  ADD CONSTRAINT attendance_records_employee_id_fkey
  FOREIGN KEY (employee_id) REFERENCES public.profiles(id) ON DELETE RESTRICT;

-- 5) Chain integrity: only one record may extend a given hash (no forks), and
--    record hashes themselves are unique.
CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_records_prev_hash
  ON public.attendance_records (prev_hash)
  WHERE prev_hash <> 'GENESIS';
CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_records_record_hash
  ON public.attendance_records (record_hash);

-- 6) Defence in depth for Supabase's default grants: the app connects as the
--    table owner, so anon/authenticated must have no direct table privileges.
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_access_logs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.attendance_records, public.attendance_corrections, public.attendance_access_logs FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.attendance_records, public.attendance_corrections, public.attendance_access_logs FROM authenticated;
  END IF;
END;
$$;
