# Insurekar BMS — Migration Gap Analysis & Feature Audit

**Executive Summary:** This document audits the previous TanStack Start system (`pk-policy-hub`) against the new Next.js 15 implementation to identify missing functionality, form fields, and features that need to be migrated.

**Audit Date:** January 2025  
**Previous System:** TanStack Start + Supabase Auth + PostgREST  
**Current System:** Next.js 15 + Clerk Auth + Drizzle ORM  
**Migration Document:** `NEXTJS_MIGRATION_AND_CLEANUP_PLAN.md`

---

## 1. Route-Level Feature Comparison

### ✅ **Fully Migrated Routes**

| Previous Route | New Route | Status |
|---|---|---|
| `/_app/dashboard` | `/dashboard` | ✅ Migrated |
| `/_app/clients` | `/clients` | ✅ Migrated |
| `/_app/deals.index` | `/deals` | ✅ Migrated |
| `/_app/deals.new` | `/deals/new` | ✅ Migrated |
| `/_app/deals.$id` | `/deals/[id]` | ✅ Migrated |
| `/_app/pipeline` | `/pipeline` | ✅ Migrated |
| `/_app/renewals` | `/renewals` | ✅ Migrated |
| `/_app/income` | `/income` | ✅ Migrated |
| `/_app/analytics` | `/analytics` | ✅ Migrated |
| `/_app/activity` | `/activity` | ✅ Migrated |
| `/_app/review` | `/review` | ✅ Migrated |
| `/_app/tasks` | `/tasks` | ✅ Migrated |
| `/_app/targets` | `/targets` | ✅ Migrated |
| `/_app/teams` | `/teams` | ✅ Migrated |
| `/_app/users` | `/users` | ✅ Migrated |
| `/_app/master` | `/master` | ✅ Migrated |
| `/_app/settings` | `/settings` | ✅ Migrated |
| `/_app/permissions` | `/permissions` | ✅ Migrated |
| `/_app/assets` | `/assets` | ✅ Migrated |
| `/_app/leads.unassigned` | `/leads/unassigned` | ✅ Migrated |

---

### 🔴 **MISSING: Accounts Sub-Routes (Critical Business Logic)**

The previous system had **12 specialized accounting sub-routes** under `/_app/accounts/` that handled premium receivables, invoice approvals, B2B commission management, installment tracking, and tax reconciliation. These are **critical financial workflows** and must be preserved.

| Previous Route | Expected New Route | Status | Business Impact |
|---|---|---|---|
| `/_app/accounts.index` | `/accounts` | ✅ Migrated | Main accounts dashboard |
| `/_app/accounts.receivables` | `/accounts/receivables` | 🟡 **Needs Audit** | Tracks outstanding client payments |
| `/_app/accounts.installments` | `/accounts/installments` | 🟡 **Needs Audit** | Tracks multi-period premium collection |
| `/_app/accounts.invoices` | `/accounts/invoices` | 🟡 **Needs Audit** | Invoice generation & tracking |
| `/_app/accounts.approvals` | `/accounts/approvals` | 🔴 **MISSING** | Admin approval workflow for invoices |
| `/_app/accounts.payments` | `/accounts/payments` | 🟡 **Needs Audit** | Payment reconciliation |
| `/_app/accounts.payables` | `/accounts/payables` | 🟡 **Needs Audit** | B2B commission & travel agent payables |
| `/_app/accounts.b2b` | `/accounts/b2b` | 🔴 **MISSING** | B2B commission tax deduction & transfer tracking |
| `/_app/accounts.sales` | `/accounts/sales` | 🟡 **Needs Audit** | Sales register & premium breakdown |
| `/_app/accounts.tax` | `/accounts/tax` | 🟡 **Needs Audit** | Tax payable reconciliation (WHT, Marketing Tax) |
| `/_app/accounts.reports` | `/accounts/reports` | 🟡 **Needs Audit** | Financial reports export |

**Critical Missing Features:**
1. **B2B Commission Tax Deduction Workflow** (`/_app/accounts.b2b`)
   - Accountant-controlled tax deduction toggle
   - Configurable tax rate per B2B commission
   - Net commission calculation (Gross - Tax)
   - Transfer status tracking (pending/transferred)
   - Transfer date recording
   - Automatic creation of Tax Payable records
   - Automatic creation of B2B Commission Payable records

2. **Invoice Approval Workflow** (`/_app/accounts.approvals`)
   - Multi-stage approval process (draft → pending_approval → approved → sent)
   - Admin approval/rejection controls
   - Rejection reason capture
   - Invoice preview & print generation
   - Status badge visualization
   - Approval timestamp tracking

