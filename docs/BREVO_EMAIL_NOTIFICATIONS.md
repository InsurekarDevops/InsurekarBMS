# Insurekar BMS — Brevo Email Notifications Specification

This document lists all email notifications across **Insurekar Broker Management System (BMS)**, their exact trigger conditions, recipients, and the Brevo configuration items to confirm before enabling live emails.

---

## 1. Brevo Configuration Checklist (To Confirm)
- [ ] **Brevo API Key (`BREVO_API_KEY`):** Add to `.env.local` and Vercel Environment Variables.
- [ ] **Verified Sender Email (`BREVO_SENDER_EMAIL`):** Confirm which email will send system notifications (e.g., `notifications@insurekar.pk` or `operations@insurekar.pk`).
- [ ] **Sender Display Name (`BREVO_SENDER_NAME`):** `Insurekar BMS`
- [ ] **Reply-To Email:** Confirm whether replies go to `operations@insurekar.pk` or `no-reply@insurekar.pk`.
- [ ] **Admin Alert Distribution Email:** Confirm which Admin/Management email(s) receive system-wide alerts.

---

## 2. Complete Notification Matrix

### A. Authentication & Security
| # | Notification | Trigger Event | Recipient(s) | Priority |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **New Account Provisioned** | Admin creates a new user in `/users` | New User | High |
| 2 | **Password Reset by Admin** | Admin resets a user's password in `/users` | Target User | High |
| 3 | **Account Locked / Unlocked** | Admin locks or unlocks a user account | Target User + Admin | High |

### B. Deals, Pipeline & Travel
| # | Notification | Trigger Event | Recipient(s) | Priority |
| :--- | :--- | :--- | :--- | :--- |
| 4 | **Deal Marked Won** | Deal stage changes to `Won` or `Policy Issued` | Assigned DO, Team Lead, Accounts/Admin | High |
| 5 | **Deal Marked Lost** | Deal stage changes to `Lost with Reason` | Assigned DO, Team Lead | Medium |
| 6 | **Travel Commission > 45% Approval** | Non-manager enters Travel commission above `45%` | Admin & Management | High |
| 7 | **Travel Commission Approved / Rejected** | Admin/Management approves or rejects >45% commission | Assigned DO / Creator | Medium |

### C. Installments, Payments & Accounts
| # | Notification | Trigger Event | Recipient(s) | Priority |
| :--- | :--- | :--- | :--- | :--- |
| 8 | **Installment Due Reminder** | 7 days before & on `due_date` for unpaid (`Due`) installments | Assigned DO, Team Lead | High |
| 9 | **Installment Overdue Alert** | 1 day after `due_date` if still `Due` | Assigned DO, Team Lead, Accounts | High |
| 10 | **Installment Marked Paid** | Installment status changes to `Paid` with receipt | Assigned DO, Accounts | Medium |
| 11 | **Invoice Approval Requested** | New invoice submitted in Accounts | Admin & Management | Medium |

### D. Renewals (45-Day Reminder)
| # | Notification | Trigger Event | Recipient(s) | Priority |
| :--- | :--- | :--- | :--- | :--- |
| 12 | **45-Day Renewal Reminder** | 45 days before `clients.renewal_date` or `deals.policy_end_date` | Assigned DO, Team Lead | High |
| 13 | **7-Day Final Renewal Reminder** | 7 days before renewal date if not yet renewed | Assigned DO, Team Lead | High |

### E. Referral Leads
| # | Notification | Trigger Event | Recipient(s) | Priority |
| :--- | :--- | :--- | :--- | :--- |
| 14 | **Leads Assigned to Team Lead** | Admin/Management assigns referral leads to a Team Lead | Target Team Lead | Medium |
| 15 | **Leads Assigned to DO** | Team Lead assigns referral leads to a subordinate DO | Target DO | Medium |
| 16 | **Referral Deal Closed (Commission)** | Deal converted from a Referral Lead reaches `Won` | Admin, Accounts (and optionally Referral Partner) | Medium |

### F. HRMS & Employees (`/hrms`)
| # | Notification | Trigger Event | Recipient(s) | Priority |
| :--- | :--- | :--- | :--- | :--- |
| 17 | **CNIC Expiry Alert (30 Days)** | 30 days before `employee_profiles.cnic_expiry_date` | Employee + Admin/HR | High |
| 18 | **Expense Submitted** | Employee submits an `Advance` or `Reimbursement` expense | Line Manager (Team Lead) | Medium |
| 19 | **Expense Approved by Line Manager** | Expense moves to `line_manager_approved` | Admin / Ops | Medium |
| 20 | **Expense Approved by Admin/Ops** | Expense moves to `admin_ops_approved` | Accounts | Medium |
| 21 | **Expense Settled / Rejected** | Expense moves to `accounts_settled` or `rejected` | Submitting Employee | Medium |
| 22 | **Asset Request Submitted** | Employee submits an Asset Request | Line Manager + Admin/Ops | Medium |
| 23 | **Asset Request Approved / Rejected** | Admin/Line Manager updates Asset Request status | Requesting Employee | Medium |
| 24 | **Quarterly Performance Review Published** | New `Q1`–`Q4` KPI/OKR review saved | Employee | Low |

### G. Tasks, Tickets & Queries
| # | Notification | Trigger Event | Recipient(s) | Priority |
| :--- | :--- | :--- | :--- | :--- |
| 25 | **Task Assigned / Due Soon** | Task assigned to user or due within 24 hours | Assigned User | Medium |
| 26 | **Service Ticket / Query Assigned** | New ticket or query logged & assigned | Assigned Agent / Team Lead | Medium |
| 27 | **Service Ticket / Query Resolved** | Ticket or query marked `resolved` | Requester / Employee | Low |
