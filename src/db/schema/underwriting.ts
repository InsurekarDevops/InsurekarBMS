import {
  pgTable,
  uuid,
  text,
  boolean,
  numeric,
  integer,
  timestamp,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { profiles } from "./auth";
import { clients } from "./clients";
import { insuranceCompanies } from "./master";

export const underwritingRequests = pgTable(
  "underwriting_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestNo: text("request_no").notNull().unique(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    insuranceClass: text("insurance_class").notNull(),
    variant: text("variant"),
    insurerId: uuid("insurer_id").references(() => insuranceCompanies.id, {
      onDelete: "set null",
    }),
    product: text("product"),
    estimatedPremium: numeric("estimated_premium", { precision: 15, scale: 2 }),
    premium: numeric("premium", { precision: 15, scale: 2 }),
    status: text("status").notNull().default("pending"),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "set null" }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    rejectedAt: timestamp("rejected_at", { withTimezone: true }),
    rejectionReason: text("rejection_reason"),
    notes: text("notes"),
    createdBy: uuid("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("idx_underwriting_request_no").on(table.requestNo),
    index("idx_underwriting_agent_status").on(table.agentId, table.status),
    index("idx_underwriting_client").on(table.clientId),
    index("idx_underwriting_insurance_class").on(table.insuranceClass),
  ],
);

export const underwritingRequirementTemplates = pgTable(
  "underwriting_requirement_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    insuranceClass: text("insurance_class").notNull(),
    variant: text("variant"),
    label: text("label").notNull(),
    mandatory: boolean("mandatory").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("idx_underwriting_templates_class_variant").on(
      table.insuranceClass,
      table.variant,
    ),
  ],
);

export const underwritingDocuments = pgTable(
  "underwriting_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => underwritingRequests.id, { onDelete: "cascade" }),
    requirementLabel: text("requirement_label").notNull(),
    fileUrl: text("file_url").notNull(),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    uploadedBy: uuid("uploaded_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "set null" }),
  },
  (table) => [index("idx_underwriting_documents_request").on(table.requestId)],
);
