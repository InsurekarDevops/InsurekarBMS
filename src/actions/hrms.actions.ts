"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  assetRequests,
  employeeAttendance,
  employeeDependents,
  employeeExpenses,
  employeeLoansPerks,
  employeeProfiles,
  performanceReviews,
  profiles,
  queryLogs,
  referralPartners,
} from "@/db/schema";
import {
  assertManagementOrAdmin,
  assertTeamLeadOrAbove,
  requireSession,
} from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

const MoneySchema = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,2})?$/, "Validation: Enter a valid numeric amount")
  .default("0");

export async function createReferralPartnerAction(input: {
  name: string;
  phone?: string;
  email?: string;
  defaultCommissionType?: "fixed" | "percentage";
  defaultCommissionValue?: string;
  notes?: string;
}) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const parsed = z
      .object({
        name: z.string().trim().min(1, "Validation: Partner name is required").max(160),
        phone: z.string().trim().max(40).optional(),
        email: z.string().trim().email().optional().or(z.literal("")),
        defaultCommissionType: z.enum(["fixed", "percentage"]).default("fixed"),
        defaultCommissionValue: MoneySchema,
        notes: z.string().trim().max(500).optional(),
      })
      .parse(input);

    const [partner] = await db
      .insert(referralPartners)
      .values({
        name: parsed.name,
        phone: parsed.phone || null,
        email: parsed.email || null,
        defaultCommissionType: parsed.defaultCommissionType,
        defaultCommissionValue: parsed.defaultCommissionValue,
        notes: parsed.notes || null,
        createdBy: session.profileId,
      })
      .returning();

    revalidatePath("/leads/referral");
    return partner;
  });
}

export async function allotReferralCommissionAction(input: {
  leadId: string;
  commissionAmount: string;
}) {
  return safeActionHandler(async () => {
    await assertManagementOrAdmin();
    const parsed = z
      .object({
        leadId: z.string().uuid("Validation: Invalid lead ID"),
        commissionAmount: MoneySchema,
      })
      .parse(input);

    await db.execute(
      sql`UPDATE public.referral_leads SET referral_commission_amount = ${parsed.commissionAmount}, updated_at = now() WHERE id = ${parsed.leadId}`,
    );

    revalidatePath("/leads/referral");
    return { allotted: true };
  });
}

export async function upsertEmployeeProfileAction(input: {
  profileId: string;
  fullName?: string;
  phone?: string;
  designation?: string;
  employeeCode?: string;
  department?: string;
  joiningDate?: string;
  cnicNumber?: string;
  cnicExpiryDate?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  baseSalary?: string;
  lineManagerId?: string | null;
}) {
  return safeActionHandler(async () => {
    await assertManagementOrAdmin();
    const parsed = z
      .object({
        profileId: z.string().uuid(),
        fullName: z.string().trim().min(1).max(160).optional(),
        phone: z.string().trim().max(40).optional(),
        designation: z.string().trim().max(120).optional(),
        employeeCode: z.string().trim().max(60).optional(),
        department: z.string().trim().max(120).optional(),
        joiningDate: z.string().optional(),
        cnicNumber: z.string().trim().max(30).optional(),
        cnicExpiryDate: z.string().optional(),
        emergencyContactName: z.string().trim().max(120).optional(),
        emergencyContactPhone: z.string().trim().max(40).optional(),
        baseSalary: MoneySchema,
        lineManagerId: z.string().uuid().optional().nullable(),
      })
      .parse(input);

    // Sync user profile fields (name, phone, designation, department, CNIC, CNIC expiry) on profiles table too
    const profilePatch: Record<string, unknown> = { updatedAt: new Date() };
    if (parsed.fullName) profilePatch.fullName = parsed.fullName;
    if (parsed.phone !== undefined) profilePatch.phone = parsed.phone || null;
    if (parsed.designation !== undefined) profilePatch.designation = parsed.designation || null;
    if (parsed.department !== undefined) profilePatch.department = parsed.department || null;
    if (parsed.cnicNumber !== undefined) profilePatch.cnicNumber = parsed.cnicNumber || null;
    if (parsed.cnicExpiryDate !== undefined) profilePatch.cnicExpiryDate = parsed.cnicExpiryDate || null;
    if (parsed.joiningDate !== undefined) profilePatch.joiningDate = parsed.joiningDate || null;

    await db
      .update(profiles)
      .set(profilePatch)
      .where(eq(profiles.id, parsed.profileId));

    const existing = await db.query.employeeProfiles.findFirst({
      where: eq(employeeProfiles.profileId, parsed.profileId),
    });

    const values = {
      employeeCode: parsed.employeeCode || null,
      department: parsed.department || null,
      joiningDate: parsed.joiningDate || null,
      cnicNumber: parsed.cnicNumber || null,
      cnicExpiryDate: parsed.cnicExpiryDate || null,
      emergencyContactName: parsed.emergencyContactName || null,
      emergencyContactPhone: parsed.emergencyContactPhone || null,
      baseSalary: parsed.baseSalary,
      lineManagerId: parsed.lineManagerId || null,
      updatedAt: new Date(),
    };

    if (existing) {
      await db
        .update(employeeProfiles)
        .set(values)
        .where(eq(employeeProfiles.id, existing.id));
    } else {
      await db.insert(employeeProfiles).values({
        profileId: parsed.profileId,
        ...values,
      });
    }

    revalidatePath("/hrms");
    return { saved: true };
  });
}

