# RBAC Client-Feedback Alignment Plan

**Status:** plan only — no code changes made.
**Source:** client's annotated RBAC sheet (Admin, Management, Team Lead, DO + global rules).
**Baseline:** `HEAD = c984fb0` (clean tree). Findings below were verified against this code and, where relevant, the live database.

**Confirmed by client (11 Dec 2026):**
- "Admin and Operations" is the single existing `admin` role. `management` remains a separate existing role. No new roles.
- Management may open **and save** the permission matrix, under the guardrails in §7.
- Management gets a **preview-only** master-data view.
- Team Lead HRMS follows the brief: view led-team profiles read-only, **approve/reject team expenses, allot assets, respond to/resolve team queries** — all strictly within led teams.
- Invoice settlement stays with Admin + Management; no `accounts` role.
- Only client-comment items are in scope; nothing extra is added.

---

## 1. Ground rules

- Layouts, colours, typography and existing component structure stay unchanged.
- All guards are enforced server-side (page + action + query scope), never by nav alone.
- New screens/pages use `p-6 max-w-[1440px] mx-auto`.
- Searchable dropdowns only for dynamic lists or >5 options (role picker with 4 options stays a plain select).
- No `drizzle-kit push`. Schema changes ship as idempotent SQL in `drizzle/migrations/`.
- No commits/pushes until approved.

---

## 2. What already matches the client's sheet (verified)

| Capability | Evidence |
|---|---|
| Four roles `admin / management / team_lead / do`, one active role per user at app level | `src/lib/rbac.ts:9,52-57` |
| Admin + Management bypass the permission matrix; TL/DO deny-by-default | `src/lib/rbac.ts:331,346,359-361` |
| Grants reflect in sidebar immediately | `src/app/(dashboard)/layout.tsx:44-46`, `NextAppShell.tsx:391-397` |
| Deal/client scope: all / led teams / own records | `src/db/queries/deals.queries.ts:14-25`, `clients/page.tsx:14` |
| Referral leads: TL sees led-team/assigned only, DO sees assigned only | `src/app/(dashboard)/leads/referral/page.tsx:12-21` |
| Finance ledgers permission-gated (TL/DO only with an explicit grant) | `src/app/(dashboard)/accounts/[section]/page.tsx:48-62,84` |
| Master-data deletion Admin-only | `src/actions/master-data.actions.ts:161` (`assertCanDeleteMasterData`) |
| Asset-request deletion Admin-only | `src/actions/hrms.actions.ts:904` |
| Team Leads cannot reach Targets, Users, Permissions, Master, Activity | `targets/page.tsx`, `users/page.tsx:14`, `permissions/page.tsx:10`, `master/page.tsx`, `activity/page.tsx` |
| Tickets scoped server-side; `all` queue Management/Admin | `tickets.actions.ts:258-270`, `tickets/all/page.tsx:13` |
| Salary zeroed for non-Admin/Management on employee payloads | `hrms/[section]/page.tsx:270,305` |
| Role/scope is read from Postgres, not stale JWT claims | `src/lib/rbac.ts` |
| User/role/team administration Admin-only | `admin.actions.ts`, `users/page.tsx:14`, `teams/page.tsx:12` |
| TL referral reassignment limited to led teams | `leads/referral/page.tsx:56-70` |

---

## 3. Gaps against the client's annotations

Grouped by area, highest impact first.

### A. Access & Permissions (Management must open **and** save)

- `src/app/(dashboard)/permissions/page.tsx:10` → `assertAdmin()`.
- `src/actions/permissions.actions.ts:19` → `assertAdmin()`.
- Sidebar hides it from Management (`NextAppShell.tsx:151`).

**Change:** allow Management into the matrix with guardrails:
- Management may set levels for `team_lead` / `do` users only.
- Admin-only: editing rows of `admin` / `management` users, and any grant that would expose Admin-only keys (master data, permissions, targets, activity, user CRUD).
- Every write keeps the `permission_audit_log` row (`permissions.actions.ts:47-52`) and records `changed_by`.
- Deny self-escalation (a user can never edit their own grants).

**Confirmed:** Management may open and save the matrix — for `team_lead` / `do` rows only. Admin-only: `admin` / `management` rows and admin-only keys. No self-escalation.

### B. Master data (Management may open and preview)

- Currently Admin-only page and actions: `master/page.tsx` (`assertAdmin`), `master-data.actions.ts:40,107,161,209,234`.

**Change:**
- Add read-only preview for Management (`/master` visible, all create/edit/delete/commission controls hidden and re-blocked server-side).
- Admin retains create/edit/delete.
- Confirmed: preview-only; no Management writes.

### C. Invoices & Accounts workflow (largest functional gap)

