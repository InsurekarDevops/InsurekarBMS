-- Phase B: Add won_date, lost_reason, city to deals; create deal_stage_remarks; seed 15 pipeline stages

ALTER TABLE deals ADD COLUMN IF NOT EXISTS won_date DATE;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS lost_reason TEXT;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS city TEXT;

CREATE TABLE IF NOT EXISTS deal_stage_remarks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id UUID NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  stage_id UUID REFERENCES deal_stages(id) ON DELETE SET NULL,
  remark TEXT NOT NULL,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_deal_stage_remarks_deal ON deal_stage_remarks(deal_id);

-- Seed 15 pipeline stages idempotently
INSERT INTO deal_stages (name, sort_order, is_won, is_lost)
SELECT v.name, v.sort_order, v.is_won, v.is_lost
FROM (VALUES
  ('Created', 1, false, false),
  ('Not Answered', 2, false, false),
  ('Contact Established', 3, false, false),
  ('Follow-up for Meeting', 4, false, false),
  ('Follow-up for Data', 5, false, false),
  ('Data Received', 6, false, false),
  ('Quote Sent', 7, false, false),
  ('Tentative Quote', 8, false, false),
  ('Negotiation', 9, false, false),
  ('Verbal Approval', 10, false, false),
  ('Written Approval', 11, false, false),
  ('Won', 12, true, false),
  ('Junk', 13, false, true),
  ('On Hold', 14, false, false),
  ('Lost with Reason', 15, false, true)
) AS v(name, sort_order, is_won, is_lost)
WHERE NOT EXISTS (
  SELECT 1 FROM deal_stages ds WHERE LOWER(ds.name) = LOWER(v.name)
);
