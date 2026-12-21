-- Attendance absence marks (Admin / Management only) for days without a
-- clock-in record. Append-only, newest row per employee + date wins; a
-- clock-in attendance_records row for the same day always takes precedence.
--
-- Idempotent: safe to re-run.

CREATE TABLE IF NOT EXISTS public.attendance_absence_marks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  attendance_date date NOT NULL,
  status text NOT NULL CHECK (status IN ('absent', 'leave', 'half_day')),
  reason text NOT NULL CHECK (char_length(btrim(reason)) >= 5),
  marked_by uuid NOT NULL REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_attendance_absence_marks_employee_date
  ON public.attendance_absence_marks (employee_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_attendance_absence_marks_date
  ON public.attendance_absence_marks (attendance_date);

-- Append-only guard (shares the attendance audit trigger function from 0057).
DROP TRIGGER IF EXISTS trg_attendance_absence_marks_immutable ON public.attendance_absence_marks;
CREATE TRIGGER trg_attendance_absence_marks_immutable
  BEFORE UPDATE OR DELETE ON public.attendance_absence_marks
  FOR EACH ROW EXECUTE FUNCTION public.tg_attendance_audit_append_only();

-- Defence in depth for Supabase default grants (app connects as table owner).
ALTER TABLE public.attendance_absence_marks ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.attendance_absence_marks FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.attendance_absence_marks FROM authenticated;
  END IF;
END;
$$;
