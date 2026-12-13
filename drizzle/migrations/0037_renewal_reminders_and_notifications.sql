-- ============================================================================
-- 0037 — Renewal reminders + notification bell
--
-- Adds the persisted reminder table and the generic notification table that
-- powers the dashboard bell. Notifications are per-recipient materialized
-- rows: `user_id` is resolved server-side when the event happens, and
-- `notify_on` gates when the bell is allowed to surface the row.
--
-- Idempotent: safe to re-run on a database that already has either table.
-- No triggers, RLS policies or RPCs are touched.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.renewal_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL,
  reminder_date date NOT NULL,
  remarks text,
  status text NOT NULL DEFAULT 'pending',
  completed_at timestamptz,
  completed_by uuid,
  created_by uuid NOT NULL,
  team_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid,
  delete_reason text
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_renewal_reminders_client'
  ) THEN
    ALTER TABLE public.renewal_reminders
      ADD CONSTRAINT fk_renewal_reminders_client
      FOREIGN KEY (client_id) REFERENCES public.clients (id) ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_renewal_reminders_team'
  ) THEN
    ALTER TABLE public.renewal_reminders
      ADD CONSTRAINT fk_renewal_reminders_team
      FOREIGN KEY (team_id) REFERENCES public.teams (id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ck_renewal_reminders_status'
  ) THEN
    ALTER TABLE public.renewal_reminders
      ADD CONSTRAINT ck_renewal_reminders_status
      CHECK (status IN ('pending', 'done'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_renewal_reminders_date
  ON public.renewal_reminders (reminder_date);
CREATE INDEX IF NOT EXISTS idx_renewal_reminders_created_by
  ON public.renewal_reminders (created_by);
CREATE INDEX IF NOT EXISTS idx_renewal_reminders_team_id
  ON public.renewal_reminders (team_id);
CREATE INDEX IF NOT EXISTS idx_renewal_reminders_status_date
  ON public.renewal_reminders (status, reminder_date);
CREATE INDEX IF NOT EXISTS idx_renewal_reminders_client_id
  ON public.renewal_reminders (client_id);

-- ----------------------------------------------------------------------------
-- Legacy-shape guard.
--
-- This project's database already contains a `notifications` table with an
-- unrelated shape (`kind`, `message`, `is_read`, `dedupe_key`) that no file in
-- this repository creates or reads, and which held 0 rows when this migration
-- was written. `CREATE TABLE IF NOT EXISTS` would silently keep that shape and
-- every bell query would then fail on the missing `type` / `notify_on` /
-- `read_at` columns.
--
-- The table is renamed — never dropped — so nothing is lost. If a real
-- notification table does exist but only lacks `type`, the migration stops
-- loudly instead of guessing.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  legacy_exists boolean;
  legacy_has_type boolean;
  legacy_index text;
BEGIN
  IF to_regclass('public.notifications') IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'notifications'
        AND column_name = 'type'
    ) INTO legacy_has_type;

    IF NOT legacy_has_type THEN
      IF to_regclass('public.notifications_legacy_unused') IS NOT NULL THEN
        RAISE EXCEPTION
          'Both public.notifications (without a "type" column) and public.notifications_legacy_unused exist. Rename or drop one before running 0037.';
      END IF;

      ALTER TABLE public.notifications RENAME TO notifications_legacy_unused;

      -- Index/constraint names are not renamed with the table, and the new
      -- table's implicit `notifications_pkey` would collide with the legacy
      -- one. Free the namespace; the legacy indexes keep working.
      FOR legacy_index IN
        SELECT indexname
        FROM pg_indexes
        WHERE schemaname = 'public' AND tablename = 'notifications_legacy_unused'
      LOOP
        EXECUTE format(
          'ALTER INDEX public.%I RENAME TO %I',
          legacy_index,
          'legacy_' || legacy_index
        );
      END LOOP;

      RAISE NOTICE
        'Renamed the unused legacy public.notifications table to public.notifications_legacy_unused (no data dropped).';
    END IF;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  type text NOT NULL,
  title text NOT NULL,
  body text,
  href text,
  entity_type text,
  entity_id uuid,
  actor_id uuid,
  notify_on date NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_notifications_user'
  ) THEN
    ALTER TABLE public.notifications
      ADD CONSTRAINT fk_notifications_user
      FOREIGN KEY (user_id) REFERENCES public.profiles (id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_notifications_user_read
  ON public.notifications (user_id, read_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user_notify_on
  ON public.notifications (user_id, notify_on);
CREATE INDEX IF NOT EXISTS idx_notifications_entity
  ON public.notifications (entity_type, entity_id);

-- Dedupe key: one bell row per recipient/type/entity. Partial so the many
-- non-entity (system) notifications are never blocked.
CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_user_entity
  ON public.notifications (user_id, type, entity_type, entity_id)
  WHERE entity_id IS NOT NULL;
