-- Per-installment collection status & payment details
ALTER TABLE deal_installments ADD COLUMN IF NOT EXISTS collection_status TEXT NOT NULL DEFAULT 'due';
ALTER TABLE deal_installments ADD COLUMN IF NOT EXISTS payment_reference TEXT;

-- Per-installment financial breakdown (for Quarterly/Bi-Annual manual input)
ALTER TABLE deal_installments ADD COLUMN IF NOT EXISTS marketing_percentage NUMERIC(7,4) NOT NULL DEFAULT 0;
ALTER TABLE deal_installments ADD COLUMN IF NOT EXISTS b2b_commission_type TEXT NOT NULL DEFAULT 'fixed';
ALTER TABLE deal_installments ADD COLUMN IF NOT EXISTS b2b_commission_percentage NUMERIC(7,4) NOT NULL DEFAULT 0;
ALTER TABLE deal_installments ADD COLUMN IF NOT EXISTS receipt_url TEXT;

-- Check constraints
ALTER TABLE deal_installments DROP CONSTRAINT IF EXISTS chk_collection_status;
ALTER TABLE deal_installments ADD CONSTRAINT chk_collection_status 
  CHECK (collection_status IN ('due', 'paid', 'partial'));

ALTER TABLE deal_installments DROP CONSTRAINT IF EXISTS chk_b2b_commission_type_ins;
ALTER TABLE deal_installments ADD CONSTRAINT chk_b2b_commission_type_ins 
  CHECK (b2b_commission_type IN ('fixed', 'percentage'));

-- Indexes for payment tracking queries
CREATE INDEX IF NOT EXISTS idx_installments_collection_status ON deal_installments(collection_status) WHERE collection_status = 'due';
CREATE INDEX IF NOT EXISTS idx_installments_payment_date ON deal_installments(paid_date) WHERE paid_date IS NOT NULL;

-- Comments
COMMENT ON COLUMN deal_installments.collection_status IS 'Tracks whether installment is due, paid, or partially paid';
COMMENT ON COLUMN deal_installments.receipt_url IS 'Per-period B2B commission payment receipt (Quarterly/Bi-Annual workflows)';
COMMENT ON COLUMN deal_installments.payment_reference IS 'External payment reference for this specific installment';
COMMENT ON COLUMN deal_installments.marketing_percentage IS 'Per-installment marketing budget percentage (overrides deal-level for manual Quarterly/Bi-Annual)';
COMMENT ON COLUMN deal_installments.b2b_commission_type IS 'Per-installment B2B commission type: fixed amount or percentage';
COMMENT ON COLUMN deal_installments.b2b_commission_percentage IS 'Per-installment B2B commission percentage when type is percentage';
