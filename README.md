# Insurekar BMS & ERP (Brokerage Management System)

Enterprise role-based CRM/ERP for insurance brokerage operations in Pakistan — built with **Next.js (App Router, Turbopack)**, **Drizzle ORM**, **PostgreSQL (Supabase)**, **Clerk Headless Auth**, and **Cloudflare R2**.

**Production:** `bms.insurekar.pk` (deployed on Vercel)

---

## Project Overview

Insurekar BMS & ERP manages the complete insurance brokerage sales-to-finance and HR lifecycle:

- **Sales & Pipeline** — Client profiles (individual/corporate, single-client view `/clients/[id]`, delta edits), deals with `Conventional / Takaful` (`policy_mode`) classification, `Single` vs. `Bulk` policy types, Kanban & Funnel pipeline views (`/pipeline`), 45-day renewal reminders, and in-app document previews.
- **Travel Bulk & Installments Engine** — Travel products auto-select Bulk Policy with per-row policy entry, auto-picked commission from the master matrix (`>45%` sets `commission_approval` flag), separate per-row transfer records (`company` vs. `insurance_company`), and excess payment tracking (`Carry Forward` / `Add in Loading`). Non-travel deals support `Annually`, `Quarterly`, `Bi-Annually`, `Monthly`, and `Custom` payment schedules with auto-divided **Underwritten Business**, auto-shifted due dates, per-installment payment destination, and R2 receipt uploads.
- **Financial & Pricing Precision** — Exact `Decimal.js` math for gross/net premium, commission (17% tax), marketing budget (9% tax), loading, B2B commission, income %, tagged premium % (base 13%), and immutable snapshots.
- **Operations Department & Reports (`/operations/*`)** — Underwriting requests & checklists, dispatch tracking, refunds, renewals, **Ex Gratia** payments, **Payroll** (synced `profiles.monthly_salary` ↔ `employee_profiles.base_salary`, draft → approve → mark paid, **branded PDF payslips**), and **6-tab Operations Reports** (`/operations/reports`):
  1. Monthly Business Summary
  2. Employee Performance & Targets (MTD, YTD, Annual, Deficit)
  3. Cost & Paid Cost Summary
  4. P&L & Revenue by Employee (Won Revenue, OpEx, Net Profit)
  5. Expenses & Reimbursements (By Category, Expense Ledger, RMB status)
  6. Travel Excess Payments
  *(With Monthly / Full Year / Date-to-Date, Year, Month, User, Team, and Conventional/Takaful bifurcation filters + Excel export.)*
- **HRMS & Tamper-Evident Geofenced Attendance (`/hrms/*`)** — Employee profiles, CNIC expiry alerts, dependents, documents, expense advances & reimbursements (with payment proof & partial reason), **Employee Cost & P&L** (`/hrms/cost`), KPIs/OKRs, query tracking, and **Append-Only Geofenced Attendance** (`/hrms/attendance`):
  - Multi-branch GPS radius checking (e.g., Lahore Branch `175m`), accuracy-aware flagging.
  - Live front-camera capture only (no file upload allowed) with preview/retake.
  - Private R2 snapshots with SHA-256 hash, UTC server timestamp (PKT date), IP/device log, hash-chained append-only DB trigger, view audit logging, mandatory-reason Admin/Management corrections, and scheduled 45-day snapshot purge (`/api/cron/attendance-snapshot-purge`).
- **Accounts, Master Data, Admin & Service Desk** — Receivables (FIFO/specific installment replay), payables (`tg_expense_to_payable` trigger), expense ledger, tax, B2B commissions, invoice approvals (`/accounts/approvals`), Master Data (`/master`, `/master/travel-commission`, commission matrix), User Management (`/users` with **Branch** & **Team** assignment + strong password policy), **Branches** (`/branches`), **Teams** (`/teams` with **Edit Team**, **Add Member**, and **Remove Member**), Targets (`/targets` year-specific annual targets split to 12 monthly rows), Permissions (`/permissions`), Activity Log (`/activity`), and Service Desk (`/tickets/*`).

