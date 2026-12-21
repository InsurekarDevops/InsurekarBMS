-- Backfill old-production deal DEAL-001315 and its Accounts ledger rows.
-- Source: old production (read-only snapshot exported 2026-12-21).
-- Rows: 1 deal, 1 receivable, 1 invoice, 3 tax records, 1 payable,
--       1 legacy installment, and 109 missing accounts_audit_log rows.
--
-- Idempotent: safe to re-run. USER triggers are disabled only while inserting
-- historical rows so the DB does not mint new child IDs/numbers or duplicate
-- payables/audit entries; triggers are restored before this migration completes.
-- Receivable excluded_from_receivable is intentionally not normalized from old
-- production for pre-existing rows (those flags are current-DB canonical).
-- Generated financial columns on deals/payables are omitted from INSERTs and
-- computed by the current schema (same normalized precision as earlier migration).

-- 1. Suppress side-effect triggers for exact historical row replay.
ALTER TABLE public.deals DISABLE TRIGGER USER;
ALTER TABLE public.receivables DISABLE TRIGGER USER;
ALTER TABLE public.invoices DISABLE TRIGGER USER;
ALTER TABLE public.tax_records DISABLE TRIGGER USER;
ALTER TABLE public.payables DISABLE TRIGGER USER;
ALTER TABLE public.installments DISABLE TRIGGER USER;

