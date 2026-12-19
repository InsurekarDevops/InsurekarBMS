-- Tamper-evident, geofenced, live-camera Attendance System (append-only ledger).

CREATE TABLE IF NOT EXISTS public.attendance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attendance_date date NOT NULL,
  clock_in_at timestamptz NOT NULL DEFAULT now(),
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  branch_name text,
  latitude double precision,
  longitude double precision,
  accuracy_meters double precision,
  distance_meters double precision,
  verification_status text NOT NULL DEFAULT 'verified_in_zone'
    CHECK (verification_status IN ('verified_in_zone', 'flagged_weak_gps', 'flagged_no_zone')),
  public_ip text,
  user_agent text,
  snapshot_r2_key text,
  snapshot_sha256 text,
  snapshot_purged_at timestamptz,
  prev_hash text NOT NULL DEFAULT 'GENESIS',
  record_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_attendance_employee_date UNIQUE (employee_id, attendance_date)
);

CREATE INDEX IF NOT EXISTS idx_attendance_records_date ON public.attendance_records(attendance_date);
CREATE INDEX IF NOT EXISTS idx_attendance_records_employee ON public.attendance_records(employee_id);

-- Enforce append-only at the database level: block DELETE completely and block
-- UPDATE except automated snapshot retention purge (clearing snapshot_r2_key).
CREATE OR REPLACE FUNCTION public.tg_attendance_records_immutable()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Attendance records are append-only and cannot be deleted.';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id = OLD.id
       AND NEW.employee_id = OLD.employee_id
       AND NEW.attendance_date = OLD.attendance_date
       AND NEW.clock_in_at = OLD.clock_in_at
       AND NEW.verification_status = OLD.verification_status
       AND NEW.record_hash = OLD.record_hash
       AND NEW.snapshot_r2_key IS NULL
       AND NEW.snapshot_purged_at IS NOT NULL THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Attendance records are append-only and cannot be edited. Use attendance_corrections.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_attendance_records_immutable ON public.attendance_records;
CREATE TRIGGER trg_attendance_records_immutable
  BEFORE UPDATE OR DELETE ON public.attendance_records
  FOR EACH ROW EXECUTE FUNCTION public.tg_attendance_records_immutable();

-- Reason-gated Admin corrections (append-only).
CREATE TABLE IF NOT EXISTS public.attendance_corrections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_record_id uuid NOT NULL REFERENCES public.attendance_records(id) ON DELETE CASCADE,
  corrected_by uuid NOT NULL REFERENCES public.profiles(id),
  reason text NOT NULL CHECK (char_length(btrim(reason)) >= 5),
  previous_status text NOT NULL,
  new_status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_attendance_corrections_record ON public.attendance_corrections(attendance_record_id);

-- Audit log for every Admin/Management snapshot view and sheet export.
CREATE TABLE IF NOT EXISTS public.attendance_access_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL REFERENCES public.profiles(id),
  action text NOT NULL CHECK (action IN ('view_snapshot', 'export_sheet')),
  attendance_record_id uuid REFERENCES public.attendance_records(id) ON DELETE SET NULL,
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_attendance_access_logs_actor ON public.attendance_access_logs(actor_id);
