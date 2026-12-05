-- Phase D: Travel Posting & Bulk Cover Note Details
CREATE TABLE IF NOT EXISTS travel_postings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL UNIQUE REFERENCES deals(id) ON DELETE CASCADE,
  total_amount numeric(14, 2) NOT NULL DEFAULT 0,
  commission_percentage numeric(7, 4) NOT NULL DEFAULT 0,
  commission_approval_required boolean NOT NULL DEFAULT false,
  commission_approved_by uuid REFERENCES profiles(id),
  commission_approved_at timestamptz,
  notes text,
  created_by uuid REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS travel_posting_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  posting_id uuid NOT NULL REFERENCES travel_postings(id) ON DELETE CASCADE,
  deal_id uuid NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  passenger_name text NOT NULL,
  passport_number text,
  destination text,
  policy_number text,
  gross_amount numeric(14, 2) NOT NULL DEFAULT 0,
  net_amount numeric(14, 2) NOT NULL DEFAULT 0,
  commission_percentage numeric(7, 4) NOT NULL DEFAULT 0,
  commission_approval boolean NOT NULL DEFAULT false,
  transfer_status text NOT NULL DEFAULT 'pending',
  transferred_to_deal_id uuid REFERENCES deals(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS deal_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  cover_note_number text,
  policy_number text,
  insured_name text,
  gross_premium numeric(14, 2) NOT NULL DEFAULT 0,
  net_premium numeric(14, 2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_deal_policies_deal_id ON deal_policies(deal_id);
