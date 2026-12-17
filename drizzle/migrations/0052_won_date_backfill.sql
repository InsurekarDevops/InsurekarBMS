-- Backfill deals.won_date for Won deals from the first transition into a won
-- pipeline stage. Migrated deals (and the legacy production rows) had
-- won_date NULL, so deal_stage_history is the source of truth.
--
-- Uses the PKT date to match todayInKarachi() writes from the app.
-- Idempotent: only fills rows where won_date is still NULL.

WITH first_won AS (
  SELECT DISTINCT ON (h.deal_id)
    h.deal_id,
    (h.created_at AT TIME ZONE 'Asia/Karachi')::date AS won_date
  FROM public.deal_stage_history h
  JOIN public.deal_stages s ON s.id = h.to_stage_id
  WHERE s.is_won
  ORDER BY h.deal_id, h.created_at ASC, h.id ASC
)
UPDATE public.deals d
SET won_date = fw.won_date
FROM first_won fw
WHERE d.id = fw.deal_id
  AND d.won_date IS NULL;
