-- 0063 - Backfill HRMS employee_profiles for existing staff profiles and record
-- exit dates for locked/terminated accounts. Locked profiles are intentionally
-- kept in the system for the record, but must not be treated as active payroll
-- staff forever.
--
-- Idempotent: inserts only missing profile links and fills missing exit dates.

INSERT INTO public.employee_profiles (
  profile_id,
  employee_code,
  department,
  joining_date,
  cnic_number,
  cnic_expiry_date,
  emergency_contact_name,
  emergency_contact_phone,
  base_salary,
  bank_name,
  bank_account_number,
  exit_date,
  exit_reason,
  clearance_status,
  created_at,
  updated_at
)
SELECT
  p.id,
  'EMP-' || upper(left(replace(p.id::text, '-', ''), 8)),
  p.department,
  coalesce(p.joining_date, p.created_at::date),
  p.cnic_number,
  p.cnic_expiry_date,
  p.emergency_contact,
  p.phone,
  coalesce(p.monthly_salary, 0),
  p.bank_name,
  p.iban,
  CASE
    WHEN p.is_locked OR p.employment_status = 'terminated'
      THEN coalesce(p.updated_at::date, p.created_at::date, current_date)
    ELSE NULL
  END,
  CASE
    WHEN p.is_locked THEN 'Account locked; retained for record'
    WHEN p.employment_status = 'terminated' THEN 'Employment terminated'
    ELSE NULL
  END,
  CASE
    WHEN p.is_locked OR p.employment_status = 'terminated' THEN 'pending'
    ELSE 'not_required'
  END,
  p.created_at,
  now()
FROM public.profiles p
WHERE NOT EXISTS (
  SELECT 1 FROM public.employee_profiles ep WHERE ep.profile_id = p.id
)
ON CONFLICT (profile_id) DO NOTHING;

-- Repair locked/terminated employee records that already existed without a
-- recorded exit date.
UPDATE public.employee_profiles ep
SET
  exit_date = coalesce(p.updated_at::date, p.created_at::date, current_date),
  exit_reason = coalesce(
    ep.exit_reason,
    CASE
      WHEN p.is_locked THEN 'Account locked; retained for record'
      ELSE 'Employment terminated'
    END
  ),
  clearance_status = CASE
    WHEN ep.clearance_status = 'not_required' THEN 'pending'
    ELSE ep.clearance_status
  END,
  updated_at = now()
FROM public.profiles p
WHERE p.id = ep.profile_id
  AND (p.is_locked OR p.employment_status = 'terminated')
  AND ep.exit_date IS NULL;
