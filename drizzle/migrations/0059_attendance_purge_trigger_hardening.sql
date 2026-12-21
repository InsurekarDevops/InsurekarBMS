-- Attendance purge-trigger hardening.
--
-- The 0054 immutability trigger only re-checked a handful of columns for the
-- allowed snapshot-retention UPDATE. Once a row's snapshot had been purged, any
-- other hashed column (coordinates, accuracy, distance, branch, IP, user agent,
-- snapshot SHA, prev_hash, created_at) could still be edited without the trigger
-- raising. This tightens the allowed UPDATE to ONLY clearing snapshot_r2_key and
-- setting snapshot_purged_at; every other column must be unchanged.
--
-- Idempotent: CREATE OR REPLACE only, safe to re-run.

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
       AND NEW.branch_id IS NOT DISTINCT FROM OLD.branch_id
       AND NEW.branch_name IS NOT DISTINCT FROM OLD.branch_name
       AND NEW.latitude IS NOT DISTINCT FROM OLD.latitude
       AND NEW.longitude IS NOT DISTINCT FROM OLD.longitude
       AND NEW.accuracy_meters IS NOT DISTINCT FROM OLD.accuracy_meters
       AND NEW.distance_meters IS NOT DISTINCT FROM OLD.distance_meters
       AND NEW.verification_status = OLD.verification_status
       AND NEW.public_ip IS NOT DISTINCT FROM OLD.public_ip
       AND NEW.user_agent IS NOT DISTINCT FROM OLD.user_agent
       AND NEW.snapshot_sha256 IS NOT DISTINCT FROM OLD.snapshot_sha256
       AND NEW.prev_hash = OLD.prev_hash
       AND NEW.record_hash = OLD.record_hash
       AND NEW.created_at = OLD.created_at
       AND NEW.snapshot_r2_key IS NULL
       AND NEW.snapshot_purged_at IS NOT NULL THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Attendance records are append-only and cannot be edited. Use attendance_corrections.';
  END IF;
  RETURN NEW;
END;
$$;
