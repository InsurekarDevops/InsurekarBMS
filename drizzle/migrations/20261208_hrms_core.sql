-- Phase 2 HRMS Core Tables (Integrated inside BMS)
CREATE TABLE IF NOT EXISTS public.employee_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  employee_code text,
  department text,
  joining_date date,
  cnic_number text,
  cnic_expiry_date date,
  emergency_contact_name text,
  emergency_contact_phone text,
  base_salary numeric(14, 2) NOT NULL DEFAULT 0,
  line_manager_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.employee_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  doc_category text NOT NULL, -- profile_picture | cnic | educational | cv_resume | experience_letter
  file_name text NOT NULL,
  storage_key text NOT NULL,
  uploaded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.employee_dependents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  relationship text NOT NULL,
  cnic_or_bform text,
  date_of_birth date,
  is_nominee boolean NOT NULL DEFAULT false,
  nominee_share_pct numeric(5, 2) DEFAULT 0,
  phone text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.employee_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  expense_type text NOT NULL, -- advance | reimbursement
  project_tag text NOT NULL,
  deal_id uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  amount numeric(14, 2) NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'submitted', -- submitted | line_manager_approved | admin_ops_approved | accounts_settled | rejected
  line_manager_approved_by uuid,
  admin_ops_approved_by uuid,
  accounts_settled_by uuid,
  accounts_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.employee_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attendance_date date NOT NULL,
  status text NOT NULL DEFAULT 'present', -- present | absent | leave | half_day
  notes text,
  marked_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(profile_id, attendance_date)
);

CREATE TABLE IF NOT EXISTS public.employee_loans_perks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  entry_type text NOT NULL, -- loan | perk
  title text NOT NULL,
  amount numeric(14, 2) NOT NULL DEFAULT 0,
  monthly_deduction numeric(14, 2) NOT NULL DEFAULT 0,
  remaining_balance numeric(14, 2) NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.asset_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  asset_category text NOT NULL, -- phone | laptop | car | bike | other
  justification text NOT NULL,
  urgency text NOT NULL DEFAULT 'medium', -- low | medium | high
  status text NOT NULL DEFAULT 'pending', -- pending | line_manager_approved | approved | rejected | fulfilled
  approved_by uuid,
  admin_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.performance_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  quarter text NOT NULL, -- Q1 | Q2 | Q3 | Q4
  review_year integer NOT NULL,
  kpis jsonb NOT NULL DEFAULT '[]'::jsonb,
  okrs jsonb NOT NULL DEFAULT '[]'::jsonb,
  overall_score numeric(5, 2) NOT NULL DEFAULT 0,
  reviewer_notes text,
  reviewed_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.query_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  subject text NOT NULL,
  category text NOT NULL DEFAULT 'general',
  priority text NOT NULL DEFAULT 'medium',
  status text NOT NULL DEFAULT 'open', -- open | in_progress | resolved
  assigned_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolution_notes text
);

CREATE INDEX IF NOT EXISTS idx_emp_profiles_cnic_expiry ON public.employee_profiles(cnic_expiry_date);
CREATE INDEX IF NOT EXISTS idx_emp_expenses_status ON public.employee_expenses(status);
CREATE INDEX IF NOT EXISTS idx_emp_attendance_date ON public.employee_attendance(attendance_date);
