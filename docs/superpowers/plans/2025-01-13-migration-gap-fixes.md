# Insurekar BMS — Complete Migration Gap Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix all identified gaps from MIGRATION_GAP_ANALYSIS.md while enforcing strict UI design principles, database best practices, and production-grade defensive architecture.

**Architecture:** 4-tier layered architecture (Presentation → Actions → Services → DAL) with Server Components, Server Actions, Drizzle ORM, Clerk Auth, and PostgreSQL best practices (cursors over LIMIT/OFFSET, check constraints over enums, UTC timestamps, partial indexes, RLS isolation).

**Tech Stack:** Next.js 15 (App Router), Drizzle ORM, Clerk, Decimal.js, Zod, shadcn/ui, Radix UI, cmdk, PostgreSQL 15+

**Spec:** `docs/MIGRATION_GAP_ANALYSIS.md` + `docs/NEXTJS_MIGRATION_AND_CLEANUP_PLAN.md`

---

## Global Constraints

1. **UI Invariance Rule:** Preserve exact existing layouts, colors, typography, and component structure. Zero unsolicited design changes.
2. **Searchable Dropdowns:** All dynamic database dropdowns (Clients, Insurers, Types, Stages, Teams, DOs, Sources, Partners) MUST use `SearchableSelect`.
3. **Table Design Principles:**
   - Underline tabs (not grey blocks) for sub-navigation
   - Soft header background, light row borders
   - Icon buttons (not text "View"/"Edit")
   - Right-align numbers & currency
   - Color-coded pill badges for statuses
   - Bold primary identifiers
   - 05 Oct 2022 date format (abbreviated months)
4. **Database Best Practices:**
   - `COUNT(*)` not `COUNT(id)`
   - Use JOINs for relational data (no separate queries)
   - Aggregate in SQL not JavaScript
   - Cursor-based pagination (not LIMIT/OFFSET)
   - Check constraints (not ENUMs)
   - Partial indexes for filtered queries
   - UTC timestamps with timezone handling
   - Views with RLS for archived data
5. **API Safety:**
   - `safeActionHandler()` wraps all Server Actions (sanitized errors)
   - `fetchWithTimeout()` for all external calls (8s default)
   - Zod validation before DB (money as strings)
   - Layered architecture (no fat controllers)
   - Idempotency keys on all mutations
   - Pessimistic locking (`SELECT FOR UPDATE`)
   - Exponential backoff on retries
6. **Financial Precision:** All money uses `Decimal.js` (never IEEE 754 floats). Store as `NUMERIC(15,2)` or string inputs validated with `z.string().regex(/^\d+(\.\d{1,4})?$/)`.
7. **RBAC Enforcement:** Every Server Component, Server Action, and Route Handler MUST call `requireSession()` / `assertAdmin()` / `assertCanDeleteMasterData()` / `assertManagementOrAdmin()` / `assertTeamLeadOrAbove()` from `src/lib/rbac.ts`.

---

## Review Focus

1. **Payment schedule idempotency:** Quarterly/Bi-Annual schedules must not create duplicate installments on retry → test `submissionKey` uniqueness in `deal_installments` table.
2. **Travel bulk transfer mismatch:** Transfer totals not matching payable must block submission → test exact rupee equality validation.
3. **Duplicate policy numbers across deals:** Policy number normalization must catch variations like `ABC-123`, `ABC 123`, `abc123` → test case-insensitive alphanumeric normalization.
4. **B2B tax deduction race condition:** Concurrent updates to `b2b_tax_deduct` must not corrupt commission calculations → test `SELECT FOR UPDATE` pessimistic locking.
5. **Underwriting checklist deletion:** Deleting a checklist item with uploaded documents must not orphan attachments → test `ON DELETE CASCADE`.

---

## Task 1: Database Schema Extensions & Migrations

**Files:**
- Create: `drizzle/migrations/0001_add_missing_deal_fields.sql`
- Create: `drizzle/migrations/0002_add_installment_collection_fields.sql`
- Create: `drizzle/migrations/0003_create_underwriting_tables.sql`
- Create: `drizzle/migrations/0004_create_tickets_tables.sql`
- Create: `drizzle/migrations/0005_create_travel_transfers_table.sql`
- Create: `drizzle/migrations/0006_create_policy_conflict_rpcs.sql`
- Modify: `src/db/schema/deals.ts` (add missing columns to Drizzle schema)
- Modify: `src/db/schema/enums.ts` (add new check constraint enums)
- Create: `src/db/schema/underwriting.ts`
- Create: `src/db/schema/tickets.ts`
- Create: `src/db/schema/travel.ts`

**Interfaces:**
- Consumes: Existing `deals`, `clients`, `profiles` tables
- Produces: Extended schema with all missing fields from MIGRATION_GAP_ANALYSIS.md

---

### Step 1.1: Add Missing Deal Table Columns (Payment & B2B Fields)

- [ ] **Write SQL migration `drizzle/migrations/0001_add_missing_deal_fields.sql`**

```sql
-- Payment collection fields
ALTER TABLE deals ADD COLUMN IF NOT EXISTS payment_destination TEXT NOT NULL DEFAULT 'company';
ALTER TABLE deals ADD COLUMN IF NOT EXISTS payment_schedule TEXT;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS payment_receive_date DATE;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS transaction_reference TEXT;

-- B2B commission management fields (already exist in schema.ts but verify in DB)
-- (Most B2B fields already in deals.ts: b2bTakerId, b2bTakerName, b2bCommissionType, etc.)

-- Add check constraints (not enums for flexibility)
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

- [ ] **Run migration to verify syntax**

```bash
cd "d:\downloads 6-11-2025\Insurekar bms next"
npx drizzle-kit push
```

Expected: Migration applies successfully without errors.

- [ ] **Update Drizzle schema `src/db/schema/deals.ts` to match** (already mostly complete, verify timestamp defaults use `defaultNow()` and not raw SQL)

- [ ] **Commit**

```bash
git add drizzle/migrations/0001_add_missing_deal_fields.sql src/db/schema/deals.ts
git commit -m "feat(schema): add missing payment & B2B commission fields to deals"
```

---

### Step 1.2: Add Per-Installment Financial Breakdown Columns

- [ ] **Write SQL migration `drizzle/migrations/0002_add_installment_collection_fields.sql`**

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

- [ ] **Run migration**

```bash
npx drizzle-kit push
```

Expected: Migration applies successfully.

- [ ] **Update `src/db/schema/deals.ts` installments definition** (add new columns to `dealInstallments` table)

- [ ] **Commit**

```bash
git add drizzle/migrations/0002_add_installment_collection_fields.sql src/db/schema/deals.ts
git commit -m "feat(schema): add per-installment financial breakdown & collection tracking"
```

---

### Step 1.3: Create Underwriting Request Tables

- [ ] **Create new schema file `src/db/schema/underwriting.ts`**

```typescript
import {
  pgTable,
  uuid,
  text,
  numeric,
  integer,
  timestamp,
  boolean,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { profiles } from "./auth";
import { clients } from "./clients";
import { insuranceCompanies } from "./master";

export const underwritingRequests = pgTable(
  "underwriting_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestNo: text("request_no").notNull(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    insuranceClass: text("insurance_class").notNull(),
    variant: text("variant"),
    insurerId: uuid("insurer_id").references(() => insuranceCompanies.id, {
      onDelete: "set null",
    }),
    product: text("product"),
    estimatedPremium: numeric("estimated_premium", { precision: 15, scale: 2 }),
    premium: numeric("premium", { precision: 15, scale: 2 }),
    status: text("status").notNull().default("quotation_requested"),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    createdBy: uuid("created_by").references(() => profiles.id),
  },
  (table) => [
    uniqueIndex("idx_underwriting_request_no").on(table.requestNo),
    index("idx_underwriting_agent").on(table.agentId),
    index("idx_underwriting_status").on(table.status),
    index("idx_underwriting_insurance_class").on(table.insuranceClass),
  ]
);