export async function addEmployeeDependentAction(input: {
  profileId: string;
  fullName: string;
  relationship: string;
  cnicOrBform?: string;
  dateOfBirth?: string;
  isNominee?: boolean;
  nomineeSharePct?: string;
  phone?: string;
}) {
  return safeActionHandler(async () => {
    await assertManagementOrAdmin();
    const parsed = z
      .object({
        profileId: z.string().uuid(),
        fullName: z.string().trim().min(1, "Validation: Name is required"),
        relationship: z.string().trim().min(1, "Validation: Relationship is required"),
        cnicOrBform: z.string().trim().max(30).optional(),
        dateOfBirth: z.string().optional(),
        isNominee: z.boolean().default(false),
        nomineeSharePct: MoneySchema,
        phone: z.string().trim().max(40).optional(),
      })
      .parse(input);

    await db.insert(employeeDependents).values({
      profileId: parsed.profileId,
      fullName: parsed.fullName,
      relationship: parsed.relationship,
      cnicNumber: parsed.cnicOrBform || null,
      dateOfBirth: parsed.dateOfBirth || null,
      isNominee: parsed.isNominee,
      nomineeSharePercentage: parsed.nomineeSharePct,
      phone: parsed.phone || null,
    });

    revalidatePath("/hrms");
    return { created: true };
  });
}

export async function submitExpenseAction(input: {
  targetProfileId?: string;
  expenseType: "advance" | "reimbursement";
  projectTag: string;
  amount: string;
  description?: string;
}) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = z
      .object({
        targetProfileId: z.string().uuid().optional(),
        expenseType: z.enum(["advance", "reimbursement"]),
        projectTag: z.string().trim().min(1, "Validation: Project tag is required").max(160),
        amount: MoneySchema,
        description: z.string().trim().max(600).optional(),
      })
      .parse(input);

    const canTagOthers = session.role === "admin" || session.role === "management";
    const ownerId =
      canTagOthers && parsed.targetProfileId ? parsed.targetProfileId : session.profileId;

    await db.insert(employeeExpenses).values({
      profileId: ownerId,
      expenseType: parsed.expenseType,
      projectTag: parsed.projectTag,
      amount: parsed.amount,
      description: parsed.description || null,
      status: "submitted",
    });

    revalidatePath("/hrms");
    revalidatePath("/hrms/expenses");
    return { created: true };
  });
}

