-- Underwriting Requests Module - Extension
-- Add missing fields to existing underwriting_requests table

-- Table already exists in operations.ts, add missing columns if needed
ALTER TABLE underwriting_requests ADD COLUMN IF NOT EXISTS variant TEXT;
ALTER TABLE underwriting_requests ADD COLUMN IF NOT EXISTS insurer_id UUID REFERENCES insurance_companies(id) ON DELETE SET NULL;
ALTER TABLE underwriting_requests ADD COLUMN IF NOT EXISTS premium NUMERIC(15,2);
ALTER TABLE underwriting_requests ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;
ALTER TABLE underwriting_requests ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE underwriting_requests ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ;
ALTER TABLE underwriting_requests ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
ALTER TABLE underwriting_requests ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE underwriting_requests ADD COLUMN IF NOT EXISTS created_by UUID;
ALTER TABLE underwriting_requests ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Check constraints for insurance_class and status
ALTER TABLE underwriting_requests DROP CONSTRAINT IF EXISTS chk_underwriting_insurance_class;
ALTER TABLE underwriting_requests ADD CONSTRAINT chk_underwriting_insurance_class
  CHECK (insurance_class IN ('motor', 'health', 'travel', 'property', 'marine', 'life', 'other'));

ALTER TABLE underwriting_requests DROP CONSTRAINT IF EXISTS chk_underwriting_status;
ALTER TABLE underwriting_requests ADD CONSTRAINT chk_underwriting_status
  CHECK (status IN ('draft', 'pending', 'submitted', 'under_review', 'approved', 'rejected', 'converted'));

-- Indexes for performance (add if missing)
CREATE INDEX IF NOT EXISTS idx_underwriting_request_no ON underwriting_requests(request_no);
CREATE INDEX IF NOT EXISTS idx_underwriting_agent_status ON underwriting_requests(agent_id, status);
CREATE INDEX IF NOT EXISTS idx_underwriting_client ON underwriting_requests(client_id);
CREATE INDEX IF NOT EXISTS idx_underwriting_insurance_class ON underwriting_requests(insurance_class);
CREATE INDEX IF NOT EXISTS idx_underwriting_active_requests ON underwriting_requests(status) 
  WHERE status IN ('pending', 'submitted', 'under_review');

-- Requirement templates (pre-configured checklists per insurance class)
CREATE TABLE IF NOT EXISTS underwriting_requirement_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  insurance_class TEXT NOT NULL,
  variant TEXT,
  label TEXT NOT NULL,
  mandatory BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE underwriting_requirement_templates DROP CONSTRAINT IF EXISTS chk_template_insurance_class;
ALTER TABLE underwriting_requirement_templates ADD CONSTRAINT chk_template_insurance_class
  CHECK (insurance_class IN ('motor', 'health', 'travel', 'property', 'marine', 'life', 'other'));

-- Document uploads linked to underwriting requests
CREATE TABLE IF NOT EXISTS underwriting_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES underwriting_requests(id) ON DELETE CASCADE,
  requirement_label TEXT NOT NULL,
  file_url TEXT NOT NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  uploaded_by UUID NOT NULL REFERENCES profiles(id) ON DELETE SET NULL
);

-- Indexes for performance (add if missing)
CREATE INDEX IF NOT EXISTS idx_underwriting_request_no ON underwriting_requests(request_no);
CREATE INDEX IF NOT EXISTS idx_underwriting_agent_status ON underwriting_requests(agent_id, status);
CREATE INDEX IF NOT EXISTS idx_underwriting_client ON underwriting_requests(client_id);
CREATE INDEX IF NOT EXISTS idx_underwriting_insurance_class ON underwriting_requests(insurance_class);
CREATE INDEX IF NOT EXISTS idx_underwriting_active_requests ON underwriting_requests(status) 
  WHERE status IN ('pending', 'submitted', 'under_review');

-- Comments
COMMENT ON TABLE underwriting_requests IS 'Pre-deal underwriting request workflow tracking';
COMMENT ON COLUMN underwriting_requests.request_no IS 'Human-readable unique request number';
COMMENT ON COLUMN underwriting_requests.insurance_class IS 'Type of insurance: motor, health, travel, property, marine, life, other';
COMMENT ON COLUMN underwriting_requests.variant IS 'Subtype within insurance class (e.g., comprehensive, third-party for motor)';
COMMENT ON COLUMN underwriting_requests.status IS 'Workflow state: draft, pending, submitted, under_review, approved, rejected, converted';
COMMENT ON COLUMN underwriting_requests.estimated_premium IS 'Initial premium estimate before underwriting';
COMMENT ON COLUMN underwriting_requests.premium IS 'Final approved premium after underwriting';

COMMENT ON TABLE underwriting_requirement_templates IS 'Pre-configured document checklists per insurance class';
COMMENT ON COLUMN underwriting_requirement_templates.label IS 'Document requirement name (e.g., Registration Certificate, PAN Card)';
COMMENT ON COLUMN underwriting_requirement_templates.mandatory IS 'Whether document is required for submission';

COMMENT ON TABLE underwriting_documents IS 'Document uploads linked to underwriting requests';
COMMENT ON COLUMN underwriting_documents.requirement_label IS 'Which checklist item this document fulfills';
