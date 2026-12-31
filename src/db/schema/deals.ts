import {
  pgTable,
  uuid,
  text,
  boolean,
  numeric,
  integer,
  date,
  timestamp,
  index,
  uniqueIndex,
  jsonb,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { dealTypeEnum, policyTypeKindEnum } from "./enums";
import { profiles, teams } from "./auth";
import { clients } from "./clients";
import { dealStages, insuranceCompanies, insuranceTypes, leadSources } from "./master";

export const deals = pgTable(
  "deals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealNumber: text("deal_number").notNull(),
    submissionKey: text("submission_key"),
    dealType: dealTypeEnum("deal_type").notNull().default("fresh"),
    policyMode: text("policy_mode").notNull().default("conventional"),
    policyType: policyTypeKindEnum("policy_type").notNull().default("single"),
    policyNumber: text("policy_number"),
    coverNoteNumber: text("cover_note_number"),

    clientId: uuid("client_id").references(() => clients.id, {
      onDelete: "set null",
    }),
    stageId: uuid("stage_id").references(() => dealStages.id, {
      onDelete: "set null",
    }),
    sourceId: uuid("source_id").references(() => leadSources.id, {
      onDelete: "set null",
    }),
    insuranceCompanyId: uuid("insurance_company_id").references(() => insuranceCompanies.id, {
      onDelete: "set null",
    }),
    insuranceCompanyIdPayment: uuid("insurance_company_id_payment").references(
      () => insuranceCompanies.id,
      { onDelete: "set null" },
    ),
    insuranceTypeId: uuid("insurance_type_id").references(() => insuranceTypes.id, {
      onDelete: "set null",
    }),

    /** Attribution: originating DO vs supervisory Team Lead */
    assignedDoId: uuid("assigned_do_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    teamLeadId: uuid("team_lead_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),

    /** Financial metrics (numeric strings to prevent IEEE 754 float drift) */
    grossPremium: numeric("gross_premium", { precision: 14, scale: 2 }).notNull().default("0"),
    netPremium: numeric("net_premium", { precision: 14, scale: 2 }).notNull().default("0"),
    underwrittenPremium: numeric("underwritten_premium", {
      precision: 14,
      scale: 2,
    })
      .notNull()
      .default("0"),
    loading: numeric("loading", { precision: 14, scale: 2 }).notNull().default("0"),

    basePercentage: numeric("base_percentage", { precision: 7, scale: 4 }),
    basePremium: numeric("base_premium", { precision: 14, scale: 2 }),
    taggedPremiumPercentage: numeric("tagged_premium_percentage", {
      precision: 14,
      scale: 6,
    }),
    taggedPremium: numeric("tagged_premium", { precision: 14, scale: 2 }),
    taggedMonth: integer("tagged_month"),
    taggedYear: integer("tagged_year"),
    /** True when a user explicitly chose the tag month (not derived from a date). */
    taggedManually: boolean("tagged_manually").notNull().default(false),

    commissionPercentage: numeric("commission_percentage", {
      precision: 7,
      scale: 4,
    })
      .notNull()
      .default("0"),
    commissionBeforeTax: numeric("commission_before_tax", {
      precision: 14,
      scale: 2,
    }),
    commissionTax: numeric("commission_tax", { precision: 14, scale: 2 }),
    commissionAfterTax: numeric("commission_after_tax", {
      precision: 14,
      scale: 2,
    }),

    marketingBudgetPercentage: numeric("marketing_budget_percentage", {
      precision: 7,
      scale: 4,
    })
      .notNull()
      .default("0"),
    marketingBeforeTax: numeric("marketing_before_tax", {
      precision: 14,
      scale: 2,
    }),
    marketingTax: numeric("marketing_tax", { precision: 14, scale: 2 }),
    marketingAfterTax: numeric("marketing_after_tax", {
      precision: 14,
      scale: 2,
    }),

    b2bCommission: numeric("b2b_commission", { precision: 14, scale: 2 }).notNull().default("0"),
    b2bCommissionPercentage: numeric("b2b_commission_percentage", {
      precision: 7,
      scale: 4,
    })
      .notNull()
      .default("0"),
    b2bCommissionType: text("b2b_commission_type").notNull().default("fixed"),
    b2bTakerId: uuid("b2b_taker_id"),
    b2bTakerName: text("b2b_taker_name"),
    b2bTaxDeduct: boolean("b2b_tax_deduct").notNull().default(false),
    b2bTaxRate: numeric("b2b_tax_rate", { precision: 7, scale: 4 }).notNull().default("0"),
    b2bTaxAmount: numeric("b2b_tax_amount", { precision: 14, scale: 2 }).notNull().default("0"),
    b2bNetAmount: numeric("b2b_net_amount", { precision: 14, scale: 2 }).notNull().default("0"),
    b2bTransferStatus: text("b2b_transfer_status").notNull().default("pending"),
    b2bTransferDate: date("b2b_transfer_date"),

    incomePercentage: numeric("income_percentage", { precision: 14, scale: 6 }),
    totalIncome: numeric("total_income", { precision: 14, scale: 2 }),

    policyStartDate: date("policy_start_date"),
    policyEndDate: date("policy_end_date"),
    renewalDate: date("renewal_date"),
    /** Deal booking date / month (defaults to creation date; used for monthly reporting). */
    dealDate: date("deal_date"),
    paymentDestination: text("payment_destination").notNull().default("company"),
    paymentMode: text("payment_mode"),
    paymentSchedule: text("payment_schedule"),
    paymentYear: integer("payment_year"),
    paymentReceiveDate: date("payment_receive_date"),
    paymentProofUrl: text("payment_proof_url"),
    paymentRemarks: text("payment_remarks"),
    postingStatus: text("posting_status").notNull().default("pending"),
    receivedBy: text("received_by"),
    transactionReference: text("transaction_reference"),
    wonDate: date("won_date"),
    lostReason: text("lost_reason"),
    city: text("city"),
    notes: text("notes"),

    createdBy: uuid("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deletedBy: uuid("deleted_by"),
    deleteReason: text("delete_reason"),
  },
  (table) => [
    uniqueIndex("idx_deals_submission_key").on(table.submissionKey),
    index("idx_deals_team_created").on(table.teamId, table.createdAt),
    index("idx_deals_assigned_do_created").on(table.assignedDoId, table.createdAt),
    index("idx_deals_team_lead_created").on(table.teamLeadId, table.createdAt),
    index("idx_deals_client_stage").on(table.clientId, table.stageId),
    index("idx_deals_lead_source").on(table.sourceId),
    index("idx_deals_insurance_company").on(table.insuranceCompanyId),
    index("idx_deals_insurance_type").on(table.insuranceTypeId),
  ],
);

export const dealInstallments = pgTable(
  "deal_installments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealId: uuid("deal_id")
      .notNull()
      .references(() => deals.id, { onDelete: "cascade" }),
    installmentNumber: integer("installment_number").notNull(),
    label: text("label"),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull().default("0"),
    grossPremium: numeric("gross_premium", { precision: 14, scale: 2 }).notNull().default("0"),
    netPremium: numeric("net_premium", { precision: 14, scale: 2 }).notNull().default("0"),
    underwrittenAmount: numeric("underwritten_amount", {
      precision: 14,
      scale: 2,
    })
      .notNull()
      .default("0"),
    loading: numeric("loading", { precision: 14, scale: 2 }).notNull().default("0"),
    commission: numeric("commission", { precision: 14, scale: 2 }).notNull().default("0"),
    commissionPercentage: numeric("commission_percentage", {
      precision: 7,
      scale: 4,
    })
      .notNull()
      .default("0"),
    marketingBudget: numeric("marketing_budget", { precision: 14, scale: 2 })
      .notNull()
      .default("0"),
    b2bCommission: numeric("b2b_commission", { precision: 14, scale: 2 }).notNull().default("0"),
    b2bTakerName: text("b2b_taker_name"),
    paidAmount: numeric("paid_amount", { precision: 14, scale: 2 }).notNull().default("0"),
    paymentStatus: text("payment_status").notNull().default("pending"),
    dueDate: date("due_date"),
    paidDate: date("paid_date"),
    paymentReceiveDate: date("payment_receive_date"),
    paymentMode: text("payment_mode"),
    paymentRemarks: text("payment_remarks"),
    transactionReference: text("transaction_reference"),
    taggedMonth: integer("tagged_month"),
    taggedYear: integer("tagged_year"),
    /** True when a user explicitly chose the tag month (not derived from paid_date). */
    taggedManually: boolean("tagged_manually").notNull().default(false),
    collectionStatus: text("collection_status").notNull().default("due"),
    paymentDestination: text("payment_destination").notNull().default("company"),
    paymentReference: text("payment_reference"),
    marketingPercentage: numeric("marketing_percentage", {
      precision: 7,
      scale: 4,
    })
      .notNull()
      .default("0"),
    b2bCommissionType: text("b2b_commission_type").notNull().default("fixed"),
    b2bCommissionPercentage: numeric("b2b_commission_percentage", {
      precision: 7,
      scale: 4,
    })
      .notNull()
      .default("0"),
    receiptUrl: text("receipt_url"),
    createdBy: uuid("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_deal_installments_deal_status_due").on(
      table.dealId,
      table.paymentStatus,
      table.dueDate,
    ),
  ],
);