---

### 🔴 **MISSING: Operations Sub-Routes (Specialized Workflows)**

| Previous Route | Expected New Route | Status | Business Impact |
|---|---|---|---|
| `/_app/operations.index` | `/operations` | ✅ Migrated | Main operations dashboard |
| `/_app/operations.commissions` | `/operations/commissions` | 🟡 **Needs Audit** | Commission calculation & distribution |
| `/_app/operations.payroll` | `/operations/payroll` | 🟡 **Needs Audit** | Staff payroll processing |
| `/_app/operations.expenses` | `/operations/expenses` | 🟡 **Needs Audit** | Operational expenses tracking |
| `/_app/operations.reimbursements` | `/operations/reimbursements` | 🟡 **Needs Audit** | Staff reimbursement claims |
| `/_app/operations.refunds` | `/operations/refunds` | 🟡 **Needs Audit** | Policy refund & cancellation processing |
| `/_app/operations.dispatch` | `/operations/dispatch` | 🟡 **Needs Audit** | Travel policy delivery tracking |
| `/_app/operations.performance` | `/operations/performance` | 🟡 **Needs Audit** | Team & individual KPI tracking |
| `/_app/operations.reports` | `/operations/reports` | 🟡 **Needs Audit** | Operational reports export |
| `/_app/operations.underwriting.index` | `/operations/underwriting` | 🔴 **MISSING** | Underwriting request pipeline |
| `/_app/operations.underwriting.new` | `/operations/underwriting/new` | 🔴 **MISSING** | New underwriting request form |
| `/_app/operations.underwriting.$id` | `/operations/underwriting/[id]` | 🔴 **MISSING** | Underwriting request detail & workflow |

**Critical Missing Features:**

3. **Underwriting Request Workflow** (Complete Module Missing)
   - New underwriting request creation
   - Insurance class selection (Marine, Fire, Engineering, Health, Motor, Miscellaneous, Guarantee)
   - Insurer selection & premium estimation
   - Document checklist management (configurable per insurance class)
   - Stage progression workflow:
     - `quotation_requested` → `quotation_received` → `information_required` → 
     - `payment_pending` → `completed` → `won` → `policy_issued`
   - Agent assignment
   - Aging calculation & tracking
   - Admin-controlled checklist template configuration
   - Conversion to won deal functionality

---

### 🔴 **MISSING: Tickets/Support System (Complete Module)**

| Previous Route | Expected New Route | Status | Business Impact |
|---|---|---|---|
| `/_app/tickets.index` | `/tickets` | ✅ Migrated (placeholder) | Support ticket dashboard |
| `/_app/tickets.mine` | `/tickets/mine` | 🔴 **MISSING** | Personal tickets for logged-in user |
| `/_app/tickets.team` | `/tickets/team` | 🔴 **MISSING** | Team-scoped tickets (Team Lead view) |
| `/_app/tickets.all` | `/tickets/all` | 🔴 **MISSING** | All tickets (Admin/Management view) |
| `/_app/tickets.$id` | `/tickets/[id]` | 🔴 **MISSING** | Ticket detail & conversation thread |
| `/_app/tickets.reports` | `/tickets/reports` | 🔴 **MISSING** | Support metrics & reports |
| `/_app/tickets.sla` | `/tickets/sla` | 🔴 **MISSING** | SLA compliance tracking |

**Critical Missing Features:**

4. **Internal Ticketing/Support System**
   - Ticket creation & categorization
   - Priority levels (Low, Medium, High, Urgent)
   - Status workflow (Open, In Progress, Waiting, Resolved, Closed)
   - Internal conversation thread
   - Attachment support
   - SLA tracking & breach alerts
   - Team & personal ticket views
   - Ticket reports & analytics

---

## 2. Form Field & UI Component Gap Analysis

### 🔴 **Deal Creation Form (`/deals/new`) — Missing Fields**

Comparing `src/routes/_app.deals.new.tsx` (old) vs `src/app/(dashboard)/deals/new/page.tsx` (new):

#### **Missing Premium & Commission Input Fields:**

**Previous System Had:**
```typescript
// Deal-level financial inputs
- gross_premium (number input)
- net_premium (number input)
- commission_percentage (percentage input)
- marketing_budget_percentage (percentage input)
- loading (number input)
- b2b_commission (number input)
- b2b_commission_type ("fixed" | "percentage")
- b2b_commission_percentage (percentage input)
- b2b_taker_id (profile select)
- b2b_taker_name (text input for external partner)
```

