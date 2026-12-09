-- Attendance hardening: record the check-in time and enforce one row per
-- employee per day so the monthly grid can safely upsert.
ALTER TABLE public.employee_attendance
  ADD COLUMN IF NOT EXISTS check_in_time time;

-- Remove duplicate daily rows before adding the unique index (keep the newest).
DELETE FROM public.employee_attendance a
USING public.employee_attendance b
WHERE a.profile_id = b.profile_id
  AND a.attendance_date = b.attendance_date
  AND a.created_at < b.created_at;

CREATE UNIQUE INDEX IF NOT EXISTS uq_employee_attendance_profile_date
  ON public.employee_attendance(profile_id, attendance_date);

CREATE INDEX IF NOT EXISTS idx_employee_attendance_date
  ON public.employee_attendance(attendance_date);
