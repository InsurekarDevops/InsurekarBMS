# Client Requirements — CRM & HRMS Implementation Plan (02-Dec-2026)

## Phase 1: Expense Management & Project Approval Workflow
- **Expense Types (`Advance`, `Reimbursement`):** Tag expenses directly to an employee (`employee_id`) and optional project/cost center (`project_name` / `project_id`).
- **4-Step Approval Flow:** `Project` → `Line Manager` → `Admin / Ops` → `Accounts (tagging & final adjustment)`.
- **Expense Summary Report:** Filterable by employee, type (`Advance` / `Reimbursement`), project, and status, with Excel & branded Insurekar PDF export (`TableExportButton`).

## Phase 2: Employee Profile, Documents, CNIC Expiry & Dependents
- **Expanded Employee Profile (`/users/[id]` or modal):** General Info, Company Info, and **Employee Documents** (stored in private R2 storage):
  1. Profile Picture & CNIC (with `cnic_number` + `cnic_expiry_date`)
  2. Educational Documents
  3. CV / Resume
  4. Experience Letter
- **CNIC Expiry Alert:** Automated alert/notification banner & query **1 month before** `cnic_expiry_date`.
- **Dependents & Nominees (`employee_dependents`):** Capture dependent name, relationship, CNIC/DOB, and **Nominee** flag/percentage.

## Phase 3: HR Operations, Attendance, Perks & Asset Requests
- **Attendance (`employee_attendance`):** Daily check-in/out, status (`Present`, `Absent`, `Leave`, `Half-Day`), and monthly attendance summary.
- **Loans & Perks Attached to Salary:** Extend our existing `payroll_runs` & `salary_advances` with **Perks** (`perks_amount`) and **Notes** section (already wired for advances & notes).
- **Asset Requests (`asset_requests`):** Allow employees to submit asset requests with `Pending → Approved → Issued / Rejected` workflow.

## Phase 4: Performance (KPIs/OKRs), Task Timelines & Query Resolution
- **Quarterly Performance Matrix:** KPIs & OKRs per employee per quarter (`Q1–Q4`) with target vs. achieved scorecards.
- **Task Management:** Enforce **Timelines** (`start_date`, `due_date`) and **Priority** (`low`, `medium`, `high`, `urgent`) on every task.
- **Query Tracking:** Log all Query Records (`tickets` / `support_queries`) and track **Query Resolution Time** (`resolved_at - created_at` SLA metrics).