export async function advanceExpenseStatusAction(input: {
  expenseId: string;
  nextStatus:
    | "line_manager_approved"
    | "admin_ops_approved"
    | "accounts_settled"
    | "rejected";
  adjustedAmount?: string;
  accountsNotes?: string;
}) {
  return safeActionHandler(async () => {
    const session = await assertTeamLeadOrAbove();
    const parsed = z
      .object({
        expenseId: z.string().uuid(),
        nextStatus: z.enum([
          "line_manager_approved",
          "admin_ops_approved",
          "accounts_settled",
          "rejected",
        ]),
        adjustedAmount: MoneySchema.optional(),
        accountsNotes: z.string().trim().max(500).optional(),
      })
      .parse(input);

    if (
      (parsed.nextStatus === "admin_ops_approved" ||
        parsed.nextStatus === "accounts_settled") &&
      session.role === "team_lead"
    ) {
      throw new Error(
        "Forbidden: Only Admin or Management can perform Admin/Ops or Accounts settlement.",
      );
    }

    const patch: Record<string, unknown> = {
      status: parsed.nextStatus,
      updatedAt: new Date(),
    };
    if (parsed.nextStatus === "line_manager_approved") {
      patch.lineManagerApprovedBy = session.profileId;
    } else if (parsed.nextStatus === "admin_ops_approved") {
      patch.adminOpsApprovedBy = session.profileId;
    } else if (parsed.nextStatus === "accounts_settled") {
      patch.accountsSettledBy = session.profileId;
      patch.accountsNotes = parsed.accountsNotes || null;
      if (parsed.adjustedAmount && Number(parsed.adjustedAmount) > 0) {
        patch.amount = parsed.adjustedAmount;
      }
    }

    await db
      .update(employeeExpenses)
      .set(patch)
      .where(eq(employeeExpenses.id, parsed.expenseId));

    revalidatePath("/hrms");
    revalidatePath("/hrms/expenses");
    return { updated: true };
  });
}

export async function markAttendanceAction(input: {
  profileId: string;
  attendanceDate: string;
  status: "present" | "absent" | "leave" | "half_day";
  notes?: string;
}) {
  return safeActionHandler(async () => {
    const session = await assertTeamLeadOrAbove();
    const parsed = z
      .object({
        profileId: z.string().uuid(),
        attendanceDate: z.string().min(8),
        status: z.enum(["present", "absent", "leave", "half_day"]),
        notes: z.string().trim().max(300).optional(),
      })
      .parse(input);

    const existing = await db.query.employeeAttendance.findFirst({
      where: and(
        eq(employeeAttendance.profileId, parsed.profileId),
        eq(employeeAttendance.attendanceDate, parsed.attendanceDate),
      ),
    });

    if (existing) {
      await db
        .update(employeeAttendance)
        .set({
          status: parsed.status,
          notes: parsed.notes || null,
          markedBy: session.profileId,
        })
        .where(eq(employeeAttendance.id, existing.id));
    } else {
      await db.insert(employeeAttendance).values({
        profileId: parsed.profileId,
        attendanceDate: parsed.attendanceDate,
        status: parsed.status,
        notes: parsed.notes || null,
        markedBy: session.profileId,
      });
    }

    revalidatePath("/hrms");
    return { saved: true };
  });
}

export async function addLoanOrPerkAction(input: {
  profileId: string;
  entryType: "loan" | "perk";
  title: string;
  amount: string;
  monthlyDeduction?: string;
  notes?: string;
}) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const parsed = z
      .object({
        profileId: z.string().uuid(),
        entryType: z.enum(["loan", "perk"]),
        title: z.string().trim().min(1, "Validation: Title is required").max(160),
        amount: MoneySchema,
        monthlyDeduction: MoneySchema,
        notes: z.string().trim().max(500).optional(),
      })
      .parse(input);

    await db.insert(employeeLoansPerks).values({
      profileId: parsed.profileId,
      entryType: parsed.entryType,
      title: parsed.title,
      amount: parsed.amount,
      monthlyDeduction: parsed.monthlyDeduction,
      remainingBalance: parsed.entryType === "loan" ? parsed.amount : "0",
      notes: parsed.notes || null,
      createdBy: session.profileId,
    });

    revalidatePath("/hrms");
    return { created: true };
  });
}

