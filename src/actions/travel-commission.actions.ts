"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import Decimal from "decimal.js";
import { z } from "zod";
import { db } from "@/db";
import { travelCommissionSettings } from "@/db/schema";
import { assertAdmin, assertManagementOrAdmin } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

const UpsertTravelCommissionSchema = z.object({
  companyId: z.string().uuid("Validation: Select an insurance company."),
  payableCommissionPct: z
    .string()
    .trim()
    .refine((v) => {
      try {
        const d = new Decimal(v);
        return d.gte(0) && d.lte(100);
      } catch {
        return false;
      }
    }, "Validation: Commission % must be between 0 and 100."),
  notes: z.string().trim().max(300).optional().nullable(),
});

export async function upsertTravelCommissionSettingAction(
  input: z.infer<typeof UpsertTravelCommissionSchema>,
) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const parsed = UpsertTravelCommissionSchema.parse(input);
    const pct = new Decimal(parsed.payableCommissionPct).toFixed(4);

    await db
      .insert(travelCommissionSettings)
      .values({
        companyId: parsed.companyId,
        payableCommissionPct: pct,
        notes: parsed.notes || null,
        updatedBy: session.profileId,
      })
      .onConflictDoUpdate({
        target: travelCommissionSettings.companyId,
        set: {
          payableCommissionPct: pct,
          notes: parsed.notes || null,
          updatedBy: session.profileId,
          updatedAt: new Date(),
        },
      });

    revalidatePath("/master/travel-commission");
    return { saved: true };
  });
}

export async function deleteTravelCommissionSettingAction(id: string) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const targetId = z.string().uuid("Validation: Invalid ID.").parse(id);
    await db
      .delete(travelCommissionSettings)
      .where(eq(travelCommissionSettings.id, targetId));
    revalidatePath("/master/travel-commission");
    return { deleted: true };
  });
}