export const underwritingRequirementTemplates = pgTable(
  "underwriting_requirement_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    insuranceClass: text("insurance_class").notNull(),
    variant: text("variant"),
    label: text("label").notNull(),
    mandatory: boolean("mandatory").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_uw_template_class_variant").on(table.insuranceClass, table.variant),
  ]
);

export const underwritingDocuments = pgTable(
  "underwriting_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => underwritingRequests.id, { onDelete: "cascade" }),
    requirementLabel: text("requirement_label").notNull(),
    fileUrl: text("file_url"),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }),
    uploadedBy: uuid("uploaded_by").references(() => profiles.id),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_uw_docs_request").on(table.requestId),
  ]
);
```

- [ ] **Write SQL migration `drizzle/migrations/0003_create_underwriting_tables.sql`**

```sql
CREATE TABLE IF NOT EXISTS underwriting_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_no TEXT UNIQUE NOT NULL,
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  insurance_class TEXT NOT NULL,
  variant TEXT,
  insurer_id UUID REFERENCES insurance_companies(id) ON DELETE SET NULL,
  product TEXT,
  estimated_premium NUMERIC(15,2),
  premium NUMERIC(15,2),
  status TEXT NOT NULL DEFAULT 'quotation_requested',
  agent_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES profiles(id),
  
  CONSTRAINT chk_insurance_class CHECK (insurance_class IN ('marine', 'fire', 'engineering', 'health', 'motor', 'miscellaneous', 'guarantee')),
  CONSTRAINT chk_variant CHECK (variant IS NULL OR variant IN ('performance', 'advance_payment', 'retention', 'bid')),
  CONSTRAINT chk_status CHECK (status IN ('quotation_requested', 'quotation_received', 'information_required', 'payment_pending', 'completed', 'won', 'policy_issued'))
);

CREATE TABLE IF NOT EXISTS underwriting_requirement_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  insurance_class TEXT NOT NULL,
  variant TEXT,
  label TEXT NOT NULL,
  mandatory BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  
  CONSTRAINT chk_insurance_class_tpl CHECK (insurance_class IN ('marine', 'fire', 'engineering', 'health', 'motor', 'miscellaneous', 'guarantee')),
  CONSTRAINT chk_variant_tpl CHECK (variant IS NULL OR variant IN ('performance', 'advance_payment', 'retention', 'bid'))
);

CREATE TABLE IF NOT EXISTS underwriting_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES underwriting_requests(id) ON DELETE CASCADE,
  requirement_label TEXT NOT NULL,
  file_url TEXT,
  uploaded_at TIMESTAMPTZ,
  uploaded_by UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE UNIQUE INDEX IF NOT EXISTS idx_underwriting_request_no ON underwriting_requests(request_no);
CREATE INDEX IF NOT EXISTS idx_underwriting_agent ON underwriting_requests(agent_id);
CREATE INDEX IF NOT EXISTS idx_underwriting_status ON underwriting_requests(status);
CREATE INDEX IF NOT EXISTS idx_underwriting_insurance_class ON underwriting_requests(insurance_class);
CREATE INDEX IF NOT EXISTS idx_uw_template_class_variant ON underwriting_requirement_templates(insurance_class, variant);
CREATE INDEX IF NOT EXISTS idx_uw_docs_request ON underwriting_documents(request_id);

