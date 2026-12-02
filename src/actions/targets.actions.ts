"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { userTargets } from "@/db/schema";
import { assertManagementOrAdmin } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

/** numeric(14,2) allows 12 integer digits + 2 decimals. */
const MAX_TARGET_AMOUNT = 999_999_999_999.99;

const UpsertTargetSchema = z.object({
  userId: z.string().uuid("Validation: A valid staff member is required"),
  periodMonth: z.string().regex(/^\d{4}-\d{2}-01$/, "Validation: A valid target month is required"),
  targetAmount: z
    .number()
    .finite("Validation: Target must be a valid amount")
    .min(0, "Validation: Target cannot be negative")
    .max(MAX_TARGET_AMOUNT, "Validation: Target amount is too large"),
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
    return { saved: true };
  });
}

export async function deleteTargetAction(targetId: string) {
  return safeActionHandler(async () => {
    await assertManagementOrAdmin();
    const id = z.string().uuid("Validation: Invalid target id").parse(targetId);
    await db.delete(userTargets).where(eq(userTargets.id, id));
    revalidatePath("/targets");
    return { deleted: true };
  });
}
