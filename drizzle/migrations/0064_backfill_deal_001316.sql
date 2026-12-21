-- Migration 0064: Backfill DEAL-001316 (Iqra Umar Travel Posting, 2026-12-21) from old production
INSERT INTO public.deals (
  id,
  deal_number,
  submission_key,
  deal_type,
  policy_mode,
  policy_type,
  cover_note_number,
  policy_number,
  client_id,
  stage_id,
  source_id,
  insurance_company_id,
  insurance_type_id,
  assigned_do_id,
  team_id,
  gross_premium,
  net_premium,
  underwritten_premium,
  loading,
  base_percentage,
  commission_percentage,
  marketing_budget_percentage,
  b2b_commission_type,
  b2b_commission,
  b2b_commission_percentage,
  payment_destination,
  payment_proof_url,
  posting_status,
  deal_date,
  won_date,
  notes,
  created_by,
  created_at,
  updated_at
)
VALUES (
  '7aa3c3b6-6d65-44d1-aa44-d0df3e0708c9',
  'DEAL-001316',
  '3b1defd3-222e-47e5-b315-df335f6cc305',
  'fresh',
  'conventional',
  'bulk',
  '',
  '',
  '7ecfe301-3c85-4c8a-ac89-1deafd8e04cc',
  '10a08d1c-82f0-459f-b71a-80ca0f78939f',
  NULL,
  '9ba4a86d-0196-4921-81d4-0318cb6e9fb6',
  '219b9b3c-30d2-49ae-bcab-5b408e899997',
  '3cdc7e78-93e4-41a3-b35c-92b96320f93f',
  '8bb4cc3e-3652-4b80-b71e-104ed9460dba',
  9316.00,
  9316.00,
  0.00,
  468.00,
  13.0000,
  0.0000,
  0.0000,
  'fixed',
  0.00,
  0.0000,
  'company',
  'payment-proofs/3cdc7e78-93e4-41a3-b35c-92b96320f93f/1797833767933-WhatsApp_Image_2026-12-18_at_6.10.39_PM.jpeg',
  'balanced',
  '2026-12-21',
  '2026-12-21',
  '',
  '3cdc7e78-93e4-41a3-b35c-92b96320f93f',
  '2026-12-21T06:16:27.82916+00:00',
  '2026-12-21T06:16:29.655219+00:00'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.travel_postings (
  id,
  deal_id,
  total_policy_amount,
  total_posting_amount,
  status,
  created_at,
  updated_at
)
VALUES (
  '7b6ae06c-6362-40af-b207-fb1da5acceef',
  '7aa3c3b6-6d65-44d1-aa44-d0df3e0708c9',
  9316.00,
  5592.00,
  'balanced',
  '2026-12-21T06:16:28.983284+00:00',
  '2026-12-21T06:16:29.655219+00:00'
)
ON CONFLICT (id) DO NOTHING;

-- Backfill missing travel_postings row for DEAL-001315
INSERT INTO public.travel_postings (
  id,
  deal_id,
  total_policy_amount,
  total_posting_amount,
  status,
  created_at,
  updated_at
)
VALUES (
  'af65df06-cbb1-4524-8cdf-3c0e035f3510',
  'abdc2d3b-c129-4dca-ba94-65ff5fb4bc5a',
  84870.00,
  48897.00,
  'balanced',
  '2026-12-19T08:04:35.557439+00:00',
  '2026-12-19T08:04:36.009917+00:00'
)
ON CONFLICT (id) DO NOTHING;
