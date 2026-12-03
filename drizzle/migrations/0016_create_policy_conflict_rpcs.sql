-- Policy Conflict Detection RPC Functions
-- Prevents duplicate policy numbers across deals and travel policies
-- Preserves existing Supabase RPC signatures if already defined.

-- Function 1: Normalize policy number for consistent comparison
DO $$
BEGIN
  IF to_regprocedure('public.normalize_policy_number(text)') IS NULL THEN
    CREATE FUNCTION public.normalize_policy_number(policy_no TEXT)
    RETURNS TEXT
    LANGUAGE SQL
    IMMUTABLE
    AS $fn$
      SELECT UPPER(REGEXP_REPLACE(COALESCE(policy_no, ''), '[^A-Za-z0-9]', '', 'g'));
    $fn$;
  END IF;
END $$;

COMMENT ON FUNCTION public.normalize_policy_number(TEXT) IS 'Removes non-alphanumeric characters and converts to uppercase for consistent policy number comparison';

-- Function 2: Check for policy conflicts in deals table
DO $$
BEGIN
  IF to_regprocedure('public.deal_policy_conflict(text, uuid)') IS NULL THEN
    CREATE FUNCTION public.deal_policy_conflict(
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
    AS $fn$
      SELECT
        id AS deal_id,
        deal_number,
        policy_number,
        public.normalize_policy_number(policy_number) AS normalized_policy,
        created_at
      FROM deals
      WHERE
        deleted_at IS NULL
        AND policy_number IS NOT NULL
        AND public.normalize_policy_number(policy_number) = public.normalize_policy_number(_policy_number)
        AND (_exclude_deal_id IS NULL OR id != _exclude_deal_id)
      ORDER BY created_at DESC;
    $fn$;
  END IF;
END $$;

-- Function 3: Check for policy conflicts in travel_policies table (if it exists)
DO $$
BEGIN
  IF to_regprocedure('public.travel_policy_conflict(text, uuid)') IS NULL THEN
    CREATE FUNCTION public.travel_policy_conflict(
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
    AS $fn$
    BEGIN
      IF EXISTS (
        SELECT FROM information_schema.tables
        WHERE table_schema = 'public'
        AND table_name = 'travel_policies'
      ) THEN
        RETURN QUERY
        SELECT
          id AS policy_id,
          policy_number,
          public.normalize_policy_number(policy_number) AS normalized_policy,
          created_at
        FROM travel_policies
        WHERE
          deleted_at IS NULL
          AND policy_number IS NOT NULL
          AND public.normalize_policy_number(policy_number) = public.normalize_policy_number(_policy_number)
          AND (_exclude_policy_id IS NULL OR id != _exclude_policy_id)
        ORDER BY created_at DESC;
      ELSE
        RETURN;
      END IF;
    END;
    $fn$;
  END IF;
END $$;

-- Create indexes on policy_number if they don't exist (for performance)
CREATE INDEX IF NOT EXISTS idx_deals_policy_number ON deals(policy_number) WHERE policy_number IS NOT NULL AND deleted_at IS NULL;
