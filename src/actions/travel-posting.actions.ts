"use server";

import Decimal from "decimal.js";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import {
  dealPolicies,
  travelPostingDeliveryStatus,
  travelPostingRows,
  travelPostings,
  travelTransfers,
} from "@/db/schema";
import { assertManagementOrAdmin, getServerVisibilityScope } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

const moneyString = (fallback?: string) => {
  const base = z.string().transform((value) =>
    value
      .replace(/[,\s]/g, "")
      .replace(/^(rs\.?|pkr)/i, "")
      .replace(/[^\d.]/g, ""),
  );
  return fallback === undefined ? base : base.default(fallback);
};

const AddTravelRowSchema = z.object({
  dealId: z.string().uuid(),
  travelAgent: z.string().trim().min(1, "Travel agent / passenger is required"),
  policyNumber: z.string().trim().optional().nullable(),
  premium: moneyString("0"),
  commissionPercentage: moneyString("0"),
  remarks: z.string().trim().optional().nullable(),
});

export async function addTravelPostingRowAction(input: z.infer<typeof AddTravelRowSchema>) {
  return safeActionHandler(async () => {
    await getServerVisibilityScope();
    const parsed = AddTravelRowSchema.parse(input);

    const prem = new Decimal(parsed.premium || "0");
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
          totalPolicyAmount: prem.toFixed(2),
          totalPostingAmount: prem.toFixed(2),
        })
        .returning();
      posting = created;
    } else {
      const newTotal = new Decimal(posting.totalPostingAmount || "0").plus(prem);
      await db
        .update(travelPostings)
        .set({
          totalPostingAmount: newTotal.toFixed(2),
          updatedAt: new Date(),
        })
        .where(eq(travelPostings.id, posting.id));
    }

    const [row] = await db
      .insert(travelPostingRows)
      .values({
        postingId: posting.id,
        travelAgent: parsed.travelAgent,
        policyNumber: parsed.policyNumber || null,
        premium: prem.toFixed(2),
        commissionPercentage: commPct.toFixed(4),
        commissionApproval: needsApproval,
        remarks: parsed.remarks || null,
      })
      .returning();

    revalidatePath(`/deals/${parsed.dealId}`);
    return row;
  });
}

export async function deleteTravelPostingRowAction(input: { rowId: string; dealId: string }) {
  return safeActionHandler(async () => {
    await getServerVisibilityScope();
    await db.delete(travelPostingRows).where(eq(travelPostingRows.id, input.rowId));
    revalidatePath(`/deals/${input.dealId}`);
    return { deleted: true };
  });
}

export async function approveTravelCommissionAction(input: { dealId: string }) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const posting = await db.query.travelPostings.findFirst({
      where: eq(travelPostings.dealId, input.dealId),
    });
    if (posting) {
      await db
        .update(travelPostingRows)
        .set({
          commissionApproval: false,
          commissionApprovalBy: session.profileId,
          commissionApprovalAt: new Date(),
        })
        .where(eq(travelPostingRows.postingId, posting.id));
    }
    revalidatePath(`/deals/${input.dealId}`);
    return { approved: true };
  });
}

const AddDealPolicySchema = z.object({
  dealId: z.string().uuid(),
  coverNoteNumber: z.string().trim().optional().nullable(),
  policyNumber: z.string().trim().optional().nullable(),
  remarks: z.string().trim().optional().nullable(),
  grossPremium: moneyString("0"),
  netPremium: moneyString("0"),
});

export async function addDealPolicyAction(input: z.infer<typeof AddDealPolicySchema>) {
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
        remarks: parsed.remarks || null,
        grossPremium: gross.toFixed(2),
        netPremium: net.toFixed(2),
      })
      .returning();

    revalidatePath(`/deals/${parsed.dealId}`);
    return created;
  });
}

export async function deleteDealPolicyAction(input: { policyId: string; dealId: string }) {
  return safeActionHandler(async () => {
    await getServerVisibilityScope();
    await db.delete(dealPolicies).where(eq(dealPolicies.id, input.policyId));
    revalidatePath(`/deals/${input.dealId}`);
    return { deleted: true };
  });
}

const AddTravelTransferSchema = z.object({
  dealId: z.string().uuid(),
  transferDate: z.string().min(1),
  transferMode: z.enum(["bank_transfer", "cheque", "cash", "online", "other"], {
    message: "Validation: Invalid transfer mode",
  }),
  transferRef: z.string().trim().optional().nullable(),
  amount: moneyString(),
  remarks: z.string().trim().optional().nullable(),
});

export async function addTravelTransferAction(input: z.infer<typeof AddTravelTransferSchema>) {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();
    const parsed = AddTravelTransferSchema.parse(input);
    const amt = new Decimal(parsed.amount || "0");
    if (amt.lte(0)) throw new Error("Validation: Transfer amount must be greater than 0.");

    const [created] = await db
      .insert(travelTransfers)
      .values({
        dealId: parsed.dealId,
        transferDate: parsed.transferDate,
        transferMode: parsed.transferMode,
        transferRef: parsed.transferRef || null,
        amount: amt.toFixed(2),
        remarks: parsed.remarks || null,
        createdBy: scope.profileId,
      })
      .returning();

    revalidatePath(`/deals/${parsed.dealId}`);
    return created;
  });
}

export async function deleteTravelTransferAction(input: { transferId: string; dealId: string }) {
  return safeActionHandler(async () => {
    await getServerVisibilityScope();
    await db.delete(travelTransfers).where(eq(travelTransfers.id, input.transferId));
    revalidatePath(`/deals/${input.dealId}`);
    return { deleted: true };
  });
}

/**
 * Sent/Unsent delivery tracking for a travel posting. The row lives in a
 * separate Admin/Management-only table so a DO never sees the flag, and the
 * table's trigger seeds `unsent` for every new posting.
 */
export async function setTravelPostingSentStatusAction(input: {
  postingId: string;
  sentStatus: "sent" | "unsent";
}) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const postingId = z.string().uuid().parse(input.postingId);
    const sentStatus = z.enum(["sent", "unsent"]).parse(input.sentStatus);

    const posting = await db.query.travelPostings.findFirst({
      where: eq(travelPostings.id, postingId),
      columns: { id: true, dealId: true },
    });
    if (!posting) throw new Error("Not found: Travel posting does not exist.");

    await db
      .insert(travelPostingDeliveryStatus)
      .values({ postingId, sentStatus, updatedBy: session.profileId })
      .onConflictDoUpdate({
        target: travelPostingDeliveryStatus.postingId,
        set: { sentStatus, updatedBy: session.profileId, updatedAt: new Date() },
      });

    revalidatePath(`/deals/${posting.dealId}`);
    return { sentStatus };
  });
}