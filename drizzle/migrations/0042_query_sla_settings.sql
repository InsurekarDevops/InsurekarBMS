-- 0042 — Editable SLA targets for employee queries (idempotent)
--
-- Employee queries (`query_logs`) had their turnaround targets hardcoded in
-- `hrms.actions.ts` (urgent 4h / high 24h / medium 72h / low 120h) with no UI,
-- so admins editing "SLA Targets by Priority" reasonably assumed queries were
-- covered too. This adds a dedicated table, kept separate from
-- `ticket_sla_settings` so ticket targets can never move a query due date
-- (and vice versa — the ticket trigger only ever reads `ticket_sla_settings`).
--
--   department IS NULL -> global default for every department
--   department = 'x'   -> override used when a query is routed to that dept
--
-- Seeded with to the previous hardcoded values, so behaviour is unchanged on
-- the day this is applied. Safe to run more than once.

CREATE TABLE IF NOT EXISTS public.query_sla_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  department text,
  priority text NOT NULL,
  hours numeric(6, 2) NOT NULL DEFAULT 72,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS query_sla_priority_default
  ON public.query_sla_settings (priority)
  WHERE department IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS query_sla_priority_department
  ON public.query_sla_settings (priority, department);

INSERT INTO public.query_sla_settings (department, priority, hours)
VALUES
  (NULL, 'urgent', 4),
  (NULL, 'high', 24),
  (NULL, 'medium', 72),
  (NULL, 'low', 120)
ON CONFLICT DO NOTHING;
