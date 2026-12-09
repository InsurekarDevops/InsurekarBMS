-- CRM / HRMS completion fixes (Accounts, expenses, assets, queries, service desk).
-- The live database already has invoice approval columns, ticket response
-- columns and ticket_sla_settings; this migration adds the remaining pieces and
-- backfills derived values. Idempotent so it can be re-run safely.

-- ---------------------------------------------------------------------------
-- Query tracking: department routing + first-response timestamp.
-- ---------------------------------------------------------------------------
ALTER TABLE public.query_logs
  ADD COLUMN IF NOT EXISTS department text NOT NULL DEFAULT 'operations';
ALTER TABLE public.query_logs
  ADD COLUMN IF NOT EXISTS first_response_at timestamp with time zone;

CREATE INDEX IF NOT EXISTS idx_query_logs_department ON public.query_logs(department);
CREATE INDEX IF NOT EXISTS idx_query_logs_assigned_to ON public.query_logs(assigned_to);

-- ---------------------------------------------------------------------------
-- Employee expenses: expense head + link to the Accounts expense ledger.
-- ---------------------------------------------------------------------------
ALTER TABLE public.employee_expenses
  ADD COLUMN IF NOT EXISTS expense_category_id uuid
  REFERENCES public.expense_categories(id) ON DELETE SET NULL;

ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS employee_expense_id uuid
  REFERENCES public.employee_expenses(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_expenses_employee_expense
  ON public.expenses(employee_expense_id)
  WHERE employee_expense_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_expenses_expense_date ON public.expenses(expense_date);
CREATE INDEX IF NOT EXISTS idx_payables_expense_id ON public.payables(expense_id);

-- ---------------------------------------------------------------------------
-- Service desk: SLA lookups + response/resolution reporting.
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_tickets_first_response ON public.tickets(first_response_at);
CREATE INDEX IF NOT EXISTS idx_tickets_resolution_minutes ON public.tickets(resolution_minutes);
CREATE INDEX IF NOT EXISTS idx_tickets_department_status ON public.tickets(department, status);

INSERT INTO public.ticket_sla_settings (priority, hours)
SELECT v.priority::ticket_priority, v.hours
FROM (VALUES ('critical', 2), ('high', 4), ('medium', 8), ('low', 24)) AS v(priority, hours)
WHERE NOT EXISTS (
  SELECT 1 FROM public.ticket_sla_settings s WHERE s.priority = v.priority::ticket_priority
);

UPDATE public.tickets
SET resolution_minutes = GREATEST(
  0,
  ROUND(EXTRACT(EPOCH FROM (resolved_at - created_at)) / 60)::int
)
WHERE resolved_at IS NOT NULL
  AND resolution_minutes IS NULL;

-- ---------------------------------------------------------------------------
-- Invoices: existing rows (pre-approval-flow) were issued, so treat as approved.
-- ---------------------------------------------------------------------------
UPDATE public.invoices SET status = 'approved' WHERE status IS NULL;
ALTER TABLE public.invoices ALTER COLUMN status SET DEFAULT 'draft'::invoice_status;
CREATE INDEX IF NOT EXISTS idx_invoices_status ON public.invoices(status);

-- ---------------------------------------------------------------------------
-- Assets: relational register + assignment/allotment history.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  category text,
  asset_code text,
  serial_number text,
  imei_number text,
  chassis_number text,
  registration_number text,
  assigned_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  location text,
  purchase_date date NOT NULL DEFAULT CURRENT_DATE,
  purchase_cost numeric(14, 2) NOT NULL DEFAULT 0,
  salvage_value numeric(14, 2) NOT NULL DEFAULT 0,
  useful_life_years integer NOT NULL DEFAULT 5,
  depreciation_method text NOT NULL DEFAULT 'straight_line',
  status text NOT NULL DEFAULT 'active',
  notes text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.asset_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id uuid NOT NULL REFERENCES public.assets(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_at timestamp with time zone NOT NULL DEFAULT now(),
  returned_at timestamp with time zone,
  return_condition text,
  notes text,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_assets_assigned_to ON public.assets(assigned_to);
CREATE INDEX IF NOT EXISTS idx_asset_assignments_asset ON public.asset_assignments(asset_id);
CREATE INDEX IF NOT EXISTS idx_asset_assignments_profile ON public.asset_assignments(profile_id);

-- One open assignment per asset at a time.
CREATE UNIQUE INDEX IF NOT EXISTS uq_asset_assignments_open
  ON public.asset_assignments(asset_id)
  WHERE returned_at IS NULL;
