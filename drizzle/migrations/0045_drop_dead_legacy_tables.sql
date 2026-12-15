-- Drop legacy tables that no code path and no database function uses.
--
-- Scope is deliberately narrow. A table is only dropped when ALL of these hold
-- on the live database:
--   * zero referenced rows,
--   * no Drizzle model / no `.from(table)` reference in `src/`,
--   * not named by any `public` function body,
--   * not used by a view,
--   * no incoming foreign key from a table we keep.
--
-- The DO block re-checks `count(*)` at run time and skips (never truncates) a
-- table that still has rows, so this migration cannot destroy live data. It is
-- idempotent: missing tables are skipped.
--
-- Deliberately KEPT (they look unused in `src/` but are load-bearing in SQL):
--   installments              -> tg_deal_won_to_receivable, tg_payment_apply, tg_payment_correct
--   commission_payables       -> tg_payment_apply, tg_payment_correct
--   activity_log              -> tg_log_activity, send_notification
--   task_activity             -> tg_task_activity (3 rows of history)
--   ticket_activity           -> tg_ticket_activity, tg_ticket_comment_activity,
--                                tg_ticket_attachment_activity
--   ticket_categories         -> tickets.tickets_category_id_fkey (+31 rows)
--   company_commission_rates  -> 48 rows of configuration, owner review needed
--   dispatch_access           -> dispatch_allows() used by dispatch rules
--   user_module_permissions   -> module_level(), tg_permission_audit
--   policies                  -> read by view v_renewals and has incoming FKs
--                                from tickets; revisit once the renewals page
--                                stops using v_renewals
--   ticket_attachments        -> still referenced by the storage.objects policy
--                                `ticket_attachment_read`
--
-- `documents` is dropped here: the only thing pointing at it was
-- `document_versions`, which is dropped first, and the app stores deal,
-- employee and refund files through `deal_documents`, `employee_documents` and
-- `refund_documents` instead.

DO $$
DECLARE
  target text;
  n bigint;
  -- Dependency order matters: document_versions references documents.
  -- `ticket_attachments` is intentionally absent: a policy on
  -- `storage.objects` (`ticket_attachment_read`) still references it, so the
  -- table cannot be dropped until that legacy storage policy is removed.
  targets text[] := ARRAY[
    'ticket_comments',
    'document_versions',
    'documents',
    'b2b_commission_takers',
    'notifications_legacy_unused'
  ];
BEGIN
  FOREACH target IN ARRAY targets LOOP
    IF to_regclass('public.' || target) IS NULL THEN
      RAISE NOTICE 'skip %: already absent', target;
      CONTINUE;
    END IF;

    EXECUTE format('SELECT count(*) FROM public.%I', target) INTO n;
    IF n > 0 THEN
      RAISE NOTICE 'skip %: % row(s) present, refusing to drop', target, n;
      CONTINUE;
    END IF;

    EXECUTE format('DROP TABLE public.%I', target);
    RAISE NOTICE 'dropped %', target;
  END LOOP;
END
$$;
