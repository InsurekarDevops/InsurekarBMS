"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import Decimal from "decimal.js";
import { z } from "zod";
import { db } from "@/db";
import { employeeProfiles, finalSettlements, leavePolicies, leaveRequests } from "@/db/schema";
import {
  assertAccountsOrAbove,
  assertCanManageEmployee,
  assertManagementOrAdmin,
  requireSession,
} from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

const MoneySchema = z
  .string()
  .trim()
  .refine((v) => {
    try {
      const n = new Decimal(v || "0");
      return n.isFinite() && n.gte(0);
    } catch {
      return false;
    }
  }, "Validation: Amount must be a non-negative number.");

export async function upsertLeavePolicyAction(input: {
  leaveType: string;
  annualQuota: number;
  carryForwardMax?: number;
  description?: string;
}) {
  return safeActionHandler(async () => {
    await assertManagementOrAdmin();
    const parsed = z
      .object({
        leaveType: z.string().trim().min(2).max(60),
        annualQuota: z.number().int().min(0).max(365),
        carryForwardMax: z.number().int().min(0).max(365).optional().default(0),
        description: z.string().trim().max(300).optional(),
      })
      .parse(input);

    const key = parsed.leaveType.toLowerCase();
    await db
      .insert(leavePolicies)
      .values({
        leaveType: key,
        annualQuota: parsed.annualQuota,
        carryForwardMax: parsed.carryForwardMax,
        description: parsed.description || null,
      })
      .onConflictDoUpdate({
        target: leavePolicies.leaveType,
        set: {
          annualQuota: parsed.annualQuota,
          carryForwardMax: parsed.carryForwardMax,
          description: parsed.description || null,
          updatedAt: new Date(),
        },
      });

    revalidatePath("/hrms");
    revalidatePath("/hrms/attendance");
    return { saved: true };
  });
}

export async function submitLeaveRequestAction(input: {
  leaveType: string;
  startDate: string;
  endDate: string;
  days: number;
  reason?: string;
}) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = z
      .object({
        leaveType: z.string().trim().min(2).max(60),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Valid start date required"),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Valid end date required"),
        days: z.number().positive().max(365),
        reason: z.string().trim().max(500).optional(),
      })
      .parse(input);

    if (parsed.endDate < parsed.startDate) {
      throw new Error("Validation: End date cannot be before start date.");
    }

    const leaveTypeKey = parsed.leaveType.toLowerCase();
    const policy = await db.query.leavePolicies.findFirst({
      where: eq(leavePolicies.leaveType, leaveTypeKey),
      columns: { annualQuota: true },
    });

    if (policy) {
      const year = Number(parsed.startDate.slice(0, 4));
      const existingRequests = await db
        .select({
          startDate: leaveRequests.startDate,
          days: leaveRequests.days,
          status: leaveRequests.status,
        })
        .from(leaveRequests)
        .where(
          and(
            eq(leaveRequests.profileId, session.profileId),
            eq(leaveRequests.leaveType, leaveTypeKey),
            inArray(leaveRequests.status, ["pending", "approved"]),
          ),
        );
      const usedDays = existingRequests
        .filter((r) => Number(String(r.startDate).slice(0, 4)) === year)
        .reduce((sum, r) => sum + Number(r.days || 0), 0);
      const remaining = policy.annualQuota - usedDays;
      if (parsed.days > remaining) {
        throw new Error(
          `Validation: ${leaveTypeKey} leave quota exceeded. Remaining balance is ${Math.max(0, remaining)} day(s) for ${year}.`,
        );
      }
    }

    await db.insert(leaveRequests).values({
      profileId: session.profileId,
      leaveType: leaveTypeKey,
      startDate: parsed.startDate,
      endDate: parsed.endDate,
      days: String(parsed.days),
      reason: parsed.reason || null,
      status: "pending",
    });

    revalidatePath("/hrms");
    revalidatePath("/hrms/attendance");
    return { submitted: true };
  });
}

export async function reviewLeaveRequestAction(input: {
  requestId: string;
  status: "approved" | "rejected";
  reviewNotes?: string;
}) {
  return safeActionHandler(async () => {
    const parsed = z
      .object({
        requestId: z.string().uuid(),
        status: z.enum(["approved", "rejected"]),
        reviewNotes: z.string().trim().max(400).optional(),
      })
      .parse(input);

    const existing = await db.query.leaveRequests.findFirst({
      where: eq(leaveRequests.id, parsed.requestId),
      columns: { id: true, profileId: true, status: true },
    });
    if (!existing) {
      throw new Error("Not Found: Leave request does not exist.");
    }

    // Admin/Management can review anyone; Team Leads can review their own team.
    const session = await assertCanManageEmployee(existing.profileId);

    await db
      .update(leaveRequests)
      .set({
        status: parsed.status,
        reviewedBy: session.profileId,
        reviewedAt: new Date(),
        reviewNotes: parsed.reviewNotes || null,
        updatedAt: new Date(),
      })
      .where(eq(leaveRequests.id, parsed.requestId));

    revalidatePath("/hrms");
    revalidatePath("/hrms/attendance");
    return { updated: true };
  });
}

