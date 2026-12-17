-- Add audit columns to travel_posting_delivery_status to match Drizzle schema
-- (src/db/schema/travel.ts) and travel-posting.actions.ts.
ALTER TABLE public.travel_posting_delivery_status
  ADD COLUMN IF NOT EXISTS updated_by uuid,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