---

## 6-Role Access Control (RBAC)

All Server Components, Server Actions, and Route Handlers verify permissions directly against PostgreSQL (`src/lib/rbac.ts`).

| Role | Access & Permissions |
| :--- | :--- |
| **Admin** (`admin`) | Full access: users, branches, teams, assets, permissions, targets, master data (including delete), all dashboards, reports, HRMS, Accounts, and attendance corrections. |
| **Management** (`management`) | View/manage all dashboards, reports, deals, team performance, HRMS, Accounts, and attendance corrections. **Cannot delete master data.** |
| **Operation** (`operation`) | All DO capabilities + full Operations Dept + Service Desk + view access across users' operational data. |
| **Accounts** (`accounts`) | Dashboard + HRMS + Accounts sections only (with all users' financial data). |
| **Team Lead** (`team_lead`) | Own + led team deals, clients, installments, reminders, and collective team target achievement. |
| **DO / Sales Agent** (`do`) | Own deals, clients, installments, reminders, and assigned referral leads only. |

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Framework** | Next.js (App Router, Turbopack, React Server Components, Server Actions) |
| **UI & Styling** | React 19, Tailwind CSS 4, shadcn/ui (Radix), `cmdk` (`SearchableSelect`), Recharts, Lucide Icons |
| **Authentication** | Clerk (`@clerk/nextjs`) Headless Custom Flow + Svix Webhook Sync (`src/app/api/webhooks/clerk`) |
| **Database & ORM** | PostgreSQL (Supabase Transaction Pooler `6543`) + Drizzle ORM (`src/db/`) |
| **Financial Math & Exports** | `decimal.js`, Zod, SheetJS (`xlsx`), jsPDF (branded payslips & reports) |
| **Object Storage & Backups** | Cloudflare R2 (private documents, receipts, attendance snapshots + weekly `pg_dump` backups) |
| **Testing & Typecheck** | Vitest (`npx vitest run` — 337 active tests passing) & TypeScript (`npx tsc --noEmit`) |

---

## Key Features & Standards

- **In-App Document Preview (`DocumentPreviewDialog`):** All attachments, deal docs, receipts, refund documents, reimbursement bills, and employee documents render inside the platform rather than opening external routes.
- **Complete Excel / CSV Exports (14 Export Points):** Deals (**48** columns), Clients (**19** columns), Dashboard (**12** columns), Pipeline (**11** columns), Renewals (**8** columns), Support Tickets (**8** columns), Operations Reports (**6** tabs), HRMS Cost & P&L, Attendance, Payroll, Ex Gratia, Expenses, Refunds, and Renewal Reminders.
- **Zero Native `<select>` Elements:** Standardized on `SearchableSelect` (dynamic / >5 items) and Radix `<Select>` (static ≤5 items).
- **Full-Width Consistent Layout:** Dashboard pages use consistent `px-5 py-4 w-full` spacing, responsive Tufte-styled charts with fullscreen mode, and `tabular-nums` right-aligned financial columns.
- **Safe Schema Changes:** Always author idempotent SQL migrations — **never** run `drizzle-kit push` against a live database containing custom PostgreSQL triggers, RLS policies, and generated columns.

---

## Local Development

### Prerequisites
- **Node.js 20+** and **npm**
- **PostgreSQL / Supabase** database
- **Clerk** application
- **Cloudflare R2** bucket(s)

### 1. Install Dependencies
```powershell
npm install --no-audit --no-fund
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local` (gitignored) and configure:
- `DATABASE_URL` (pooled port `6543`) & `DIRECT_URL` (direct port `5432`)
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `CLERK_WEBHOOK_SECRET`
- `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`
- `CRON_SECRET`

### 3. Run Commands
```powershell
# Start development server
npm run dev

# Production build
npm run build

# Run unit tests
npx vitest run

# Typecheck
npx tsc --noEmit
```
