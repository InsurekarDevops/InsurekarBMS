import {
  pgTable,
  uuid,
  text,
  boolean,
  integer,
  numeric,
  date,
  timestamp,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { appRoleEnum } from "./enums";

export const teams = pgTable("teams", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  location: text("location").notNull().default(""),
  leadId: uuid("lead_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const profiles = pgTable(
  "profiles",
  {
    id: uuid("id").primaryKey(),
    /** Maps Clerk Headless Auth User ID (`user_2...`) to internal profile UUID */
    clerkUserId: text("clerk_user_id"),
    email: text("email").notNull(),
    fullName: text("full_name").notNull().default(""),
    phone: text("phone"),
    department: text("department"),
    designation: text("designation"),
    gender: text("gender"),
    staffGrade: text("staff_grade"),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    branchId: uuid("branch_id"),
    commissionSharePercentage: numeric("commission_share_percentage", {
      precision: 7,
      scale: 4,
    })
      .notNull()
      .default("0"),
    monthlySalary: numeric("monthly_salary", { precision: 14, scale: 2 }),
    defaultAllowances: numeric("default_allowances", { precision: 14, scale: 2 }),
    defaultDeductions: numeric("default_deductions", { precision: 14, scale: 2 }),
    salaryTaxPercentage: numeric("salary_tax_percentage", {
      precision: 7,
      scale: 4,
    }),
    employmentStatus: text("employment_status"),
    joiningDate: date("joining_date"),
    cnicNumber: text("cnic_number"),
    cnicExpiryDate: date("cnic_expiry_date"),
    dateOfBirth: date("date_of_birth"),
    address: text("address"),
    emergencyContact: text("emergency_contact"),
    profilePictureUrl: text("profile_picture_url"),
    bankName: text("bank_name"),
    accountTitle: text("account_title"),
    iban: text("iban"),
    isLocked: boolean("is_locked").notNull().default(false),
    mustResetPassword: boolean("must_reset_password").notNull().default(false),
    cnicReminderSentAt: timestamp("cnic_reminder_sent_at", { withTimezone: true }),
    /** Annual target split into 12 `user_targets` rows for `yearlyTargetYear`. */
    yearlyTarget: numeric("yearly_target", { precision: 14, scale: 2 }),
    yearlyTargetYear: integer("yearly_target_year"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("idx_profiles_clerk_user_id").on(table.clerkUserId),
    uniqueIndex("uq_profiles_active_email")
      .on(sql`lower(btrim(${table.email}))`)
      .where(sql`employment_status IS DISTINCT FROM 'terminated'`),
    index("idx_profiles_team_id").on(table.teamId),
    index("idx_profiles_branch_id").on(table.branchId),
  ],
);

export const userRoles = pgTable(
  "user_roles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    role: appRoleEnum("role").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("uq_user_roles_user_id").on(table.userId)],
);

export const userTargets = pgTable(
  "user_targets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    periodMonth: date("period_month").notNull(),
    targetAmount: numeric("target_amount", { precision: 14, scale: 2 }).notNull(),
    createdBy: uuid("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("idx_user_targets_user_period").on(table.userId, table.periodMonth)],
);

export const employeeDocuments = pgTable("employee_documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: uuid("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  docType: text("doc_type").notNull(),
  fileName: text("file_name").notNull(),
  fileSizeBytes: integer("file_size_bytes").notNull().default(0),
  storagePath: text("storage_path").notNull(),
  uploadedBy: uuid("uploaded_by").references(() => profiles.id),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const employeeDependents = pgTable("employee_dependents", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: uuid("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  fullName: text("full_name").notNull(),
  relationship: text("relationship").notNull(),
  cnicNumber: text("cnic_number"),
  dateOfBirth: date("date_of_birth"),
  phone: text("phone"),
  emergencyPhone: text("emergency_phone"),
  isEmergencyContact: boolean("is_emergency_contact").notNull().default(false),
  isNominee: boolean("is_nominee").notNull().default(false),
  nomineeSharePercentage: numeric("nominee_share_percentage", {
    precision: 5,
    scale: 2,
  })
    .notNull()
    .default("0"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
