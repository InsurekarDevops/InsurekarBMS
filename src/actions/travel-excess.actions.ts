"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import Decimal from "decimal.js";
import { z } from "zod";
import { db } from "@/db";
import { deals, travelExcessPayments } from "@/db/schema";
import { getServerVisibilityScope } from "@/lib/rbac";
import { buildDealScopeWhere } from "@/db/queries/deals.queries";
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
    const scope = await getServerVisibilityScope();
    const parsed = RecordTravelExcessSchema.parse(input);
    const scopeWhere = buildDealScopeWhere(scope);
    const visibleDeal = await db.query.deals.findFirst({
      where: scopeWhere ? and(eq(deals.id, parsed.dealId), scopeWhere) : eq(deals.id, parsed.dealId),
      columns: { id: true, clientId: true },
    });
    if (!visibleDeal) {
      throw new Error("Forbidden: Deal not found or access denied.");
    }
    const excessDec = new Decimal(parsed.excessAmount);

    await db.transaction(async (tx) => {
      await tx.insert(travelExcessPayments).values({
        dealId: parsed.dealId,
        clientId: visibleDeal.clientId ?? null,
        postingId: parsed.postingId || null,
        excessAmount: excessDec.toFixed(2),
        disposition: parsed.disposition,
        notes: parsed.notes || null,
        createdBy: scope.profileId,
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
    if (visibleDeal.clientId) {
      revalidatePath(`/clients/${visibleDeal.clientId}`);
    }
    revalidatePath("/operations/reports");
    return { recorded: true, disposition: parsed.disposition };
  });
}

const ConsumeTravelExcessSchema = z.object({
  excessId: z.string().uuid("Validation: Invalid excess credit ID."),
  targetDealId: z.string().uuid("Validation: Invalid target deal ID."),
});

export async function consumeTravelExcessCreditAction(
  input: z.infer<typeof ConsumeTravelExcessSchema>,
) {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();
    const parsed = ConsumeTravelExcessSchema.parse(input);
    const scopeWhere = buildDealScopeWhere(scope);
    const targetDeal = await db.query.deals.findFirst({
      where: scopeWhere
        ? and(eq(deals.id, parsed.targetDealId), scopeWhere)
        : eq(deals.id, parsed.targetDealId),
      columns: { id: true, clientId: true },
    });
    if (!targetDeal) {
      throw new Error("Forbidden: Target deal not found or access denied.");
    }

    const updated = await db
      .update(travelExcessPayments)
      .set({
        consumedByDealId: parsed.targetDealId,
        consumedAt: new Date(),
      })
      .where(
        and(
          eq(travelExcessPayments.id, parsed.excessId),
          eq(travelExcessPayments.disposition, "carry_forward"),
          isNull(travelExcessPayments.consumedByDealId),
        ),
      )
      .returning({
        id: travelExcessPayments.id,
        excessAmount: travelExcessPayments.excessAmount,
        clientId: travelExcessPayments.clientId,
      });

    if (updated.length === 0) {
      throw new Error("This carry-forward credit has already been applied or is unavailable.");
    }

    revalidatePath(`/deals/${parsed.targetDealId}`);
    if (targetDeal.clientId) {
      revalidatePath(`/clients/${targetDeal.clientId}`);
    }
    revalidatePath("/operations/reports");
    return { consumed: true, id: updated[0].id };
  });
}
