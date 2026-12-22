-- 0065_hrms_payroll_expenses_enhancements.sql
-- Idempotent migration for:
-- 1. Dependent emergency contact flag + phone (backfill if 0059 not applied)
-- 2. Payslip extra income and monthly bonus columns (HRMS report)
-- 3. Employee expense audit trail events

ALTER TABLE employee_dependents
  ADD COLUMN IF NOT EXISTS emergency_phone text,
  ADD COLUMN IF NOT EXISTS is_emergency_contact boolean NOT NULL DEFAULT false;

ALTER TABLE hrms_payslips
  ADD COLUMN IF NOT EXISTS extra_income numeric(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS monthly_bonus numeric(14, 2) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS employee_expense_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id uuid REFERENCES employee_expenses(id) ON DELETE SET NULL,
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  details text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_employee_expense_events_expense
  ON employee_expense_events(expense_id);
CREATE INDEX IF NOT EXISTS idx_employee_expense_events_profile
  ON employee_expense_events(profile_id);
