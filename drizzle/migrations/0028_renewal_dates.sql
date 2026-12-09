-- Renewal date capture for clients and deals, plus 45-day reminder indexes.
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS renewal_date date;

ALTER TABLE public.deals
  ADD COLUMN IF NOT EXISTS renewal_date date;

CREATE INDEX IF NOT EXISTS idx_clients_renewal_date ON public.clients (renewal_date);
CREATE INDEX IF NOT EXISTS idx_deals_renewal_date ON public.deals (renewal_date);