export async function submitAssetRequestAction(input: {
  assetCategory: "phone" | "laptop" | "car" | "bike" | "other";
  justification: string;
  urgency?: "low" | "medium" | "high";
}) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = z
      .object({
        assetCategory: z.enum(["phone", "laptop", "car", "bike", "other"]),
        justification: z.string().trim().min(3, "Validation: Justification is required").max(500),
        urgency: z.enum(["low", "medium", "high"]).default("medium"),
      })
      .parse(input);

    await db.insert(assetRequests).values({
      profileId: session.profileId,
      assetCategory: parsed.assetCategory,
      justification: parsed.justification,
      urgency: parsed.urgency,
      status: "pending",
    });

    revalidatePath("/hrms");
    return { created: true };
  });
}

export async function updateAssetRequestStatusAction(input: {
  requestId: string;
  status: "line_manager_approved" | "approved" | "rejected" | "fulfilled";
  adminNotes?: string;
}) {
  return safeActionHandler(async () => {
    const session = await assertTeamLeadOrAbove();
    const parsed = z
      .object({
        requestId: z.string().uuid(),
        status: z.enum(["line_manager_approved", "approved", "rejected", "fulfilled"]),
        adminNotes: z.string().trim().max(500).optional(),
      })
      .parse(input);

    await db
      .update(assetRequests)
      .set({
        status: parsed.status,
        approvedBy: session.profileId,
        adminNotes: parsed.adminNotes || null,
        updatedAt: new Date(),
      })
      .where(eq(assetRequests.id, parsed.requestId));

    revalidatePath("/hrms");
    return { updated: true };
  });
}

export async function savePerformanceReviewAction(input: {
  profileId: string;
  quarter: "Q1" | "Q2" | "Q3" | "Q4";
  reviewYear: number;
  kpiSummary: string;
  okrSummary: string;
  overallScore: string;
  reviewerNotes?: string;
}) {
  return safeActionHandler(async () => {
    const session = await assertTeamLeadOrAbove();
    const parsed = z
      .object({
        profileId: z.string().uuid(),
        quarter: z.enum(["Q1", "Q2", "Q3", "Q4"]),
        reviewYear: z.number().int().min(2020).max(2100),
        kpiSummary: z.string().trim().min(1),
        okrSummary: z.string().trim().min(1),
        overallScore: MoneySchema,
        reviewerNotes: z.string().trim().max(1000).optional(),
      })
      .parse(input);

    await db.insert(performanceReviews).values({
      profileId: parsed.profileId,
      quarter: parsed.quarter,
      reviewYear: parsed.reviewYear,
      kpis: [{ summary: parsed.kpiSummary }],
      okrs: [{ summary: parsed.okrSummary }],
      overallScore: parsed.overallScore,
      reviewerNotes: parsed.reviewerNotes || null,
      reviewedBy: session.profileId,
    });

    revalidatePath("/hrms");
    return { created: true };
  });
}

export async function createQueryLogAction(input: {
  subject: string;
  category?: string;
  priority?: "low" | "medium" | "high" | "urgent";
}) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = z
      .object({
        subject: z.string().trim().min(3, "Validation: Query subject is required").max(300),
        category: z.string().trim().max(80).default("general"),
        priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
      })
      .parse(input);

    await db.insert(queryLogs).values({
      profileId: session.profileId,
      subject: parsed.subject,
      category: parsed.category,
      priority: parsed.priority,
      status: "open",
    });

    revalidatePath("/hrms");
    return { created: true };
  });
}

export async function resolveQueryLogAction(input: {
  queryId: string;
  resolutionNotes?: string;
}) {
  return safeActionHandler(async () => {
    await assertTeamLeadOrAbove();
    const parsed = z
      .object({
        queryId: z.string().uuid(),
        resolutionNotes: z.string().trim().max(600).optional(),
      })
      .parse(input);

    await db
      .update(queryLogs)
      .set({
        status: "resolved",
        resolvedAt: new Date(),
        resolutionNotes: parsed.resolutionNotes || null,
      })
      .where(eq(queryLogs.id, parsed.queryId));

    revalidatePath("/hrms");
    return { resolved: true };
  });
}
