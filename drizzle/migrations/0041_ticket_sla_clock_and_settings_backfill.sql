-- 0041 — SLA clock keeps an explicitly assigned due time (idempotent)
--
-- The baseline trigger re-derived `sla_due_at` from `created_at` on *every*
-- update. Two consequences:
--   * reopening a ticket (the app sets a fresh `now() + hours` window) was
--     immediately reverted to `created_at + hours`, i.e. a due date in the past,
--     so the reopened ticket showed as breached straight away;
--   * any edit after an SLA-target change silently re-dated the ticket.
--
-- This replaces the function so the clock is (re)started only when it is not
-- being managed explicitly:
--   * INSERT                   -> always start the clock
--   * priority changed         -> re-base on the new priority
--   * sla_due_at is still NULL -> fill it in
-- Everything else is unchanged: numbering, resolved/closed timestamps,
-- resolution minutes, breach flag and updated_at.
--
-- `updateSlaSettingsAction` now performs the deliberate re-dating of open
-- tickets when an SLA target actually changes, so nothing is lost by no longer
-- recomputing on every write.

DO $migration$
BEGIN
  IF to_regclass('public.tickets') IS NULL THEN
    RETURN;
  END IF;

  EXECUTE $fn$
    CREATE OR REPLACE FUNCTION public.tg_ticket_before()
    RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $body$
    DECLARE
      h numeric;
      start_clock boolean;
    BEGIN
      IF TG_OP = 'INSERT' THEN
        IF (NEW.ticket_number IS NULL OR NEW.ticket_number = '')
           AND to_regclass('public.ticket_number_seq') IS NOT NULL THEN
          NEW.ticket_number := 'TKT-' || lpad(nextval('public.ticket_number_seq')::text, 5, '0');
        END IF;
        start_clock := true;
      ELSE
        start_clock := (NEW.sla_due_at IS NULL
                        OR NEW.priority IS DISTINCT FROM OLD.priority);
      END IF;

      IF start_clock AND to_regclass('public.ticket_sla_settings') IS NOT NULL THEN
        SELECT hours INTO h FROM public.ticket_sla_settings
          WHERE priority = NEW.priority
            AND (category_id = (to_jsonb(NEW) ->> 'category_id')::uuid OR category_id IS NULL)
          ORDER BY category_id NULLS LAST
          LIMIT 1;
        IF h IS NOT NULL THEN
          NEW.sla_due_at := COALESCE(NEW.created_at, now()) + (h || ' hours')::interval;
        END IF;
      END IF;

      IF NEW.status IN ('resolved', 'closed') THEN
        IF NEW.resolved_at IS NULL THEN
          NEW.resolved_at := now();
        END IF;
        NEW.resolution_minutes := GREATEST(
          0,
          (EXTRACT(EPOCH FROM (NEW.resolved_at - COALESCE(NEW.created_at, now()))) / 60)::int
        );
        IF NEW.status = 'closed' AND NEW.closed_at IS NULL THEN
          NEW.closed_at := now();
        END IF;
      ELSE
        NEW.resolved_at := NULL;
        NEW.closed_at := NULL;
        NEW.resolution_minutes := NULL;
      END IF;

      NEW.sla_breached := (NEW.sla_due_at IS NOT NULL
        AND COALESCE(NEW.resolved_at, now()) > NEW.sla_due_at);
      NEW.updated_at := now();
      RETURN NEW;
    END;
    $body$;
  $fn$;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'tickets_before'
      AND tgrelid = 'public.tickets'::regclass
  ) THEN
    CREATE TRIGGER tickets_before BEFORE INSERT OR UPDATE ON public.tickets
      FOR EACH ROW EXECUTE FUNCTION public.tg_ticket_before();
  END IF;
END
$migration$;
