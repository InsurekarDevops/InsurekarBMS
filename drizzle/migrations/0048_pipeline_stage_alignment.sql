-- Align deal_stages with the full 18-stage pipeline shown in the BMS UI.
-- Legacy production rows are renamed in place so deal/DEAL STAGE HISTORY FKs stay intact.
-- Also assigns unassigned legacy deals to the entry stage so every deal appears in the pipeline.
-- Idempotent: safe to re-run.

BEGIN;

-- 1) Legacy production stages -> canonical names (keep ids, sort orders refreshed below).
UPDATE public.deal_stages SET name = 'Created', sort_order = 10
WHERE name = 'New Lead';

UPDATE public.deal_stages SET name = 'Quote Sent', sort_order = 70
WHERE name = 'Quotation Sent';

UPDATE public.deal_stages SET name = 'Lost with Reason', sort_order = 150, is_lost = true, is_won = false
WHERE name = 'Lost';

-- 2) Existing canonical stages: canonical sort order and outcome flags.
UPDATE public.deal_stages SET sort_order = 90
WHERE name = 'Negotiation';

UPDATE public.deal_stages SET sort_order = 112
WHERE name = 'Invoice Issued';

UPDATE public.deal_stages SET sort_order = 114
WHERE name = 'Cover Note Issued';

UPDATE public.deal_stages SET sort_order = 116
WHERE name = 'Policy Issued';

UPDATE public.deal_stages SET sort_order = 120, is_won = true, is_lost = false
WHERE name = 'Won';

-- 3) Seed the remaining pipeline stages (Junk / On Hold stay reporting-neutral).
INSERT INTO public.deal_stages (name, sort_order, is_won, is_lost)
SELECT v.name, v.sort_order, false, false
FROM (VALUES
  ('Not Answered', 20),
  ('Contact Established', 30),
  ('Follow-up for Meeting', 40),
  ('Follow-up for Data', 50),
  ('Data Received', 60),
  ('Tentative Quote', 80),
  ('Verbal Approval', 100),
  ('Written Approval', 110),
  ('Junk', 130),
  ('On Hold', 140)
) AS v(name, sort_order)
WHERE NOT EXISTS (
  SELECT 1 FROM public.deal_stages ds WHERE LOWER(ds.name) = LOWER(v.name)
);

-- 4) Deals without a stage enter the pipeline at its first stage.
UPDATE public.deals
SET stage_id = (SELECT id FROM public.deal_stages WHERE name = 'Created' ORDER BY sort_order LIMIT 1)
WHERE stage_id IS NULL;

COMMIT;
