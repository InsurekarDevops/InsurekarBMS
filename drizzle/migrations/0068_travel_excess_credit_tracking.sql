ALTER TABLE public.travel_excess_payments
  ADD COLUMN IF NOT EXISTS client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS consumed_by_deal_id uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS consumed_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_travel_excess_payments_client_open
  ON public.travel_excess_payments (client_id)
  WHERE disposition = 'carry_forward' AND consumed_by_deal_id IS NULL;
