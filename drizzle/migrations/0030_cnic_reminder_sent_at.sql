-- CNIC expiry reminders: remember when the last outbound reminder was sent so
-- the daily cron only emails each employee once per renewal cycle.
-- Idempotent so it can be re-run safely against production.

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS cnic_reminder_sent_at timestamptz;
