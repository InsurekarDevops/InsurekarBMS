"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import Decimal from "decimal.js";
import { z } from "zod";
import { db } from "@/db";
import { deals, travelExcessPayments } from "@/db/schema";
import { requireSession } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

const RecordTravelExcessSchema = z.object({
  dealId: z.string().uuid("Validation: Invalid deal ID."),
  postingId: z.string().uuid().optional().nullable(),
  excessAmount: z
    .string()
    .trim()
    .refine((v) => {
      try {
        return new Decimal(v).gt(0);
      } catch {
        return false;
      }
    }, "Validation: Excess amount must be greater than zero."),
  disposition: z.enum(["carry_forward", "add_to_loading"]),
  notes: z.string().trim().max(500).optional().nullable(),
});

export async function recordTravelExcessAction(
  input: z.infer<typeof RecordTravelExcessSchema>,
) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = RecordTravelExcessSchema.parse(input);
    const excessDec = new Decimal(parsed.excessAmount);

    await db.transaction(async (tx) => {
      await tx.insert(travelExcessPayments).values({
        dealId: parsed.dealId,
        postingId: parsed.postingId || null,
        excessAmount: excessDec.toFixed(2),
        disposition: parsed.disposition,
        notes: parsed.notes || null,
        createdBy: session.profileId,
      });

      if (parsed.disposition === "add_to_loading") {
        const deal = await tx.query.deals.findFirst({
          where: eq(deals.id, parsed.dealId),
          columns: { id: true, loading: true },
        });
        if (deal) {
          const nextLoading = new Decimal(deal.loading ?? 0).plus(excessDec).toFixed(2);
          await tx
            .update(deals)
            .set({ loading: nextLoading, updatedAt: new Date() })
            .where(eq(deals.id, deal.id));
        }
      }
    });

    revalidatePath(`/deals/${parsed.dealId}`);
    revalidatePath("/operations/reports");
    return { recorded: true, disposition: parsed.disposition };
  });
}
