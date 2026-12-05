"use server";

import Decimal from "decimal.js";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import {
  dealPolicies,
  travelPostingRows,
  travelPostings,
} from "@/db/schema";
import { assertManagementOrAdmin, getServerVisibilityScope } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

const AddTravelRowSchema = z.object({
  dealId: z.string().uuid(),
  passengerName: z.string().trim().min(1, "Passenger name is required"),
  passportNumber: z.string().trim().optional().nullable(),
  destination: z.string().trim().optional().nullable(),
  policyNumber: z.string().trim().optional().nullable(),
  grossAmount: z.string().default("0"),
  netAmount: z.string().default("0"),
  commissionPercentage: z.string().default("0"),
});

export async function addTravelPostingRowAction(
  input: z.infer<typeof AddTravelRowSchema>,
) {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();
    const parsed = AddTravelRowSchema.parse(input);

    const gross = new Decimal(parsed.grossAmount || "0");
    const net = new Decimal(parsed.netAmount || "0");
    const commPct = new Decimal(parsed.commissionPercentage || "0");
    const needsApproval = commPct.gt(45);

    let posting = await db.query.travelPostings.findFirst({
      where: eq(travelPostings.dealId, parsed.dealId),
    });

    if (!posting) {
      const [created] = await db
        .insert(travelPostings)
        .values({
          dealId: parsed.dealId,
          totalAmount: net.toFixed(2),
          commissionPercentage: commPct.toFixed(4),
          commissionApprovalRequired: needsApproval,
          createdBy: scope.profileId,
        })
        .returning();
      posting = created;
    } else {
      const newTotal = new Decimal(posting.totalAmount || "0").plus(net);
      await db
        .update(travelPostings)
        .set({
          totalAmount: newTotal.toFixed(2),
          commissionApprovalRequired:
            posting.commissionApprovalRequired || needsApproval,
          updatedAt: new Date(),
        })
        .where(eq(travelPostings.id, posting.id));
    }

    const [row] = await db
      .insert(travelPostingRows)
      .values({
        postingId: posting.id,
        dealId: parsed.dealId,
        passengerName: parsed.passengerName,
        passportNumber: parsed.passportNumber || null,
        destination: parsed.destination || null,
        policyNumber: parsed.policyNumber || null,
        grossAmount: gross.toFixed(2),
        netAmount: net.toFixed(2),
        commissionPercentage: commPct.toFixed(4),
        commissionApproval: needsApproval,
      })
      .returning();

    revalidatePath(`/deals/${parsed.dealId}`);
    return row;
  });
}

export async function deleteTravelPostingRowAction(input: {
  rowId: string;
  dealId: string;
}) {
  return safeActionHandler(async () => {
    await getServerVisibilityScope();
    await db
      .delete(travelPostingRows)
      .where(eq(travelPostingRows.id, input.rowId));
    revalidatePath(`/deals/${input.dealId}`);
    return { deleted: true };
  });
}

export async function approveTravelCommissionAction(input: { dealId: string }) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    await db
      .update(travelPostings)
      .set({
        commissionApprovalRequired: false,
        commissionApprovedBy: session.profileId,
        commissionApprovedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(travelPostings.dealId, input.dealId));
    revalidatePath(`/deals/${input.dealId}`);
    return { approved: true };
  });
}

const AddDealPolicySchema = z.object({
  dealId: z.string().uuid(),
  coverNoteNumber: z.string().trim().optional().nullable(),
  policyNumber: z.string().trim().optional().nullable(),
  insuredName: z.string().trim().optional().nullable(),
  grossPremium: z.string().default("0"),
  netPremium: z.string().default("0"),
});

export async function addDealPolicyAction(
  input: z.infer<typeof AddDealPolicySchema>,
) {
  return safeActionHandler(async () => {
    await getServerVisibilityScope();
    const parsed = AddDealPolicySchema.parse(input);
    const gross = new Decimal(parsed.grossPremium || "0");
    const net = new Decimal(parsed.netPremium || "0");

    const [created] = await db
      .insert(dealPolicies)
      .values({
        dealId: parsed.dealId,
        coverNoteNumber: parsed.coverNoteNumber || null,
        policyNumber: parsed.policyNumber || null,
        insuredName: parsed.insuredName || null,
        grossPremium: gross.toFixed(2),
        netPremium: net.toFixed(2),
      })
      .returning();

    revalidatePath(`/deals/${parsed.dealId}`);
    return created;
  });
}

export async function deleteDealPolicyAction(input: {
  policyId: string;
  dealId: string;
}) {
  return safeActionHandler(async () => {
    await getServerVisibilityScope();
    await db.delete(dealPolicies).where(eq(dealPolicies.id, input.policyId));
    revalidatePath(`/deals/${input.dealId}`);
    return { deleted: true };
  });
}
