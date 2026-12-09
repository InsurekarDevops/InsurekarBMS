-- HRMS P0: monthly payroll runs + payslips, expense receipts and approval timestamps,
-- plus employee lifecycle / bank fields used by payroll and clearance.
-- HRMS payroll tables are prefixed `hrms_` to avoid clashing with the accounting
-- `payroll_runs` table (one row per employee per period).

ALTER TABLE public.employee_profiles
  ADD COLUMN IF NOT EXISTS bank_name text,
  ADD COLUMN IF NOT EXISTS bank_account_number text,
  ADD COLUMN IF NOT EXISTS probation_end_date date,
  ADD COLUMN IF NOT EXISTS confirmation_date date,
  ADD COLUMN IF NOT EXISTS exit_date date,
  ADD COLUMN IF NOT EXISTS exit_reason text,
  ADD COLUMN IF NOT EXISTS clearance_status text NOT NULL DEFAULT 'not_required';

ALTER TABLE public.employee_expenses
  ADD COLUMN IF NOT EXISTS receipt_url text,
  ADD COLUMN IF NOT EXISTS receipt_name text,
  ADD COLUMN IF NOT EXISTS rejection_reason text,
  ADD COLUMN IF NOT EXISTS line_manager_approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS admin_ops_approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS accounts_settled_at timestamptz;

CREATE TABLE IF NOT EXISTS public.hrms_payroll_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  month integer NOT NULL,
  year integer NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  notes text,
  created_by uuid,
  approved_by uuid,
  approved_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_hrms_payroll_runs_month_year
  ON public.hrms_payroll_runs (month, year);

CREATE TABLE IF NOT EXISTS public.hrms_payslips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES public.hrms_payroll_runs(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  base_salary numeric(14, 2) NOT NULL DEFAULT 0,
  allowances numeric(14, 2) NOT NULL DEFAULT 0,
  working_days integer NOT NULL DEFAULT 0,
  absent_days numeric(5, 1) NOT NULL DEFAULT 0,
  per_day_rate numeric(14, 2) NOT NULL DEFAULT 0,
  absent_deduction numeric(14, 2) NOT NULL DEFAULT 0,
  loan_deduction numeric(14, 2) NOT NULL DEFAULT 0,
  other_deductions numeric(14, 2) NOT NULL DEFAULT 0,
  net_pay numeric(14, 2) NOT NULL DEFAULT 0,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_hrms_payslips_run_profile
  ON public.hrms_payslips (run_id, profile_id);

CREATE INDEX IF NOT EXISTS idx_hrms_payslips_profile ON public.hrms_payslips (profile_id);
CREATE INDEX IF NOT EXISTS idx_hrms_payroll_runs_period ON public.hrms_payroll_runs (year, month);

-- P1: performance review cycle + weighted self/manager scoring.
ALTER TABLE public.performance_reviews
  ADD COLUMN IF NOT EXISTS self_score numeric(5, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cycle_status text NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS finalized_by uuid,
  ADD COLUMN IF NOT EXISTS finalized_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS uq_performance_reviews_profile_period
  ON public.performance_reviews (profile_id, quarter, review_year);

-- P1: query SLA + reopen + resolution category.
ALTER TABLE public.query_logs
  ADD COLUMN IF NOT EXISTS due_at timestamptz,
  ADD COLUMN IF NOT EXISTS resolution_category text,
  ADD COLUMN IF NOT EXISTS reopened_count integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_query_logs_due ON public.query_logs (status, due_at);
