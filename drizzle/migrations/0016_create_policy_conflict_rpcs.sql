-- Policy Conflict Detection RPC Functions
-- Prevents duplicate policy numbers across deals and travel policies

-- Function 1: Normalize policy number for consistent comparison
CREATE OR REPLACE FUNCTION normalize_policy_number(policy_no TEXT)
RETURNS TEXT
LANGUAGE SQL
IMMUTABLE
AS $$
  SELECT UPPER(REGEXP_REPLACE(COALESCE(policy_no, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

COMMENT ON FUNCTION normalize_policy_number(TEXT) IS 'Removes non-alphanumeric characters and converts to uppercase for consistent policy number comparison';

-- Function 2: Check for policy conflicts in deals table
CREATE OR REPLACE FUNCTION deal_policy_conflict(
  _policy_number TEXT,
  _exclude_deal_id UUID DEFAULT NULL
)
RETURNS TABLE (
  deal_id UUID,
  deal_number TEXT,
  policy_number TEXT,
  normalized_policy TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE SQL
STABLE
AS $$
  SELECT 
    id AS deal_id,
    deal_number,
    policy_number,
    normalize_policy_number(policy_number) AS normalized_policy,
    created_at
  FROM deals
  WHERE 
    deleted_at IS NULL
    AND policy_number IS NOT NULL
    AND normalize_policy_number(policy_number) = normalize_policy_number(_policy_number)
    AND (_exclude_deal_id IS NULL OR id != _exclude_deal_id)
  ORDER BY created_at DESC;
$$;

COMMENT ON FUNCTION deal_policy_conflict(TEXT, UUID) IS 'Returns all non-deleted deals with the same normalized policy number, excluding the specified deal_id if provided';

-- Function 3: Check for policy conflicts in travel_policies table (if it exists)
-- Note: This function will work once travel_policies table is created in a future migration
CREATE OR REPLACE FUNCTION travel_policy_conflict(
  _policy_number TEXT,
  _exclude_policy_id UUID DEFAULT NULL
)
RETURNS TABLE (
  policy_id UUID,
  policy_number TEXT,
  normalized_policy TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  -- Check if travel_policies table exists
  IF EXISTS (
    SELECT FROM information_schema.tables 
    WHERE table_schema = 'public' 
    AND table_name = 'travel_policies'
  ) THEN
    RETURN QUERY
    SELECT 
      id AS policy_id,
      policy_number,
      normalize_policy_number(policy_number) AS normalized_policy,
      created_at
    FROM travel_policies
    WHERE 
      deleted_at IS NULL
      AND policy_number IS NOT NULL
      AND normalize_policy_number(policy_number) = normalize_policy_number(_policy_number)
      AND (_exclude_policy_id IS NULL OR id != _exclude_policy_id)
    ORDER BY created_at DESC;
  ELSE
    -- Table doesn't exist yet, return empty result
    RETURN;
  END IF;
END;
$$;

COMMENT ON FUNCTION travel_policy_conflict(TEXT, UUID) IS 'Returns all non-deleted travel policies with the same normalized policy number, excluding the specified policy_id if provided. Returns empty if travel_policies table does not exist yet.';

-- Create indexes on policy_number if they don't exist (for performance)
CREATE INDEX IF NOT EXISTS idx_deals_policy_number ON deals(policy_number) WHERE policy_number IS NOT NULL AND deleted_at IS NULL;

-- Comments on the approach
COMMENT ON FUNCTION normalize_policy_number IS 'Normalizes policy numbers by removing non-alphanumeric characters and converting to uppercase. Example: "ABC-123/2024" -> "ABC1232024"';