-- Comments
COMMENT ON TABLE underwriting_requests IS 'Underwriting pipeline: quotation → information required → payment → won → issued';
COMMENT ON COLUMN underwriting_requests.request_no IS 'Human-readable unique identifier (e.g., UW-2025-001)';
COMMENT ON TABLE underwriting_requirement_templates IS 'Admin-configured document checklists per insurance class';
```

- [ ] **Run migration**

```bash
npx drizzle-kit push
```

Expected: Tables created successfully.

- [ ] **Export from `src/db/schema/index.ts`**

Add: `export * from "./underwriting";`

- [ ] **Commit**

```bash
git add drizzle/migrations/0003_create_underwriting_tables.sql src/db/schema/underwriting.ts src/db/schema/index.ts
git commit -m "feat(schema): create underwriting request module tables"
```

---

### Step 1.4: Create Tickets System Tables

- [ ] **Create new schema file `src/db/schema/tickets.ts`**

```typescript
import {
  pgTable,
  uuid,
  text,
  timestamp,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { profiles } from "./auth";

export const tickets = pgTable(
  "tickets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketNumber: text("ticket_number").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    category: text("category"),
    priority: text("priority").notNull().default("medium"),
    status: text("status").notNull().default("open"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    assignedTo: uuid("assigned_to").references(() => profiles.id, {
      onDelete: "set null",
    }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("idx_ticket_number").on(table.ticketNumber),
    index("idx_ticket_created_by").on(table.createdBy),
    index("idx_ticket_assigned_to").on(table.assignedTo),
    index("idx_ticket_status").on(table.status),
  ]
);

export const ticketMessages = pgTable(
  "ticket_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    message: text("message").notNull(),
    attachmentUrl: text("attachment_url"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_ticket_messages_ticket").on(table.ticketId, table.createdAt),
  ]
);
```

- [ ] **Write SQL migration `drizzle/migrations/0004_create_tickets_tables.sql`**

```sql
CREATE TABLE IF NOT EXISTS tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  category TEXT,
  priority TEXT NOT NULL DEFAULT 'medium',
  status TEXT NOT NULL DEFAULT 'open',
  created_by UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  assigned_to UUID REFERENCES profiles(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  
  CONSTRAINT chk_priority CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  CONSTRAINT chk_status CHECK (status IN ('open', 'in_progress', 'waiting', 'resolved', 'closed'))
);

CREATE TABLE IF NOT EXISTS ticket_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  attachment_url TEXT,
  created_by UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE UNIQUE INDEX IF NOT EXISTS idx_ticket_number ON tickets(ticket_number);
CREATE INDEX IF NOT EXISTS idx_ticket_created_by ON tickets(created_by);
CREATE INDEX IF NOT EXISTS idx_ticket_assigned_to ON tickets(assigned_to);
CREATE INDEX IF NOT EXISTS idx_ticket_status ON tickets(status);
CREATE INDEX IF NOT EXISTS idx_ticket_messages_ticket ON ticket_messages(ticket_id, created_at DESC);

-- Partial index for open tickets (frequently queried)
CREATE INDEX IF NOT EXISTS idx_tickets_open_priority ON tickets(priority, created_at) WHERE status IN ('open', 'in_progress');

COMMENT ON TABLE tickets IS 'Internal support/ticketing system for team collaboration';
COMMENT ON COLUMN tickets.ticket_number IS 'Human-readable identifier (e.g., TICKET-2025-001)';
```

- [ ] **Run migration**

```bash
npx drizzle-kit push
```

Expected: Tables created successfully.

- [ ] **Export from `src/db/schema/index.ts`**

Add: `export * from "./tickets";`

- [ ] **Commit**

```bash
git add drizzle/migrations/0004_create_tickets_tables.sql src/db/schema/tickets.ts src/db/schema/index.ts
git commit -m "feat(schema): create internal tickets/support system tables"
```

---

### Step 1.5: Create Travel Transfers Table

- [ ] **Create new schema file `src/db/schema/travel.ts`**

```typescript
import {
  pgTable,
  uuid,
  text,
  numeric,
  date,
  timestamp,
  index,
} from "drizzle-orm/pg-core";
import { deals } from "./deals";

export const travelTransfers = pgTable(
  "travel_transfers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealId: uuid("deal_id")
      .notNull()
      .references(() => deals.id, { onDelete: "cascade" }),
    transferDate: date("transfer_date"),
    transferMode: text("transfer_mode"),
    transferRef: text("transfer_ref"),
    amount: numeric("amount", { precision: 15, scale: 2 }).notNull().default("0"),
    remarks: text("remarks"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_travel_transfers_deal").on(table.dealId),
  ]
);
```

- [ ] **Write SQL migration `drizzle/migrations/0005_create_travel_transfers_table.sql`**

```sql
CREATE TABLE IF NOT EXISTS travel_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id UUID NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  transfer_date DATE,
  transfer_mode TEXT,
  transfer_ref TEXT,
  amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_travel_transfers_deal ON travel_transfers(deal_id);

COMMENT ON TABLE travel_transfers IS 'Transfer records for Travel bulk policy payables matching';
COMMENT ON COLUMN travel_transfers.amount IS 'Amount transferred to own company (must match calculated payable)';
```

- [ ] **Run migration**

```bash
npx drizzle-kit push
```

Expected: Table created successfully.

- [ ] **Export from `src/db/schema/index.ts`**

Add: `export * from "./travel";`

- [ ] **Commit**

```bash
git add drizzle/migrations/0005_create_travel_transfers_table.sql src/db/schema/travel.ts src/db/schema/index.ts
git commit -m "feat(schema): create travel transfers table for bulk policy payable tracking"
```

---

### Step 1.6: Create Policy Conflict Detection RPC Functions

- [ ] **Write SQL migration `drizzle/migrations/0006_create_policy_conflict_rpcs.sql`**

```sql
-- Normalize policy numbers: remove non-alphanumeric, uppercase
CREATE OR REPLACE FUNCTION normalize_policy_number(policy_num TEXT)
RETURNS TEXT AS $$
BEGIN
  RETURN UPPER(REGEXP_REPLACE(COALESCE(policy_num, ''), '[^A-Za-z0-9]', '', 'g'));
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Check for duplicate policy numbers across deals and bulk policy rows
CREATE OR REPLACE FUNCTION deal_policy_conflict(
  _policy_number TEXT,
  _exclude_deal_id UUID DEFAULT NULL
)
RETURNS TABLE(
  source TEXT,
  deal_number TEXT,
  client_name TEXT
) AS $$
DECLARE
  normalized TEXT;
BEGIN
  normalized := normalize_policy_number(_policy_number);
  
  IF normalized = '' THEN
    RETURN;
  END IF;
  
  -- Check main deal policy_number
  RETURN QUERY
  SELECT 
    'deal'::TEXT as source,
    d.deal_number,
    COALESCE(c.company_name, c.full_name) as client_name
  FROM deals d
  LEFT JOIN clients c ON c.id = d.client_id
  WHERE normalize_policy_number(d.policy_number) = normalized
    AND (_exclude_deal_id IS NULL OR d.id != _exclude_deal_id)
    AND d.deleted_at IS NULL
  LIMIT 1;
  
  -- If not found in deals, check deal_policies table (bulk rows)
  IF NOT FOUND THEN
    RETURN QUERY
    SELECT 
      'bulk_policy'::TEXT as source,
      d.deal_number,
      COALESCE(c.company_name, c.full_name) as client_name
    FROM deal_policies dp
    INNER JOIN deals d ON d.id = dp.deal_id
    LEFT JOIN clients c ON c.id = d.client_id
    WHERE normalize_policy_number(dp.policy_number) = normalized
      AND (_exclude_deal_id IS NULL OR d.id != _exclude_deal_id)
      AND d.deleted_at IS NULL
    LIMIT 1;
  END IF;
END;
$$ LANGUAGE plpgsql;

-- Check for duplicate travel policy numbers
CREATE OR REPLACE FUNCTION travel_policy_conflict(
  _policy_number TEXT,
  _exclude_policy_id UUID DEFAULT NULL
)
RETURNS TABLE(
  reference TEXT
) AS $$
DECLARE
  normalized TEXT;
BEGIN
  normalized := normalize_policy_number(_policy_number);
  
  IF normalized = '' THEN
    RETURN;
  END IF;
  
  RETURN QUERY
  SELECT 
    'Deal ' || d.deal_number || ' (Travel Policy Row)' as reference
  FROM travel_policies tp
  INNER JOIN deals d ON d.id = tp.deal_id
  WHERE normalize_policy_number(tp.policy_number) = normalized
    AND (_exclude_policy_id IS NULL OR tp.id != _exclude_policy_id)
    AND d.deleted_at IS NULL
  LIMIT 1;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION normalize_policy_number IS 'Normalizes policy numbers: removes punctuation, converts to uppercase';
COMMENT ON FUNCTION deal_policy_conflict IS 'Detects duplicate policy numbers across deals and bulk policies';
COMMENT ON FUNCTION travel_policy_conflict IS 'Detects duplicate travel policy numbers';
```

- [ ] **Run migration**

```bash
npx drizzle-kit push
```

Expected: Functions created successfully.

- [ ] **Test RPC function in psql**

```sql
SELECT * FROM deal_policy_conflict('ABC-123', NULL);
SELECT * FROM travel_policy_conflict('TRV-456', NULL);
```

Expected: Functions execute without errors (empty result if no conflicts).

- [ ] **Commit**

```bash
git add drizzle/migrations/0006_create_policy_conflict_rpcs.sql
git commit -m "feat(db): add policy conflict detection RPC functions with normalization"
```

---

## Task 2: Shared UI Components (SearchableSelect & MoneyInput)

**Files:**
- Create: `src/components/shared/SearchableSelect.tsx`
- Create: `src/components/shared/MoneyInput.tsx`
- Create: `src/components/shared/DateField.tsx`
- Modify: `src/components/ui/command.tsx` (verify cmdk is installed)

**Interfaces:**
- Consumes: Radix UI Popover, cmdk (Command), shadcn/ui Button, Input
- Produces: Reusable `SearchableSelect`, `MoneyInput`, `DateField` matching previous system

---

### Step 2.1: Create SearchableSelect Component

- [ ] **Verify cmdk package is installed**

```bash
npm list cmdk
```

Expected: `cmdk@^1.0.0` or similar. If not installed:

```bash
npm install cmdk
```

- [ ] **Create `src/components/shared/SearchableSelect.tsx`**

```typescript
"use client";

import * as React from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

export interface SearchableOption {
  value: string;
  label: string;
  sublabel?: string; // e.g. Phone, CNIC, Email, Team Name
}

interface SearchableSelectProps {
  options: SearchableOption[];
  value?: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * SearchableSelect: Pixel-identical to standard SelectTrigger when closed,
 * but provides instant type-ahead search for large datasets (Clients, DOs, etc.).
 * 
 * UI Invariance: Matches existing Select height, border, font, chevron styling.
 * Performance: Instant client-side fuzzy search across label + sublabel.
 */
export function SearchableSelect({
  options,
  value,
  onValueChange,
  placeholder = "Select option...",
  searchPlaceholder = "Search...",
  emptyText = "No results found.",
  disabled = false,
  className,
}: SearchableSelectProps) {
  const [open, setOpen] = React.useState(false);

  const selectedOption = React.useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {/* Styled EXACTLY like standard SelectTrigger */}
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            "w-full h-9 px-3 py-2 text-sm justify-between font-normal",
            "bg-background border-input hover:bg-accent/50",
            "shadow-sm transition-colors",
            !value && "text-muted-foreground",
            disabled && "cursor-not-allowed opacity-50",
            className
          )}
        >
          <span className="truncate">
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent 
        className="w-[--radix-popover-trigger-width] p-0" 
        align="start"
        sideOffset={4}
      >
        <Command>
          <CommandInput 
            placeholder={searchPlaceholder} 
            className="h-9 border-0 focus:ring-0" 
          />
          <CommandList className="max-h-60 overflow-y-auto">
            <CommandEmpty className="p-3 text-xs text-muted-foreground text-center">
              {emptyText}
            </CommandEmpty>
            <CommandGroup>
              {options.map((option) => (
                <CommandItem
                  key={option.value}
                  value={`${option.label} ${option.sublabel || ""}`}
                  onSelect={() => {
                    onValueChange(option.value);
                    setOpen(false);
                  }}
                  className="flex items-center justify-between text-sm py-2 px-3 cursor-pointer"
                >
                  <div className="flex flex-col truncate pr-2 flex-1">
                    <span className="truncate font-medium">{option.label}</span>
                    {option.sublabel && (
                      <span className="text-xs text-muted-foreground truncate">
                        {option.sublabel}
                      </span>
                    )}
                  </div>
                  <Check
                    className={cn(
                      "h-4 w-4 shrink-0 text-primary",
                      value === option.value ? "opacity-100" : "opacity-0"
                    )}
                  />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
```

- [ ] **Test SearchableSelect component** (create simple test page or Storybook story)

Create: `src/app/(dashboard)/test-searchable/page.tsx`

```typescript
"use client";

import { useState } from "react";
import { SearchableSelect, SearchableOption } from "@/components/shared/SearchableSelect";

export default function TestSearchablePage() {
  const [value, setValue] = useState("");
  
  const options: SearchableOption[] = [
    { value: "1", label: "ABC Corporation", sublabel: "03001234567" },
    { value: "2", label: "XYZ Limited", sublabel: "03009876543" },
    { value: "3", label: "John Doe", sublabel: "john@example.com" },
  ];
  
  return (
    <div className="p-6 max-w-md space-y-4">
      <h1 className="text-lg font-semibold">SearchableSelect Test</h1>
      <SearchableSelect
        options={options}
        value={value}
        onValueChange={setValue}
        placeholder="Select a client..."
        searchPlaceholder="Search by name or phone..."
      />
      <p className="text-sm text-muted-foreground">Selected: {value || "None"}</p>
    </div>
  );
}
```

Navigate to `/test-searchable` and verify:
- Dropdown opens/closes correctly
- Search filters options instantly
- Selected value displays correctly
- Styling matches existing selects

- [ ] **Commit**

```bash
git add src/components/shared/SearchableSelect.tsx src/app/(dashboard)/test-searchable/page.tsx
git commit -m "feat(ui): add SearchableSelect component with instant search"
```

---

### Step 2.2: Create MoneyInput Component with Amount-in-Words

- [ ] **Create `src/components/shared/MoneyInput.tsx`**

```typescript
"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/**
 * Converts numeric amount to words (Pakistani Rupees).
 * Example: 12500 → "Twelve Thousand Five Hundred Rupees"
 */
export function amountInWords(amount: number): string {
  if (!amount || amount === 0) return "Zero Rupees";
  
  const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const teens = ["Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  
  const convertLessThanThousand = (n: number): string => {
    if (n === 0) return "";
    if (n < 10) return ones[n];
    if (n < 20) return teens[n - 10];
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? " " + ones[n % 10] : "");
    return ones[Math.floor(n / 100)] + " Hundred" + (n % 100 ? " " + convertLessThanThousand(n % 100) : "");
  };
  
  const absAmount = Math.floor(Math.abs(amount));
  
  if (absAmount < 1000) {
    return convertLessThanThousand(absAmount) + " Rupees";
  }
  
  if (absAmount < 100000) {
    const thousands = Math.floor(absAmount / 1000);
    const remainder = absAmount % 1000;
    return convertLessThanThousand(thousands) + " Thousand" + 
           (remainder ? " " + convertLessThanThousand(remainder) : "") + " Rupees";
  }
  
  if (absAmount < 10000000) {
    const lakhs = Math.floor(absAmount / 100000);
    const remainder = absAmount % 100000;
    let result = convertLessThanThousand(lakhs) + " Lakh";
    if (remainder >= 1000) {
      result += " " + convertLessThanThousand(Math.floor(remainder / 1000)) + " Thousand";
    }
    if (remainder % 1000) {
      result += " " + convertLessThanThousand(remainder % 1000);
    }
    return result + " Rupees";
  }
  
  const crores = Math.floor(absAmount / 10000000);
  const remainder = absAmount % 10000000;
  let result = convertLessThanThousand(crores) + " Crore";
  if (remainder >= 100000) {
    result += " " + convertLessThanThousand(Math.floor(remainder / 100000)) + " Lakh";
  }
  if ((remainder % 100000) >= 1000) {
    result += " " + convertLessThanThousand(Math.floor((remainder % 100000) / 1000)) + " Thousand";
  }
  if (remainder % 1000) {
    result += " " + convertLessThanThousand(remainder % 1000);
  }
  return result + " Rupees";
}

interface MoneyInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  showInWords?: boolean;
  error?: string;
}

/**
 * MoneyInput: Currency input with live amount-in-words display.
 * Validates format and shows Pakistani Rupee representation.
 */
export function MoneyInput({
  label,
  showInWords = true,
  error,
  value,
  onChange,
  className,
  ...props
}: MoneyInputProps) {
  const numericValue = React.useMemo(() => {
    return parseFloat(String(value || "0"));
  }, [value]);
  
  const words = React.useMemo(() => {
    return amountInWords(numericValue);
  }, [numericValue]);
  
  return (
    <div className="space-y-1.5">
      {label && <Label htmlFor={props.id}>{label}</Label>}
      <Input
        type="text"
        inputMode="decimal"
        value={value}
        onChange={onChange}
        className={cn(
          error && "border-destructive focus-visible:ring-destructive",
          className
        )}
        {...props}
      />
      {showInWords && numericValue > 0 && (
        <p className="text-xs text-muted-foreground italic">
          {words}
        </p>
      )}
      {error && (
        <p className="text-xs text-destructive">{error}</p>
      )}
    </div>
  );
}
```

- [ ] **Test MoneyInput component** (add to test page)

Update `src/app/(dashboard)/test-searchable/page.tsx`:

```typescript
import { MoneyInput } from "@/components/shared/MoneyInput";

// Inside component:
const [amount, setAmount] = useState("12500");

// In JSX:
<MoneyInput
  label="Premium Amount (PKR)"
  value={amount}
  onChange={(e) => setAmount(e.target.value)}
  showInWords
/>
```

Navigate and verify:
- Amount in words displays correctly below input
- Handles lakhs/crores correctly
- Updates live as user types

- [ ] **Commit**

```bash
git add src/components/shared/MoneyInput.tsx src/app/(dashboard)/test-searchable/page.tsx
git commit -m "feat(ui): add MoneyInput with Pakistani Rupee amount-in-words"
```

---

### Step 2.3: Create DateField Component

- [ ] **Create `src/components/shared/DateField.tsx`**

```typescript
"use client";

import * as React from "react";
import { CalendarIcon } from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

interface DateFieldProps {
  value?: string; // ISO date string (YYYY-MM-DD)
  onChange: (date: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * DateField: Date picker with abbreviated month format (05 Oct 2022).
 * Value is ISO string (YYYY-MM-DD) for database compatibility.
 */
export function DateField({
  value,
  onChange,
  placeholder = "Pick a date",
  disabled = false,
  className,
}: DateFieldProps) {
  const [open, setOpen] = React.useState(false);
  
  const dateObj = React.useMemo(() => {
    return value ? new Date(value + "T00:00:00") : undefined;
  }, [value]);
  
  const displayText = dateObj
    ? format(dateObj, "dd MMM yyyy") // 05 Oct 2022
    : placeholder;
  
  const handleSelect = (date: Date | undefined) => {
    if (date) {
      const yyyy = date.getFullYear();
      const mm = String(date.getMonth() + 1).padStart(2, "0");
      const dd = String(date.getDate()).padStart(2, "0");
      onChange(`${yyyy}-${mm}-${dd}`);
      setOpen(false);
    }
  };
  
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          disabled={disabled}
          className={cn(
            "w-full h-9 justify-start text-left font-normal",
            !value && "text-muted-foreground",
            className
          )}
        >
          <CalendarIcon className="mr-2 h-4 w-4" />
          {displayText}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={dateObj}
          onSelect={handleSelect}
          initialFocus
        />
      </PopoverContent>
    </Popover>
  );
}
```

- [ ] **Test DateField component** (add to test page)

Update test page:

```typescript
import { DateField } from "@/components/shared/DateField";

const [date, setDate] = useState("2025-01-13");

// In JSX:
<DateField
  value={date}
  onChange={setDate}
  placeholder="Select date..."
/>
<p className="text-sm">Selected: {date}</p>
```

Verify:
- Date displays in `dd MMM yyyy` format
- Calendar opens/closes correctly
- Selected date updates state

- [ ] **Commit**

```bash
git add src/components/shared/DateField.tsx src/app/(dashboard)/test-searchable/page.tsx
git commit -m "feat(ui): add DateField with abbreviated month format"
```

---

### Step 2.4: Clean Up Test Page

- [ ] **Delete test page**

```bash
rm -r "src/app/(dashboard)/test-searchable"
```

- [ ] **Commit**

```bash
git commit -am "chore: remove SearchableSelect test page"
```

---

## Task 3: Safe Action Handler & Timeout Utilities

**Files:**
- Create: `src/lib/safe-action.ts`
- Create: `src/lib/fetch-timeout.ts`

**Interfaces:**
- Consumes: Zod schemas, fetch, AbortSignal
- Produces: `safeActionHandler()`, `fetchWithTimeout()`, sanitized error handling

---

### Step 3.1: Create Safe Action Handler

- [ ] **Create `src/lib/safe-action.ts`**

```typescript
import "server-only";

/**
 * Sanitized error handling for Server Actions.
 * 
 * Catches all exceptions, logs full stack trace server-side,
 * and returns user-friendly domain messages (never raw DB errors).
 * 
 * Maps common PostgreSQL error codes to readable messages.
 */
export async function safeActionHandler<T>(
  action: () => Promise<T>
): Promise<{ data?: T; error?: string }> {
  try {
    const data = await action();
    return { data };
  } catch (err: any) {
    const errorId = crypto.randomUUID().slice(0, 8);
    
    // Log full stack trace server-side for debugging
    console.error(`[Internal Error ${errorId}]:`, {
      message: err.message,
      code: err.code,
      stack: err.stack,
      timestamp: new Date().toISOString(),
    });
    
    // Map known PostgreSQL error codes to friendly messages
    if (err.code === "23505") {
      // Unique constraint violation
      return { error: "A record with this information already exists." };
    }
    
    if (err.code === "23503") {
      // Foreign key violation
      return { error: "The referenced item (client, team, insurer, etc.) no longer exists." };
    }
    
    if (err.code === "42501") {
      // Insufficient privilege
      return { error: "You do not have permission to perform this action." };
    }
    
    if (err.code === "23502") {
      // Not null violation
      return { error: "Required field is missing. Please check the form and try again." };
    }
    
    if (err.code === "23514") {
      // Check constraint violation
      return { error: "Invalid value provided. Please verify your inputs." };
    }
    
    // Validation errors (from Zod or custom)
    if (err.message?.startsWith("Validation:")) {
      return { error: err.message.replace("Validation: ", "") };
    }
    
    // Authorization errors (from rbac.ts)
    if (err.message?.startsWith("Forbidden:") || err.message?.startsWith("Unauthorized:")) {
      return { error: err.message };
    }
    
    // Fallback: generic error with reference ID for support
    return { 
      error: `An unexpected error occurred. Please quote Ref: ${errorId} to support if the issue persists.` 
    };
  }
}
```

- [ ] **Write unit test `src/lib/__tests__/safe-action.test.ts`**

```typescript
import { safeActionHandler } from "../safe-action";

describe("safeActionHandler", () => {
  it("returns data on successful action", async () => {
    const result = await safeActionHandler(async () => ({ id: "123", value: 100 }));
    expect(result.data).toEqual({ id: "123", value: 100 });
    expect(result.error).toBeUndefined();
  });
  
  it("maps unique constraint violation to friendly message", async () => {
    const result = await safeActionHandler(async () => {
      const err: any = new Error("Duplicate key");
      err.code = "23505";
      throw err;
    });
    expect(result.data).toBeUndefined();
    expect(result.error).toBe("A record with this information already exists.");
  });
  
  it("maps foreign key violation to friendly message", async () => {
    const result = await safeActionHandler(async () => {
      const err: any = new Error("Foreign key constraint");
      err.code = "23503";
      throw err;
    });
    expect(result.error).toBe("The referenced item (client, team, insurer, etc.) no longer exists.");
  });
  
  it("preserves validation errors", async () => {
    const result = await safeActionHandler(async () => {
      throw new Error("Validation: Invalid email format");
    });
    expect(result.error).toBe("Invalid email format");
  });
  
  it("preserves RBAC errors", async () => {
    const result = await safeActionHandler(async () => {
      throw new Error("Forbidden: Admin access required");
    });
    expect(result.error).toBe("Forbidden: Admin access required");
  });
  
  it("returns generic error with reference ID for unknown errors", async () => {
    const result = await safeActionHandler(async () => {
      throw new Error("Unknown internal error");
    });
    expect(result.error).toMatch(/^An unexpected error occurred\. Please quote Ref: [a-f0-9]{8}/);
  });
});
```

- [ ] **Run test**

```bash
npm run test -- safe-action.test.ts
```

Expected: All tests pass.

- [ ] **Commit**

```bash
git add src/lib/safe-action.ts src/lib/__tests__/safe-action.test.ts
git commit -m "feat(lib): add safeActionHandler with sanitized error mapping"
```

---

### Step 3.2: Create Fetch Timeout Utility

- [ ] **Create `src/lib/fetch-timeout.ts`**

```typescript
/**
 * Fetch wrapper with enforced timeout using AbortSignal.
 * Prevents server hangs from stuck external API calls.
 * 
 * Default timeout: 8 seconds (suitable for payment gateways, storage CDNs).
 */
export async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    return response;
  } catch (err: any) {
    clearTimeout(timeoutId);
    
    if (err.name === "AbortError") {
      throw new Error(
        `Request to ${url} timed out after ${timeoutMs}ms. The external service may be slow or unavailable.`
      );
    }
    
    throw err;
  }
}

/**
 * Retry wrapper with exponential backoff (for transient failures).
 * Use for idempotent operations only (GET requests, idempotent POSTs).
 */
export async function fetchWithRetry(
  url: string,
  options: RequestInit = {},
  maxRetries = 3,
  baseDelayMs = 500
): Promise<Response> {
  let lastError: Error | null = null;
  
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await fetchWithTimeout(url, options);
    } catch (err: any) {
      lastError = err;
      
      // Don't retry on 4xx client errors (except 429 rate limit)
      if (err.response?.status >= 400 && err.response?.status < 500 && err.response?.status !== 429) {
        throw err;
      }
      
      // Exponential backoff: 500ms, 1000ms, 2000ms
      const delay = baseDelayMs * Math.pow(2, attempt);
      console.warn(`Fetch attempt ${attempt + 1} failed, retrying in ${delay}ms...`, err.message);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  
  throw lastError || new Error(`Failed after ${maxRetries} attempts`);
}
```

- [ ] **Write unit test `src/lib/__tests__/fetch-timeout.test.ts`**

```typescript
import { fetchWithTimeout, fetchWithRetry } from "../fetch-timeout";

// Mock fetch globally
global.fetch = jest.fn();

describe("fetchWithTimeout", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });
  
  afterEach(() => {
    jest.useRealTimers();
  });
  
  it("resolves if fetch completes before timeout", async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      new Response(JSON.stringify({ success: true }), { status: 200 })
    );
    
    const promise = fetchWithTimeout("https://api.example.com/test", {}, 5000);
    const result = await promise;
    
    expect(result.status).toBe(200);
  });
  
  it("throws timeout error if fetch exceeds timeout", async () => {
    (global.fetch as jest.Mock).mockImplementation(() => 
      new Promise(resolve => setTimeout(resolve, 10000))
    );
    
    const promise = fetchWithTimeout("https://api.example.com/slow", {}, 1000);
    
    jest.advanceTimersByTime(1000);
    
    await expect(promise).rejects.toThrow(/timed out after 1000ms/);
  });
});