**New System Has:**
```typescript
// Using NewDealClient component but needs field audit
// Check if all financial input fields are present
```

**Action Required:**
✅ Audit `src/components/deals/NewDealClient.tsx` to confirm all financial input fields are preserved.

---

#### **Missing Payment Collection Fields:**

**Previous System Had:**
```typescript
- payment_destination ("company" | "insurance_company")
- payment_schedule ("Monthly" | "Quarterly" | "Bi-Annually" | "Annually" | "Custom")
- payment_mode (text input)
- payment_receive_date (date picker)
- transaction_reference (text input)
- payment_remarks (textarea)
- payment_proof_url (file upload)
```

**New System Status:**
🔴 **Need to verify** if payment collection fields are in `NewDealClient.tsx`

---

#### **Missing Advanced Payment Schedule Features:**

**Previous System Had:**

1. **Quarterly/Bi-Annual Manual Breakdown:**
   - Per-period premium inputs (Gross, Net, Loading, B2B, Marketing, Commission)
   - Per-period B2B commission type & percentage
   - Per-period payment receipts upload
   - Underwritten business amount input
   - Even distribution across periods
   - Manual first payment input

2. **Custom Payment Plan:**
   - User-defined installment count
   - Per-installment due date & amount
   - Per-installment status (Due/Paid)
   - Per-installment collection details (mode, date, reference, remarks)

3. **Auto-calculated Payment Schedules:**
   - Monthly: 12 equal installments
   - Quarterly: 4 equal installments ("1st Quarter", "2nd Quarter", etc.)
   - Bi-Annually: 2 equal installments ("1st Half", "2nd Half")
   - Annually: Single full payment
   - Auto-calculated due dates based on policy start date

**New System Status:**
🔴 **High Priority Gap** — Complex payment scheduling logic needs migration

---

#### **Missing Bulk Policy Features:**

**Previous System Had:**

1. **Non-Travel Bulk Policies:**
   - Per-policy row inputs:
     - `cover_note_number`
     - `policy_number`
     - `gross_premium`
     - `net_premium`
     - `remarks`
   - Duplicate policy number detection (local + database)
   - Row add/remove controls
   - Bulk totals aggregation

2. **Travel Bulk Policies:**
   - Different bulk format with:
     - `serial_number`
     - `travel_agent_name`
     - `policy_issue_date`
     - `policy_number`
     - `premium`
     - `commission_percentage`
     - Calculated: `commission_amount`, `payable_to_own_company`
   - Travel transfer records:
     - `transfer_date`
     - `transfer_mode`
     - `transfer_ref`
     - `amount`
     - `remarks`
   - Payable vs Transfer matching validation
   - Duplicate policy number detection

**New System Status:**
🔴 **Critical Business Logic Gap** — Travel bulk policies are core revenue stream

---

#### **Missing Live Financial Calculations Display:**

**Previous System Had:**
```typescript
// Real-time calculation engine using calculateDealFinancials()
Display of:
- Tagged Premium (Net Premium × Base Percentage / 100)
- Commission Before Tax
- Commission Tax (17% WHT)
- Commission After Tax
- Marketing Budget Before Tax
- Marketing Tax (9%)
- Marketing Budget After Tax
- Loading
- B2B Commission
- Total Income

// Per-installment calculations for Quarterly/Bi-Annual
- Per-period tagged premium
- Per-period commission breakdown
- Per-period marketing breakdown
- Aggregate totals row
```

**New System Status:**
🟡 **Needs Verification** — Check if `NewDealClient.tsx` includes live calculation displays

---

#### **Missing Deal Type & Policy Type Controls:**

**Previous System Had:**
```typescript
- deal_type: "fresh" | "renewal"
- policy_type: "single" | "bulk"
- Conditional UI based on insurance type (Travel vs Others)
- Auto policy_end_date calculation (start + 1 year - 1 day for non-Travel)
```

**New System Status:**
🟡 **Needs Verification**

---

#### **Missing Duplicate Validation:**

**Previous System Had:**
- Real-time cover note number duplication check (against `deals` table and `deal_policies` table)
- Real-time policy number duplication check for bulk rows
- Travel policy number conflict detection via RPC `travel_policy_conflict`
- Policy number conflict detection via RPC `deal_policy_conflict`
- Visual error messages below fields
- Submission blocking on duplicate detection

**New System Status:**
🔴 **Critical Data Integrity Feature** — Must prevent duplicate policy numbers

---

#### **Missing Team Lead Assignment Control:**