export async function createFinalSettlementAction(input: {
  profileId: string;
  resignationDate?: string;
  lastWorkingDay: string;
  settlementMonth: number;
  settlementYear: number;
  pendingSalary?: string;
  leaveEncashment?: string;
  pfPayable?: string;
  otherDues?: string;
  loanRecovery?: string;
  advanceRecovery?: string;
  assetRecovery?: string;
  otherDeductions?: string;
  notes?: string;
}) {
  return safeActionHandler(async () => {
    const session = await assertAccountsOrAbove();
    const OptMoney = MoneySchema.optional().default("0");
    const parsed = z
      .object({
        profileId: z.string().uuid(),
        resignationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        lastWorkingDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Valid last working day required"),
        settlementMonth: z.number().int().min(1).max(12),
        settlementYear: z.number().int().min(2020).max(2100),
        pendingSalary: OptMoney,
        leaveEncashment: OptMoney,
        pfPayable: OptMoney,
        otherDues: OptMoney,
        loanRecovery: OptMoney,
        advanceRecovery: OptMoney,
        assetRecovery: OptMoney,
        otherDeductions: OptMoney,
        notes: z.string().trim().max(1000).optional(),
      })
      .parse(input);

    const totalPayable = new Decimal(parsed.pendingSalary)
      .plus(parsed.leaveEncashment)
      .plus(parsed.pfPayable)
      .plus(parsed.otherDues);
    const totalRecovery = new Decimal(parsed.loanRecovery)
      .plus(parsed.advanceRecovery)
      .plus(parsed.assetRecovery)
      .plus(parsed.otherDeductions);
    const netSettlement = totalPayable.minus(totalRecovery);

    await db.transaction(async (tx) => {
      await tx.insert(finalSettlements).values({
        profileId: parsed.profileId,
        resignationDate: parsed.resignationDate || null,
        lastWorkingDay: parsed.lastWorkingDay,
        settlementMonth: parsed.settlementMonth,
        settlementYear: parsed.settlementYear,
        pendingSalary: new Decimal(parsed.pendingSalary).toFixed(2),
        leaveEncashment: new Decimal(parsed.leaveEncashment).toFixed(2),
        pfPayable: new Decimal(parsed.pfPayable).toFixed(2),
        otherDues: new Decimal(parsed.otherDues).toFixed(2),
        loanRecovery: new Decimal(parsed.loanRecovery).toFixed(2),
        advanceRecovery: new Decimal(parsed.advanceRecovery).toFixed(2),
        assetRecovery: new Decimal(parsed.assetRecovery).toFixed(2),
        otherDeductions: new Decimal(parsed.otherDeductions).toFixed(2),
        netSettlement: netSettlement.toFixed(2),
        status: "draft",
        notes: parsed.notes || null,
        createdBy: session.profileId,
      });

      await tx
        .update(employeeProfiles)
        .set({
          exitDate: parsed.lastWorkingDay,
          clearanceStatus: "in_progress",
          updatedAt: new Date(),
        })
        .where(eq(employeeProfiles.profileId, parsed.profileId));
    });

    revalidatePath("/hrms");
    revalidatePath(`/hrms/employees/${parsed.profileId}`);
    return { created: true, netSettlement: netSettlement.toFixed(2) };
  });
}

export async function updateFinalSettlementStatusAction(input: {
  settlementId: string;
  status: "approved" | "settled";
}) {
  return safeActionHandler(async () => {
    const session = await assertAccountsOrAbove();
    const parsed = z
      .object({
        settlementId: z.string().uuid(),
        status: z.enum(["approved", "settled"]),
      })
      .parse(input);

    const existing = await db.query.finalSettlements.findFirst({
      where: eq(finalSettlements.id, parsed.settlementId),
      columns: { id: true, profileId: true },
    });
    if (!existing) {
      throw new Error("Not Found: Final settlement does not exist.");
    }

    await db.transaction(async (tx) => {
      await tx
        .update(finalSettlements)
        .set({
          status: parsed.status,
          approvedBy: session.profileId,
          approvedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(finalSettlements.id, parsed.settlementId));

      if (parsed.status === "settled") {
        await tx
          .update(employeeProfiles)
          .set({
            clearanceStatus: "cleared",
            updatedAt: new Date(),
          })
          .where(eq(employeeProfiles.profileId, existing.profileId));
      }
    });

    revalidatePath("/hrms");
    revalidatePath(`/hrms/employees/${existing.profileId}`);
    return { updated: true };
  });
}
