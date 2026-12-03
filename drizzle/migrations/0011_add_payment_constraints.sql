-- Add check constraints for payment-related fields in deals table
-- Idempotent SQL: uses IF NOT EXISTS and DROP IF EXISTS patterns

-- Check constraints (not enums for flexibility)
ALTER TABLE deals DROP CONSTRAINT IF EXISTS chk_payment_destination;
ALTER TABLE deals ADD CONSTRAINT chk_payment_destination 
  CHECK (payment_destination IN ('company', 'insurance_company'));

ALTER TABLE deals DROP CONSTRAINT IF EXISTS chk_b2b_transfer_status;
ALTER TABLE deals ADD CONSTRAINT chk_b2b_transfer_status 
  CHECK (b2b_transfer_status IN ('pending', 'transferred'));

ALTER TABLE deals DROP CONSTRAINT IF EXISTS chk_posting_status;
ALTER TABLE deals ADD CONSTRAINT chk_posting_status 
  CHECK (posting_status IN ('not_required', 'pending', 'matched', 'posted', 'failed'));

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_deals_payment_destination ON deals(payment_destination);
CREATE INDEX IF NOT EXISTS idx_deals_b2b_transfer_status ON deals(b2b_transfer_status) WHERE b2b_transfer_status = 'pending';

-- Comments for maintainability
COMMENT ON COLUMN deals.submission_key IS 'Idempotency protection: prevents duplicate deal creation on retry';
COMMENT ON COLUMN deals.b2b_tax_deduct IS 'Accountant-controlled flag: when TRUE, deducts tax from B2B commission';
COMMENT ON COLUMN deals.b2b_transfer_status IS 'Tracks whether net B2B commission has been transferred to partner';
COMMENT ON COLUMN deals.payment_destination IS 'Determines where payment is received: company account or insurance company direct';
COMMENT ON COLUMN deals.transaction_reference IS 'External payment system reference or transaction ID';
