-- 0034_unique_document_numbers_and_hot_indexes.sql
--
-- Two things this fixes:
--
-- 1. Document numbers (`DEAL-000123`, `TKT-...`, receivable/invoice/expense
--    codes) had plain btree indexes, so two concurrent saves could produce the
--    same business number and nothing stopped it. The unique indexes below turn
--    that into a hard error instead of silent duplicate paperwork, and
--    `deal_number_seq` makes DEAL numbers atomic (see deals.actions.ts).
--
-- 2. Missing indexes on columns the app filters/sorts by on every page load.
--    Harmless at 4 deals, painful once real volume is imported.
--
-- Safe to re-run (IF NOT EXISTS everywhere). Verified against the live data:
-- zero duplicates exist today, so index creation will not fail.

begin;

-- ---------------------------------------------------------------------------
-- 1. Atomic DEAL numbers
-- ---------------------------------------------------------------------------
create sequence if not exists deal_number_seq;

select setval(
  'deal_number_seq',
  coalesce(
    (
      select max(cast(substring(deal_number from 6) as integer))
      from deals
      where deal_number ~ '^DEAL-[0-9]+$'
    ),
    1000
  ),
  true
);

-- ---------------------------------------------------------------------------
-- 2. Unique business numbers
-- ---------------------------------------------------------------------------
create unique index if not exists uq_deals_deal_number
  on deals (deal_number);

create unique index if not exists uq_receivables_receivable_number
  on receivables (receivable_number);

create unique index if not exists uq_expenses_expense_code
  on expenses (expense_code);

create unique index if not exists uq_tickets_ticket_number
  on tickets (ticket_number);

create unique index if not exists uq_invoices_invoice_number
  on invoices (invoice_number);

create unique index if not exists uq_underwriting_request_no
  on underwriting_requests (request_no);

-- ---------------------------------------------------------------------------
-- 3. Hot filter / sort indexes
-- ---------------------------------------------------------------------------
create index if not exists idx_ticket_messages_ticket_id
  on ticket_messages (ticket_id, created_at);

create index if not exists idx_query_logs_created_at
  on query_logs (created_at desc);

create index if not exists idx_query_logs_profile_id
  on query_logs (profile_id);

create index if not exists idx_employee_expenses_profile_id
  on employee_expenses (profile_id);

create index if not exists idx_employee_expenses_created_at
  on employee_expenses (created_at desc);

create index if not exists idx_expenses_created_at
  on expenses (created_at desc);

create index if not exists idx_payments_installment_id
  on payments (installment_id);

create index if not exists idx_payments_receivable_id
  on payments (receivable_id);

create index if not exists idx_deal_documents_deal_id
  on deal_documents (deal_id);

commit;
