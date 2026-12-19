-- Restore the full previous-system Travel Posting and Amount Transfer Details
-- fields on the deal detail view.
--
-- 1. travel_transfers gets dedicated `bank_name` and `agent` columns (the
--    legacy travel_posting_transfers table had them; migration 0050 folded
--    both into remarks). Backfill from the still-present legacy table by id,
--    then fall back to parsing the "Agent: ... | Bank: ..." remarks format so
--    rows created since the backfill keep showing the old columns.
-- 2. migration 0051 converted travel_posting_rows.commission_approval from
--    nullable text to NOT NULL boolean but left the trigger functions writing
--    legacy text/NULL values. Re-point both triggers at boolean semantics so
--    inserting/editing a travel row no longer fails on the constraint and the
--    >45% approval flag continues to behave as the app expects.
--
-- Idempotent: safe to re-run.

ALTER TABLE public.travel_transfers
  ADD COLUMN IF NOT EXISTS bank_name text,
  ADD COLUMN IF NOT EXISTS agent text;

DO $$
BEGIN
  IF to_regclass('public.travel_posting_transfers') IS NOT NULL THEN
    UPDATE public.travel_transfers tt
    SET
      bank_name = COALESCE(tt.bank_name, NULLIF(btrim(l.bank_name), '')),
      agent = COALESCE(tt.agent, NULLIF(btrim(l.agent), ''))
    FROM public.travel_posting_transfers l
    WHERE l.id = tt.id
      AND (
        tt.bank_name IS NULL
        OR tt.agent IS NULL
      );
  END IF;
END $$;

-- Recover fields from the remarks marker written by migration 0050.
UPDATE public.travel_transfers
SET
  agent = COALESCE(
    agent,
    NULLIF(btrim(substring(remarks from 'Agent:[[:space:]]*([^|]+)')), '')
  ),
  bank_name = COALESCE(
    bank_name,
    NULLIF(btrim(substring(remarks from 'Bank:[[:space:]]*([^|]+)')), '')
  )
WHERE (agent IS NULL OR bank_name IS NULL)
  AND remarks IS NOT NULL
  AND remarks ~* '(Agent|Bank):';

CREATE OR REPLACE FUNCTION public.tg_travel_row_commission_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  is_mgr boolean := auth.uid() IS NULL
    OR public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'management');
BEGIN
  IF coalesce(NEW.commission_percentage, 0) <= 45 THEN
    NEW.commission_approval := false;
    NEW.commission_approval_by := NULL;
    NEW.commission_approval_at := NULL;
    RETURN NEW;
  END IF;

  IF is_mgr THEN
    IF TG_OP = 'INSERT'
       OR NEW.commission_percentage IS DISTINCT FROM OLD.commission_percentage THEN
      NEW.commission_approval := true;
      NEW.commission_approval_by := auth.uid();
      NEW.commission_approval_at := now();
    END IF;
  ELSE
    IF TG_OP = 'INSERT'
       OR NEW.commission_percentage IS DISTINCT FROM OLD.commission_percentage THEN
      NEW.commission_approval := true;
      NEW.commission_approval_by := NULL;
      NEW.commission_approval_at := NULL;
    ELSE
      NEW.commission_approval := OLD.commission_approval;
      NEW.commission_approval_by := OLD.commission_approval_by;
      NEW.commission_approval_at := OLD.commission_approval_at;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.tg_travel_row_commission_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _deal uuid;
  _who text;
BEGIN
  IF NEW.commission_approval = true
     AND (
       TG_OP = 'INSERT'
       OR OLD.commission_approval IS DISTINCT FROM true
       OR NEW.commission_percentage IS DISTINCT FROM OLD.commission_percentage
     ) THEN
    BEGIN
      SELECT deal_id INTO _deal FROM public.travel_postings WHERE id = NEW.posting_id;
      SELECT coalesce(full_name, email) INTO _who FROM public.profiles WHERE id = auth.uid();
      INSERT INTO public.notifications(
        user_id, type, title, body, href, entity_type, entity_id, actor_id, notify_on
      )
      SELECT DISTINCT
        ur.user_id,
        'system',
        'Travel commission above 45% needs approval',
        coalesce(_who, 'A user') || ' entered ' || NEW.commission_percentage || '% commission on travel policy ' || coalesce(NEW.policy_number, '(no number)') || '. Please approve, edit or reject.',
        '/deals/' || _deal::text,
        'deal',
        _deal,
        auth.uid(),
        (now() AT TIME ZONE 'Asia/Karachi')::date
      FROM public.user_roles ur
      WHERE ur.role IN ('admin', 'management')
      ON CONFLICT DO NOTHING;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'travel commission notification skipped: %', SQLERRM;
    END;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS travel_row_commission_approval ON public.travel_posting_rows;
CREATE TRIGGER travel_row_commission_approval
  BEFORE INSERT OR UPDATE ON public.travel_posting_rows
  FOR EACH ROW EXECUTE FUNCTION public.tg_travel_row_commission_approval();

DROP TRIGGER IF EXISTS travel_row_commission_notify ON public.travel_posting_rows;
CREATE TRIGGER travel_row_commission_notify
  AFTER INSERT OR UPDATE ON public.travel_posting_rows
  FOR EACH ROW EXECUTE FUNCTION public.tg_travel_row_commission_notify();
