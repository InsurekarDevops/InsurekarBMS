"use server";

import Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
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
import { assertManagementOrAdmin } from "@/lib/rbac";
import { assertDealAccess } from "@/lib/deal-access";
import { safeActionHandler } from "@/lib/safe-action";
import { normalizeTravelPostingImport } from "@/lib/travel-posting-import";
import { syncTravelTransferAccounts } from "@/lib/services/travel-transfer-accounts.service";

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
    const parsed = AddTravelRowSchema.parse(input);
    await assertDealAccess(parsed.dealId);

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

const ImportTravelRowsSchema = z.object({
  dealId: z.string().uuid(),
  rows: z
    .array(
      AddTravelRowSchema.omit({ dealId: true }).extend({
        // A sheet can contain blank lines; they are counted as skipped instead
        // of failing the whole import on the first empty row.
        travelAgent: z.string().trim().default(""),
      }),
    )
    .max(1000)
    .default([]),
  transfers: z
    .array(
      z.object({
        transferDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid transfer date"),
        transferMode: z.enum(["bank_transfer", "cheque", "cash", "online", "other"], {
          message: "Validation: Invalid transfer mode",
        }),
        transferRef: z.string().trim().optional().nullable(),
        amount: moneyString("0"),
        remarks: z.string().trim().optional().nullable(),
        paymentDestination: z
          .enum(["company", "insurance_company"], {
            message: "Validation: Invalid payment destination",
          })
          .default("company"),
      }),
    )
    .max(1000)
    .default([]),
});

/**
 * Bulk import for the deal-detail Travel Posting card: the same workbook the
 * New Deal form accepts is applied straight to the saved deal, so an agent's
 * sheet does not have to be retyped row by row.
 *
 * One transaction for the whole sheet: rows without an agent name and
 * transfers without an amount are skipped (they would corrupt the posting
 * total), and the posting header is created/updated exactly like the
 * single-row action does.
 */
export async function importTravelPostingRowsAction(
  input: z.infer<typeof ImportTravelRowsSchema>,
) {
  return safeActionHandler(async () => {
    const parsed = ImportTravelRowsSchema.parse(input);
    const scope = await assertDealAccess(parsed.dealId);
    const { rows, transfers, skipped, totalPremium } = normalizeTravelPostingImport(parsed);

    if (rows.length === 0 && transfers.length === 0) {
      throw new Error(
        "Validation: Nothing to import — no travel agent names or transfer amounts were found in the file.",
      );
    }

    const premiumTotal = new Decimal(totalPremium);

    await db.transaction(async (tx) => {
      let postingId: string;

      const [existing] = await tx
        .select()
        .from(travelPostings)
        .where(eq(travelPostings.dealId, parsed.dealId))
        .limit(1);

      if (!existing) {
        const [created] = await tx
          .insert(travelPostings)
          .values({
            dealId: parsed.dealId,
            totalPolicyAmount: premiumTotal.toFixed(2),
            totalPostingAmount: premiumTotal.toFixed(2),
          })
          .returning();
        postingId = created.id;
      } else {
        postingId = existing.id;
        if (premiumTotal.gt(0)) {
          await tx
            .update(travelPostings)
            .set({
              totalPostingAmount: new Decimal(existing.totalPostingAmount || "0")
                .plus(premiumTotal)
                .toFixed(2),
              updatedAt: new Date(),
            })
            .where(eq(travelPostings.id, postingId));
        }
      }

      if (rows.length > 0) {
        await tx.insert(travelPostingRows).values(
          rows.map((row) => ({
            postingId,
            travelAgent: row.travelAgent,
            policyNumber: row.policyNumber,
            premium: row.premium,
            commissionPercentage: row.commissionPercentage,
            commissionApproval: row.commissionApproval,
            remarks: row.remarks,
          })),
        );
      }

      if (transfers.length > 0) {
        await tx.insert(travelTransfers).values(
          transfers.map((transfer) => ({
            dealId: parsed.dealId,
            transferDate: transfer.transferDate,
            transferMode: transfer.transferMode,
            transferRef: transfer.transferRef,
            amount: transfer.amount,
            remarks: transfer.remarks,
            paymentDestination: transfer.paymentDestination,
            createdBy: scope.profileId,
          })),
        );
      }
    });

    await syncTravelTransferAccounts(parsed.dealId);
    revalidatePath(`/deals/${parsed.dealId}`);
    revalidatePath("/accounts/travel-transfers");
    revalidatePath("/accounts/receivables");
    return { importedRows: rows.length, importedTransfers: transfers.length, skipped };
  });
}