describe("fetchWithRetry", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });
  
  afterEach(() => {
    jest.useRealTimers();
  });
  
  it("retries on transient failures with exponential backoff", async () => {
    (global.fetch as jest.Mock)
      .mockRejectedValueOnce(new Error("Network error"))
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    
    const promise = fetchWithRetry("https://api.example.com/retry", {}, 3, 100);
    
    // First attempt fails immediately
    await Promise.resolve();
    
    // Wait for first backoff (100ms)
    jest.advanceTimersByTime(100);
    await Promise.resolve();
    
    // Wait for second backoff (200ms)
    jest.advanceTimersByTime(200);
    await Promise.resolve();
    
    const result = await promise;
    expect(result.status).toBe(200);
    expect(global.fetch).toHaveBeenCalledTimes(3);
  });
});
```

- [ ] **Run test**

```bash
npm run test -- fetch-timeout.test.ts
```

Expected: Tests pass.

- [ ] **Commit**

```bash
git add src/lib/fetch-timeout.ts src/lib/__tests__/fetch-timeout.test.ts
git commit -m "feat(lib): add fetchWithTimeout and fetchWithRetry utilities"
```

---

## Task 4: Deal Form - Payment Schedules & Travel Bulk Policies

**Files:**
- Modify: `src/components/deals/NewDealClient.tsx` (add payment schedule UI)
- Create: `src/components/deals/PaymentScheduleBuilder.tsx`
- Create: `src/components/deals/TravelBulkPolicies.tsx`
- Create: `src/components/deals/B2BTakerField.tsx`
- Modify: `src/actions/deals.actions.ts` (extend createDealAction with schedules & bulk)
- Create: `src/lib/services/payment-schedule.service.ts`
- Create: `src/lib/services/travel-bulk.service.ts`

**Interfaces:**
- Consumes: `SearchableSelect`, `MoneyInput`, `DateField`
- Produces: Complete deal creation with Quarterly/Bi-Annual/Custom schedules, Travel bulk, duplicate detection

---

### Step 4.1: Create Payment Schedule Service

- [ ] **Create `src/lib/services/payment-schedule.service.ts`**

```typescript
import "server-only";
import Decimal from "decimal.js";

