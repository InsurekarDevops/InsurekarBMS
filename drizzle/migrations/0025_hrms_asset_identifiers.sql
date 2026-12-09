-- HRMS asset requests: capture the physical asset identifiers at request time
-- (phone IMEI, laptop serial, car/bike chassis + plate number).
ALTER TABLE public.asset_requests
  ADD COLUMN IF NOT EXISTS asset_code text,
  ADD COLUMN IF NOT EXISTS serial_number text,
  ADD COLUMN IF NOT EXISTS imei_number text,
  ADD COLUMN IF NOT EXISTS chassis_number text,
  ADD COLUMN IF NOT EXISTS registration_number text;

CREATE INDEX IF NOT EXISTS idx_asset_requests_asset_code
  ON public.asset_requests(asset_code);
