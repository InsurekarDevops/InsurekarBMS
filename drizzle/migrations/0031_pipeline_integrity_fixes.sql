-- Pipeline integrity fixes.
-- 1. Junk / On Hold are reporting-neutral stages, never Lost or Won.
-- 2. Stage-history attribution for the Next.js app (direct Postgres): the app
--    sets app.current_user_id per transaction, while Supabase keeps auth.uid().
--    The app no longer inserts its own history row, so each move logs exactly once.
-- 3. Lost reason is enforced in the database, not only in the UI.
-- 4. Stage remarks get least-privilege RLS policies (read/add only, tied to a
--    deal the user can actually see).
-- Idempotent so it can be re-run safely against production.

UPDATE public.deal_stages
SET is_lost = false, is_won = false
WHERE name IN ('Junk', 'On Hold')
  AND (is_lost = true OR is_won = true);

-- Remove historical duplicates written twice by the old app path: the trigger
-- row had changed_by = NULL while the app row recorded the actor milliseconds
-- later. Only NULL-actor rows with an attributed twin are deleted.
DELETE FROM public.deal_stage_history h
USING public.deal_stage_history d
WHERE h.changed_by IS NULL
  AND d.changed_by IS NOT NULL
  AND d.deal_id = h.deal_id
  AND d.from_stage_id IS NOT DISTINCT FROM h.from_stage_id
  AND d.to_stage_id IS NOT DISTINCT FROM h.to_stage_id
  AND abs(extract(epoch FROM (d.created_at - h.created_at))) <= 5;

CREATE OR REPLACE FUNCTION public.tg_deal_stage_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  actor uuid;
BEGIN
  actor := COALESCE(
    auth.uid(),
    NULLIF(current_setting('app.current_user_id', true), '')::uuid,
    NEW.created_by
  );

  IF TG_OP = 'INSERT' THEN
    IF NEW.stage_id IS NOT NULL THEN
      INSERT INTO public.deal_stage_history(deal_id, from_stage_id, to_stage_id, changed_by)
      VALUES (NEW.id, NULL, NEW.stage_id, actor);
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.stage_id IS DISTINCT FROM OLD.stage_id THEN
    INSERT INTO public.deal_stage_history(deal_id, from_stage_id, to_stage_id, changed_by)
    VALUES (NEW.id, OLD.stage_id, NEW.stage_id, actor);
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.tg_deals_lost_reason()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  target_is_lost boolean := false;
BEGIN
  IF NEW.stage_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.stage_id IS NOT DISTINCT FROM OLD.stage_id THEN
    RETURN NEW;
  END IF;

  SELECT is_lost INTO target_is_lost
  FROM public.deal_stages
  WHERE id = NEW.stage_id;

  IF COALESCE(target_is_lost, false)
     AND (NEW.lost_reason IS NULL OR btrim(NEW.lost_reason) = '') THEN
    RAISE EXCEPTION 'A lost reason is required when moving a deal to a lost stage.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS deals_lost_reason ON public.deals;
CREATE TRIGGER deals_lost_reason
BEFORE UPDATE OF stage_id ON public.deals
FOR EACH ROW EXECUTE FUNCTION public.tg_deals_lost_reason();

ALTER TABLE public.deal_stage_remarks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS deal_stage_remarks_select ON public.deal_stage_remarks;
CREATE POLICY deal_stage_remarks_select ON public.deal_stage_remarks
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.deals d
      WHERE d.id = deal_stage_remarks.deal_id
        AND d.deleted_at IS NULL
    )
  );

DROP POLICY IF EXISTS deal_stage_remarks_insert ON public.deal_stage_remarks;
CREATE POLICY deal_stage_remarks_insert ON public.deal_stage_remarks
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.deals d
      WHERE d.id = deal_stage_remarks.deal_id
        AND d.deleted_at IS NULL
    )
  );
