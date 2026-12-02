-- Internal Tickets/Support System - Extension
-- Add missing fields to existing tickets table

-- Table already exists in support.ts, add missing columns if needed
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS title TEXT;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS category TEXT;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;

-- Check constraints for priority and status (update existing)
ALTER TABLE tickets DROP CONSTRAINT IF EXISTS chk_tickets_priority;
ALTER TABLE tickets ADD CONSTRAINT chk_tickets_priority
  CHECK (priority IN ('low', 'medium', 'high', 'urgent'));

ALTER TABLE tickets DROP CONSTRAINT IF EXISTS chk_tickets_status;
ALTER TABLE tickets ADD CONSTRAINT chk_tickets_status
  CHECK (status IN ('new', 'open', 'in_progress', 'waiting', 'resolved', 'closed'));

ALTER TABLE tickets DROP CONSTRAINT IF EXISTS chk_tickets_category;
ALTER TABLE tickets ADD CONSTRAINT chk_tickets_category
  CHECK (category IN ('technical', 'billing', 'access', 'feature_request', 'bug', 'question', 'operations', 'other'));

-- Indexes for performance (add if missing)
CREATE INDEX IF NOT EXISTS idx_tickets_ticket_number ON tickets(ticket_number);
CREATE INDEX IF NOT EXISTS idx_tickets_status_priority ON tickets(status, priority);
CREATE INDEX IF NOT EXISTS idx_tickets_assigned_to ON tickets(assigned_to);
CREATE INDEX IF NOT EXISTS idx_tickets_created_by ON tickets(created_by);
CREATE INDEX IF NOT EXISTS idx_tickets_category ON tickets(category);
CREATE INDEX IF NOT EXISTS idx_tickets_active ON tickets(status) 
  WHERE status IN ('open', 'in_progress', 'new');

-- Ticket messages (conversation thread)
CREATE TABLE IF NOT EXISTS ticket_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  attachment_url TEXT,
  created_by UUID NOT NULL REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for performance (add if missing)
CREATE INDEX IF NOT EXISTS idx_tickets_ticket_number ON tickets(ticket_number);
CREATE INDEX IF NOT EXISTS idx_tickets_status_priority ON tickets(status, priority);
CREATE INDEX IF NOT EXISTS idx_tickets_assigned_to ON tickets(assigned_to);
CREATE INDEX IF NOT EXISTS idx_tickets_created_by ON tickets(created_by);
CREATE INDEX IF NOT EXISTS idx_tickets_category ON tickets(category);
CREATE INDEX IF NOT EXISTS idx_tickets_active ON tickets(status) 
  WHERE status IN ('open', 'in_progress', 'new');

-- Comments
COMMENT ON TABLE tickets IS 'Internal support/help desk ticket system';
COMMENT ON COLUMN tickets.ticket_number IS 'Human-readable unique ticket identifier (e.g., TICK-001)';
COMMENT ON COLUMN tickets.priority IS 'Urgency level: low, medium, high, urgent';
COMMENT ON COLUMN tickets.status IS 'Workflow state: new, open, in_progress, waiting, resolved, closed';
COMMENT ON COLUMN tickets.category IS 'Issue category: technical, billing, access, feature_request, bug, question, operations, other';
COMMENT ON COLUMN tickets.resolved_at IS 'Timestamp when ticket was marked as resolved';
COMMENT ON COLUMN tickets.closed_at IS 'Timestamp when ticket was closed (may differ from resolved_at if re-opened)';

COMMENT ON TABLE ticket_messages IS 'Conversation thread for each ticket';
COMMENT ON COLUMN ticket_messages.attachment_url IS 'Optional file attachment (screenshot, document, etc.)';
