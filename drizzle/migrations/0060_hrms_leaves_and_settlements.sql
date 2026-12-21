-- 0060_hrms_leaves_and_settlements.sql
-- Idempotent migration for:
-- 1. Leave Policies (Annual / Sick / Casual quotas)
-- 2. Employee Leave Requests (with Team Lead / Admin approval)
-- 3. Employee Resignations & Final Settlements (with PDF export support)

CREATE TABLE IF NOT EXISTS leave_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  leave_type text NOT NULL UNIQUE,
  annual_quota integer NOT NULL DEFAULT 14,
  carry_forward_max integer NOT NULL DEFAULT 0,
  requires_approval boolean NOT NULL DEFAULT true,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO leave_policies (leave_type, annual_quota, carry_forward_max, description)
VALUES
  ('annual', 14, 5, 'Annual paid leave'),
  ('sick', 8, 0, 'Medical / sick leave'),
  ('casual', 10, 0, 'Casual / emergency leave')
ON CONFLICT (leave_type) DO NOTHING;

CREATE TABLE IF NOT EXISTS leave_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  leave_type text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  days numeric(5, 1) NOT NULL DEFAULT 1,
  reason text,
  status text NOT NULL DEFAULT 'pending',
  reviewed_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_leave_requests_profile ON leave_requests(profile_id, start_date DESC);

CREATE TABLE IF NOT EXISTS final_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  resignation_date date,
  last_working_day date NOT NULL,
  settlement_month integer NOT NULL,
  settlement_year integer NOT NULL,
  pending_salary numeric(14, 2) NOT NULL DEFAULT 0,
  leave_encashment numeric(14, 2) NOT NULL DEFAULT 0,
  pf_payable numeric(14, 2) NOT NULL DEFAULT 0,
  other_dues numeric(14, 2) NOT NULL DEFAULT 0,
  loan_recovery numeric(14, 2) NOT NULL DEFAULT 0,
  advance_recovery numeric(14, 2) NOT NULL DEFAULT 0,
  asset_recovery numeric(14, 2) NOT NULL DEFAULT 0,
  other_deductions numeric(14, 2) NOT NULL DEFAULT 0,
  net_settlement numeric(14, 2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft',
  notes text,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_final_settlements_profile ON final_settlements(profile_id, settlement_year DESC, settlement_month DESC);
