-- Travel Transfers Table
-- Tracks bulk payment transfers for travel insurance policies

CREATE TABLE IF NOT EXISTS travel_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id UUID NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  transfer_date DATE NOT NULL,
  transfer_mode TEXT NOT NULL,
  transfer_ref TEXT,
  amount NUMERIC(15,2) NOT NULL,
  remarks TEXT,
  created_by UUID NOT NULL REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Check constraint for transfer mode
ALTER TABLE travel_transfers DROP CONSTRAINT IF EXISTS chk_travel_transfer_mode;
ALTER TABLE travel_transfers ADD CONSTRAINT chk_travel_transfer_mode
  CHECK (transfer_mode IN ('bank_transfer', 'cheque', 'cash', 'online', 'other'));

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_travel_transfers_deal ON travel_transfers(deal_id);
CREATE INDEX IF NOT EXISTS idx_travel_transfers_date ON travel_transfers(transfer_date);
CREATE INDEX IF NOT EXISTS idx_travel_transfers_created_by ON travel_transfers(created_by);

-- Comments
COMMENT ON TABLE travel_transfers IS 'Bulk payment transfers for travel insurance policies (payable tracking)';
COMMENT ON COLUMN travel_transfers.deal_id IS 'Links to the travel insurance deal';
COMMENT ON COLUMN travel_transfers.transfer_mode IS 'Method of payment: bank_transfer, cheque, cash, online, other';
COMMENT ON COLUMN travel_transfers.transfer_ref IS 'External payment reference or transaction ID';
COMMENT ON COLUMN travel_transfers.amount IS 'Transfer amount in company currency';
