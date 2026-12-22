-- 0066_employee_salary_structure_defaults.sql
-- Default monthly allowance/deduction heads captured on the employee profile
-- so payroll generation populates the HRMS report columns automatically.

ALTER TABLE employee_profiles
  ADD COLUMN IF NOT EXISTS medical_allowance numeric(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fuel_allowance numeric(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS food_accommodation_allowance numeric(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS eobi_deduction numeric(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tax_deduction numeric(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pf_deduction numeric(14, 2) NOT NULL DEFAULT 0;
