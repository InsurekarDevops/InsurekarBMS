-- Chain integrity fix: `GENESIS` must be unique too, so only one first record
-- can ever exist and no second chain can be started.
DROP INDEX IF EXISTS public.uq_attendance_records_prev_hash;
CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_records_prev_hash
  ON public.attendance_records (prev_hash);
