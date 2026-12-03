import {
  pgTable,
  uuid,
  text,
  numeric,
  date,
  timestamp,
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
