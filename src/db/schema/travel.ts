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
    amount: numeric("amount", { precision: 15, scale: 2 }).notNull(),
    remarks: text("remarks"),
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
  totalAmount: numeric("total_amount", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  commissionPercentage: numeric("commission_percentage", {
    precision: 7,
    scale: 4,
  })
    .notNull()
    .default("0"),
  commissionApprovalRequired: boolean("commission_approval_required")
    .notNull()
    .default(false),
  commissionApprovedBy: uuid("commission_approved_by").references(
    () => profiles.id,
  ),
  commissionApprovedAt: timestamp("commission_approved_at", {
    withTimezone: true,
  }),
  notes: text("notes"),
  createdBy: uuid("created_by").references(() => profiles.id),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const travelPostingRows = pgTable("travel_posting_rows", {
  id: uuid("id").primaryKey().defaultRandom(),
  postingId: uuid("posting_id")
    .notNull()
    .references(() => travelPostings.id, { onDelete: "cascade" }),
  dealId: uuid("deal_id")
    .notNull()
    .references(() => deals.id, { onDelete: "cascade" }),
  passengerName: text("passenger_name").notNull(),
  passportNumber: text("passport_number"),
  destination: text("destination"),
  policyNumber: text("policy_number"),
  grossAmount: numeric("gross_amount", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  netAmount: numeric("net_amount", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  commissionPercentage: numeric("commission_percentage", {
    precision: 7,
    scale: 4,
  })
    .notNull()
    .default("0"),
  commissionApproval: boolean("commission_approval").notNull().default(false),
  transferStatus: text("transfer_status").notNull().default("pending"),
  transferredToDealId: uuid("transferred_to_deal_id").references(
    () => deals.id,
  ),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const dealPolicies = pgTable("deal_policies", {
  id: uuid("id").primaryKey().defaultRandom(),
  dealId: uuid("deal_id")
    .notNull()
    .references(() => deals.id, { onDelete: "cascade" }),
  coverNoteNumber: text("cover_note_number"),
  policyNumber: text("policy_number"),
  insuredName: text("insured_name"),
  grossPremium: numeric("gross_premium", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  netPremium: numeric("net_premium", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});
