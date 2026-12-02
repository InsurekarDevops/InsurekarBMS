# Task 1: Database Schema Extensions & Migrations

**Goal:** Create all 6 missing database migrations and update Drizzle schema files to support payment schedules, B2B commission tracking, underwriting requests, tickets system, travel transfers, and policy conflict detection.

**Context:** This is a production-grade Insurance BMS with existing deals, clients, and profiles tables. We're adding missing fields identified in the gap analysis without breaking existing functionality.

## Files to Create/Modify

### Create:
- `drizzle/migrations/0001_add_missing_deal_fields.sql`
- `drizzle/migrations/0002_add_installment_collection_fields.sql`
- `drizzle/migrations/0003_create_underwriting_tables.sql`
- `drizzle/migrations/0004_create_tickets_tables.sql`
- `drizzle/migrations/0005_create_travel_transfers_table.sql`
- `drizzle/migrations/0006_create_policy_conflict_rpcs.sql`
- `src/db/schema/underwriting.ts`
- `src/db/schema/tickets.ts`
- `src/db/schema/travel.ts`

### Modify:
- `src/db/schema/deals.ts` (verify payment & B2B fields exist, add any missing)
- `src/db/schema/index.ts` (export new schema files)

## Global Constraints (Apply to All Steps)

1. **Check Constraints Not ENUMs:** Use `CHECK` constraints for status/type fields (flexible, no ALTER TYPE needed)
2. **UTC Timestamps:** All timestamps use `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
3. **Partial Indexes:** Index filtered WHERE clauses for common queries (e.g., `WHERE status = 'pending'`)
4. **Comments:** Add `COMMENT ON` for all tables and key columns
5. **Idempotent SQL:** Use `IF NOT EXISTS`, `DROP CONSTRAINT IF EXISTS` before `ADD CONSTRAINT`
6. **Precision:** Money fields use `NUMERIC(15,2)`
7. **Cascades:** Use `ON DELETE CASCADE` for child records, `ON DELETE SET NULL` for optional references

## Steps (Execute in Order)

### Step 1.1: Add Missing Deal Table Columns

Create `drizzle/migrations/0001_add_missing_deal_fields.sql`:

```sql
-- Payment collection fields
ALTER TABLE deals ADD COLUMN IF NOT EXISTS payment_destination TEXT NOT NULL DEFAULT 'company';
ALTER TABLE deals ADD COLUMN IF NOT EXISTS payment_schedule TEXT;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS payment_receive_date DATE;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS transaction_reference TEXT;

-- Check constraints (not enums for flexibility)
ALTER TABLE deals DROP CONSTRAINT IF EXISTS chk_payment_destination;
ALTER TABLE deals ADD CONSTRAINT chk_payment_destination 
  CHECK (payment_destination IN ('company', 'insurance_company'));

ALTER TABLE deals DROP CONSTRAINT IF EXISTS chk_b2b_transfer_status;
ALTER TABLE deals ADD CONSTRAINT chk_b2b_transfer_status 
  CHECK (b2b_transfer_status IN ('pending', 'transferred'));

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_deals_payment_destination ON deals(payment_destination);
CREATE INDEX IF NOT EXISTS idx_deals_b2b_transfer_status ON deals(b2b_transfer_status) WHERE b2b_transfer_status = 'pending';
CREATE INDEX IF NOT EXISTS idx_deals_submission_key_unique ON deals(submission_key) WHERE submission_key IS NOT NULL;

-- Comments for maintainability
COMMENT ON COLUMN deals.submission_key IS 'Idempotency protection: prevents duplicate deal creation on retry';
COMMENT ON COLUMN deals.b2b_tax_deduct IS 'Accountant-controlled flag: when TRUE, deducts tax from B2B commission';
COMMENT ON COLUMN deals.b2b_transfer_status IS 'Tracks whether net B2B commission has been transferred to partner';
```

**Verify:** Check `src/db/schema/deals.ts` — most B2B fields already exist (b2bTakerId, b2bTakerName, b2bCommissionType, b2bTaxDeduct, b2bTaxRate, b2bTaxAmount, b2bNetAmount, b2bTransferStatus, b2bTransferDate). Only add payment_destination, payment_schedule, payment_receive_date, transaction_reference if missing.

**Test:** Run `npx drizzle-kit push` (dry-run with schema check)

**Commit:** `git commit -m "feat(schema): add missing payment & B2B commission fields to deals"`

### Step 1.2: Add Per-Installment Financial Breakdown Columns

Create `drizzle/migrations/0002_add_installment_collection_fields.sql`:

```sql
-- Per-installment collection status & payment details
ALTER TABLE deal_installments ADD COLUMN IF NOT EXISTS collection_status TEXT NOT NULL DEFAULT 'due';
ALTER TABLE deal_installments ADD COLUMN IF NOT EXISTS payment_reference TEXT;

-- Per-installment financial breakdown (for Quarterly/Bi-Annual manual input)
ALTER TABLE deal_installments ADD COLUMN IF NOT EXISTS marketing_percentage NUMERIC(7,4) NOT NULL DEFAULT 0;
ALTER TABLE deal_installments ADD COLUMN IF NOT EXISTS b2b_commission_type TEXT NOT NULL DEFAULT 'fixed';
ALTER TABLE deal_installments ADD COLUMN IF NOT EXISTS b2b_commission_percentage NUMERIC(7,4) NOT NULL DEFAULT 0;
ALTER TABLE deal_installments ADD COLUMN IF NOT EXISTS receipt_url TEXT;

