# Deal, Pipeline, Instalments & Visibility Parity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring `/deals/new`, `/deals/[id]`, `/pipeline`, and role visibility into full parity with the previous BMS and the client's notes, using Drizzle ORM, Next.js 15 Server Actions, `Decimal.js`, and `SearchableSelect`.

**Architecture:** Five sequential phases (A→E) with idempotent SQL migrations in `drizzle/migrations/` (never `drizzle-kit push`). Phase A fixes instalment schedules, per-period paid dates/amounts, paid-only income/tagging, and Travel Premium & Commission hiding. Phase B adds `won_date`, `lost_reason`, Won/Lost dialogs, mandatory payment info, and stage remarks. Phase C adds `deals.city`, Edit Deal parity, pre-Won edit rules, and removes DO self-assignment override. Phase D adds Travel Posting, Bulk Cover Note Details, and the Won balance guard. Phase E adds the Deal Invoices card and non-Admin/Management Tagged-Premium-only visibility gate.

**Tech Stack:** Next.js 15 (App Router), TypeScript, Drizzle ORM + PostgreSQL, `Decimal.js`, `SearchableSelect`, `vitest`.

## Global Constraints
- `AGENTS.md` rules override all external skills. Never run `drizzle-kit push`, never commit/push without explicit user request.
- All financial math uses `Decimal.js` (`0.00` variance).
- All dynamic dropdowns use `SearchableSelect`.
- Schedule names: keep `Annually`, `Monthly`, `Quarterly`, `Bi-Annually`, `Custom` and treat `Annual` / `Half-Yearly` as aliases.
- **Won Date**: auto-set to the day the stage becomes Won (editable in the Won dialog), mapped to `payment_receive_date` for backward compatibility.
- **Email on Won**: skip until Brevo is configured.

## Review Focus
- **Paid-only income & tagging:** Unpaid instalments must never inflate `total_income` or `tagged_premium`; `tagged_month`/`tagged_year` must come from the instalment's `paid_date`.
- **Pre-Won edit & Won/Lost guards:** Non-Admin/Management can edit deals before Won; marking Won without required payment details or with unbalanced Travel Posting must be blocked.
- **DO self-assignment:** DOs must not see "Assigned Lead To" on `/deals/new` — deals auto-assign to the creator's own `profileId`.
- **Visibility gate:** DOs and Team Leads see only `Tagged Premium` on `/deals/[id]`, never the full calculation table.
- **Travel product rule:** Selecting `Travel` on `/deals/new` hides the `Premium & Commission` section.

---

### Task 1 (Phase A): Paid-Only Instalment Math & Schedule Aliases

**Files:**
- Modify: `src/lib/services/payment-schedule.service.ts`
- Modify: `src/actions/deals.actions.ts:512-593`
- Test: `src/lib/services/payment-schedule.test.ts`

- [ ] **Step 1: Write failing tests** for `Quarterly` (4 periods), `Bi-Annually` (2 periods), `Half-Yearly` / `Annual` aliases, and paid-only `aggregatePaidInstallments` (`paidDate` → `taggedMonth` / `taggedYear`).
- [ ] **Step 2: Run `npx vitest run src/lib/services/payment-schedule.test.ts`** to verify failure.
- [ ] **Step 3: Update `payment-schedule.service.ts`** to normalize `Annual`→`Annually` and `Half-Yearly`→`Bi-Annually`, and update `saveDealInstallmentsAction` in `deals.actions.ts` to accept user-entered `paidDate`, `paidAmount`, `underwrittenAmount`, and derive `taggedMonth`/`taggedYear` from `paidDate`.
- [ ] **Step 4: Run `npx vitest run src/lib/services/payment-schedule.test.ts`** and verify PASS.

### Task 2 (Phase A): Quarterly / Bi-Annual / Custom Instalment UI & Travel Hiding

**Files:**
- Modify: `src/components/deals/DealDetailClient.tsx:695-915`
- Modify: `src/components/deals/NewDealClient.tsx`

