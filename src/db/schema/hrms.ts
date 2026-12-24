import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { profiles } from "./auth";
import { deals } from "./deals";

export const referralPartners = pgTable("referral_partners", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  phone: text("phone"),
  email: text("email"),
  defaultCommissionType: text("default_commission_type").notNull().default("fixed"),
  defaultCommissionValue: numeric("default_commission_value", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  notes: text("notes"),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const employeeProfiles = pgTable("employee_profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: uuid("profile_id")
    .notNull()
    .unique()
    .references(() => profiles.id, { onDelete: "cascade" }),
  employeeCode: text("employee_code"),
  department: text("department"),
  station: text("station"),
  joiningDate: date("joining_date"),
  cnicNumber: text("cnic_number"),
  cnicExpiryDate: date("cnic_expiry_date"),
  emergencyContactName: text("emergency_contact_name"),
  emergencyContactPhone: text("emergency_contact_phone"),
  baseSalary: numeric("base_salary", { precision: 14, scale: 2 }).notNull().default("0"),
  medicalAllowance: numeric("medical_allowance", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  fuelAllowance: numeric("fuel_allowance", { precision: 14, scale: 2 }).notNull().default("0"),
  foodAccommodationAllowance: numeric("food_accommodation_allowance", {
    precision: 14,
    scale: 2,
  })
    .notNull()
    .default("0"),
  eobiDeduction: numeric("eobi_deduction", { precision: 14, scale: 2 }).notNull().default("0"),
  taxDeduction: numeric("tax_deduction", { precision: 14, scale: 2 }).notNull().default("0"),
  pfDeduction: numeric("pf_deduction", { precision: 14, scale: 2 }).notNull().default("0"),
  bankName: text("bank_name"),
  bankAccountTitle: text("bank_account_title"),
  bankAccountNumber: text("bank_account_number"),
  bankIban: text("bank_iban"),
  probationEndDate: date("probation_end_date"),
  confirmationDate: date("confirmation_date"),
  exitDate: date("exit_date"),
  exitReason: text("exit_reason"),
  clearanceStatus: text("clearance_status").notNull().default("not_required"),
  lineManagerId: uuid("line_manager_id").references(() => profiles.id, { onDelete: "set null" }),
  hierarchyOrder: integer("hierarchy_order"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const employeeExpenses = pgTable("employee_expenses", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: uuid("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  expenseType: text("expense_type").notNull(),
  projectTag: text("project_tag").notNull(),
  expenseCategoryId: uuid("expense_category_id"),
  dealId: uuid("deal_id").references(() => deals.id, { onDelete: "set null" }),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
  description: text("description"),
  billUrl: text("bill_url"),
  billName: text("bill_name"),
  receiptUrl: text("receipt_url"),
  receiptName: text("receipt_name"),
  status: text("status").notNull().default("submitted"),
  rejectionReason: text("rejection_reason"),
  lineManagerApprovedBy: uuid("line_manager_approved_by"),
  lineManagerApprovedAt: timestamp("line_manager_approved_at", { withTimezone: true }),
  adminOpsApprovedBy: uuid("admin_ops_approved_by"),
  adminOpsApprovedAt: timestamp("admin_ops_approved_at", { withTimezone: true }),
  accountsSettledBy: uuid("accounts_settled_by"),
  accountsSettledAt: timestamp("accounts_settled_at", { withTimezone: true }),
  accountsNotes: text("accounts_notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/** Append-only audit trail for employee expense actions (submit/edit/approve/receipt). */
export const employeeExpenseEvents = pgTable("employee_expense_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  expenseId: uuid("expense_id").references(() => employeeExpenses.id, { onDelete: "set null" }),
  profileId: uuid("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  actorId: uuid("actor_id").references(() => profiles.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  details: text("details"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const employeeLoansPerks = pgTable("employee_loans_perks", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: uuid("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  entryType: text("entry_type").notNull(),
  title: text("title").notNull(),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull().default("0"),
  monthlyDeduction: numeric("monthly_deduction", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  remainingBalance: numeric("remaining_balance", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  isActive: boolean("is_active").notNull().default(true),
  notes: text("notes"),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const hrmsPayrollRuns = pgTable(
  "hrms_payroll_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    month: integer("month").notNull(),
    year: integer("year").notNull(),
    status: text("status").notNull().default("draft"),
    notes: text("notes"),
    createdBy: uuid("created_by"),
    approvedBy: uuid("approved_by"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("uq_hrms_payroll_runs_month_year").on(table.month, table.year)],
);

export const payslips = pgTable(
  "hrms_payslips",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => hrmsPayrollRuns.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    baseSalary: numeric("base_salary", { precision: 14, scale: 2 }).notNull().default("0"),
    allowances: numeric("allowances", { precision: 14, scale: 2 }).notNull().default("0"),
    otHours: numeric("ot_hours", { precision: 8, scale: 2 }).notNull().default("0"),
    otAllowance: numeric("ot_allowance", { precision: 14, scale: 2 }).notNull().default("0"),
    medicalAllowance: numeric("medical_allowance", { precision: 14, scale: 2 }).notNull().default("0"),
    fuelAllowance: numeric("fuel_allowance", { precision: 14, scale: 2 }).notNull().default("0"),
    foodAccommodationAllowance: numeric("food_accommodation_allowance", {
      precision: 14,
      scale: 2,
    })
      .notNull()
      .default("0"),
    arrearsAllowance: numeric("arrears_allowance", { precision: 14, scale: 2 })
      .notNull()
      .default("0"),
    grossPay: numeric("gross_pay", { precision: 14, scale: 2 }).notNull().default("0"),
    workingDays: integer("working_days").notNull().default(0),
    absentDays: numeric("absent_days", { precision: 5, scale: 1 }).notNull().default("0"),
    perDayRate: numeric("per_day_rate", { precision: 14, scale: 2 }).notNull().default("0"),
    absentDeduction: numeric("absent_deduction", { precision: 14, scale: 2 })
      .notNull()
      .default("0"),
    loanDeduction: numeric("loan_deduction", { precision: 14, scale: 2 }).notNull().default("0"),
    eobiDeduction: numeric("eobi_deduction", { precision: 14, scale: 2 }).notNull().default("0"),
    taxDeduction: numeric("tax_deduction", { precision: 14, scale: 2 }).notNull().default("0"),
    extraIncomeTax: numeric("extra_income_tax", { precision: 14, scale: 2 }).notNull().default("0"),
    pfDeduction: numeric("pf_deduction", { precision: 14, scale: 2 }).notNull().default("0"),
    assetBuybackDeduction: numeric("asset_buyback_deduction", { precision: 14, scale: 2 })
      .notNull()
      .default("0"),
    advanceSalaryDeduction: numeric("advance_salary_deduction", { precision: 14, scale: 2 })
      .notNull()
      .default("0"),
    otherDeductions: numeric("other_deductions", { precision: 14, scale: 2 })
      .notNull()
      .default("0"),
    extraIncome: numeric("extra_income", { precision: 14, scale: 2 }).notNull().default("0"),
    monthlyBonus: numeric("monthly_bonus", { precision: 14, scale: 2 }).notNull().default("0"),
    netPay: numeric("net_pay", { precision: 14, scale: 2 }).notNull().default("0"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("uq_payslips_run_profile").on(table.runId, table.profileId)],
);

export const assetRequests = pgTable("asset_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: uuid("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  assetCategory: text("asset_category").notNull(),
  assetCode: text("asset_code"),
  serialNumber: text("serial_number"),
  imeiNumber: text("imei_number"),
  chassisNumber: text("chassis_number"),
  registrationNumber: text("registration_number"),
  justification: text("justification").notNull(),
  urgency: text("urgency").notNull().default("medium"),
  status: text("status").notNull().default("pending"),
  assetId: uuid("asset_id").references(() => assets.id, { onDelete: "set null" }),
  approvedBy: uuid("approved_by"),
  adminNotes: text("admin_notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const performanceReviews = pgTable(
  "performance_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    quarter: text("quarter").notNull(),
    reviewYear: integer("review_year").notNull(),
    kpis: jsonb("kpis").notNull().default([]),
    okrs: jsonb("okrs").notNull().default([]),
    overallScore: numeric("overall_score", { precision: 5, scale: 2 }).notNull().default("0"),
    selfScore: numeric("self_score", { precision: 5, scale: 2 }).notNull().default("0"),
    cycleStatus: text("cycle_status").notNull().default("draft"),
    reviewerNotes: text("reviewer_notes"),
    reviewedBy: uuid("reviewed_by"),
    finalizedBy: uuid("finalized_by"),
    finalizedAt: timestamp("finalized_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("uq_performance_reviews_profile_period").on(
      table.profileId,
      table.quarter,
      table.reviewYear,
    ),
  ],
);

/**
 * Editable SLA targets for **employee queries** (`query_logs`), kept separate
 * from `ticket_sla_settings` so ticket targets can never change query due dates.
 * `department = null` is the global default; a department row overrides it.
 */
export const querySlaSettings = pgTable(
  "query_sla_settings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    department: text("department"),
    priority: text("priority").notNull(),
    hours: numeric("hours", { precision: 6, scale: 2 }).notNull().default("72"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("query_sla_priority_default").on(table.priority).where(sql`department is null`),
    uniqueIndex("query_sla_priority_department").on(table.priority, table.department),
  ],
);

export const queryLogs = pgTable("query_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: uuid("profile_id").references(() => profiles.id, { onDelete: "set null" }),
  subject: text("subject").notNull(),
  category: text("category").notNull().default("general"),
  department: text("department").notNull().default("operations"),
  priority: text("priority").notNull().default("medium"),
  status: text("status").notNull().default("open"),
  assignedTo: uuid("assigned_to").references(() => profiles.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  firstResponseAt: timestamp("first_response_at", { withTimezone: true }),
  dueAt: timestamp("due_at", { withTimezone: true }),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  resolutionNotes: text("resolution_notes"),
  resolutionCategory: text("resolution_category"),
  reopenedCount: integer("reopened_count").notNull().default(0),
});

/** Threaded responses on an employee query (requester + responding department). */
export const queryLogMessages = pgTable("query_log_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  queryId: uuid("query_id")
    .notNull()
    .references(() => queryLogs.id, { onDelete: "cascade" }),
  authorId: uuid("author_id").references(() => profiles.id, { onDelete: "set null" }),
  message: text("message").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/** Company asset register (relational replacement for the old JSON blob). */
export const assets = pgTable("assets", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  category: text("category"),
  assetCode: text("asset_code"),
  serialNumber: text("serial_number"),
  imeiNumber: text("imei_number"),
  chassisNumber: text("chassis_number"),
  registrationNumber: text("registration_number"),
  assignedTo: uuid("assigned_to").references(() => profiles.id, { onDelete: "set null" }),
  location: text("location"),
  purchaseDate: date("purchase_date").notNull().defaultNow(),
  purchaseCost: numeric("purchase_cost", { precision: 14, scale: 2 }).notNull().default("0"),
  salvageValue: numeric("salvage_value", { precision: 14, scale: 2 }).notNull().default("0"),
  usefulLifeYears: integer("useful_life_years").notNull().default(5),
  depreciationMethod: text("depreciation_method").notNull().default("straight_line"),
  status: text("status").notNull().default("active"),
  notes: text("notes"),
  createdBy: uuid("created_by").references(() => profiles.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/** Assignment history for company assets (allotment / return trail). */
export const assetAssignments = pgTable("asset_assignments", {
  id: uuid("id").primaryKey().defaultRandom(),
  assetId: uuid("asset_id")
    .notNull()
    .references(() => assets.id, { onDelete: "cascade" }),
  profileId: uuid("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  assignedBy: uuid("assigned_by").references(() => profiles.id, { onDelete: "set null" }),
  assignedAt: timestamp("assigned_at", { withTimezone: true }).defaultNow().notNull(),
  returnedAt: timestamp("returned_at", { withTimezone: true }),
  returnCondition: text("return_condition"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const leavePolicies = pgTable("leave_policies", {
  id: uuid("id").primaryKey().defaultRandom(),
  leaveType: text("leave_type").notNull().unique(),
  annualQuota: integer("annual_quota").notNull().default(14),
  carryForwardMax: integer("carry_forward_max").notNull().default(0),
  requiresApproval: boolean("requires_approval").notNull().default(true),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const leaveRequests = pgTable("leave_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: uuid("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  leaveType: text("leave_type").notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  days: numeric("days", { precision: 5, scale: 1 }).notNull().default("1"),
  reason: text("reason"),
  status: text("status").notNull().default("pending"),
  reviewedBy: uuid("reviewed_by").references(() => profiles.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewNotes: text("review_notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const finalSettlements = pgTable("final_settlements", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: uuid("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  resignationDate: date("resignation_date"),
  lastWorkingDay: date("last_working_day").notNull(),
  settlementMonth: integer("settlement_month").notNull(),
  settlementYear: integer("settlement_year").notNull(),
  pendingSalary: numeric("pending_salary", { precision: 14, scale: 2 }).notNull().default("0"),
  leaveEncashment: numeric("leave_encashment", { precision: 14, scale: 2 }).notNull().default("0"),
  pfPayable: numeric("pf_payable", { precision: 14, scale: 2 }).notNull().default("0"),
  otherDues: numeric("other_dues", { precision: 14, scale: 2 }).notNull().default("0"),
  loanRecovery: numeric("loan_recovery", { precision: 14, scale: 2 }).notNull().default("0"),
  advanceRecovery: numeric("advance_recovery", { precision: 14, scale: 2 }).notNull().default("0"),
  assetRecovery: numeric("asset_recovery", { precision: 14, scale: 2 }).notNull().default("0"),
  otherDeductions: numeric("other_deductions", { precision: 14, scale: 2 }).notNull().default("0"),
  netSettlement: numeric("net_settlement", { precision: 14, scale: 2 }).notNull().default("0"),
  status: text("status").notNull().default("draft"),
  notes: text("notes"),
  createdBy: uuid("created_by").references(() => profiles.id, { onDelete: "set null" }),
  approvedBy: uuid("approved_by").references(() => profiles.id, { onDelete: "set null" }),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