**Previous System Had:**
```typescript
// If user role is "team_lead" (and NOT admin/management/do)
- assignedTo state (defaults to current user)
- Dropdown to pick any member of their own team(s)
- Auto-assignment to selected DO on deal creation
```

**New System Status:**
🟡 **RBAC Feature** — Verify Team Lead assignment workflow

---

#### **Missing Submission Idempotency Protection:**

**Previous System Had:**
```typescript
const submissionKey = useRef<string | null>(null);
// Before creating deal:
// 1. Generate unique submission_key
// 2. Check if deal with this submission_key already exists
// 3. If exists, redirect to existing deal (prevent duplicate on retry)
```

**New System Status:**
🔴 **Critical Data Integrity** — Prevents accidental duplicate deals on network retry

---

### 🔴 **Deal Detail Page (`/deals/[id]`) — Missing Features**

Need to compare `src/routes/_app.deals.$id.tsx` with `src/app/(dashboard)/deals/[id]/page.tsx`.

**Expected Features to Audit:**
- Full deal financial summary display
- Deal correction/edit controls (with explicit field catalog)
- Deal stage progression
- Document attachments
- Installment payment tracking
- Deal cancellation & refund workflow
- Duplicate/clone deal functionality
- Deal deletion (soft delete with RBAC)

---

## 3. Schema & Database Gaps

### 🔴 **Missing Tables (Identified from Old Routes):**

Based on route analysis, these tables likely exist in the old Supabase schema but may need verification in the new Drizzle schema:

| Table | Purpose | Migration Status |
|---|---|---|
| `underwriting_requests` | Underwriting pipeline tracking | 🔴 **Missing** |
| `underwriting_requirement_templates` | Checklist templates per insurance class | 🔴 **Missing** |
| `underwriting_documents` | Document tracking for underwriting | 🔴 **Missing** |
| `tickets` | Support ticket system | 🔴 **Missing** |
| `ticket_messages` | Ticket conversation thread | 🔴 **Missing** |
| `invoice_approvals` | Invoice approval audit trail | 🟡 **Verify** |
| `b2b_commission_transfers` | B2B commission transfer tracking | 🟡 **Verify** |
| `travel_transfers` | Travel bulk policy transfer records | 🟡 **Verify** |

---

### 🔴 **Missing Columns (Deal Table):**

Audit `src/db/schema/deals.ts` against old system fields:

**Payment Collection Fields:**
```sql
- payment_destination TEXT CHECK (payment_destination IN ('company', 'insurance_company'))
- payment_schedule TEXT
- payment_mode TEXT
- payment_receive_date DATE
- transaction_reference TEXT
- payment_remarks TEXT
- payment_proof_url TEXT
```

**B2B Commission Fields:**
```sql
- b2b_taker_id UUID REFERENCES profiles(id)
- b2b_taker_name TEXT
- b2b_commission_type TEXT CHECK (b2b_commission_type IN ('fixed', 'percentage'))
- b2b_commission_percentage NUMERIC(5,2)
- b2b_tax_deduct BOOLEAN
- b2b_tax_rate NUMERIC(5,2)
- b2b_tax_amount NUMERIC(15,2)
- b2b_net_amount NUMERIC(15,2)
- b2b_transfer_status TEXT CHECK (b2b_transfer_status IN ('pending', 'transferred'))
- b2b_transfer_date DATE
```

**Deal Metadata:**
```sql
- submission_key TEXT UNIQUE -- Idempotency protection
- deal_type TEXT CHECK (deal_type IN ('fresh', 'renewal'))
- policy_type TEXT CHECK (policy_type IN ('single', 'bulk'))
```

---

### 🔴 **Missing Columns (Installments Table):**

**Per-Installment Collection Details:**
```sql
- collection_status TEXT CHECK (collection_status IN ('due', 'paid'))
- payment_mode TEXT
- payment_date DATE
- payment_reference TEXT
- payment_remarks TEXT
```

**Per-Installment Financial Breakdown (for Quarterly/Bi-Annual):**
```sql
- gross_premium NUMERIC(15,2)
- net_premium NUMERIC(15,2)
- commission_percentage NUMERIC(5,2)
- marketing_percentage NUMERIC(5,2)
- loading NUMERIC(15,2)
- b2b_commission NUMERIC(15,2)
- b2b_commission_type TEXT
- b2b_commission_percentage NUMERIC(5,2)
- b2b_taker_name TEXT
- receipt_url TEXT
```

---

### 🔴 **Missing RPC Functions:**

