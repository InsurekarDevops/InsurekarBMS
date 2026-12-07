-- Employee Salary Management System (Admin & Management only)
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS bank_name text;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS account_title text;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS iban text;

ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS commission_amount numeric(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS reimbursement_amount numeric(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS advance_deduction numeric(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS approved_by uuid REFERENCES profiles(id);
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS approved_at timestamptz;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS payment_mode text;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS transaction_reference text;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS notes text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payroll_runs_profile_period
  ON payroll_runs(profile_id, period_year, period_month);

CREATE TABLE IF NOT EXISTS salary_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  previous_salary numeric(14, 2) NOT NULL DEFAULT 0,
  new_salary numeric(14, 2) NOT NULL DEFAULT 0,
  effective_date date NOT NULL DEFAULT CURRENT_DATE,
  reason text,
  changed_by uuid REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS salary_advances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  amount numeric(14, 2) NOT NULL DEFAULT 0,
  monthly_deduction numeric(14, 2) NOT NULL DEFAULT 0,
  remaining_balance numeric(14, 2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active',
  reason text,
  issued_date date NOT NULL DEFAULT CURRENT_DATE,
  created_by uuid REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_salary_revisions_profile ON salary_revisions(profile_id);
CREATE INDEX IF NOT EXISTS idx_salary_advances_profile ON salary_advances(profile_id);
