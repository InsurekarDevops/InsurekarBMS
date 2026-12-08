-- Employee Profile, Documents, CNIC Expiry & Dependents
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS cnic_number text;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS cnic_expiry_date date;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS date_of_birth date;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS address text;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS emergency_contact text;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS profile_picture_url text;

CREATE TABLE IF NOT EXISTS employee_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  doc_type text NOT NULL,
  file_name text NOT NULL,
  file_size_bytes integer NOT NULL DEFAULT 0,
  storage_path text NOT NULL,
  uploaded_by uuid REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS employee_dependents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  relationship text NOT NULL,
  cnic_number text,
  date_of_birth date,
  phone text,
  is_nominee boolean NOT NULL DEFAULT false,
  nominee_share_percentage numeric(5, 2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_employee_documents_profile ON employee_documents(profile_id);
CREATE INDEX IF NOT EXISTS idx_employee_dependents_profile ON employee_dependents(profile_id);
