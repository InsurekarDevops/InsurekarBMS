-- Service Desk hardening (idempotent)
-- 1. Align the live columns with the application schema (0014 added these in SQL
--    only; repeated here so fresh databases converge).
ALTER TABLE public.tickets ADD COLUMN IF NOT EXISTS title TEXT;
ALTER TABLE public.tickets ADD COLUMN IF NOT EXISTS category TEXT;
ALTER TABLE public.tickets ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ;
ALTER TABLE public.tickets ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;

-- 2. Ticket numbers must be unique (the app generates TKT-YYMMDD-XXXX).
--    De-duplicate existing rows first so the index can be created safely.
WITH ranked AS (
  SELECT
    id,
    ticket_number,
    ROW_NUMBER() OVER (PARTITION BY ticket_number ORDER BY created_at, id) AS rn
  FROM public.tickets
)
UPDATE public.tickets AS t
SET ticket_number = t.ticket_number || '-dup-' || ranked.rn
FROM ranked
WHERE t.id = ranked.id
  AND ranked.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS ux_tickets_ticket_number
  ON public.tickets(ticket_number);

-- 3. Backfill an SLA clock for legacy open tickets so SLA reporting is usable.
UPDATE public.tickets
SET sla_due_at = created_at + CASE priority
  WHEN 'urgent' THEN INTERVAL '4 hours'
  WHEN 'high'   THEN INTERVAL '8 hours'
  WHEN 'low'    THEN INTERVAL '72 hours'
  ELSE INTERVAL '24 hours'
END
WHERE sla_due_at IS NULL
  AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_tickets_sla_due_at
  ON public.tickets(sla_due_at)
  WHERE deleted_at IS NULL;

-- 4. Helpful index for the active-ticket lists.
CREATE INDEX IF NOT EXISTS idx_tickets_team_status
  ON public.tickets(assigned_team_id, status)
  WHERE deleted_at IS NULL;

-- 5. Ensure the conversation table carries the soft-delete columns (0018).
ALTER TABLE public.ticket_messages ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE public.ticket_messages ADD COLUMN IF NOT EXISTS deleted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.ticket_messages ADD COLUMN IF NOT EXISTS delete_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_ticket_messages_ticket_created
  ON public.ticket_messages(ticket_id, created_at);