export const dealStageHistory = pgTable(
  "deal_stage_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealId: uuid("deal_id")
      .notNull()
      .references(() => deals.id, { onDelete: "cascade" }),
    fromStageId: uuid("from_stage_id"),
    toStageId: uuid("to_stage_id").notNull(),
    changedBy: uuid("changed_by"),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("idx_deal_stage_history_deal").on(table.dealId)],
);

export const dealDocuments = pgTable(
  "deal_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealId: uuid("deal_id")
      .notNull()
      .references(() => deals.id, { onDelete: "cascade" }),
    clientId: uuid("client_id"),
    fileName: text("file_name").notNull(),
    storagePath: text("storage_path").notNull(),
    docType: text("doc_type").notNull(),
    uploadedBy: uuid("uploaded_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deletedBy: uuid("deleted_by"),
    storageProvider: text("storage_provider"),
    r2Bucket: text("r2_bucket"),
    r2Key: text("r2_key"),
  },
  (table) => [index("idx_deal_documents_deal").on(table.dealId)],
);

/** Outbound/logged client emails. Mirrors the Supabase `email_history` table. */
export const emailHistory = pgTable(
  "email_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealId: uuid("deal_id").references(() => deals.id, { onDelete: "set null" }),
    invoiceId: uuid("invoice_id"),
    clientId: uuid("client_id").references(() => clients.id, { onDelete: "set null" }),
    recipient: text("recipient").notNull(),
    subject: text("subject").notNull(),
    body: text("body"),
    sentBy: uuid("sent_by"),
    status: text("status").notNull().default("sent"),
    attachments: jsonb("attachments").notNull().default(sql`'[]'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_email_history_deal").on(table.dealId),
    index("idx_email_history_created").on(table.createdAt),
  ],
);

export const dealStageRemarks = pgTable("deal_stage_remarks", {
  id: uuid("id").primaryKey().defaultRandom(),
  dealId: uuid("deal_id")
    .notNull()
    .references(() => deals.id, { onDelete: "cascade" }),
  stageId: uuid("stage_id").references(() => dealStages.id, {
    onDelete: "set null",
  }),
  remark: text("remark").notNull(),
  createdBy: uuid("created_by").references(() => profiles.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