-- Check constraints
ALTER TABLE deal_installments DROP CONSTRAINT IF EXISTS chk_collection_status;
ALTER TABLE deal_installments ADD CONSTRAINT chk_collection_status 
  CHECK (collection_status IN ('due', 'paid', 'partial'));

ALTER TABLE deal_installments DROP CONSTRAINT IF EXISTS chk_b2b_commission_type_ins;
ALTER TABLE deal_installments ADD CONSTRAINT chk_b2b_commission_type_ins 
  CHECK (b2b_commission_type IN ('fixed', 'percentage'));

-- Indexes for payment tracking queries
CREATE INDEX IF NOT EXISTS idx_installments_collection_status ON deal_installments(collection_status) WHERE collection_status = 'due';
CREATE INDEX IF NOT EXISTS idx_installments_payment_date ON deal_installments(paid_date) WHERE paid_date IS NOT NULL;

COMMENT ON COLUMN deal_installments.collection_status IS 'Tracks whether installment is due, paid, or partially paid';
COMMENT ON COLUMN deal_installments.receipt_url IS 'Per-period B2B commission payment receipt (Quarterly/Bi-Annual workflows)';
```

**Update Drizzle schema:** Add new columns to `dealInstallments` table in `src/db/schema/deals.ts`

**Test:** `npx drizzle-kit push`

**Commit:** `git commit -m "feat(schema): add per-installment financial breakdown & collection tracking"`

### Step 1.3: Create Underwriting Request Tables

Create `src/db/schema/underwriting.ts` with:
- `underwritingRequests` table (request_no, client_id, insurance_class, variant, insurer_id, product, estimated_premium, premium, status, agent_id, timestamps)
- `underwritingRequirementTemplates` table (insurance_class, variant, label, mandatory, sort_order)
- `underwritingDocuments` table (request_id, requirement_label, file_url, uploaded_at, uploaded_by)

Create `drizzle/migrations/0003_create_underwriting_tables.sql` with:
- All 3 tables
- Check constraints for insurance_class, variant, status
- Indexes on request_no (unique), agent_id, status, insurance_class
- Comments

**Export:** Add `export * from "./underwriting";` to `src/db/schema/index.ts`

**Test:** `npx drizzle-kit push`

**Commit:** `git commit -m "feat(schema): create underwriting request module tables"`

### Step 1.4: Create Tickets System Tables

Create `src/db/schema/tickets.ts` with:
- `tickets` table (ticket_number, title, description, category, priority, status, created_by, assigned_to, resolved_at, closed_at, timestamps)
- `ticketMessages` table (ticket_id, message, attachment_url, created_by, created_at)

Create `drizzle/migrations/0004_create_tickets_tables.sql` with:
- Both tables
- Check constraints for priority (low/medium/high/urgent) and status (open/in_progress/waiting/resolved/closed)
- Indexes including partial index `WHERE status IN ('open', 'in_progress')`
- Comments

**Export:** Add `export * from "./tickets";` to `src/db/schema/index.ts`

**Test:** `npx drizzle-kit push`

**Commit:** `git commit -m "feat(schema): create internal tickets/support system tables"`

### Step 1.5: Create Travel Transfers Table

Create `src/db/schema/travel.ts` with:
- `travelTransfers` table (deal_id, transfer_date, transfer_mode, transfer_ref, amount, remarks, created_at)

Create `drizzle/migrations/0005_create_travel_transfers_table.sql` with:
- Table with CASCADE delete on deal_id
- Index on deal_id
- Comments

**Export:** Add `export * from "./travel";` to `src/db/schema/index.ts`

**Test:** `npx drizzle-kit push`

**Commit:** `git commit -m "feat(schema): create travel transfers table for bulk policy payable tracking"`

### Step 1.6: Create Policy Conflict Detection RPC Functions

Create `drizzle/migrations/0006_create_policy_conflict_rpcs.sql` with 3 functions:

1. `normalize_policy_number(TEXT)` - Remove non-alphanumeric, uppercase
2. `deal_policy_conflict(_policy_number, _exclude_deal_id)` - Check deals & deal_policies tables
3. `travel_policy_conflict(_policy_number, _exclude_policy_id)` - Check travel_policies table

**Test:** After migration, run in psql:
```sql
SELECT * FROM deal_policy_conflict('ABC-123', NULL);
SELECT * FROM normalize_policy_number('ABC-123');
```

**Commit:** `git commit -m "feat(db): add policy conflict detection RPC functions with normalization"`

## Testing Requirements

1. **Migration Idempotency:** Run each migration twice — second run must succeed without errors
2. **Schema Validation:** `npx drizzle-kit push` must succeed for each migration
3. **Function Testing:** RPC functions must execute without syntax errors
4. **Foreign Keys:** Verify CASCADE and SET NULL behaviors compile correctly

## Success Criteria

- ✅ All 6 migration files created with valid SQL
- ✅ All 3 new schema files (underwriting.ts, tickets.ts, travel.ts) created and exported
- ✅ Existing deals.ts schema verified/updated for missing columns
- ✅ All migrations test-run successfully via drizzle-kit
- ✅ 6 commits created (one per major step)
- ✅ No breaking changes to existing tables (only ADD COLUMN, never ALTER/DROP)

## Report File

Write your implementation report to: `d:\downloads 6-11-2025\Insurekar bms next\.superpowers\sdd\03b6b2b8\task-1-report.md`

Include:
- Commits created (hashes + messages)
- Any deviations from the brief
- Concerns or risks identified
- Test execution results