```sql
-- Duplicate policy number detection
CREATE OR REPLACE FUNCTION deal_policy_conflict(_policy_number TEXT, _exclude_row UUID)
RETURNS TABLE(source TEXT, deal_number TEXT, client_name TEXT);

CREATE OR REPLACE FUNCTION travel_policy_conflict(_policy_number TEXT, _exclude_row UUID)
RETURNS TABLE(reference TEXT);
```

---

## 4. Component Library Gaps

### 🔴 **Missing Shared Components:**

| Component | Purpose | Old Location | New Status |
|---|---|---|---|
| `TravelBulkPolicies` | Travel policy bulk entry grid | `src/components/TravelBulkPolicies.tsx` | 🔴 **Missing** |
| `B2BTakerField` | B2B commission taker input | `src/components/B2BTakerField.tsx` | 🔴 **Missing** |
| `MoneyInput` | Currency input with amount-in-words | `src/components/MoneyInput.tsx` | 🟡 **Verify** |
| `DateField` | Date picker wrapper | `src/components/DateField.tsx` | 🟡 **Verify** |

---

## 5. Business Logic & Calculation Gaps

### 🔴 **Financial Calculation Engine:**

**Old System:** `src/lib/calc.ts` — `calculateDealFinancials()`

**Features:**
- Gross/Net premium handling
- Commission calculation (before & after 17% WHT)
- Marketing budget calculation (before & after 9% tax)
- B2B commission (fixed or percentage)
- Tagged premium calculation (Net × Base % / 100)
- Total income aggregation
- Loading subtraction
- Decimal.js precision support (if used)

**New System Status:**
🟡 **Needs Audit** — Verify `src/lib/services/financial-metrics.service.ts` covers all scenarios

---

### 🔴 **Payment Schedule Generation Logic:**

**Old System Features:**
- Auto-calculate due dates based on policy start + schedule frequency
- Even distribution with remainder allocation to final installment
- Quarterly/Bi-Annual: Underwritten business split
- Custom plan: User-defined dates & amounts
- Per-installment "due" vs "paid" calculation

**New System Status:**
🔴 **Critical Business Logic Gap**

---

### 🔴 **Duplicate Detection Logic:**

**Old System:**
- Normalize policy/cover note numbers (remove non-alphanumeric, uppercase)
- Check local state (bulk rows in same deal)
- Check database (existing deals & policies)
- Real-time async validation on blur
- Display error state on field

**New System Status:**
🔴 **Critical Data Integrity**

---

## 6. RBAC & Permission Gaps

### 🟡 **Previous System Permissions:**

**Invoice Approval Workflow:**
- Only Admin can approve/reject invoices
- Only Admin can mark invoices as sent
- All roles can view invoice list (filtered by their scope)

**B2B Commission Management:**
- Only Admin/Management can access `/accounts/b2b`
- Only Admin/Management can process B2B tax deduction
- Only Admin/Management can record B2B transfers

**Underwriting Workflow:**
- All roles can create underwriting requests
- Admin can configure checklist templates
- Requests are scoped by RLS (agent sees only their requests unless Admin/Management)

**Team Lead Deal Assignment:**
- Team Leads can assign deals to their own team members
- Team Leads default to assigning to themselves

**New System Status:**
🟡 **Verify** — Check if `src/lib/rbac.ts` assertions cover these scenarios

---

## 7. Missing UI/UX Features

### 🔴 **Deal Form UX:**

1. **Conditional Visibility:**
   - Financial calculation displays hidden from DO role
   - Live calculations visible only to Admin/Management
   - Payment schedule UI adapts to selected schedule type
   - Travel bulk format vs standard bulk format

2. **Real-time Feedback:**
   - Duplicate error display below fields
   - Live financial totals update on every input change
   - Payable vs Transfer match indicator (Travel bulk)
   - Validation error toasts

3. **Save Guards:**
   - Prevent accidental navigation with unsaved changes
   - `useSaveGuard()` hook integration

---

### 🔴 **Accounts Pages UX:**

1. **Invoice Approval Flow:**
   - Status badge color coding (pending/approved/rejected/sent)
   - Inline preview & print generation
   - Approval/rejection buttons with confirmation
   - Rejection reason textarea

2. **B2B Commission Processing:**
   - Tax deduction toggle (Accountant controlled)
   - Dynamic tax rate input
   - Net commission real-time calculation
   - Transfer status toggle
   - Transfer date picker

---

## 8. Migration Priority Matrix

