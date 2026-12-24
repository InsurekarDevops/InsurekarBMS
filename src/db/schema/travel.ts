import {
  pgTable,
  uuid,
  text,
  numeric,
  date,
  timestamp,
  boolean,
  index,
} from "drizzle-orm/pg-core";
import { deals } from "./deals";
import { profiles } from "./auth";

export const travelTransfers = pgTable(
  "travel_transfers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealId: uuid("deal_id")
      .notNull()
      .references(() => deals.id, { onDelete: "cascade" }),
    transferDate: date("transfer_date").notNull(),
    transferMode: text("transfer_mode").notNull(),
    transferRef: text("transfer_ref"),
    bankName: text("bank_name"),
    agent: text("agent"),
    amount: numeric("amount", { precision: 15, scale: 2 }).notNull(),
    remarks: text("remarks"),
    /** `company` = paid to company (receivable in Accounts); `insurance_company` = paid directly to insurer. */
    paymentDestination: text("payment_destination").notNull().default("company"),
    paymentProofUrl: text("payment_proof_url"),
    createdBy: uuid("created_by").references(() => profiles.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deletedBy: uuid("deleted_by"),
    deleteReason: text("delete_reason"),
  },
  (table) => [
    index("idx_travel_transfers_deal").on(table.dealId),
    index("idx_travel_transfers_date").on(table.transferDate),
  ],
);

export const travelPostings = pgTable("travel_postings", {
  id: uuid("id").primaryKey().defaultRandom(),
  dealId: uuid("deal_id")
    .notNull()
    .unique()
    .references(() => deals.id, { onDelete: "cascade" }),
  totalPolicyAmount: numeric("total_policy_amount", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  totalPostingAmount: numeric("total_posting_amount", {
    precision: 14,
    scale: 2,
  })
    .notNull()
    .default("0"),
  postingFrom: date("posting_from"),
  postingTo: date("posting_to"),
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

/**
 * Private Admin/Management delivery tracking for a travel posting. Kept apart
 * from `travel_postings` so a DO can never read or write the sent flag
 * (migration 0005 owns the table, policies and trigger).
 */
export const travelPostingDeliveryStatus = pgTable("travel_posting_delivery_status", {
  postingId: uuid("posting_id")
    .primaryKey()
    .references(() => travelPostings.id, { onDelete: "cascade" }),
  sentStatus: text("sent_status").notNull().default("unsent"),
  updatedBy: uuid("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const travelPostingRows = pgTable("travel_posting_rows", {
  id: uuid("id").primaryKey().defaultRandom(),
  postingId: uuid("posting_id")
    .notNull()
    .references(() => travelPostings.id, { onDelete: "cascade" }),
  srNo: numeric("sr_no"),
  travelAgent: text("travel_agent"),
  dateIssued: date("date_issued"),
  policyNumber: text("policy_number"),
  premium: numeric("premium", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  commissionPercentage: numeric("commission_percentage", {
    precision: 7,
    scale: 4,
  })
    .notNull()
    .default("0"),
  payableCompany: numeric("payable_company", { precision: 14, scale: 2 }),
  agentName: text("agent_name"),
  companyId: uuid("company_id"),
  remarks: text("remarks"),
  payableOwn: numeric("payable_own", { precision: 14, scale: 2 }),
  payableInsurance: numeric("payable_insurance", { precision: 14, scale: 2 }),
  commissionApproval: boolean("commission_approval").notNull().default(false),
  commissionApprovalBy: uuid("commission_approval_by").references(
    () => profiles.id,
  ),
  commissionApprovalAt: timestamp("commission_approval_at", {
    withTimezone: true,
  }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const dealPolicies = pgTable("deal_policies", {
  id: uuid("id").primaryKey().defaultRandom(),
  dealId: uuid("deal_id")
    .notNull()
    .references(() => deals.id, { onDelete: "cascade" }),
  rowNumber: numeric("row_number"),
  coverNoteNumber: text("cover_note_number"),
  policyNumber: text("policy_number"),
  grossPremium: numeric("gross_premium", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  netPremium: numeric("net_premium", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  remarks: text("remarks"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});


export const travelPostingTransfers = pgTable("travel_posting_transfers", {
  id: uuid("id").primaryKey().defaultRandom(),
  postingId: uuid("posting_id")
    .notNull()
    .references(() => travelPostings.id, { onDelete: "cascade" }),
  srNo: numeric("sr_no"),
  transferDate: date("transfer_date"),
  bankName: text("bank_name"),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull().default("0"),
  tid: text("tid"),
  agent: text("agent"),
  remarks: text("remarks"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  agentPaymentDestination: boolean("agent_payment_destination"),
  paymentDestination: text("payment_destination").notNull().default("company"),
});