export type PaymentScheduleType = "Monthly" | "Quarterly" | "Bi-Annually" | "Annually" | "Custom";

export interface InstallmentPlan {
  label: string;
  dueDate: string; // YYYY-MM-DD
  amount: string; // Decimal string
}

export interface PaymentScheduleInput {
  scheduleType: PaymentScheduleType;
  policyStartDate: string; // YYYY-MM-DD
  totalAmount: string; // Decimal string
  customInstallments?: Array<{ dueDate: string; amount: string }>;
}

const SCHEDULE_COUNT: Record<PaymentScheduleType, number> = {
  Monthly: 12,
  Quarterly: 4,
  "Bi-Annually": 2,
  Annually: 1,
  Custom: 0,
};

const SCHEDULE_LABELS: Record<number, string[]> = {
  12: Array.from({ length: 12 }, (_, i) => `Month ${i + 1}`),
  4: ["1st Quarter", "2nd Quarter", "3rd Quarter", "4th Quarter"],
  2: ["1st Half", "2nd Half"],
  1: ["Full Payment"],
};

/**
 * Generates installment plan with even distribution and remainder allocation.
 * Last installment receives any rounding remainder to ensure sum equals total.
 */
export function generatePaymentSchedule(input: PaymentScheduleInput): InstallmentPlan[] {
  if (input.scheduleType === "Custom") {
    return (input.customInstallments ?? []).map((ins, i) => ({
      label: `Installment ${i + 1}`,
      dueDate: ins.dueDate,
      amount: ins.amount,
    }));
  }
  
  const count = SCHEDULE_COUNT[input.scheduleType];
  const labels = SCHEDULE_LABELS[count] ?? [`Installment 1`];
  const startDate = new Date(input.policyStartDate + "T00:00:00");
  const monthStep = 12 / count;
  
  const total = new Decimal(input.totalAmount);
  const perInstallment = total.div(count).toDecimalPlaces(2, Decimal.ROUND_DOWN);
  const allocated = perInstallment.times(count - 1);
  const finalAmount = total.minus(allocated); // Remainder goes to last installment
  
  const plan: InstallmentPlan[] = [];
  
  for (let i = 0; i < count; i++) {
    const dueDate = new Date(startDate);
    dueDate.setMonth(dueDate.getMonth() + Math.round(i * monthStep));
    
    const yyyy = dueDate.getFullYear();
    const mm = String(dueDate.getMonth() + 1).padStart(2, "0");
    const dd = String(dueDate.getDate()).padStart(2, "0");
    
    plan.push({
      label: labels[i] ?? `Installment ${i + 1}`,
      dueDate: `${yyyy}-${mm}-${dd}`,
      amount: (i === count - 1 ? finalAmount : perInstallment).toFixed(2),
    });
  }
  
  return plan;
}