| Priority | Feature | Business Impact | Complexity | Effort |
|---|---|---|---|---|
| 🔴 **P0** | Deal form: Payment schedule (Quarterly/Bi-Annual/Custom) | High revenue tracking accuracy | High | 3-5 days |
| 🔴 **P0** | Deal form: Travel bulk policies | Core revenue stream | High | 3-5 days |
| 🔴 **P0** | Deal form: Duplicate policy number detection | Data integrity | Medium | 2-3 days |
| 🔴 **P0** | Deal form: Submission idempotency | Data integrity | Low | 1 day |
| 🔴 **P0** | Accounts: B2B commission tax workflow | Financial compliance | Medium | 2-3 days |
| 🔴 **P0** | Accounts: Invoice approval workflow | Financial compliance | Medium | 2-3 days |
| 🟡 **P1** | Operations: Underwriting request module | Sales pipeline efficiency | High | 5-7 days |
| 🟡 **P1** | Tickets: Internal support system | Operational efficiency | Medium | 3-5 days |
| 🟡 **P1** | Deal form: Per-installment breakdown UI | Financial transparency | Medium | 2-3 days |
| 🟢 **P2** | Deal form: Live calculation displays | User experience | Low | 1-2 days |
| 🟢 **P2** | Deal form: Team Lead assignment control | RBAC completeness | Low | 1 day |

---

## 9. Recommended Migration Approach

### **Phase 1: Critical Data Integrity (P0 — Week 1)**
1. ✅ Audit & compare `src/db/schema/deals.ts` with old Supabase schema
2. ✅ Add missing columns: `submission_key`, `payment_*`, `b2b_*` fields
3. ✅ Migrate RPC functions: `deal_policy_conflict`, `travel_policy_conflict`
4. ✅ Implement submission idempotency in deal creation Server Action
5. ✅ Implement duplicate policy number validation

### **Phase 2: Payment & Financial Workflows (P0 — Week 2)**
1. ✅ Migrate payment schedule generation logic
2. ✅ Build Quarterly/Bi-Annual per-period input UI
3. ✅ Build Custom payment plan UI
4. ✅ Migrate Travel bulk policies UI & logic
5. ✅ Build B2B commission tax workflow page
6. ✅ Build Invoice approval workflow page

### **Phase 3: Advanced Modules (P1 — Week 3-4)**
1. ✅ Design & implement Underwriting schema
2. ✅ Build Underwriting request creation form
3. ✅ Build Underwriting pipeline view
4. ✅ Build Underwriting detail & workflow page
5. ✅ Build Tickets schema & CRUD operations
6. ✅ Build Tickets dashboard & detail pages

### **Phase 4: Polish & UX (P2 — Week 5)**
1. ✅ Add live financial calculation displays
2. ✅ Add Team Lead assignment controls
3. ✅ Add save guard hooks
4. ✅ Add conditional visibility based on role
5. ✅ Testing & validation

---

## 10. Schema Migration Scripts Required

### **Deals Table Extensions:**
```sql
-- Add missing payment collection fields
ALTER TABLE deals ADD COLUMN IF NOT EXISTS payment_destination TEXT;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS payment_schedule TEXT;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS payment_mode TEXT;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS payment_receive_date DATE;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS transaction_reference TEXT;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS payment_remarks TEXT;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS payment_proof_url TEXT;

-- Add missing B2B commission fields
ALTER TABLE deals ADD COLUMN IF NOT EXISTS b2b_taker_id UUID REFERENCES profiles(id);
ALTER TABLE deals ADD COLUMN IF NOT EXISTS b2b_taker_name TEXT;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS b2b_commission_type TEXT DEFAULT 'fixed';
ALTER TABLE deals ADD COLUMN IF NOT EXISTS b2b_commission_percentage NUMERIC(5,2) DEFAULT 0;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS b2b_tax_deduct BOOLEAN DEFAULT FALSE;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS b2b_tax_rate NUMERIC(5,2) DEFAULT 0;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS b2b_tax_amount NUMERIC(15,2) DEFAULT 0;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS b2b_net_amount NUMERIC(15,2) DEFAULT 0;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS b2b_transfer_status TEXT DEFAULT 'pending';
ALTER TABLE deals ADD COLUMN IF NOT EXISTS b2b_transfer_date DATE;

-- Add idempotency & deal type fields
ALTER TABLE deals ADD COLUMN IF NOT EXISTS submission_key TEXT UNIQUE;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS deal_type TEXT DEFAULT 'fresh';
ALTER TABLE deals ADD COLUMN IF NOT EXISTS policy_type TEXT DEFAULT 'single';

-- Add constraints
ALTER TABLE deals ADD CONSTRAINT IF NOT EXISTS chk_payment_destination 
  CHECK (payment_destination IS NULL OR payment_destination IN ('company', 'insurance_company'));
ALTER TABLE deals ADD CONSTRAINT IF NOT EXISTS chk_b2b_commission_type 
  CHECK (b2b_commission_type IN ('fixed', 'percentage'));
ALTER TABLE deals ADD CONSTRAINT IF NOT EXISTS chk_b2b_transfer_status 
  CHECK (b2b_transfer_status IN ('pending', 'transferred'));
ALTER TABLE deals ADD CONSTRAINT IF NOT EXISTS chk_deal_type 
  CHECK (deal_type IN ('fresh', 'renewal'));
ALTER TABLE deals ADD CONSTRAINT IF NOT EXISTS chk_policy_type 
  CHECK (policy_type IN ('single', 'bulk'));
```

