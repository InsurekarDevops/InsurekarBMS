-- Migration: Add Invoice Approval Workflow Fields
-- Purpose: Enable multi-stage approval process (draft → pending_approval → approved/rejected → sent)
-- Author: Insurekar BMS Migration
-- Date: 2025-01-13

-- Add status column with check constraint
ALTER TABLE invoices 
ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'draft';

ALTER TABLE invoices 
ADD CONSTRAINT IF NOT EXISTS chk_invoice_status 
CHECK (status IN ('draft', 'pending_approval', 'approved', 'rejected', 'sent'));

-- Add approval tracking fields
ALTER TABLE invoices 
ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES profiles(id) ON DELETE SET NULL;

ALTER TABLE invoices 
ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

-- Add rejection tracking fields
ALTER TABLE invoices 
ADD COLUMN IF NOT EXISTS rejected_by UUID REFERENCES profiles(id) ON DELETE SET NULL;

ALTER TABLE invoices 
ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ;

ALTER TABLE invoices 
ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

-- Add sent tracking fields
ALTER TABLE invoices 
ADD COLUMN IF NOT EXISTS sent_by UUID REFERENCES profiles(id) ON DELETE SET NULL;

ALTER TABLE invoices 
ADD COLUMN IF NOT EXISTS sent_at DATE;

-- Add updated_at column for audit trail
ALTER TABLE invoices 
ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Create index for status filtering (common query pattern)
CREATE INDEX IF NOT EXISTS idx_invoices_status 
ON invoices(status) 
WHERE status IN ('pending_approval', 'approved');

-- Add comments for clarity
COMMENT ON COLUMN invoices.status IS 'Invoice workflow status: draft (created but not submitted), pending_approval (awaiting admin review), approved (ready to send), rejected (admin rejected), sent (delivered to client)';
COMMENT ON COLUMN invoices.approved_by IS 'Admin who approved the invoice';
COMMENT ON COLUMN invoices.rejected_by IS 'Admin who rejected the invoice';
COMMENT ON COLUMN invoices.rejection_reason IS 'Reason provided by admin for rejection';
COMMENT ON COLUMN invoices.sent_by IS 'Admin who marked the invoice as sent to client';
COMMENT ON COLUMN invoices.sent_at IS 'Date when invoice was sent to client';