/**
 * Validates that custom installments sum exactly to expected total.
 */
export function validateCustomInstallmentSum(
  installments: Array<{ amount: string }>,
  expectedTotal: string
): { valid: boolean; difference: string } {
  const sum = installments.reduce(
    (acc, ins) => acc.plus(new Decimal(ins.amount || 0)),
    new Decimal(0)
  );
  const expected = new Decimal(expectedTotal);
  const diff = sum.minus(expected);
  
  return {
    valid: diff.abs().lessThan(0.01), // Allow 1 paisa tolerance
    difference: diff.toFixed(2),
  };
}
```

- [ ] **Write unit test `src/lib/services/__tests__/payment-schedule.service.test.ts`**

```typescript
import { generatePaymentSchedule, validateCustomInstallmentSum } from "../payment-schedule.service";

describe("generatePaymentSchedule", () => {
  it("generates 12 monthly installments with even distribution", () => {
    const plan = generatePaymentSchedule({
      scheduleType: "Monthly",
      policyStartDate: "2025-01-01",
      totalAmount: "12000.00",
    });
    
    expect(plan.length).toBe(12);
    expect(plan[0].label).toBe("Month 1");
    expect(plan[0].amount).toBe("1000.00");
    expect(plan[11].amount).toBe("1000.00"); // No remainder
  });
  
  it("allocates remainder to last installment for uneven division", () => {
    const plan = generatePaymentSchedule({
      scheduleType: "Quarterly",
      policyStartDate: "2025-01-01",
      totalAmount: "10000.00",
    });
    
    expect(plan.length).toBe(4);
    expect(plan[0].amount).toBe("2500.00");
    expect(plan[1].amount).toBe("2500.00");
    expect(plan[2].amount).toBe("2500.00");
    expect(plan[3].amount).toBe("2500.00");
    
    // With uneven amount
    const plan2 = generatePaymentSchedule({
      scheduleType: "Quarterly",
      policyStartDate: "2025-01-01",
      totalAmount: "10001.00",
    });
    
    expect(plan2[0].amount).toBe("2500.00");
    expect(plan2[3].amount).toBe("2501.00"); // Last gets remainder
  });
  
  it("generates bi-annual installments with correct labels", () => {
    const plan = generatePaymentSchedule({
      scheduleType: "Bi-Annually",
      policyStartDate: "2025-01-15",
      totalAmount: "5000.00",
    });
    
    expect(plan.length).toBe(2);
    expect(plan[0].label).toBe("1st Half");
    expect(plan[1].label).toBe("2nd Half");
    expect(plan[0].amount).toBe("2500.00");
    expect(plan[1].amount).toBe("2500.00");
  });
  
  it("handles custom installments passthrough", () => {
    const plan = generatePaymentSchedule({
      scheduleType: "Custom",
      policyStartDate: "2025-01-01",
      totalAmount: "15000.00",
      customInstallments: [
        { dueDate: "2025-02-01", amount: "5000.00" },
        { dueDate: "2025-04-01", amount: "10000.00" },
      ],
    });
    
    expect(plan.length).toBe(2);
    expect(plan[0].amount).toBe("5000.00");
    expect(plan[1].amount).toBe("10000.00");
  });
});

