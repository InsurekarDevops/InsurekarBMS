-- Phase 1 BMS Updates: Referral Partners, Renewal Date (45-day reminder), Structured Asset Codes
CREATE TABLE IF NOT EXISTS public.referral_partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  phone text,
  email text,
  default_commission_type text NOT NULL DEFAULT 'fixed',
  default_commission_value numeric(14, 2) NOT NULL DEFAULT 0,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.referral_leads
  ADD COLUMN IF NOT EXISTS referral_partner_id uuid REFERENCES public.referral_partners(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS referral_commission_amount numeric(14, 2) NOT NULL DEFAULT 0;

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS renewal_date date;

ALTER TABLE public.assets
  ADD COLUMN IF NOT EXISTS asset_code text,
  ADD COLUMN IF NOT EXISTS imei_number text,
  ADD COLUMN IF NOT EXISTS chassis_number text,
  ADD COLUMN IF NOT EXISTS registration_number text,
  ADD COLUMN IF NOT EXISTS serial_number text;

CREATE INDEX IF NOT EXISTS idx_clients_renewal_date ON public.clients(renewal_date);
CREATE INDEX IF NOT EXISTS idx_assets_asset_code ON public.assets(asset_code);
