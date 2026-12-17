-- Backfill legacy travel_posting_transfers into travel_transfers so migrated
-- travel deals show their transfers on /deals/[id] and Accounts can use the
-- per-transfer destination.
--
-- Legacy mapping rules:
--   bank_name             -> transfer_mode
--                            refund/excess rows -> 'other'
--                            everything else    -> 'bank_transfer'
--   missing transfer_date -> PKT date of created_at
--   tid ('' / '-')        -> NULL transfer_ref
--   agent + bank_name     -> remarks (new table has no dedicated columns)
--   agent_payment_destination + payment_destination
--                         -> 'insurance_company' only when checked AND set to
--                            that value, otherwise 'company' (receivable)
--
-- Legacy row ids are preserved so re-running is idempotent (ON CONFLICT DO NOTHING).
-- Deal payment_destination and receivables.excluded_from_receivable are then
-- aligned with the effective per-transfer rule: every active transfer direct to
-- the insurer => 'insurance_company'; any company transfer => 'company'.

DO $$
BEGIN
  IF to_regclass('public.travel_posting_transfers') IS NOT NULL
    AND to_regclass('public.travel_postings') IS NOT NULL THEN

    INSERT INTO public.travel_transfers (
      id,
      deal_id,
      transfer_date,
      transfer_mode,
      transfer_ref,
      amount,
      remarks,
      payment_destination,
      created_by,
      created_at,
      deleted_at,
      deleted_by,
      delete_reason
    )
    SELECT
      t.id,
      p.deal_id,
      COALESCE(t.transfer_date, (t.created_at AT TIME ZONE 'Asia/Karachi')::date),
      CASE
        WHEN NULLIF(btrim(t.bank_name), '') IS NULL THEN 'bank_transfer'
        WHEN t.bank_name ~* 'refund|excess' THEN 'other'
        WHEN t.bank_name ~* 'cheque|check' THEN 'cheque'
        WHEN t.bank_name ~* 'cash' THEN 'cash'
        WHEN t.bank_name ~* 'online|ibft|card' THEN 'online'
        WHEN t.bank_name ~* 'other' THEN 'other'
        ELSE 'bank_transfer'
      END,
      NULLIF(NULLIF(btrim(t.tid), ''), '-'),
      t.amount,
      NULLIF(
        concat_ws(
          ' | ',
          CASE
            WHEN NULLIF(btrim(t.agent), '') IS NOT NULL
              THEN 'Agent: ' || btrim(t.agent)
          END,
          CASE
            WHEN NULLIF(btrim(t.bank_name), '') IS NOT NULL
              THEN 'Bank: ' || btrim(t.bank_name)
          END,
          NULLIF(btrim(t.remarks), '')
        ),
        ''
      ),
      CASE
        WHEN t.agent_payment_destination
          AND t.payment_destination = 'insurance_company'
          THEN 'insurance_company'
        ELSE 'company'
      END,
      NULL,
      t.created_at,
      NULL,
      NULL,
      NULL
    FROM public.travel_posting_transfers t
    JOIN public.travel_postings p ON p.id = t.posting_id
    JOIN public.deals d ON d.id = p.deal_id
    ON CONFLICT (id) DO NOTHING;

    -- Sync deal-level destination from the active per-transfer destinations.
    WITH legacy_deals AS (
      SELECT DISTINCT p.deal_id
      FROM public.travel_posting_transfers t
      JOIN public.travel_postings p ON p.id = t.posting_id
    ),
    effective AS (
      SELECT
        tt.deal_id,
        CASE
          WHEN bool_and(tt.payment_destination = 'insurance_company')
            THEN 'insurance_company'
          ELSE 'company'
        END AS destination
      FROM public.travel_transfers tt
      JOIN legacy_deals ld ON ld.deal_id = tt.deal_id
      WHERE tt.deleted_at IS NULL
      GROUP BY tt.deal_id
    )
    UPDATE public.deals d
    SET payment_destination = e.destination
    FROM effective e
    WHERE d.id = e.deal_id
      AND d.payment_destination IS DISTINCT FROM e.destination;

    -- Keep Accounts exclusion aligned with the effective deal destination.
    WITH legacy_deals AS (
      SELECT DISTINCT p.deal_id
      FROM public.travel_posting_transfers t
      JOIN public.travel_postings p ON p.id = t.posting_id
    )
    UPDATE public.receivables r
    SET excluded_from_receivable =
      (COALESCE(d.payment_destination, 'company') = 'insurance_company')
    FROM public.deals d
    JOIN legacy_deals ld ON ld.deal_id = d.id
    WHERE r.deal_id = d.id
      AND r.excluded_from_receivable IS DISTINCT FROM
        (COALESCE(d.payment_destination, 'company') = 'insurance_company');

  END IF;
END $$;