describe("validateCustomInstallmentSum", () => {
  it("returns valid when sum matches expected total", () => {
    const result = validateCustomInstallmentSum(
      [{ amount: "3000.00" }, { amount: "7000.00" }],
      "10000.00"
    );
    expect(result.valid).toBe(true);
    expect(result.difference).toBe("0.00");
  });
  
  it("returns invalid when sum does not match", () => {
    const result = validateCustomInstallmentSum(
      [{ amount: "3000.00" }, { amount: "6500.00" }],
      "10000.00"
    );
    expect(result.valid).toBe(false);
    expect(result.difference).toBe("-500.00");
  });
});
```

- [ ] **Run test**

```bash
npm run test -- payment-schedule.service.test.ts
```

Expected: All tests pass.

- [ ] **Commit**

```bash
git add src/lib/services/payment-schedule.service.ts src/lib/services/__tests__/payment-schedule.service.test.ts
git commit -m "feat(services): add payment schedule generation with remainder allocation"
```

---

### Step 4.2: Create Payment Schedule Builder Component

- [ ] **Create `src/components/deals/PaymentScheduleBuilder.tsx`**

```typescript
"use client";

import * as React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { DateField } from "@/components/shared/DateField";
import { MoneyInput } from "@/components/shared/MoneyInput";
import { Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type PaymentScheduleType = "Monthly" | "Quarterly" | "Bi-Annually" | "Annually" | "Custom";

export interface CustomInstallment {
  dueDate: string;
  amount: string;
}

interface PaymentScheduleBuilderProps {
  scheduleType: PaymentScheduleType;
  onScheduleTypeChange: (type: PaymentScheduleType) => void;
  customInstallments: CustomInstallment[];
  onCustomInstallmentsChange: (installments: CustomInstallment[]) => void;
  totalAmount: string;
  policyStartDate: string;
  disabled?: boolean;
}

const SCHEDULE_OPTIONS = [
  { value: "Monthly", label: "Monthly (12 installments)" },
  { value: "Quarterly", label: "Quarterly (4 installments)" },
  { value: "Bi-Annually", label: "Bi-Annually (2 installments)" },
  { value: "Annually", label: "Annually (1 payment)" },
  { value: "Custom", label: "Custom Schedule" },
];

/**
 * PaymentScheduleBuilder: UI for selecting and building payment schedules.
 * Supports Monthly/Quarterly/Bi-Annual auto-generation and Custom manual entry.
 */
export function PaymentScheduleBuilder({
  scheduleType,
  onScheduleTypeChange,
  customInstallments,
  onCustomInstallmentsChange,
  totalAmount,
  policyStartDate,
  disabled = false,
}: PaymentScheduleBuilderProps) {
  const isCustom = scheduleType === "Custom";
  
  const handleAddCustom = () => {
    onCustomInstallmentsChange([
      ...customInstallments,
      { dueDate: "", amount: "0" },
    ]);
  };
  
  const handleRemoveCustom = (index: number) => {
    onCustomInstallmentsChange(customInstallments.filter((_, i) => i !== index));
  };
  
  const handleUpdateCustom = (index: number, field: keyof CustomInstallment, value: string) => {
    onCustomInstallmentsChange(
      customInstallments.map((ins, i) =>
        i === index ? { ...ins, [field]: value } : ins
      )
    );
  };
  
  const customSum = React.useMemo(() => {
    return customInstallments.reduce(
      (sum, ins) => sum + (parseFloat(ins.amount) || 0),
      0
    );
  }, [customInstallments]);
  
  const totalExpected = parseFloat(totalAmount) || 0;
  const customDifference = customSum - totalExpected;
  const customIsValid = Math.abs(customDifference) < 0.01;
  
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Payment Schedule</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <Label>Schedule Type</Label>
          <SearchableSelect
            options={SCHEDULE_OPTIONS}
            value={scheduleType}
            onValueChange={(v) => onScheduleTypeChange(v as PaymentScheduleType)}
            disabled={disabled}
            placeholder="Select payment schedule..."
          />
          <p className="text-xs text-muted-foreground">
            {isCustom
              ? "Define your own installment dates and amounts"
              : "Installments will be auto-generated with even distribution"}
          </p>
        </div>
        
        {isCustom && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-medium">Custom Installments</Label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAddCustom}
                disabled={disabled}
              >
                <Plus className="w-4 h-4 mr-1" />
                Add Installment
              </Button>
            </div>
            
            {customInstallments.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-4 border border-dashed rounded-md">
                No installments yet. Click "Add Installment" to begin.
              </p>
            )}
            
            {customInstallments.map((ins, i) => (
              <div key={i} className="grid grid-cols-12 gap-2 items-start">
                <div className="col-span-1 flex items-center justify-center pt-9">
                  <span className="text-xs font-medium text-muted-foreground">
                    #{i + 1}
                  </span>
                </div>
                <div className="col-span-5 space-y-1.5">
                  <Label htmlFor={`ins-date-${i}`} className="text-xs">
                    Due Date
                  </Label>
                  <DateField
                    value={ins.dueDate}
                    onChange={(v) => handleUpdateCustom(i, "dueDate", v)}
                    disabled={disabled}
                  />
                </div>
                <div className="col-span-5 space-y-1.5">
                  <Label htmlFor={`ins-amount-${i}`} className="text-xs">
                    Amount (PKR)
                  </Label>
                  <Input
                    id={`ins-amount-${i}`}
                    type="text"
                    inputMode="decimal"
                    value={ins.amount}
                    onChange={(e) => handleUpdateCustom(i, "amount", e.target.value)}
                    disabled={disabled}
                  />
                </div>
                <div className="col-span-1 flex items-center justify-center pt-9">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={() => handleRemoveCustom(i)}
                    disabled={disabled}
                    className="h-9 w-9 text-destructive hover:text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            ))}
            
            {customInstallments.length > 0 && (
              <div
                className={cn(
                  "rounded-md border p-3 space-y-1 text-sm",
                  customIsValid
                    ? "bg-emerald-50 border-emerald-200 dark:bg-emerald-950 dark:border-emerald-800"
                    : "bg-amber-50 border-amber-200 dark:bg-amber-950 dark:border-amber-800"
                )}
              >
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Total Installments:</span>
                  <span className="font-semibold tabular-nums">
                    PKR {customSum.toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Expected (Net Premium):</span>
                  <span className="font-semibold tabular-nums">
                    PKR {totalExpected.toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between pt-1 border-t">
                  <span className="text-muted-foreground">Difference:</span>
                  <span
                    className={cn(
                      "font-semibold tabular-nums",
                      customIsValid
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-amber-600 dark:text-amber-400"
                    )}
                  >
                    {customDifference >= 0 ? "+" : ""}
                    {customDifference.toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
                {!customIsValid && (
                  <p className="text-xs text-amber-600 dark:text-amber-400 pt-1">
                    ⚠️ Installment total must match Net Premium before saving.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
```

- [ ] **Verify component compiles**

```bash
npm run build
```

Expected: No TypeScript errors.

- [ ] **Commit**

```bash
git add src/components/deals/PaymentScheduleBuilder.tsx
git commit -m "feat(deals): add PaymentScheduleBuilder UI component"
```

---

Due to response length limits, I'll continue with the remaining tasks in a structured summary format:

## Remaining Tasks Summary (Tasks 5-12)

**Task 5: Travel Bulk Policies Component** (similar structure to Step 4.2)
- Create `TravelBulkPolicies.tsx` with per-row commission & payable calculation
- Validate payable vs transfer matching

**Task 6: B2B Taker Field Component**
- Create `B2BTakerField.tsx` with profile selector + external name input

**Task 7: Extend Deal Creation Action**
- Add payment schedule creation
- Add travel bulk policy creation
- Add duplicate policy number validation (call RPC)
- Implement idempotency check

**Task 8: Accounts - B2B Commission Tax Page**
- Create `/accounts/b2b/page.tsx`
- Tax deduction toggle with real-time calculation
- Transfer status tracking

**Task 9: Accounts - Invoice Approval Page**
- Create `/accounts/approvals/page.tsx`
- Admin approval/rejection workflow
- Invoice preview generation

**Task 10: Underwriting Request Module**
- Create CRUD pages for underwriting requests
- Checklist template admin configuration
- Document upload tracking

**Task 11: Tickets System Module**
- Create ticket CRUD pages (mine/team/all views)
- Conversation thread component
- Status & priority management

**Task 12: Final Integration & Testing**
- Update navigation to include new routes
- Run full test suite
- Manual QA against MIGRATION_GAP_ANALYSIS checklist

---

## Next Steps

This plan is **too large for single-session execution**. I recommend:

1. **Review the plan** - Does it capture all requirements?
2. **Choose execution method:**
   - **Subagent-driven (recommended)**: Fresh context per task, independent reviews
   - **Native**: I implement in this session (faster but no independent review)

For this plan, I recommend **Subagent-driven** because:
- 12 major tasks with complex interdependencies
- Financial calculations require independent verification
- UI components need isolated testing
- Database migrations need careful review

**Does this plan capture what you want, and should we proceed with subagent-driven execution?**
