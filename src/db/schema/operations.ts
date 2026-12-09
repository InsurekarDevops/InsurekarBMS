import {
  pgTable,
  uuid,
  text,
  numeric,
  integer,
  boolean,
  bigint,
  date,
  timestamp,
} from "drizzle-orm/pg-core";
import { profiles } from "./auth";
import { clients } from "./clients";

export const payrollRuns = pgTable("payroll_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: uuid("profile_id")
    .notNull()
    .references(() => profiles.id),
  periodYear: integer("period_year").notNull(),
  periodMonth: integer("period_month").notNull(),
  grossSalary: numeric("gross_salary", { precision: 14, scale: 2 }).notNull().default("0"),
  taxAmount: numeric("tax_amount", { precision: 14, scale: 2 }).notNull().default("0"),
  deductions: numeric("deductions", { precision: 14, scale: 2 }).notNull().default("0"),
  bonuses: numeric("bonuses", { precision: 14, scale: 2 }).notNull().default("0"),
  allowances: numeric("allowances", { precision: 14, scale: 2 }).notNull().default("0"),
  commissionAmount: numeric("commission_amount", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  reimbursementAmount: numeric("reimbursement_amount", {
    precision: 14,
    scale: 2,
  })
    .notNull()
    .default("0"),
  advanceDeduction: numeric("advance_deduction", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  netSalary: numeric("net_salary", { precision: 14, scale: 2 }).notNull().default("0"),
  status: text("status").notNull().default("pending"),
  approvedBy: uuid("approved_by").references(() => profiles.id),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  paymentMode: text("payment_mode"),
  transactionReference: text("transaction_reference"),
  notes: text("notes"),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const salaryRevisions = pgTable("salary_revisions", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: uuid("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  previousSalary: numeric("previous_salary", { precision: 14, scale: 2 }).notNull().default("0"),
  newSalary: numeric("new_salary", { precision: 14, scale: 2 }).notNull().default("0"),
  effectiveDate: date("effective_date").notNull(),
  reason: text("reason"),
  changedBy: uuid("changed_by").references(() => profiles.id),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const salaryAdvances = pgTable("salary_advances", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: uuid("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull().default("0"),
  monthlyDeduction: numeric("monthly_deduction", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  remainingBalance: numeric("remaining_balance", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  status: text("status").notNull().default("active"),
  reason: text("reason"),
  issuedDate: date("issued_date").notNull(),
  createdBy: uuid("created_by").references(() => profiles.id),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const expenseCategories = pgTable("expense_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  parentId: uuid("parent_id"),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  isSystem: boolean("is_system").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const expenses = pgTable("expenses", {
  id: uuid("id").primaryKey().defaultRandom(),
  expenseCode: text("expense_code").notNull(),
  categoryId: uuid("category_id").references(() => expenseCategories.id),
  subcategoryId: uuid("subcategory_id"),
  employeeExpenseId: uuid("employee_expense_id"),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull().default("0"),
  taxAmount: numeric("tax_amount", { precision: 14, scale: 2 }).notNull().default("0"),
  vendor: text("vendor"),
  invoiceNumber: text("invoice_number"),
  paymentMethod: text("payment_method"),
  paymentDate: date("payment_date"),
  expenseDate: date("expense_date").notNull(),
  attachmentUrl: text("attachment_url"),
  approvalStatus: text("approval_status").notNull().default("approved"),
  approvedBy: uuid("approved_by").references(() => profiles.id, { onDelete: "set null" }),
  createdBy: uuid("created_by").references(() => profiles.id, { onDelete: "set null" }),
  remarks: text("remarks"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const reimbursements = pgTable("reimbursements", {
  id: uuid("id").primaryKey().defaultRandom(),
  requestCode: text("request_code").notNull(),
  employeeId: uuid("employee_id")
    .notNull()
    .references(() => profiles.id),
  description: text("description").notNull(),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull().default("0"),
  expenseDate: date("expense_date").notNull(),
  status: text("status").notNull().default("submitted"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const underwritingRequests = pgTable("underwriting_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  requestNo: text("request_no"),
  clientId: uuid("client_id").references(() => clients.id),
  insuranceClass: text("insurance_class").notNull().default("other"),
  product: text("product"),
  agentId: uuid("agent_id").notNull(),
  teamId: uuid("team_id"),
  requestDate: date("request_date").notNull(),
  estimatedPremium: numeric("estimated_premium", { precision: 14, scale: 2 }).default("0"),
  status: text("status").notNull().default("draft"),
  paymentReceived: boolean("payment_received").notNull().default(false),
  policyNumber: text("policy_number"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  deletedBy: uuid("deleted_by"),
  deleteReason: text("delete_reason"),
});

export const dispatchRecords = pgTable("dispatch_records", {
  id: uuid("id").primaryKey().defaultRandom(),
  recordKind: text("record_kind").notNull().default("dispatched"),
  clientId: uuid("client_id").references(() => clients.id),
  clientName: text("client_name"),
  dispatchDate: date("dispatch_date").notNull(),
  trackingNumber: text("tracking_number"),
  documentStatus: text("document_status").notNull().default("dispatched"),
  documentType: text("document_type").notNull(),
  dispatcherName: text("dispatcher_name"),
  receiverName: text("receiver_name"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const refunds = pgTable("refunds", {
  id: uuid("id").primaryKey().defaultRandom(),
  srNo: bigint("sr_no", { mode: "number" }),
  name: text("name").notNull(),
  policyNo: text("policy_no").notNull(),
  agentName: text("agent_name"),
  premium: numeric("premium", { precision: 14, scale: 2 }).notNull().default("0"),
  doName: text("do_name"),
  doUserId: uuid("do_user_id"),
  refunded: numeric("refunded", { precision: 14, scale: 2 }).notNull().default("0"),
  status: text("status").notNull().default("not_paid"),
  refundProcessDate: date("refund_process_date"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
