-- Reconcile travel_posting_rows.commission_approval with the Drizzle schema:
-- live data used nullable text ('pending' / NULL) while the app expects a
-- non-null boolean defaulting to false.
--
-- Legacy meaning: 'pending' = approval required (>45% commission) -> true.
-- Approved/cleared values ('approved', 'false', '', 0, no, NULL) -> false.
-- Approval identity/timestamp remain in commission_approval_by/at.
--
-- Idempotent: safe to re-run.

DO $$
DECLARE
  col_type text;
BEGIN
  IF to_regclass('public.travel_posting_rows') IS NULL THEN
    RETURN;
  END IF;

  SELECT c.data_type
  INTO col_type
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
    AND c.table_name = 'travel_posting_rows'
    AND c.column_name = 'commission_approval';

  IF col_type IS NULL THEN
    ALTER TABLE public.travel_posting_rows
      ADD COLUMN commission_approval boolean NOT NULL DEFAULT false;
    RETURN;
  END IF;

  IF col_type <> 'boolean' THEN
    ALTER TABLE public.travel_posting_rows
      ALTER COLUMN commission_approval DROP DEFAULT;

    ALTER TABLE public.travel_posting_rows
      ALTER COLUMN commission_approval TYPE boolean
      USING (
        CASE
          WHEN commission_approval IS NULL THEN false
          WHEN lower(btrim(commission_approval::text)) IN
            ('', 'false', 'f', '0', 'no', 'approved') THEN false
          ELSE true
        END
      );
  END IF;

  UPDATE public.travel_posting_rows
  SET commission_approval = false
  WHERE commission_approval IS NULL;

  ALTER TABLE public.travel_posting_rows
    ALTER COLUMN commission_approval SET DEFAULT false;

  ALTER TABLE public.travel_posting_rows
    ALTER COLUMN commission_approval SET NOT NULL;
END $$;