### **Installments Table Extensions:**
```sql
-- Add per-installment collection details
ALTER TABLE installments ADD COLUMN IF NOT EXISTS collection_status TEXT DEFAULT 'due';
ALTER TABLE installments ADD COLUMN IF NOT EXISTS payment_mode TEXT;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS payment_date DATE;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS payment_reference TEXT;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS payment_remarks TEXT;

-- Add per-installment financial breakdown (for Quarterly/Bi-Annual)
ALTER TABLE installments ADD COLUMN IF NOT EXISTS gross_premium NUMERIC(15,2) DEFAULT 0;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS net_premium NUMERIC(15,2) DEFAULT 0;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS commission_percentage NUMERIC(5,2) DEFAULT 0;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS marketing_percentage NUMERIC(5,2) DEFAULT 0;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS loading NUMERIC(15,2) DEFAULT 0;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS b2b_commission NUMERIC(15,2) DEFAULT 0;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS b2b_commission_type TEXT DEFAULT 'fixed';
ALTER TABLE installments ADD COLUMN IF NOT EXISTS b2b_commission_percentage NUMERIC(5,2) DEFAULT 0;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS b2b_taker_name TEXT;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS receipt_url TEXT;

-- Add constraints
ALTER TABLE installments ADD CONSTRAINT IF NOT EXISTS chk_collection_status 
  CHECK (collection_status IN ('due', 'paid'));
ALTER TABLE installments ADD CONSTRAINT IF NOT EXISTS chk_b2b_commission_type_ins 
  CHECK (b2b_commission_type IN ('fixed', 'percentage'));
```

### **New Tables Required:**