Current state:
- **No invoice creation flow exists anywhere.** `invoices.actions.ts` only approves/rejects/marks sent, and those are `assertAdmin()` (`:34,69,104`).
- Management can open `/accounts/approvals` (read-only) but buttons/actions are Admin-only.
- **No payment recording exists** — `payments` table is declared (`accounts.ts:53`) but nothing inserts into it; receivables are read-only.
- Statuses today: `draft / pending_approval / approved / rejected / sent` (`enums.ts:32`). No `paid` / `partially_paid`.

**Change (phased):**
1. Management may create invoices and approve/reject/mark sent (client annotation).
2. Finalise flow: draft → pending_approval → approved → sent → **payment verification** → paid/partially paid.
3. Accounts settlement: record payment (amount, date, method, bank, reference) → update receivable paid/outstanding/status → store invoice↔payment↔receivable linkage in one transaction, idempotent on reference.
4. Invoice approvals screen shows Management the same actions (no more "read-only" copy), with audit fields (`approved_by/at`, `sent_by/at`).
5. Team Lead: "add request for generating invoice" → a request queue item (Team Lead raises, Admin/Management processes). Dedicated request record rather than overloading approvals.
6. Confirmed: no `accounts` role. Admin (= Admin & Operations) and Management perform settlement.

### D. HRMS self-service (DO and TL) — missing today

- `employees / expenses / payroll / asset-requests / performance / queries` are Admin/Management only (`hrms/[section]/page.tsx:47-56`).
- `submitExpenseAction`, `submitAssetRequestAction`, `createQueryLogAction` are all `assertManagementOrAdmin()` (`hrms.actions.ts:330,1114,1545`).
- No payslip self-view route/page exists.
- Team Lead has no HRMS team view; `/hrms/employees` redirects them.

**Change:**
- **DO self-service:** own payslips (read-only), submit expense claim, submit asset request (for their team), raise queries to any department, own attendance (already works), view own KPIs/OKRs (no salary fields).
- **Team Lead (per brief, scoped to led teams):** read-only view of led-team employee profiles; own payslips; raise own queries; approve/reject team expenses; allot assets; respond to and resolve queries where they are the requester's Team Lead; view team KPIs/performance (no attendance, no team salary).
- Payroll page remains Admin/Management for runs; add a separate "My Payslips" view so salary data is scoped to the requester only.
- Query routing: `query_logs` already has `profileId / department / assignedTo / status` (`hrms.ts:223-231`) — route by department, assign the requester's Team Lead where applicable; TL resolves only their led team's queries; unresolved cases fall back to Admin/Management.
- Asset-request deletion stays Admin-only. Approval/allotment by Team Lead is limited to their led team and re-checked server-side.

### E. Team Lead scope corrections

- Attendance is exposed to TL in nav and page (`NextAppShell.tsx:121`, `hrms/[section]/page.tsx:51`) and TL can mark own attendance (`hrms.actions.ts:954-971`). Client: do not show attendance to TL.
- Review User is `assertTeamLeadOrAbove` (`review/page.tsx`) but hidden in the Admin nav group, so TL cannot reach it.
- HRMS team profiles: TL must see led-team profiles read-only; currently no access, while `assertCanManageEmployee` (`rbac.ts:252-277`) would allow edits if the page were opened.

**Change:** hide attendance for TL, surface "Review User" in a TL-visible group, add read-only team-profile access (no salary), keep team-profile **editing** Admin/Management only, and allow only the HRMS approvals/allotment/query actions listed above, always scoped to led teams. Performance/KPIs: TL gets led-team view; DO gets own view only; salary fields never included.

### F. DO corrections

- Renewals and Pipeline have **no export controls** (`RenewalsClient.tsx`, pipeline components); Deals/Clients/Tickets do.
- Client: DO may export **own** renewals and pipeline stage-wise, but not open report screens.

**Change:** add own-scope exports to Renewals and Pipeline (reuse `TableExportButton`/`export-utils`), keeping rows already scope-filtered server-side.

### G. SLA delay alert for Management

- SLA metrics page exists (`tickets/sla`), but no delay popup/notification for Management.

**Change:** compute overdue tickets server-side for Management and show a dismissible SLA-delay banner/popup in the dashboard shell or ticket pages, driven by the existing SLA thresholds. No email/notification infrastructure required unless requested.

### H. Access hardening / dead links found during review

- Management sidebar shows **Teams**, but `/teams` is Admin-only → dead link redirect. Confirmed: Management cannot open Teams; remove the menu item for Management (Admin only).
- `/assets` allows Management to **delete** assets (`assets.actions.ts:196`) while the sheet reserves destructive actions for Admin. Restrict deletion to Admin; keep create/assign/return for Management.
- HRMS pages load full tables into memory before filtering (safe props, but wasteful). Scope queries at the DB for TL/DO self-service views.
- `invoices.actions.ts` uses raw SQL for fields that already exist in `src/db/schema/accounts.ts`; migrate to typed Drizzle updates while adding the payment flow.

---

## 4. Delivery phases

