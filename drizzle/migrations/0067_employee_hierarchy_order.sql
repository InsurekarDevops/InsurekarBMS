ALTER TABLE public.employee_profiles
  ADD COLUMN IF NOT EXISTS hierarchy_order integer;