-- 2. Historical deal and dependent rows (explicit old-production UUIDs/numbers).
INSERT INTO public.deals (id, deal_number, client_id, cover_note_number, policy_number, source_id, insurance_company_id, insurance_type_id, stage_id, assigned_do_id, team_id, gross_premium, net_premium, commission_percentage, marketing_budget_percentage, loading, b2b_commission, policy_start_date, policy_end_date, notes, created_by, created_at, updated_at, base_premium, team_lead_id, payment_receive_date, payment_schedule, payment_mode, transaction_reference, received_by, payment_remarks, deal_type, policy_type, posting_status, insurance_company_id_payment, base_percentage, b2b_taker_id, b2b_commission_type, b2b_commission_percentage, b2b_tax_deduct, b2b_tax_rate, b2b_tax_amount, b2b_net_amount, b2b_transfer_status, b2b_transfer_date, payment_destination, payment_proof_url, payment_year, underwritten_premium, b2b_taker_name, submission_key)
VALUES ('abdc2d3b-c129-4dca-ba94-65ff5fb4bc5a', 'DEAL-001315', '90261d71-05b0-40ab-8521-624e85b268e3', '', '', NULL, NULL, '219b9b3c-30d2-49ae-bcab-5b408e899997', '10a08d1c-82f0-459f-b71a-80ca0f78939f', '967217f3-6831-4cda-9b32-f3e8e8365b69', '8bb4cc3e-3652-4b80-b71e-104ed9460dba', '84870', '84870', '0', '10', '2219', '0', NULL, NULL, '', '967217f3-6831-4cda-9b32-f3e8e8365b69', '2026-12-19T08:04:34.550989+00:00', '2026-12-19T08:04:36.009917+00:00', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'fresh', 'bulk', 'balanced', NULL, '13', NULL, 'fixed', '0', 'false', '0', '0', '0', 'pending', NULL, 'company', 'payment-proofs/967217f3-6831-4cda-9b32-f3e8e8365b69/1797667462436-WhatsApp_Image_2026-12-18_at_11.28.06_PM.jpeg', '2026', '0', NULL, 'b639d1d1-d59e-46ba-8e48-ed07f81aefdf')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.receivables (id, receivable_number, deal_id, client_id, team_id, assigned_do_id, team_lead_id, gross_premium, base_premium, net_premium, commission_receivable, payment_schedule, installment_count, total_amount, paid_amount, outstanding_amount, first_due_date, expected_collection_date, fully_paid_at, status, notes, created_by, created_at, updated_at, excluded_from_receivable)
VALUES ('8a5e0586-8865-4a93-a4d8-1746bb221dde', 'RCV-001170', 'abdc2d3b-c129-4dca-ba94-65ff5fb4bc5a', '90261d71-05b0-40ab-8521-624e85b268e3', '8bb4cc3e-3652-4b80-b71e-104ed9460dba', '967217f3-6831-4cda-9b32-f3e8e8365b69', NULL, '84870', NULL, '84870', '0', 'annual', '1', '84870', '0', '84870', '2026-12-19', '2026-12-19', NULL, 'open', NULL, '967217f3-6831-4cda-9b32-f3e8e8365b69', '2026-12-19T08:04:34.550989+00:00', '2026-12-19T08:04:34.550989+00:00', 'false')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.invoices (id, invoice_number, receivable_id, deal_id, client_id, issue_date, due_date, total_amount, notes, created_at, updated_at, status, approved_by, approved_at, rejected_by, rejected_at, rejection_reason, created_by, invoice_kind, sent_at, insurance_type_id, payment_schedule, description, parent_invoice_id, installment_index, installment_total)
VALUES ('26df3064-55db-48f5-9b72-80aa4ba1ec98', 'INV-2026-001170', '8a5e0586-8865-4a93-a4d8-1746bb221dde', 'abdc2d3b-c129-4dca-ba94-65ff5fb4bc5a', '90261d71-05b0-40ab-8521-624e85b268e3', '2026-12-19', '2026-12-19', '84870', NULL, '2026-12-19T08:04:34.550989+00:00', '2026-12-19T08:04:34.550989+00:00', 'draft', NULL, NULL, NULL, NULL, NULL, NULL, 'auto', NULL, NULL, NULL, NULL, NULL, NULL, NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.tax_records (id, tax_type, deal_id, client_id, team_id, insurance_type_id, deducted_from, source_type, source_id, base_amount, rate, amount, paid_amount, status, period_date, notes, created_at, updated_at)
VALUES ('76e7690c-3277-4a44-947e-21db59f25c1c', 'income_tax', 'abdc2d3b-c129-4dca-ba94-65ff5fb4bc5a', '90261d71-05b0-40ab-8521-624e85b268e3', '8bb4cc3e-3652-4b80-b71e-104ed9460dba', '219b9b3c-30d2-49ae-bcab-5b408e899997', '967217f3-6831-4cda-9b32-f3e8e8365b69', 'deal_commission', 'abdc2d3b-c129-4dca-ba94-65ff5fb4bc5a', '0', '12', '0', '0', 'unpaid', '2026-12-19', NULL, '2026-12-19T08:04:34.550989+00:00', '2026-12-19T08:04:36.009917+00:00')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.tax_records (id, tax_type, deal_id, client_id, team_id, insurance_type_id, deducted_from, source_type, source_id, base_amount, rate, amount, paid_amount, status, period_date, notes, created_at, updated_at)
VALUES ('3801230b-2272-45f4-a03a-15d135270606', 'marketing_budget_tax', 'abdc2d3b-c129-4dca-ba94-65ff5fb4bc5a', '90261d71-05b0-40ab-8521-624e85b268e3', '8bb4cc3e-3652-4b80-b71e-104ed9460dba', '219b9b3c-30d2-49ae-bcab-5b408e899997', '967217f3-6831-4cda-9b32-f3e8e8365b69', 'deal_marketing', 'abdc2d3b-c129-4dca-ba94-65ff5fb4bc5a', '8487', '9', '763.83', '0', 'unpaid', '2026-12-19', NULL, '2026-12-19T08:04:34.550989+00:00', '2026-12-19T08:04:36.009917+00:00')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.tax_records (id, tax_type, deal_id, client_id, team_id, insurance_type_id, deducted_from, source_type, source_id, base_amount, rate, amount, paid_amount, status, period_date, notes, created_at, updated_at)
VALUES ('9176fe6e-e790-4c01-8cc7-7e2c55c7af4f', 'sales_tax', 'abdc2d3b-c129-4dca-ba94-65ff5fb4bc5a', '90261d71-05b0-40ab-8521-624e85b268e3', '8bb4cc3e-3652-4b80-b71e-104ed9460dba', '219b9b3c-30d2-49ae-bcab-5b408e899997', '967217f3-6831-4cda-9b32-f3e8e8365b69', 'deal_commission', 'abdc2d3b-c129-4dca-ba94-65ff5fb4bc5a', '0', '5', '0', '0', 'unpaid', '2026-12-19', NULL, '2026-12-19T08:04:34.550989+00:00', '2026-12-19T08:04:36.009917+00:00')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.payables (id, category, payee_profile_id, payee_name, deal_id, expense_id, tax_record_id, commission_payable_id, description, original_amount, paid_amount, due_date, payment_date, status, created_at, updated_at)
VALUES ('cd738913-40f4-42ed-913c-a9ec6947d014', 'tax', '967217f3-6831-4cda-9b32-f3e8e8365b69', NULL, 'abdc2d3b-c129-4dca-ba94-65ff5fb4bc5a', NULL, '3801230b-2272-45f4-a03a-15d135270606', NULL, 'Marketing Budget Tax', '763.83', '0', '2026-12-19', NULL, 'pending', '2026-12-19T08:04:34.550989+00:00', '2026-12-19T08:04:36.009917+00:00')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.installments (id, receivable_id, installment_number, due_date, amount, paid_amount, remaining_amount, status, paid_at, created_at, updated_at)
VALUES ('273ef3cf-7085-4fe8-a10d-3b43bf7b8cca', '8a5e0586-8865-4a93-a4d8-1746bb221dde', '1', '2026-12-19', '84870', '0', '84870', 'pending', NULL, '2026-12-19T08:04:34.550989+00:00', '2026-12-19T08:04:34.550989+00:00')
ON CONFLICT (id) DO NOTHING;

-- 3. Restore all user triggers before leaving the migration transaction.
ALTER TABLE public.deals ENABLE TRIGGER USER;
ALTER TABLE public.receivables ENABLE TRIGGER USER;
ALTER TABLE public.invoices ENABLE TRIGGER USER;
ALTER TABLE public.tax_records ENABLE TRIGGER USER;
ALTER TABLE public.payables ENABLE TRIGGER USER;
ALTER TABLE public.installments ENABLE TRIGGER USER;

-- 4. Backfill missing historical Accounts audit rows (all create:receivable),
--    including the DEAL-001315 receivable creation row. Existing current-DB
--    audit rows are untouched via ON CONFLICT (id) DO NOTHING.
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('015979c5-b420-4c7f-82cf-02603796de31', 'receivable', 'd735ea37-d5e1-4e14-a8c3-96c8901d9dca', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":200044,"deal_id":"10dc481b-1cf1-4d89-b148-96d02b90b27c"}'::jsonb, NULL, '2026-10-26T08:37:26.688792+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('035ff799-d320-42cb-ba04-51a678f622d6', 'receivable', '8a5e0586-8865-4a93-a4d8-1746bb221dde', 'create', '967217f3-6831-4cda-9b32-f3e8e8365b69', NULL, '{"amount":84870,"deal_id":"abdc2d3b-c129-4dca-ba94-65ff5fb4bc5a"}'::jsonb, NULL, '2026-12-19T08:04:34.550989+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('05e2a104-3206-4cb1-a952-c1df169bbfc8', 'receivable', '9bc4005e-786d-4989-9235-1f63c6fb8ca3', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":201097,"deal_id":"80bc0aa4-ebcd-497b-baf4-f85e28a07c09"}'::jsonb, NULL, '2026-10-14T10:38:53.460013+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('06187316-0bb0-4350-9d58-2a5bb3df8eae', 'receivable', 'aa19f6a9-ed39-462e-9acc-72dfb8c163af', 'create', 'db547fb8-6492-4d0b-bc7b-77a5b6245900', NULL, '{"amount":340599,"deal_id":"020d8120-adb0-4c31-a917-9e7c30daded1"}'::jsonb, NULL, '2026-10-22T13:32:33.382136+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('0bd0c787-10d1-4bd1-8676-4be0e806877d', 'receivable', '78ba7411-b705-406b-8c47-e876bb6f2ce9', 'create', '1c464fa7-a0c2-4ba8-8b41-bc94733eb69d', NULL, '{"amount":150411,"deal_id":"c857606d-9e53-446a-9539-086619fb9acb"}'::jsonb, NULL, '2026-10-09T11:16:59.625975+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('0d5a3acf-c11b-4617-9267-0e9c7aa5951c', 'receivable', '5b4292ca-81aa-4a2b-8489-a84b9723febe', 'create', '2d320834-823a-4053-85b4-5a1fbacddd07', NULL, '{"amount":869112,"deal_id":"8120c700-6349-4182-a558-7bc5197fd0b8"}'::jsonb, NULL, '2026-11-16T12:55:32.034299+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('10e77aa6-cc31-42a7-8f23-6f2770f6ca10', 'receivable', '2f2d57b2-4c8f-4a72-aa71-0e9f41fdce35', 'create', '6d8c5938-0a17-4ed4-9eba-1943efbbbf61', NULL, '{"amount":111103,"deal_id":"671a3b13-f275-4390-97f4-8fff7ccca4df"}'::jsonb, NULL, '2026-11-04T07:25:28.301321+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('1134ebc1-9b74-4626-9e10-0397c7056188', 'receivable', 'd0f017c1-83be-4777-ad3a-8e5a4b5aaaa0', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":15138,"deal_id":"6a25b425-48f6-4173-abf2-1f07175d62da"}'::jsonb, NULL, '2026-11-13T08:21:02.242507+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('11c65700-638e-4513-8993-afa716f3f66b', 'receivable', 'c1a151d4-6740-4b27-a03a-2b7243c10850', 'create', '6d8c5938-0a17-4ed4-9eba-1943efbbbf61', NULL, '{"amount":240109,"deal_id":"ea6cf718-e7f8-4af8-96f1-5976be138a9d"}'::jsonb, NULL, '2026-10-26T07:39:28.595131+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('17255f35-c25a-42b6-ac2c-87cc5bcee0ad', 'receivable', '40b75d85-9ac1-4ff1-a154-17d68f550a89', 'create', '223f9964-90a9-4813-a050-810872fbdd37', NULL, '{"amount":9678,"deal_id":"3d9b90b6-b204-47de-87d5-9a3a172c0ab6"}'::jsonb, NULL, '2026-11-02T17:06:10.027204+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('19550d1d-20fe-4949-be72-2a8ed6eaf3a6', 'receivable', 'd89d79a0-3d92-4d4d-8f0e-c1459e8bdd6e', 'create', '967217f3-6831-4cda-9b32-f3e8e8365b69', NULL, '{"amount":86883,"deal_id":"e3b9d93a-f89b-483d-9616-b706d5670127"}'::jsonb, NULL, '2026-10-26T06:05:15.032318+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('1a1652ef-ebf4-43de-9f17-4012e4466f78', 'receivable', '240786f3-b86b-454e-bd74-0d274b260d72', 'create', '223f9964-90a9-4813-a050-810872fbdd37', NULL, '{"amount":8616,"deal_id":"85d7cad2-55c0-4a71-bfa7-4115f570529b"}'::jsonb, NULL, '2026-11-02T16:32:13.814821+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('1f4c2f97-398c-4cdd-9d46-2515a719297c', 'receivable', 'dca92dad-e435-416a-9e5b-e06dfefc01a5', 'create', '967217f3-6831-4cda-9b32-f3e8e8365b69', NULL, '{"amount":108628,"deal_id":"d8b3cc27-27d2-4236-8f6f-38a212e59d0b"}'::jsonb, NULL, '2026-11-12T06:16:37.138905+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('28c1f1de-6781-4d3c-bdcf-1c4c0941e82d', 'receivable', '30b41c42-1fde-4773-a731-5c948469a2a0', 'create', '1c464fa7-a0c2-4ba8-8b41-bc94733eb69d', NULL, '{"amount":1792680,"deal_id":"7cd4f128-c04e-483b-8bca-3e524a42fdf1"}'::jsonb, NULL, '2026-10-09T10:47:00.19934+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('29ceac79-26eb-41d0-996a-74f3af54f35c', 'receivable', '31b752b0-2938-4fa9-8048-02a4efaa2b32', 'create', '223f9964-90a9-4813-a050-810872fbdd37', NULL, '{"amount":10791,"deal_id":"0ba7ec98-1392-400b-a802-0e17de0b0eb2"}'::jsonb, NULL, '2026-11-02T16:45:36.063773+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('2f5ce888-09b3-4b01-8202-1cb575068037', 'receivable', 'e59dd908-353c-4089-a7a9-4a8ddb3b28a6', 'create', '2d320834-823a-4053-85b4-5a1fbacddd07', NULL, '{"amount":508652,"deal_id":"24cbdf82-9a48-470f-976f-1185e013ed89"}'::jsonb, NULL, '2026-10-29T07:30:34.887291+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('36cd9aed-8d07-4cc1-9eb0-c1c6dea43627', 'receivable', '5aa025bf-b987-4e8b-b30d-61d042046901', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":42416,"deal_id":"8561b982-a1bd-43f1-acb5-06a27861a4b9"}'::jsonb, NULL, '2026-11-11T11:35:04.95858+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('38d7216f-f780-4a01-807d-c3f0c101c9ee', 'receivable', 'e186d857-930b-4eb7-b8cb-0c6c05349c26', 'create', '6d8c5938-0a17-4ed4-9eba-1943efbbbf61', NULL, '{"amount":132250,"deal_id":"23121e2c-319d-4ae7-9e83-bada4c1bdec0"}'::jsonb, NULL, '2026-10-14T10:17:46.232082+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('3936c315-5a82-460f-adce-5b9aedf55018', 'receivable', '8a77c337-652e-4798-93e8-d38b3a4b87ec', 'create', 'b9dffe8a-2626-498f-aeb7-bb20a3f65deb', NULL, '{"amount":79357,"deal_id":"75b5f457-505b-4290-bc7c-7d8ea879d492"}'::jsonb, NULL, '2026-10-29T11:49:52.955795+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('393ff6ae-2379-4897-a418-497edab5ab95', 'receivable', '99882dba-17a2-4472-9587-43b3f5353cc3', 'create', '2d320834-823a-4053-85b4-5a1fbacddd07', NULL, '{"amount":2433,"deal_id":"d924e170-ab08-4a2b-80aa-66e033db7209"}'::jsonb, NULL, '2026-10-22T07:23:18.871009+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('39cbaddf-407c-4ba0-9f0a-d85648bfb640', 'receivable', 'dd544759-9c53-4e6a-8694-569b2f1bfd62', 'create', '967217f3-6831-4cda-9b32-f3e8e8365b69', NULL, '{"amount":33408,"deal_id":"f9ced8ec-a799-435a-8a77-f24b4b014b77"}'::jsonb, NULL, '2026-10-22T11:57:26.743174+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('3a56e943-1e35-4e3d-b969-3eb0333b3748', 'receivable', '9b690383-e73e-4d1b-8663-66dcaf20b9da', 'create', '2d320834-823a-4053-85b4-5a1fbacddd07', NULL, '{"amount":478045,"deal_id":"634e1b43-1005-4c9d-99e7-357cd32a6917"}'::jsonb, NULL, '2026-10-30T14:02:56.019615+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('3a6842fb-ef7b-4033-8993-d132ff454b56', 'receivable', '2118b99a-d70b-4037-b7e7-0f5686dca6c1', 'create', '967217f3-6831-4cda-9b32-f3e8e8365b69', NULL, '{"amount":91252,"deal_id":"c807e128-caa4-4552-a060-39d689d0a3ba"}'::jsonb, NULL, '2026-10-22T08:28:58.362294+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('3abc02aa-b3d1-4c16-9372-751531305564', 'receivable', '768fd9db-321f-46d4-990a-b1cf7f289c40', 'create', '6d8c5938-0a17-4ed4-9eba-1943efbbbf61', NULL, '{"amount":6602,"deal_id":"54b750aa-984e-47ef-9b68-9eb20312e46b"}'::jsonb, NULL, '2026-10-14T09:25:52.632417+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('3ea8e9d0-2591-4c85-b6e9-970408d81271', 'receivable', 'a00358a4-241c-46ba-81df-d18fa293ae2d', 'create', '223f9964-90a9-4813-a050-810872fbdd37', NULL, '{"amount":9381,"deal_id":"c4a6a641-3417-404b-9f79-77b753ebe543"}'::jsonb, NULL, '2026-11-02T16:37:58.225519+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('41b0f611-d776-4333-a3cb-1840a405c7c4', 'receivable', 'c79bf54d-d860-4b99-9161-203a2f655a09', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":2525032,"deal_id":"61aca807-6276-4eb5-abd0-e4abadc616b0"}'::jsonb, NULL, '2026-10-30T13:54:00.537348+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('44d9d31f-4424-4344-8e73-50750446584a', 'receivable', '30b98333-9eda-4e3f-b117-3e2c2f7f6e82', 'create', 'db547fb8-6492-4d0b-bc7b-77a5b6245900', NULL, '{"amount":22653,"deal_id":"452b01fb-aa8d-4208-9dc0-3b413133b8d0"}'::jsonb, NULL, '2026-11-16T16:07:30.494977+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('45014753-11a0-4b5e-9358-469562e00c20', 'receivable', '82d898c0-7f67-454d-8795-77c63d8faa0a', 'create', 'bd1632fb-baa6-4aee-aeb0-e7dd88508162', NULL, '{"amount":324807,"deal_id":"4b035099-8ed8-4498-bb3f-945f925132ee"}'::jsonb, NULL, '2026-10-15T10:27:28.725303+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('450e6433-bf0f-47f0-8be3-7d5078b093a6', 'receivable', '5c7e3d55-140e-40d1-9f8f-9fef85d8a40d', 'create', 'c35e8f6b-56b6-490a-aa39-98021fb27810', NULL, '{"amount":1725,"deal_id":"9ad720a7-3f58-483d-a020-57a4e298a516"}'::jsonb, NULL, '2026-10-09T12:03:06.445126+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('4968eb85-b254-48b8-a2bb-d70a8724f23b', 'receivable', '0d86317f-14d1-4cb5-a9ac-51159aa92c4b', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":197972,"deal_id":"70dfcb9e-c72b-44ba-a9d3-74ac5ef8ef0c"}'::jsonb, NULL, '2026-11-13T07:58:00.345035+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('4d8df9d6-e165-4f05-8334-fdee30813e36', 'receivable', '8530444c-8c97-4eaf-a1b8-a35552234e87', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":36622,"deal_id":"e26e6474-e085-4a04-9a23-e36497a939bd"}'::jsonb, NULL, '2026-10-23T07:07:47.58141+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('5407d8e8-92dc-45b3-a89e-4741a3754ea8', 'receivable', 'a2b8c460-5a9a-40e1-b731-ebc4caf95e59', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":185171,"deal_id":"30f5f139-35b4-425a-9215-992bef8d624e"}'::jsonb, NULL, '2026-10-28T06:47:43.650272+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('56749cc2-7647-443b-922e-57b9f88d4bad', 'receivable', '3b7af533-1fd1-4fe6-9ab3-319cb50a0de7', 'create', '6d8c5938-0a17-4ed4-9eba-1943efbbbf61', NULL, '{"amount":121152,"deal_id":"e88b17f2-eb67-4537-a0ad-a14c34195534"}'::jsonb, NULL, '2026-10-14T11:20:40.095835+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('567f06a4-9d30-4001-9457-55ea9514febe', 'receivable', '205175f9-7f83-4a8b-a9bc-e4b97500173d', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":98894,"deal_id":"f59a516a-b20c-4def-9988-b412426d1959"}'::jsonb, NULL, '2026-10-28T07:28:00.039974+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('571377c8-2bf3-4d84-8445-ec286b806c6a', 'receivable', '84019c88-bb38-4a80-9ccb-5fe18399923d', 'create', '2d320834-823a-4053-85b4-5a1fbacddd07', NULL, '{"amount":108248,"deal_id":"636234fd-5f87-4d16-9b20-e152d247eb6e"}'::jsonb, NULL, '2026-10-16T14:43:55.742441+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('58778030-1e5b-41ae-a87b-1155b56226cd', 'receivable', '0d30c20a-0e5d-40de-b95b-7a4b2e4b4de6', 'create', 'bd1632fb-baa6-4aee-aeb0-e7dd88508162', NULL, '{"amount":324807,"deal_id":"f5b8bfe8-1eef-47ff-8346-0f155b01c406"}'::jsonb, NULL, '2026-10-15T10:27:28.763669+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('58875dbb-3309-4c1c-b3ff-ab91602e5b8f', 'receivable', 'b49bad71-9b37-42e1-92f3-b848f71ca6ba', 'create', '967217f3-6831-4cda-9b32-f3e8e8365b69', NULL, '{"amount":119830,"deal_id":"3d93b0aa-f3ce-4232-8f18-f0203f7f5310"}'::jsonb, NULL, '2026-10-22T07:23:04.064816+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('5b7a5f48-8668-4b07-8843-a22dc3b0f55c', 'receivable', '6fbd7404-c336-43b7-8ab2-1be032a76996', 'create', '1c464fa7-a0c2-4ba8-8b41-bc94733eb69d', NULL, '{"amount":14600000,"deal_id":"cb9bd0f7-763d-459c-b826-b5539a8b485f"}'::jsonb, NULL, '2026-10-08T16:22:03.98052+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('5c41c628-4c9f-41e5-8a89-1722ff22eebd', 'receivable', '4c78bdcf-85eb-4021-b680-a5e05643f696', 'create', '1c464fa7-a0c2-4ba8-8b41-bc94733eb69d', NULL, '{"amount":14600000,"deal_id":"83cebdb6-1625-45e6-8f02-43035b9590af"}'::jsonb, NULL, '2026-10-02T14:37:11.916795+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('5c54edbe-082b-4161-a3c7-4e1b39b0131a', 'receivable', '55148b5c-7af8-49b7-98d4-a8b0c6f25f7f', 'create', '6d8c5938-0a17-4ed4-9eba-1943efbbbf61', NULL, '{"amount":128630,"deal_id":"c6510499-72b6-45c1-8350-e745cef73dbe"}'::jsonb, NULL, '2026-10-21T14:05:48.022306+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('5d40890e-b416-437f-9996-971151799eff', 'receivable', '64885abc-d053-42ab-8ec5-4e48b4bd74b6', 'create', '6d8c5938-0a17-4ed4-9eba-1943efbbbf61', NULL, '{"amount":233738,"deal_id":"94c49732-2051-48f0-b78b-0d34951313c0"}'::jsonb, NULL, '2026-10-14T13:10:20.385009+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('61178234-9e77-48a1-acea-ecd951aa4062', 'receivable', '30246639-6306-4a3e-beca-69e08b298a1c', 'create', '967217f3-6831-4cda-9b32-f3e8e8365b69', NULL, '{"amount":290950,"deal_id":"64c0a00e-4f10-4e80-95bb-2f675c5e136e"}'::jsonb, NULL, '2026-10-22T11:46:58.802965+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('6122d657-39ea-435f-9b92-7f8858901c4b', 'receivable', '38a74df2-786b-4f48-bbdc-85b9075a738f', 'create', '2d320834-823a-4053-85b4-5a1fbacddd07', NULL, '{"amount":773235,"deal_id":"415e6f50-251e-499a-89d4-56784dd3f9f1"}'::jsonb, NULL, '2026-10-22T07:44:48.090408+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('61dc130c-8bfe-4bcc-906a-c627c3f5758a', 'receivable', '7f37c07f-1511-4d48-b673-a1ebc8f79b47', 'create', 'db547fb8-6492-4d0b-bc7b-77a5b6245900', NULL, '{"amount":727434,"deal_id":"cfc24351-8a6a-4fe1-91e2-5f8c638663b4"}'::jsonb, NULL, '2026-10-30T14:57:55.771119+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('67928f66-718d-49cd-bc5c-53a96582b2d6', 'receivable', '1149747a-20d2-4c28-8821-ae6832329065', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":846077,"deal_id":"ba05f6bd-17b3-4ac4-858b-909f54cbda81"}'::jsonb, NULL, '2026-10-26T08:51:23.886648+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('6b0a3648-e11b-4bd2-9bff-f01deb6a7aef', 'receivable', 'fdc81184-4553-4544-a464-980bd29b753b', 'create', '1c464fa7-a0c2-4ba8-8b41-bc94733eb69d', NULL, '{"amount":150411,"deal_id":"34f2726a-7b80-4f6b-8721-5363cbe22da5"}'::jsonb, NULL, '2026-10-09T11:40:04.842345+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('6da9aa85-e297-4cff-83b7-538f6f373fd3', 'receivable', '4c535c3f-9cea-465f-9fcc-dad03aa5ab44', 'create', 'b9dffe8a-2626-498f-aeb7-bb20a3f65deb', NULL, '{"amount":34180,"deal_id":"c32ed392-bc29-4aae-9d60-d3f49ce55b03"}'::jsonb, NULL, '2026-11-17T06:38:33.928363+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('70611cee-5660-444d-8053-572c038603ca', 'receivable', 'edeed728-f5ce-4f4a-ba74-5d4f03392914', 'create', 'b9dffe8a-2626-498f-aeb7-bb20a3f65deb', NULL, '{"amount":16675,"deal_id":"b5d88a3b-2f21-4d11-927d-2e82109412a7"}'::jsonb, NULL, '2026-11-03T12:14:03.688279+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('74b3f70f-13b7-471d-844a-c77c778766c0', 'receivable', '2430329d-4f39-4be7-84d9-cfb8bd61ab14', 'create', '2d320834-823a-4053-85b4-5a1fbacddd07', NULL, '{"amount":2612732,"deal_id":"94ef4cef-bdbb-452a-b290-57339c11bf96"}'::jsonb, NULL, '2026-10-13T15:56:48.61498+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('77d1766e-b9c1-4794-abae-4f2d61e36441', 'receivable', '1663b63a-fa36-491f-90dd-daf149d0ba00', 'create', 'b9dffe8a-2626-498f-aeb7-bb20a3f65deb', NULL, '{"amount":41831,"deal_id":"32744311-3ffe-459b-ad45-96c50976acd4"}'::jsonb, NULL, '2026-10-29T13:02:51.472655+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('7eeb0680-78ef-4f39-a226-0c0869afddde', 'receivable', '787378f0-fce0-4973-a2c9-f16e22f36710', 'create', '2d320834-823a-4053-85b4-5a1fbacddd07', NULL, '{"amount":349576,"deal_id":"b905a654-463f-4acd-ad8d-514d81a9c241"}'::jsonb, NULL, '2026-10-20T10:28:38.802135+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('86ab4017-3fe2-46ea-8cc0-1d6618084401', 'receivable', 'eeae6b7b-1a78-4f6e-aadf-d987bb4782fb', 'create', 'bd1632fb-baa6-4aee-aeb0-e7dd88508162', NULL, '{"amount":309580,"deal_id":"2ded68cf-c8a6-4e04-8f34-b47688f530ee"}'::jsonb, NULL, '2026-11-04T06:59:09.73014+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('8a9a52d9-9836-4178-9859-b54ba9d89ed7', 'receivable', '720e5520-b869-468f-866c-bf0824f8d5f2', 'create', 'db547fb8-6492-4d0b-bc7b-77a5b6245900', NULL, '{"amount":594469,"deal_id":"495250e4-221e-470c-9c81-d4d7ab9c29b9"}'::jsonb, NULL, '2026-10-30T13:33:51.760837+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('8adbed9c-7bce-413a-ba17-0265b053b53a', 'receivable', 'cd75b889-5560-4378-a985-afcc879f175d', 'create', '223f9964-90a9-4813-a050-810872fbdd37', NULL, '{"amount":6532,"deal_id":"975a3ec6-4ed0-4148-bd7a-125b87482a44"}'::jsonb, NULL, '2026-11-02T16:41:41.745321+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('8ccc5ff5-e063-43de-8db8-8b0b42018665', 'receivable', '5d1eb700-fcae-4125-ba4a-247c89aadb75', 'create', 'b9dffe8a-2626-498f-aeb7-bb20a3f65deb', NULL, '{"amount":11559,"deal_id":"15074985-7e4f-450d-8804-9df6b1eb19c6"}'::jsonb, NULL, '2026-11-16T10:57:54.442738+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('8deb47c8-153a-4234-a9ad-6645547959c0', 'receivable', '2c29095a-0c07-4141-9247-81ddbf0d5da7', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":41470,"deal_id":"f451c5ef-275f-4020-9526-7ac6a9848174"}'::jsonb, NULL, '2026-10-22T13:08:59.10493+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('8e1906f7-a9c0-4b55-b0b0-1c9569b612a0', 'receivable', '00db377b-c18e-433d-ad64-bd81e5f5f278', 'create', '2d320834-823a-4053-85b4-5a1fbacddd07', NULL, '{"amount":168329,"deal_id":"7f7285c9-825f-46ff-b7b6-d1acfac9029e"}'::jsonb, NULL, '2026-11-02T11:00:15.512552+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('91dff053-db1f-4e95-9cb4-50f81b37200f', 'receivable', '127d83dc-950a-4daa-a19a-f2d9d2eca37a', 'create', '2d320834-823a-4053-85b4-5a1fbacddd07', NULL, '{"amount":116726,"deal_id":"addd15e0-7b94-402a-89dc-d78b660bea77"}'::jsonb, NULL, '2026-10-23T05:08:45.902632+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('97bf6c2d-188a-4635-a528-42a7b9c052d5', 'receivable', '8efbde74-98bc-41f4-876a-f06104c3d8ba', 'create', 'db547fb8-6492-4d0b-bc7b-77a5b6245900', NULL, '{"amount":251449,"deal_id":"59fef2d3-fc4e-43c6-b927-cf0c2e6af75c"}'::jsonb, NULL, '2026-10-30T13:50:06.519711+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('9a6a4e1c-34c2-4757-b4aa-e52b6d317274', 'receivable', '472d2aa9-d88c-4199-9f31-23927d0a959e', 'create', '2d320834-823a-4053-85b4-5a1fbacddd07', NULL, '{"amount":753825,"deal_id":"55600af9-4d77-4c93-927d-2a2e4a635fd9"}'::jsonb, NULL, '2026-11-16T11:47:20.676781+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('9cb21f0f-4f29-4ca6-a1f9-f4b3dd6700d8', 'receivable', 'f8f97cb2-2b0f-4562-99ef-1b7c66af2da0', 'create', '6d8c5938-0a17-4ed4-9eba-1943efbbbf61', NULL, '{"amount":175284,"deal_id":"be8b4aed-85ef-451c-a14b-ae010c5779e9"}'::jsonb, NULL, '2026-11-02T14:48:45.473351+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('9f8296d9-f1cb-487d-8455-b26d1f99b2af', 'receivable', '6c29663f-5cbb-43c7-baf8-9732afedd744', 'create', '6d8c5938-0a17-4ed4-9eba-1943efbbbf61', NULL, '{"amount":252930,"deal_id":"6463a0d7-3c12-4632-b006-54eb008dea4d"}'::jsonb, NULL, '2026-10-14T09:03:57.257631+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('9fd820f8-6492-4ce9-aa4c-c88e49d9ccf4', 'receivable', '942440cd-b01a-4537-807a-d0f02b5c35c6', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":23172,"deal_id":"46b8fcd6-ada7-4fad-a363-a1d00ccc3192"}'::jsonb, NULL, '2026-10-22T13:05:05.282927+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('a2cf2e40-cb63-4481-a904-6bf154ed40c2', 'receivable', '6bf8c1a4-34a9-4442-90fe-c7711e6caf63', 'create', '7633c94b-01b3-4f29-83e2-978e04b6e154', NULL, '{"amount":15058,"deal_id":"f9ceb502-322f-4c75-a876-b5aa6d8961ac"}'::jsonb, NULL, '2026-10-14T11:35:42.351686+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('ad072b9b-358c-4905-b372-c604f6d9ea99', 'receivable', '6ceeb13d-7762-4522-8e7a-d328d5552544', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":307051,"deal_id":"be381043-1186-4a6d-a000-f6b61dd9a0dd"}'::jsonb, NULL, '2026-11-06T10:53:01.458226+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('ad2e16ca-6ef6-41b1-b809-65a8f070b5de', 'receivable', '0d24a8c3-b3d6-4d2b-baab-a5df0137ff40', 'create', 'b9dffe8a-2626-498f-aeb7-bb20a3f65deb', NULL, '{"amount":16675,"deal_id":"a80d91ce-81a3-4ea8-b954-ae3a9bb0431f"}'::jsonb, NULL, '2026-11-03T12:14:06.092032+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('ae095898-5cc3-487e-9206-04f35c81977a', 'receivable', '8e78d02a-7aa3-4f0e-8147-ab282fcc343c', 'create', '967217f3-6831-4cda-9b32-f3e8e8365b69', NULL, '{"amount":136103,"deal_id":"f20fc380-db6a-4157-b8b0-59a87e4187af"}'::jsonb, NULL, '2026-10-26T08:02:23.397473+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('af0d9aa6-fa10-44dd-80ce-a4311ed86b4f', 'receivable', '5bf7daf0-9872-4ffc-b299-7bd20e2db534', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":43508,"deal_id":"d63637b3-ca0f-4b35-9420-e3318d6dfe1c"}'::jsonb, NULL, '2026-10-22T12:16:19.889464+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('b6b30927-eb15-44ad-982c-6195c4aa82e1', 'receivable', 'd550adde-d170-4eb3-b127-10e3430ebc06', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":15138,"deal_id":"07ee046b-9fd9-4cfc-b220-8acf1875475a"}'::jsonb, NULL, '2026-11-13T08:21:00.183145+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('baaf1ad1-a673-4518-b281-963cb18ede86', 'receivable', '996b99e8-866f-4812-a768-a92fb9759eda', 'create', '2d320834-823a-4053-85b4-5a1fbacddd07', NULL, '{"amount":349576,"deal_id":"113ff5fa-d492-475f-a802-ba4db7d7ad36"}'::jsonb, NULL, '2026-10-20T10:28:38.214147+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('bd9d3a78-9a70-4309-9b0a-4c62b4ca20fc', 'receivable', '5a01bcdc-9d14-4736-a8d4-6697f2095913', 'create', '6d8c5938-0a17-4ed4-9eba-1943efbbbf61', NULL, '{"amount":171925,"deal_id":"2d8624db-9597-4567-8c6d-771ee00a23ad"}'::jsonb, NULL, '2026-10-14T11:24:59.840125+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('bfa4a22c-77b3-4123-a810-22541cbdad85', 'receivable', '00022974-5bca-423a-b9b8-24a37da97a10', 'create', '6d8c5938-0a17-4ed4-9eba-1943efbbbf61', NULL, '{"amount":897000,"deal_id":"91c634e6-81cf-4beb-b774-70065b1bcf1f"}'::jsonb, NULL, '2026-10-21T13:49:04.834147+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('c01a96a5-d6df-40e6-b5bb-8606a3b5d8a3', 'receivable', 'f1fe93e9-b9b1-4d4e-bb76-70804446c528', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":2525032,"deal_id":"8f42aef9-21a7-43db-a108-7913a639a4ca"}'::jsonb, NULL, '2026-10-30T13:54:00.5525+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('c2440b2a-4635-47ab-9003-9ffe413d2809', 'receivable', 'c4a1c004-d1cd-4699-ac0b-c9490d79f499', 'create', '6d8c5938-0a17-4ed4-9eba-1943efbbbf61', NULL, '{"amount":164327,"deal_id":"3eb24cbe-e075-4701-9921-e11dfc51bba7"}'::jsonb, NULL, '2026-10-14T08:52:52.627654+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('c341a802-87fb-4004-897f-c199262d6793', 'receivable', '82dac953-5ca2-4568-9a41-0354029a1ca3', 'create', '3cdc7e78-93e4-41a3-b35c-92b96320f93f', NULL, '{"amount":221892,"deal_id":"812449ae-fe2f-4273-8e91-61406cf942fa"}'::jsonb, NULL, '2026-11-16T14:21:04.228363+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('c440a354-95ba-41a6-8e3a-728e35760a33', 'receivable', '28856663-c907-44bd-8a75-d72472c416d4', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":213601,"deal_id":"3f0b5c91-8af4-4699-a0d9-79d9bbd49fdc"}'::jsonb, NULL, '2026-10-23T07:12:44.712326+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('c92f499f-969a-4caa-a306-ccdb4447a213', 'receivable', 'f682d619-599f-4dd9-b582-50285191438a', 'create', '7633c94b-01b3-4f29-83e2-978e04b6e154', NULL, '{"amount":7546,"deal_id":"b9b4539c-ca56-446e-abb0-d1c4470dad0a"}'::jsonb, NULL, '2026-11-10T11:15:33.220149+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('cb2ff522-8e06-40f1-b213-92f880b8cfb3', 'receivable', '4393600f-2516-467a-87d7-93ec50ab9f21', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":304797,"deal_id":"0beb0a4c-4ca4-40e7-b8dc-3d738188eba3"}'::jsonb, NULL, '2026-10-22T12:09:50.563856+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('cb48d972-1b62-4350-9e92-2e9b4afdd2e3', 'receivable', 'ff13b14e-a155-428b-8f64-6f134ac2a7e0', 'create', '68d4249a-1e53-47d3-9a01-8ccec9e1fd0d', NULL, '{"amount":20000,"deal_id":"06c8823f-1a5a-4628-ac6b-60500b0d82c8"}'::jsonb, NULL, '2026-10-08T14:02:33.048429+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('cb4d9182-ba22-401e-9191-d6ec4336cdc3', 'receivable', '140e6d54-3fa9-4229-bf26-adddaa8e7059', 'create', '967217f3-6831-4cda-9b32-f3e8e8365b69', NULL, '{"amount":88325,"deal_id":"d72da2ac-42e2-42bc-97f8-0c2f56efbfc0"}'::jsonb, NULL, '2026-10-22T07:54:55.74468+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('cb6a8b07-08d0-49d2-bdec-f7132e134d28', 'receivable', '3c5a584a-32d6-4d1b-9511-abfaabad6bbc', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":53000,"deal_id":"97fd9044-b37c-43f9-8615-c91370f8a3ba"}'::jsonb, NULL, '2026-11-12T12:02:16.122894+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('cb6e91b0-ffe3-41c3-96ed-cd99f29bfdca', 'receivable', 'b04ad041-e303-4bfc-a816-9dd57910f77c', 'create', '7633c94b-01b3-4f29-83e2-978e04b6e154', NULL, '{"amount":10672,"deal_id":"ede056ad-67f6-401b-b51d-6e60c6de9e67"}'::jsonb, NULL, '2026-11-16T13:24:51.742986+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('cdac79c6-f95d-4522-a311-47a32e5de5d3', 'receivable', 'dbb201da-5b65-42c3-bdb5-10d77bd1b3e1', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":201097,"deal_id":"ce0fb27e-a5a0-417f-aa5e-252afef3ed41"}'::jsonb, NULL, '2026-10-14T11:00:00.371378+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('ce464fd5-b09f-48c5-a5af-d89edc20e251', 'receivable', '37bed4f8-fd24-4edb-b56f-2f8e258a5cc3', 'create', '6d8c5938-0a17-4ed4-9eba-1943efbbbf61', NULL, '{"amount":185150,"deal_id":"31ec28a2-b6e4-487c-b35e-3f241cb3e326"}'::jsonb, NULL, '2026-10-14T11:17:45.65371+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('cef73f02-1322-462c-a04d-71cb59365e50', 'receivable', '552d5a1c-77ff-46e4-bd44-2def27629df5', 'create', '3cdc7e78-93e4-41a3-b35c-92b96320f93f', NULL, '{"amount":553495,"deal_id":"babd6a1d-f8d8-4351-98d1-3ce92c86a1bd"}'::jsonb, NULL, '2026-10-16T12:09:08.540209+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('d0976084-fa52-406b-9db7-52a3b323fcaa', 'receivable', 'c6e2af91-d6df-49af-90a5-3e4c6a6e209c', 'create', '6d8c5938-0a17-4ed4-9eba-1943efbbbf61', NULL, '{"amount":145475,"deal_id":"d7cfe8d3-29bb-4faa-8b8d-daa17d19b797"}'::jsonb, NULL, '2026-10-14T10:28:06.410047+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('d3e3f827-045b-4ae0-94b7-0cfb5b92e33e', 'receivable', '147669f5-1476-40d9-ad94-dabee6fef171', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":74760,"deal_id":"3c98b00f-cb93-4b7e-af08-e4d94db4da38"}'::jsonb, NULL, '2026-10-30T14:01:29.054478+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('d4b19cad-cbba-4399-879e-7878094d9ad1', 'receivable', '8cbe3131-ba21-4359-836a-8d9f24c02669', 'create', '2d320834-823a-4053-85b4-5a1fbacddd07', NULL, '{"amount":20542,"deal_id":"83ab5863-0b6b-4a02-8e6f-d0e67455187a"}'::jsonb, NULL, '2026-10-30T15:26:10.681826+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('d71af5aa-d7aa-4b6a-9fa5-d92f09d23965', 'receivable', '5dd39f6d-f89b-4681-9ef6-c906b2da9bd0', 'create', '223f9964-90a9-4813-a050-810872fbdd37', NULL, '{"amount":10806,"deal_id":"95a48784-cd32-4779-b717-a130f13f41a5"}'::jsonb, NULL, '2026-11-02T16:27:29.619169+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('d80a601e-caf2-41a8-a41b-69604aa61c0e', 'receivable', '74498563-307e-48be-94b9-af544e78b49b', 'create', '967217f3-6831-4cda-9b32-f3e8e8365b69', NULL, '{"amount":98302,"deal_id":"92e79974-fc58-4872-ae87-8a3722418713"}'::jsonb, NULL, '2026-10-30T12:31:53.696119+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('d9114f91-d12b-453c-a58d-cfe0ddee6b25', 'receivable', '31d52dd6-cc78-4bc3-9795-d46e76bc67be', 'create', 'db547fb8-6492-4d0b-bc7b-77a5b6245900', NULL, '{"amount":139017,"deal_id":"2f88558e-e113-454f-b710-cad4d5868cd5"}'::jsonb, NULL, '2026-10-30T14:29:50.923136+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('d9e2405c-7764-4f94-855b-cf1fb72cb0b2', 'receivable', 'b7b1453d-d320-4bd5-831d-7bd1b715fa3b', 'create', '2d320834-823a-4053-85b4-5a1fbacddd07', NULL, '{"amount":556255,"deal_id":"3464bc24-9948-49a4-87b5-bb3ec57bcf34"}'::jsonb, NULL, '2026-11-16T12:30:44.212936+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('dda23589-9d04-43ac-8025-f761133b7aa0', 'receivable', 'bede9ca0-a21d-4a66-a919-7a370b4f3717', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":86829,"deal_id":"529c247b-2be9-4626-8d96-c4b0452315b5"}'::jsonb, NULL, '2026-11-12T11:43:28.351151+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('de972c94-5877-4e51-b1a2-85e2e75595bd', 'receivable', 'f58854da-0b0c-4bb9-aae5-e40e37462cbb', 'create', '6d8c5938-0a17-4ed4-9eba-1943efbbbf61', NULL, '{"amount":39675,"deal_id":"e24bf968-5233-4c20-ba6d-9d46b8d3dd08"}'::jsonb, NULL, '2026-10-21T13:52:26.223218+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('e020e3dd-3edc-48c8-8226-78022db66edd', 'receivable', 'cc2b14e1-3c01-470f-959b-6a561c1ec2d3', 'create', 'b9dffe8a-2626-498f-aeb7-bb20a3f65deb', NULL, '{"amount":31050,"deal_id":"b0d0b164-7bad-4e47-986f-f56f8e5951af"}'::jsonb, NULL, '2026-11-10T13:35:51.753001+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('e6a034e4-c46b-4bdf-b4e7-7cd8a1f1093a', 'receivable', 'ced468fd-c157-4d82-8da3-a6863f48643c', 'create', 'c35e8f6b-56b6-490a-aa39-98021fb27810', NULL, '{"amount":283602,"deal_id":"5e22ab43-1c54-4025-ac6d-269bd51a208e"}'::jsonb, NULL, '2026-10-09T11:40:51.168043+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('e8b44def-218e-48e8-b781-a77c6f6d07a0', 'receivable', 'bba6d94a-4d56-43d4-95f1-6f76ffa8da64', 'create', '3cdc7e78-93e4-41a3-b35c-92b96320f93f', NULL, '{"amount":172529,"deal_id":"d9828b74-03a5-4eb4-8c55-0fbdbbaab184"}'::jsonb, NULL, '2026-11-11T12:51:42.245522+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('e9413418-a776-4fd1-a228-48272a7f1123', 'receivable', '18d026ac-a581-4d20-a102-529ddd334147', 'create', 'db547fb8-6492-4d0b-bc7b-77a5b6245900', NULL, '{"amount":410609,"deal_id":"4d327d61-b073-4c25-8920-0c8d0db3e9f3"}'::jsonb, NULL, '2026-10-30T13:05:19.575744+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('eb3884ab-e307-4777-8f1b-d69145119180', 'receivable', 'fe2c7b5a-6ecf-4425-8822-16923d300747', 'create', '2d320834-823a-4053-85b4-5a1fbacddd07', NULL, '{"amount":440512,"deal_id":"310a4cdf-beed-4d81-9723-4b3f149bc9ae"}'::jsonb, NULL, '2026-10-21T04:34:52.258736+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('eb7f0acd-7636-4792-b91e-97c77fc413b1', 'receivable', 'd0f10664-1fb4-4a6a-be3b-797a0d13149f', 'create', 'b9dffe8a-2626-498f-aeb7-bb20a3f65deb', NULL, '{"amount":19493,"deal_id":"f3c77b70-2a2f-4b51-8ee6-f42132736cc8"}'::jsonb, NULL, '2026-10-29T12:28:36.312592+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('ec75d313-7b47-4584-a158-b1388271df40', 'receivable', '37b35796-bca3-4d6a-b03f-764008af403c', 'create', '2d320834-823a-4053-85b4-5a1fbacddd07', NULL, '{"amount":59145,"deal_id":"c57209fe-9d05-4cfd-9c8d-e96b09d7644e"}'::jsonb, NULL, '2026-11-06T13:16:47.736209+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('ed40939d-c859-4e8b-80ed-246dd13ed579', 'receivable', '79c07440-37df-4ef6-b351-b396fac58a02', 'create', 'c35e8f6b-56b6-490a-aa39-98021fb27810', NULL, '{"amount":240697,"deal_id":"2ba2eb3b-b598-4771-96c8-d8312b237260"}'::jsonb, NULL, '2026-10-09T11:58:16.106405+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('edd20b18-2069-4f5a-945d-b3f631b1b2a7', 'receivable', '06c9466a-9bfd-4f68-890b-704a5cad9289', 'create', 'fe78e3f2-cd04-4b7c-bbea-cc9088594496', NULL, '{"amount":66500,"deal_id":"9d086f54-39d9-4bbe-8eb8-2e70e3589a7c"}'::jsonb, NULL, '2026-11-03T12:03:30.31231+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('ee89d529-4ac0-4752-88fc-e19f9d58a0bd', 'receivable', 'a6adab75-8119-4677-b085-04f7d78cded1', 'create', '1c464fa7-a0c2-4ba8-8b41-bc94733eb69d', NULL, '{"amount":822808,"deal_id":"74b7665f-70fc-42dc-9f7e-b566854b9d3e"}'::jsonb, NULL, '2026-11-06T07:42:09.175638+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('f0608696-76f8-4283-92ba-76cefff4bc6b', 'receivable', 'b1bc57cc-c8e4-4a4f-abd4-efe53aec935a', 'create', 'c35e8f6b-56b6-490a-aa39-98021fb27810', NULL, '{"amount":526638,"deal_id":"24b2877d-17d7-4562-b876-8c99bf6eb51a"}'::jsonb, NULL, '2026-11-16T14:51:43.98136+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('f09d2136-61aa-44e2-b745-ccbcc9dfdffb', 'receivable', '5b868f47-cdc5-40e9-90e5-8f13a23694a6', 'create', '6d8c5938-0a17-4ed4-9eba-1943efbbbf61', NULL, '{"amount":184865,"deal_id":"f1887dc9-ff2b-4f37-9877-24e5bfc5508c"}'::jsonb, NULL, '2026-10-14T11:38:12.243275+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('f17318c9-300f-4078-8575-95bad5d2abec', 'receivable', 'e0a11b8a-64e2-4967-a0c1-d9b478eefc78', 'create', '967217f3-6831-4cda-9b32-f3e8e8365b69', NULL, '{"amount":176020,"deal_id":"a209e663-b293-4d37-86b2-23f23e6962c1"}'::jsonb, NULL, '2026-10-20T10:56:37.249109+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('f633cd1c-2bc1-449f-96e5-2472e8817144', 'receivable', '2a02253e-e3bd-4649-a9e1-ee8091465442', 'create', '967217f3-6831-4cda-9b32-f3e8e8365b69', NULL, '{"amount":290950,"deal_id":"9434610c-2948-4f95-9f77-e2a184770774"}'::jsonb, NULL, '2026-10-22T11:35:30.992305+00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accounts_audit_log (id, entity_type, entity_id, action, actor_id, previous_value, new_value, ip_address, created_at)
VALUES ('f8b8ad10-866d-4f31-bef9-74c4ac2cd7d1', 'receivable', '036e8813-caaa-4bb3-8ea7-ab5feeacb048', 'create', '1c464fa7-a0c2-4ba8-8b41-bc94733eb69d', NULL, '{"amount":14600000,"deal_id":"07d8bdbd-dd80-43c7-b447-0686162d03cd"}'::jsonb, NULL, '2026-10-02T14:53:25.036717+00:00')
ON CONFLICT (id) DO NOTHING;
