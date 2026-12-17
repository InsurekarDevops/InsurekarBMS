"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { profiles, userTargets } from "@/db/schema";
import { assertManagementOrAdmin } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";
import {
  MAX_TARGET_AMOUNT,
  splitYearlyTargetAcrossMonths,
} from "@/lib/services/yearly-target.service";

const MAX_TARGET_AMOUNT_NUMBER = Number(MAX_TARGET_AMOUNT);

const UpsertTargetSchema = z.object({
  userId: z.string().uuid("Validation: A valid staff member is required"),
  periodMonth: z.string().regex(/^\d{4}-\d{2}-01$/, "Validation: A valid target month is required"),
  targetAmount: z
    .number()
    .finite("Validation: Target must be a valid amount")
    .min(0, "Validation: Target cannot be negative")
    .max(MAX_TARGET_AMOUNT_NUMBER, "Validation: Target amount is too large"),
});

const SetYearlyTargetSchema = z.object({
  profileId: z.string().uuid("Validation: A valid employee is required"),
  year: z
    .number()
    .int("Validation: Target year must be a whole year")
    .min(2000, "Validation: Target year is out of range")
    .max(2100, "Validation: Target year is out of range"),
  yearlyTarget: z
    .number()
    .finite("Validation: Yearly target must be a valid amount")
    .min(0, "Validation: Yearly target cannot be negative")
    .max(MAX_TARGET_AMOUNT_NUMBER, "Validation: Yearly target amount is too large"),
});

/**
 * Monthly targets are management data: only Admin/Management may set them,
 * enforced against PostgreSQL via assertManagementOrAdmin (AGENTS.md 4-tier RBAC).
 */
export async function upsertTargetAction(input: {
  userId: string;
  periodMonth: string;
  targetAmount: number;
}) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const parsed = UpsertTargetSchema.parse(input);
    const now = new Date();

    await db
      .insert(userTargets)
      .values({
        userId: parsed.userId,
        periodMonth: parsed.periodMonth,
        targetAmount: parsed.targetAmount.toFixed(2),
        createdBy: session.profileId,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [userTargets.userId, userTargets.periodMonth],
        set: {
          targetAmount: parsed.targetAmount.toFixed(2),
          createdBy: session.profileId,
          updatedAt: now,
        },
      });

    revalidatePath("/targets");
    revalidatePath("/dashboard");
    revalidateTag("dashboard", { expire: 0 });
    return { saved: true };
  });
}

/**
 * Sets an employee's yearly target and splits it evenly over the 12 monthly
 * `user_targets` rows for that year (remainder on December so the sum matches
 * the yearly figure exactly). Saving zero clears the yearly target and the 12
 * derived monthly rows for that year.
 */
export async function setYearlyTargetAction(input: {
  profileId: string;
  year: number;
  yearlyTarget: number;
}) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const parsed = SetYearlyTargetSchema.parse(input);

    const targetProfile = await db.query.profiles.findFirst({
      where: eq(profiles.id, parsed.profileId),
      columns: { id: true },
    });
    if (!targetProfile) {
      throw new Error("Not Found: Employee does not exist.");
    }

    const monthlySplits = splitYearlyTargetAcrossMonths(parsed.year, parsed.yearlyTarget);
    const now = new Date();
    const clearing = parsed.yearlyTarget <= 0;

    await db.transaction(async (tx) => {
      await tx
        .update(profiles)
        .set({
          yearlyTarget: clearing ? null : parsed.yearlyTarget.toFixed(2),
          yearlyTargetYear: clearing ? null : parsed.year,
          updatedAt: now,
        })
        .where(eq(profiles.id, parsed.profileId));

      if (clearing) {
        await tx
          .delete(userTargets)
          .where(
            and(
              eq(userTargets.userId, parsed.profileId),
              inArray(
                userTargets.periodMonth,
                monthlySplits.map((split) => split.periodMonth),
              ),
            ),
          );
        return;
      }

      for (const split of monthlySplits) {
        await tx
          .insert(userTargets)
          .values({
            userId: parsed.profileId,
            periodMonth: split.periodMonth,
            targetAmount: split.targetAmount,
            createdBy: session.profileId,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [userTargets.userId, userTargets.periodMonth],
            set: {
              targetAmount: split.targetAmount,
              createdBy: session.profileId,
              updatedAt: now,
            },
          });
      }
    });

    revalidatePath("/targets");
    revalidatePath("/dashboard");
    revalidatePath(`/users/${parsed.profileId}`);
    revalidatePath(`/hrms/employees/${parsed.profileId}`);
    revalidateTag("dashboard", { expire: 0 });
    return { saved: true, months: monthlySplits.length };
  });
}

export async function deleteTargetAction(targetId: string) {
  return safeActionHandler(async () => {
    await assertManagementOrAdmin();
    const id = z.string().uuid("Validation: Invalid target id").parse(targetId);
    await db.delete(userTargets).where(eq(userTargets.id, id));
    revalidatePath("/targets");
    revalidatePath("/dashboard");
    revalidateTag("dashboard", { expire: 0 });
    return { deleted: true };
  });
}
