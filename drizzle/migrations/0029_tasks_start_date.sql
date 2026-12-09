-- Task timelines: capture a start date alongside the existing due date.
-- Idempotent so it can be re-run safely against production.

ALTER TABLE tasks ADD COLUMN IF NOT EXISTS start_date date;

-- Backfill legacy tasks so the timeline view always has an anchor.
UPDATE tasks
SET start_date = COALESCE(created_at::date, CURRENT_DATE)
WHERE start_date IS NULL;

CREATE INDEX IF NOT EXISTS idx_tasks_start_date ON tasks (start_date);