const DeleteTravelRowSchema = z.object({
  rowId: z.string().uuid("Validation: Invalid travel row ID"),
  dealId: z.string().uuid("Validation: Invalid deal ID"),
});

export async function deleteTravelPostingRowAction(input: z.infer<typeof DeleteTravelRowSchema>) {
  return safeActionHandler(async () => {
    const parsed = DeleteTravelRowSchema.parse(input);
    await assertDealAccess(parsed.dealId);

    // The row id comes from the browser: confirm it belongs to *this* deal
    // before deleting, otherwise a crafted id could remove another deal's row.
    const row = await db.query.travelPostingRows.findFirst({
      where: eq(travelPostingRows.id, parsed.rowId),
      columns: { id: true, postingId: true },
    });
    if (!row) throw new Error("Not found: Travel row does not exist.");
    const posting = await db.query.travelPostings.findFirst({
      where: and(
        eq(travelPostings.id, row.postingId),
        eq(travelPostings.dealId, parsed.dealId),
      ),
      columns: { id: true },
    });
    if (!posting) throw new Error("Forbidden: That travel row belongs to another deal.");

    await db.delete(travelPostingRows).where(eq(travelPostingRows.id, row.id));
    revalidatePath(`/deals/${parsed.dealId}`);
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
    const parsed = AddDealPolicySchema.parse(input);
    await assertDealAccess(parsed.dealId);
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

const DeleteDealPolicySchema = z.object({
  policyId: z.string().uuid("Validation: Invalid policy ID"),
  dealId: z.string().uuid("Validation: Invalid deal ID"),
});

export async function deleteDealPolicyAction(input: z.infer<typeof DeleteDealPolicySchema>) {
  return safeActionHandler(async () => {
    const parsed = DeleteDealPolicySchema.parse(input);
    await assertDealAccess(parsed.dealId);

    // Delete only a policy that belongs to this deal.
    const policy = await db.query.dealPolicies.findFirst({
      where: and(eq(dealPolicies.id, parsed.policyId), eq(dealPolicies.dealId, parsed.dealId)),
      columns: { id: true },
    });
    if (!policy) throw new Error("Not found: Policy does not belong to this deal.");

    await db.delete(dealPolicies).where(eq(dealPolicies.id, policy.id));
    revalidatePath(`/deals/${parsed.dealId}`);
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
  paymentDestination: z
    .enum(["company", "insurance_company"], {
      message: "Validation: Invalid payment destination",
    })
    .default("company"),
});

export async function addTravelTransferAction(input: z.infer<typeof AddTravelTransferSchema>) {
  return safeActionHandler(async () => {
    const parsed = AddTravelTransferSchema.parse(input);
    const scope = await assertDealAccess(parsed.dealId);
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
        paymentDestination: parsed.paymentDestination,
        createdBy: scope.profileId,
      })
      .returning();

    await syncTravelTransferAccounts(parsed.dealId);
    revalidatePath(`/deals/${parsed.dealId}`);
    revalidatePath("/accounts/travel-transfers");
    revalidatePath("/accounts/receivables");
    return created;
  });
}

const DeleteTravelTransferSchema = z.object({
  transferId: z.string().uuid("Validation: Invalid transfer ID"),
  dealId: z.string().uuid("Validation: Invalid deal ID"),
});

export async function deleteTravelTransferAction(input: z.infer<typeof DeleteTravelTransferSchema>) {
  return safeActionHandler(async () => {
    const parsed = DeleteTravelTransferSchema.parse(input);
    await assertDealAccess(parsed.dealId);

    // Delete only a transfer that belongs to this deal.
    const transfer = await db.query.travelTransfers.findFirst({
      where: and(
        eq(travelTransfers.id, parsed.transferId),
        eq(travelTransfers.dealId, parsed.dealId),
      ),
      columns: { id: true },
    });
    if (!transfer) throw new Error("Not found: Transfer does not belong to this deal.");

    await db.delete(travelTransfers).where(eq(travelTransfers.id, transfer.id));
    await syncTravelTransferAccounts(parsed.dealId);
    revalidatePath(`/deals/${parsed.dealId}`);
    revalidatePath("/accounts/travel-transfers");
    revalidatePath("/accounts/receivables");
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