Each phase is independently shippable and testable; no phase depends on a later one.

### Phase 1 — Access alignment (small, low risk)
1. Permissions: Management can open + save, TL/DO rows only.
2. Master data: Management preview-only.
3. Invoices: Management approve/reject/mark-sent; approvals UI reflects the same rights. (Creation belongs to Phase 3, since no create flow exists yet.)
4. Assets: deletion Admin-only.
5. Nav truthfulness: remove Teams from Management, Review User for TL, Attendance hidden for TL.
6. TL read-only access to led-team HRMS profiles.

**Acceptance:** every nav item opens for the roles that see it; no action is reachable by URL that the role cannot perform.

### Phase 2 — HRMS self-service
1. "My Payslips" (Admin/Management see all; TL/DO self only; no peer salary).
2. DO expense submission; TL view + approve/reject team expenses.
3. DO asset requests; TL/Admin/Management allot within scope; deletion Admin-only.
4. DO raises queries (any department); TL resolves their team's queries and can raise own.
5. TL led-team KPIs/performance view; DO own KPIs/OKRs only.
6. Remove TL attendance access; DO keeps self-marking.

**Acceptance:** a DO can complete all self-service tasks without any Admin screen; TL actions affect only led teams; no salary for peers in payloads.

### Phase 3 — Invoice + payment workflow
1. Invoice create/finalise with numbering and idempotency.
2. TL invoice-generation request queue (Admin/Management processes; TL cannot approve).
3. Payment verification + receivable settlement + linkage (transactional).
4. Statuses, audit fields, revalidation of accounts pages.

**Acceptance:** draft → approved → sent → paid reflected in receivables and invoice ledger; duplicate settlement blocked; every transition attributed to a user.

### Phase 4 — Reporting & SLA
1. Renewals + Pipeline exports scoped to the viewer.
2. Management SLA-delay alert.
3. Confirm Income is view-only for Management and hidden for TL/DO.

**Acceptance:** DO export contains only their rows; TL export only led-team rows; Management sees delay alert only when thresholds are breached.

### Phase 5 — Hardening & verification
1. Permission-matrix guardrails + audit verification.
2. Query-level scope audit for every list/detail (no client-side-only filtering).
3. Role-based regression suite (see §6).
4. Fix any dead links/redirect loops found.

---

## 5. Data / migrations (idempotent, no `push`)

Only what Phases 2–3 need; each as its own numbered SQL file:
- Invoice↔payment linkage and `paid/partially_paid` status values.
- Invoice generation requests (dedicated table).
- Indexes for self-service lookups (`payslips.profile_id`, `employee_expenses.profile_id`, `asset_requests.profile_id`, `query_logs.profile_id/assigned_to`).
- Permission-audit columns if Management becomes a writer (`changed_by` already exists).

Implementation note: a dedicated request table keeps invoice requests outside the approval ledger, so they cannot bypass finance review.

---

## 6. Verification matrix

For each role: Admin, Management, Team Lead, DO.

| Check | Expected |
|---|---|
| Direct URL access to every screen | allowed set matches the sheet; others redirect to `/dashboard` |
| Server action invoked with another user's id | rejected (scope/ownership) |
| List payload inspection | TL sees only led-team rows; DO only own rows; no peer salary/payslip data |
| Permission grant for a DO | sidebar item appears immediately; server check passes |
| Revoked grant | sidebar item disappears; direct URL/action blocked |
| Invoice transitions | only permitted roles; audit fields populated; no double settlement |
| Self-service | DO/TL complete own HRMS tasks with no Admin-only action |
| Exports | rows equal the viewer's scope |

Automated: extend vitest for guard functions and scope builders; add action-level tests where DB is mocked. Manual: one pass per role after each phase.

---

## 7. Confirmed decisions (locked)

1. **Role model:** "Admin and Operations" = existing `admin` role. `management` stays a separate existing role. **No new roles.**
2. **Permissions:** Management can open and save the matrix for `team_lead` / `do` rows only. Admin-only for `admin` / `management` rows and admin-only keys. No self-escalation.
3. **Master data:** Management preview-only; Admin retains all writes.
4. **Invoices:** Management can create, approve, reject and mark sent. Settlement is done by Admin + Management; no `accounts` role.
5. **Team Lead HRMS:** profile view is read-only for led teams; TL may approve/reject team expenses, allot assets and resolve team queries, strictly within led teams. Deletion of asset requests stays Admin-only.
6. **Teams:** Management cannot open Teams; remove the dead menu item.
7. **Scope:** every change above maps to a client comment; no extra features beyond the brief.

---

## 8. Out of scope (unless requested)

- Rebuilding the permission model into per-module ACLs.
- New payroll calculations or changes to existing financial math.
- Email/SMS notifications for SLA or approvals (in-app only in this plan).
- Any change to existing colours, layout or `SearchableSelect` usage.