```sql
-- Underwriting Requests
CREATE TABLE IF NOT EXISTS underwriting_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_no TEXT UNIQUE NOT NULL,
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  insurance_class TEXT NOT NULL, -- marine, fire, engineering, health, motor, miscellaneous, guarantee
  variant TEXT, -- For guarantee: performance, advance_payment, retention, bid
  insurer_id UUID REFERENCES insurance_companies(id),
  product TEXT,
  estimated_premium NUMERIC(15,2),
  premium NUMERIC(15,2),
  status TEXT DEFAULT 'quotation_requested', -- quotation_requested, quotation_received, information_required, payment_pending, completed, won, policy_issued
  agent_id UUID NOT NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  created_by UUID REFERENCES profiles(id),
  CONSTRAINT chk_insurance_class CHECK (insurance_class IN ('marine', 'fire', 'engineering', 'health', 'motor', 'miscellaneous', 'guarantee')),
  CONSTRAINT chk_variant CHECK (variant IS NULL OR variant IN ('performance', 'advance_payment', 'retention', 'bid')),
  CONSTRAINT chk_status CHECK (status IN ('quotation_requested', 'quotation_received', 'information_required', 'payment_pending', 'completed', 'won', 'policy_issued'))
);

-- Underwriting Requirement Templates (Admin-configured checklists)
CREATE TABLE IF NOT EXISTS underwriting_requirement_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  insurance_class TEXT NOT NULL,
  variant TEXT,
  label TEXT NOT NULL,
  mandatory BOOLEAN DEFAULT TRUE,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT chk_insurance_class_tpl CHECK (insurance_class IN ('marine', 'fire', 'engineering', 'health', 'motor', 'miscellaneous', 'guarantee')),
  CONSTRAINT chk_variant_tpl CHECK (variant IS NULL OR variant IN ('performance', 'advance_payment', 'retention', 'bid'))
);

-- Underwriting Documents
CREATE TABLE IF NOT EXISTS underwriting_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES underwriting_requests(id) ON DELETE CASCADE,
  requirement_label TEXT NOT NULL,
  file_url TEXT,
  uploaded_at TIMESTAMPTZ,
  uploaded_by UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Tickets (Internal Support System)
CREATE TABLE IF NOT EXISTS tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  category TEXT,
  priority TEXT DEFAULT 'medium', -- low, medium, high, urgent
  status TEXT DEFAULT 'open', -- open, in_progress, waiting, resolved, closed
  created_by UUID NOT NULL REFERENCES profiles(id),
  assigned_to UUID REFERENCES profiles(id),
  resolved_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT chk_priority CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  CONSTRAINT chk_status CHECK (status IN ('open', 'in_progress', 'waiting', 'resolved', 'closed'))
);

-- Ticket Messages (Conversation Thread)
CREATE TABLE IF NOT EXISTS ticket_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  attachment_url TEXT,
  created_by UUID NOT NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Travel Transfer Records (For Travel Bulk Policies)
CREATE TABLE IF NOT EXISTS travel_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id UUID NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  transfer_date DATE,
  transfer_mode TEXT,
  transfer_ref TEXT,
  amount NUMERIC(15,2) DEFAULT 0,
  remarks TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

---

## 11. Testing Checklist

After migration, verify:

### **Deal Creation:**
- [ ] All form fields render correctly
- [ ] Financial calculations display in real-time
- [ ] Payment schedule generation works for all types
- [ ] Quarterly/Bi-Annual per-period inputs save correctly
- [ ] Custom payment plan saves correctly
- [ ] Travel bulk policy entry & validation works
- [ ] Non-Travel bulk policy entry & validation works
- [ ] Duplicate policy number detection triggers
- [ ] Submission idempotency prevents double-creation
- [ ] Team Lead assignment dropdown shows correct members
- [ ] Payment proof upload works
- [ ] Deal saves with correct RBAC enforcement

### **Accounts Workflows:**
- [ ] B2B commission list displays correctly
- [ ] B2B tax deduction toggle & calculation works
- [ ] B2B transfer status updates correctly
- [ ] Invoice approval list displays correctly
- [ ] Admin can approve/reject invoices
- [ ] Invoice preview & print generation works
- [ ] Invoice status transitions correctly

### **Underwriting Workflow:**
- [ ] Underwriting request creation form works
- [ ] Underwriting list displays & filters correctly
- [ ] Underwriting detail page loads
- [ ] Status progression works
- [ ] Document checklist displays & uploads work
- [ ] Admin can configure checklist templates

### **Tickets System:**
- [ ] Ticket creation works
- [ ] Ticket list displays with correct scope (mine/team/all)
- [ ] Ticket detail page loads
- [ ] Conversation thread displays
- [ ] Attachments upload
- [ ] Status & priority updates work
- [ ] SLA tracking displays

---

## 12. Summary & Next Steps

### **Current State:**
✅ **Core architecture migrated:** Next.js 15, Clerk Auth, Drizzle ORM, Server Components, Server Actions  
✅ **Basic routes migrated:** Dashboard, Clients, Deals, Pipeline, Income, Analytics  
✅ **Better system improvements:** Modern charts, better tables, improved calculations  

### **Critical Gaps Identified:**
🔴 **P0 Gaps (Data Integrity & Core Revenue Tracking):**
1. Deal form: Payment schedules (Quarterly/Bi-Annual/Custom)
2. Deal form: Travel bulk policies
3. Deal form: Duplicate detection & idempotency
4. Accounts: B2B commission tax workflow
5. Accounts: Invoice approval workflow

🟡 **P1 Gaps (Sales & Operations Efficiency):**
1. Underwriting request module (complete)
2. Tickets/Support system (complete)
3. Per-installment financial breakdown UI

### **Recommended Action Plan:**

**Week 1 (P0):** Schema audit, add missing columns, implement data integrity features  
**Week 2 (P0):** Build payment schedule UI, Travel bulk UI, B2B tax page, Invoice approval page  
**Week 3-4 (P1):** Build Underwriting module, Tickets module  
**Week 5 (P2):** Polish UX, add live calculations, testing & validation  

### **Success Criteria:**
- Zero data loss or corruption risk
- All financial workflows preserve accounting accuracy
- RBAC enforcement matches previous system
- UI/UX matches or exceeds previous system quality
- All form fields from previous system are accessible
- All specialized workflows (B2B, invoices, underwriting, tickets) are functional

---

**Document Status:** Initial Audit Complete  
**Next Review:** After Phase 1 schema migration  
**Owner:** Development Team  
**Last Updated:** January 2025
