-- Drizzle schema (src/db/schema/travel.ts) reads `updated_by` and `updated_at`
-- from `travel_posting_delivery_status`, but migration 0005 only created
-- `posting_id` and `sent_status`. A database built from the migration chain
-- therefore fails on every deal that has a travel posting:
--   column "updated_by" does not exist
-- This migration adds the audit columns and restores the seeding trigger.
-- Idempotent: safe to re-run.

BEGIN;

ALTER TABLE public.travel_posting_delivery_status
  ADD COLUMN IF NOT EXISTS updated_by uuid,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz;

UPDATE public.travel_posting_delivery_status
SET updated_at = now()
WHERE updated_at IS NULL;

ALTER TABLE public.travel_posting_delivery_status
  ALTER COLUMN updated_at SET DEFAULT now(),
  ALTER COLUMN updated_at SET NOT NULL;

CREATE OR REPLACE FUNCTION public.tg_travel_posting_delivery_default()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.travel_posting_delivery_status (posting_id)
  VALUES (NEW.id)
  ON CONFLICT (posting_id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.tg_travel_posting_delivery_default() FROM PUBLIC;

DROP TRIGGER IF EXISTS travel_posting_delivery_default ON public.travel_postings;
CREATE TRIGGER travel_posting_delivery_default
AFTER INSERT ON public.travel_postings
FOR EACH ROW EXECUTE FUNCTION public.tg_travel_posting_delivery_default();

-- Postings created before the trigger existed still need their Unsent row.
INSERT INTO public.travel_posting_delivery_status (posting_id)
SELECT id FROM public.travel_postings
ON CONFLICT (posting_id) DO NOTHING;

COMMIT;
