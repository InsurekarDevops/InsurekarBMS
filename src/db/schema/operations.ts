import {
  pgTable,
  uuid,
  text,
  numeric,
  integer,
  boolean,
  bigint,
  date,
  doublePrecision,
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
  reimbursementId: uuid("reimbursement_id"),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull().default("0"),
  taxAmount: numeric("tax_amount", { precision: 14, scale: 2 }).notNull().default("0"),
  vendor: text("vendor"),
  invoiceNumber: text("invoice_number"),
  paymentMethod: text("payment_method"),
  paymentDate: date("payment_date"),
  expenseDate: date("expense_date").notNull(),
  attachmentUrl: text("attachment_url"),
  paymentProofUrl: text("payment_proof_url"),
  partialReason: text("partial_reason"),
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
  categoryId: uuid("category_id"),
  description: text("description").notNull(),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull().default("0"),
  expenseDate: date("expense_date").notNull(),
  attachmentUrl: text("attachment_url"),
  remarks: text("remarks"),
  partialReason: text("partial_reason"),
  status: text("status").notNull().default("submitted"),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).defaultNow(),
  reviewedBy: uuid("reviewed_by"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  rejectionReason: text("rejection_reason"),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  paidBy: uuid("paid_by"),
  paymentMethod: text("payment_method"),
  paymentReference: text("payment_reference"),
  createdBy: uuid("created_by").references(() => profiles.id),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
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
  description: text("description"),
  dispatcherName: text("dispatcher_name"),
  receiverName: text("receiver_name"),
  cardCount: integer("card_count"),
  chequeNumber: text("cheque_number"),
  chequePayee: text("cheque_payee"),
  chequeAmount: numeric("cheque_amount", { precision: 14, scale: 2 }),
  chequeStatus: text("cheque_status"),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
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

/**
 * Free-text note per refund (one row per refund). The table, its trigger and
 * its permission policy already exist in PostgreSQL (migration 0006); the
 * declaration here is what lets the app read/write it through Drizzle.
 */
export const refundRemarks = pgTable("refund_remarks", {
  refundId: uuid("refund_id")
    .primaryKey()
    .references(() => refunds.id, { onDelete: "cascade" }),
  remarks: text("remarks"),
  updatedBy: uuid("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Uploaded refund proofs (refusal letter / policy document). Storage paths are
 * `<refundId>/<documentType>/<file>` per migration 0007.
 */
export const refundDocuments = pgTable("refund_documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  refundId: uuid("refund_id")
    .notNull()
    .references(() => refunds.id, { onDelete: "cascade" }),
  documentType: text("document_type").notNull(),
  fileName: text("file_name").notNull(),
  storagePath: text("storage_path").notNull(),
  uploadedBy: uuid("uploaded_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});


export const exGratiaPayments = pgTable("ex_gratia_payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  employeeId: uuid("employee_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  dealId: uuid("deal_id"),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull().default("0"),
  paymentDate: date("payment_date").notNull(),
  reason: text("reason"),
  createdBy: uuid("created_by").references(() => profiles.id),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const travelCommissionSettings = pgTable("travel_commission_settings", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull().unique(),
  payableCommissionPct: numeric("payable_commission_pct", {
    precision: 7,
    scale: 4,
  })
    .notNull()
    .default("0"),
  notes: text("notes"),
  updatedBy: uuid("updated_by").references(() => profiles.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const travelExcessPayments = pgTable("travel_excess_payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  dealId: uuid("deal_id").notNull(),
  clientId: uuid("client_id"),
  postingId: uuid("posting_id"),
  excessAmount: numeric("excess_amount", { precision: 14, scale: 2 }).notNull().default("0"),
  disposition: text("disposition").notNull(), // 'carry_forward' | 'add_to_loading'
  notes: text("notes"),
  consumedByDealId: uuid("consumed_by_deal_id"),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
  createdBy: uuid("created_by").references(() => profiles.id),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});


export const branches = pgTable("branches", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  city: text("city"),
  address: text("address"),
  latitude: doublePrecision("latitude").notNull(),
  longitude: doublePrecision("longitude").notNull(),
  radiusMeters: integer("radius_meters").notNull().default(175),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});


export const attendanceRecords = pgTable("attendance_records", {
  id: uuid("id").primaryKey().defaultRandom(),
  employeeId: uuid("employee_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "restrict" }),
  attendanceDate: date("attendance_date").notNull(),
  clockInAt: timestamp("clock_in_at", { withTimezone: true }).defaultNow().notNull(),
  branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
  branchName: text("branch_name"),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  accuracyMeters: doublePrecision("accuracy_meters"),
  distanceMeters: doublePrecision("distance_meters"),
  verificationStatus: text("verification_status").notNull().default("verified_in_zone"),
  publicIp: text("public_ip"),
  userAgent: text("user_agent"),
  snapshotR2Key: text("snapshot_r2_key"),
  snapshotSha256: text("snapshot_sha256"),
  snapshotPurgedAt: timestamp("snapshot_purged_at", { withTimezone: true }),
  prevHash: text("prev_hash").notNull().default("GENESIS"),
  recordHash: text("record_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const attendanceCorrections = pgTable("attendance_corrections", {
  id: uuid("id").primaryKey().defaultRandom(),
  attendanceRecordId: uuid("attendance_record_id")
    .notNull()
    .references(() => attendanceRecords.id, { onDelete: "cascade" }),
  correctedBy: uuid("corrected_by")
    .notNull()
    .references(() => profiles.id),
  reason: text("reason").notNull(),
  previousStatus: text("previous_status").notNull(),
  newStatus: text("new_status").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const attendanceAccessLogs = pgTable("attendance_access_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  actorId: uuid("actor_id")
    .notNull()
    .references(() => profiles.id),
  action: text("action").notNull(),
  attendanceRecordId: uuid("attendance_record_id").references(() => attendanceRecords.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Admin/Management-only absence marks for days with no clock-in record.
 * Append-only: the newest row per (employee_id, attendance_date) is effective,
 * and a clock-in record for the same day always takes precedence.
 */
export const attendanceAbsenceMarks = pgTable("attendance_absence_marks", {
  id: uuid("id").primaryKey().defaultRandom(),
  employeeId: uuid("employee_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "restrict" }),
  attendanceDate: date("attendance_date").notNull(),
  status: text("status").notNull(),
  reason: text("reason").notNull(),
  markedBy: uuid("marked_by")
    .notNull()
    .references(() => profiles.id),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