- [ ] **Step 1: Update `DealDetailClient.tsx`** instalment table to show `Instalment | Due Date | Amount Due | Paid Date | Paid Amount | Payment Status | Tagged Month`, Underwritten Premium input, and paid-only `planSummary` (`Decimal.js`).
- [ ] **Step 2: Update `NewDealClient.tsx`** to hide `Premium & Commission` when selected Product is `Travel`, and hide `Assigned DO` when `role === "do"` (auto-assign to `currentUserId`).
- [ ] **Step 3: Run `npx tsc --noEmit`** and verify 0 errors.

### Task 3 (Phase B): Won/Lost Flows, `won_date`, `lost_reason`, Stage Remarks & Pipeline

**Files:**
- Create: `drizzle/migrations/0020_deal_won_lost_city_remarks.sql`
- Modify: `src/db/schema/deals.ts`
- Modify: `src/actions/deals.actions.ts`
- Modify: `src/components/deals/DealDetailClient.tsx`
- Modify: `src/app/(dashboard)/pipeline/page.tsx`

- [ ] **Step 1: Author idempotent SQL migration `0020_deal_won_lost_city_remarks.sql`** adding `deals.won_date`, `deals.lost_reason`, `deals.city`, `deal_stage_remarks` table, and seeding the 15 new pipeline stages (`Created` → `Lost with Reason`).
- [ ] **Step 2: Update `src/db/schema/deals.ts`** and `updateDealStageAction` to enforce Won payment details + `wonDate` (auto-set to today, editable) and `lostReason`.
- [ ] **Step 3: Update `/pipeline`** to display client details (Name, Company, Contact, Designation, City), stage filter, and multi-remark support per stage.
- [ ] **Step 4: Run `npx tsc --noEmit`** and verify 0 errors.

### Task 4 (Phase C): Edit Deal Parity & Role-Based Edit Rules

**Files:**
- Modify: `src/actions/deals.actions.ts`
- Modify: `src/components/deals/DealDetailClient.tsx:1243-1485`

- [ ] **Step 1: Add `city`, `clientId`, `grossPremium`, `netPremium`, `loading`, `b2bCommission` to `updateDealDetailsAction`** and allow any authorized user to edit a deal before it reaches `Won`.
- [ ] **Step 2: Update `EditDealDialog` in `DealDetailClient.tsx`** with those fields using `SearchableSelect` and `MoneyInput`.
- [ ] **Step 3: Run `npx tsc --noEmit`** and verify 0 errors.

### Task 5 (Phase D): Travel Posting & Bulk Cover Note Details

**Files:**
- Create: `drizzle/migrations/0021_travel_posting_and_bulk_policies.sql`
- Modify: `src/db/schema/travel.ts`
- Modify: `src/actions/deals.actions.ts`
- Modify: `src/components/deals/DealDetailClient.tsx`

- [ ] **Step 1: Author `0021_travel_posting_and_bulk_policies.sql`** for `travel_postings`, `travel_posting_rows`, and `deal_policies`.
- [ ] **Step 2: Add Travel Posting section** (header, rows, >45% commission approval, transfers, Matched/Excess/Deficit guard on Won, Excel export) and **Bulk Cover Note Details** to `DealDetailClient.tsx`.
- [ ] **Step 3: Run `npx tsc --noEmit`** and verify 0 errors.

### Task 6 (Phase E): Deal Invoices Card & Tagged-Premium-Only Visibility Gate

**Files:**
- Modify: `src/app/(dashboard)/deals/[id]/page.tsx`
- Modify: `src/components/deals/DealDetailClient.tsx`

- [ ] **Step 1: Gate `Premium & Income` calculation table** in `DealDetailClient.tsx` so `do` and `team_lead` see only `Tagged Premium`, while `admin` and `management` see full calculations and Won vs. Tagged matching.
- [ ] **Step 2: Add Deal Invoices card** on `/deals/[id]` querying `invoices` for the deal.
- [ ] **Step 3: Run `npx tsc --noEmit` and `npm run build`** to verify full compilation.
