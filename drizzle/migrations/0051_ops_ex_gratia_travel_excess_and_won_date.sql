-- 1. Backfill won_date on migrated Won deals where won_date is NULL.
UPDATE public.deals d
SET won_date = COALESCE(d.deal_date, (d.created_at AT TIME ZONE 'Asia/Karachi')::date)
FROM public.deal_stages ds
WHERE d.stage_id = ds.id
  AND ds.is_won = true
  AND d.won_date IS NULL;

-- 2. Ex Gratia Payments (Operations head — subtracted from employee income).
CREATE TABLE IF NOT EXISTS public.ex_gratia_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  deal_id uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  amount numeric(14, 2) NOT NULL DEFAULT 0,
  payment_date date NOT NULL DEFAULT CURRENT_DATE,
  reason text,
  created_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ex_gratia_employee ON public.ex_gratia_payments(employee_id);
CREATE INDEX IF NOT EXISTS idx_ex_gratia_date ON public.ex_gratia_payments(payment_date);

-- 3. Travel Commission Master Data (Payable to Commission Company).
CREATE TABLE IF NOT EXISTS public.travel_commission_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL UNIQUE REFERENCES public.insurance_companies(id) ON DELETE CASCADE,
  payable_commission_pct numeric(7, 4) NOT NULL DEFAULT 0,
  notes text,
  updated_by uuid REFERENCES public.profiles(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Travel Posting Excess Payments (carry_forward vs add_to_loading).
CREATE TABLE IF NOT EXISTS public.travel_excess_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  posting_id uuid REFERENCES public.travel_postings(id) ON DELETE SET NULL,
  excess_amount numeric(14, 2) NOT NULL DEFAULT 0,
  disposition text NOT NULL CHECK (disposition IN ('carry_forward', 'add_to_loading')),
  notes text,
  created_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_travel_excess_deal ON public.travel_excess_payments(deal_id);
