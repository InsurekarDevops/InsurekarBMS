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
  referralLeads,
  referralPartners,
} from "@/db/schema";
import {
  assertCanManageEmployee,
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

    const duplicate = await db.query.referralPartners.findFirst({
      where: sql`lower(${referralPartners.name}) = ${parsed.name.toLowerCase()}`,
      columns: { id: true },
    });
    if (duplicate) {
      throw new Error("Validation: A referral partner with this name already exists.");
    }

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

    // Link any leads uploaded under this name before the profile existed.
    await db.execute(
      sql`UPDATE public.referral_leads
          SET referral_partner_id = ${partner.id}, updated_at = now()
          WHERE referral_partner_id IS NULL
            AND lower(referral_partner_name) = ${parsed.name.toLowerCase()}`,
    );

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

    const lead = await db.query.referralLeads.findFirst({
      where: eq(referralLeads.id, parsed.leadId),
      columns: { id: true, referralPartnerName: true },
    });
    if (!lead) {
      throw new Error("Not Found: Referral lead does not exist.");
    }

    const partner = await db.query.referralPartners.findFirst({
      where: sql`lower(${referralPartners.name}) = ${lead.referralPartnerName
        .trim()
        .toLowerCase()}`,
      columns: { id: true },
    });

    await db
      .update(referralLeads)
      .set({
        referralCommissionAmount: parsed.commissionAmount,
        ...(partner ? { referralPartnerId: partner.id } : {}),
        updatedAt: new Date(),
      })
      .where(eq(referralLeads.id, parsed.leadId));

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
    if (parsed.cnicExpiryDate !== undefined)
      profilePatch.cnicExpiryDate = parsed.cnicExpiryDate || null;
    if (parsed.joiningDate !== undefined) profilePatch.joiningDate = parsed.joiningDate || null;

    await db.update(profiles).set(profilePatch).where(eq(profiles.id, parsed.profileId));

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
      await db.update(employeeProfiles).set(values).where(eq(employeeProfiles.id, existing.id));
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
  nextStatus: "line_manager_approved" | "admin_ops_approved" | "accounts_settled" | "rejected";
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

    const expense = await db.query.employeeExpenses.findFirst({
      where: eq(employeeExpenses.id, parsed.expenseId),
      columns: { profileId: true },
    });
    if (!expense) {
      throw new Error("Not Found: Expense does not exist.");
    }
    await assertCanManageEmployee(expense.profileId);

    if (
      (parsed.nextStatus === "admin_ops_approved" || parsed.nextStatus === "accounts_settled") &&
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

    await db.update(employeeExpenses).set(patch).where(eq(employeeExpenses.id, parsed.expenseId));

    revalidatePath("/hrms");
    revalidatePath("/hrms/expenses");
    return { updated: true };
  });
}

export async function markAttendanceAction(input: {
  profileId?: string;
  attendanceDate: string;
  status: "present" | "absent" | "leave" | "half_day";
  checkInTime?: string;
  notes?: string;
}) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = z
      .object({
        profileId: z.string().uuid().optional(),
        attendanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Use YYYY-MM-DD"),
        status: z.enum(["present", "absent", "leave", "half_day"]),
        checkInTime: z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Validation: Use HH:MM")
          .optional()
          .or(z.literal("")),
        notes: z.string().trim().max(300).optional(),
      })
      .parse(input);

    const targetProfileId = parsed.profileId ?? session.profileId;

    // Everyone may mark their own attendance; marking someone else requires
    // Admin/Management or a Team Lead acting inside their own team.
    if (targetProfileId !== session.profileId) {
      await assertCanManageEmployee(targetProfileId);
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    if (parsed.attendanceDate > todayIso) {
      throw new Error("Validation: Attendance cannot be marked for a future date.");
    }

    const nowTime = new Date().toTimeString().slice(0, 5);
    const checkInTime =
      parsed.status === "present" || parsed.status === "half_day"
        ? parsed.checkInTime || (parsed.attendanceDate === todayIso ? nowTime : null)
        : null;

    // Once a day is marked it is locked for DOs and Team Leads; only
    // Management/Admin may correct an existing record.
    const existing = await db.query.employeeAttendance.findFirst({
      where: and(
        eq(employeeAttendance.profileId, targetProfileId),
        eq(employeeAttendance.attendanceDate, parsed.attendanceDate),
      ),
      columns: { id: true },
    });
    const canOverride = session.role === "admin" || session.role === "management";
    if (existing && !canOverride) {
      throw new Error(
        "Forbidden: Attendance is already marked for this date. Only Management or Admin can change it.",
      );
    }

    await db
      .insert(employeeAttendance)
      .values({
        profileId: targetProfileId,
        attendanceDate: parsed.attendanceDate,
        checkInTime,
        status: parsed.status,
        notes: parsed.notes || null,
        markedBy: session.profileId,
      })
      .onConflictDoUpdate({
        target: [employeeAttendance.profileId, employeeAttendance.attendanceDate],
        set: {
          checkInTime,
          status: parsed.status,
          notes: parsed.notes || null,
          markedBy: session.profileId,
        },
      });

    revalidatePath("/hrms");
    revalidatePath("/hrms/attendance");
    return { saved: true, checkInTime, wasUpdate: Boolean(existing) };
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
  assetCode?: string;
  serialNumber?: string;
  imeiNumber?: string;
  chassisNumber?: string;
  registrationNumber?: string;
}) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = z
      .object({
        assetCategory: z.enum(["phone", "laptop", "car", "bike", "other"]),
        justification: z.string().trim().min(3, "Validation: Justification is required").max(500),
        urgency: z.enum(["low", "medium", "high"]).default("medium"),
        assetCode: z.string().trim().max(80).optional(),
        serialNumber: z.string().trim().max(80).optional(),
        imeiNumber: z
          .string()
          .trim()
          .regex(/^\d{14,16}$/, "Validation: IMEI must be 14–16 digits")
          .optional()
          .or(z.literal("")),
        chassisNumber: z.string().trim().max(80).optional(),
        registrationNumber: z.string().trim().max(30).optional(),
      })
      .parse(input);

    await db.insert(assetRequests).values({
      profileId: session.profileId,
      assetCategory: parsed.assetCategory,
      assetCode: parsed.assetCode || null,
      serialNumber: parsed.serialNumber || null,
      imeiNumber: parsed.imeiNumber || null,
      chassisNumber: parsed.chassisNumber || null,
      registrationNumber: parsed.registrationNumber || null,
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

    const request = await db.query.assetRequests.findFirst({
      where: eq(assetRequests.id, parsed.requestId),
      columns: { profileId: true },
    });
    if (!request) {
      throw new Error("Not Found: Asset request does not exist.");
    }
    await assertCanManageEmployee(request.profileId);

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

    await assertCanManageEmployee(parsed.profileId);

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

export async function resolveQueryLogAction(input: { queryId: string; resolutionNotes?: string }) {
  return safeActionHandler(async () => {
    await assertTeamLeadOrAbove();
    const parsed = z
      .object({
        queryId: z.string().uuid(),
        resolutionNotes: z.string().trim().max(600).optional(),
      })
      .parse(input);

    const log = await db.query.queryLogs.findFirst({
      where: eq(queryLogs.id, parsed.queryId),
      columns: { profileId: true },
    });
    if (!log) {
      throw new Error("Not Found: Query does not exist.");
    }
    if (log.profileId) {
      await assertCanManageEmployee(log.profileId);
    }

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
