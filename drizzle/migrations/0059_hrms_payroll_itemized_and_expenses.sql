-- 0059_hrms_payroll_itemized_and_expenses.sql
-- Idempotent migration for:
-- 1. Itemized Payroll Allowances & Deductions + Gross Pay on hrms_payslips
-- 2. Employee Bank Account Title & IBAN on employee_profiles
-- 3. Separate Employee Bill upload on employee_expenses
-- 4. Dependent Emergency Contact fields on employee_dependents

ALTER TABLE hrms_payslips
  ADD COLUMN IF NOT EXISTS ot_allowance numeric(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fuel_allowance numeric(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS food_accommodation_allowance numeric(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS arrears_allowance numeric(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gross_pay numeric(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS eobi_deduction numeric(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tax_deduction numeric(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pf_deduction numeric(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS asset_buyback_deduction numeric(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS advance_salary_deduction numeric(14, 2) NOT NULL DEFAULT 0;

UPDATE hrms_payslips
SET gross_pay = COALESCE(base_salary, 0) + COALESCE(allowances, 0)
WHERE gross_pay = 0 AND (COALESCE(base_salary, 0) > 0 OR COALESCE(allowances, 0) > 0);

ALTER TABLE employee_profiles
  ADD COLUMN IF NOT EXISTS bank_account_title text,
  ADD COLUMN IF NOT EXISTS bank_iban text;

ALTER TABLE employee_expenses
  ADD COLUMN IF NOT EXISTS bill_url text,
  ADD COLUMN IF NOT EXISTS bill_name text;

ALTER TABLE employee_dependents
  ADD COLUMN IF NOT EXISTS emergency_phone text,
  ADD COLUMN IF NOT EXISTS is_emergency_contact boolean NOT NULL DEFAULT false;
