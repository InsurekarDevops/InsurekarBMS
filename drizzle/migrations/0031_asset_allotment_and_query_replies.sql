-- Asset allotment from HRMS asset requests + threaded query responses.
-- Idempotent so it can be re-run safely against production.

ALTER TABLE asset_requests
  ADD COLUMN IF NOT EXISTS asset_id uuid REFERENCES assets(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_asset_requests_asset_id ON asset_requests (asset_id);

CREATE TABLE IF NOT EXISTS query_log_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  query_id uuid NOT NULL REFERENCES query_logs(id) ON DELETE CASCADE,
  author_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_query_log_messages_query
  ON query_log_messages (query_id, created_at);
