"use server";

import Decimal from "decimal.js";
import { and, eq, isNull } from "drizzle-orm";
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

const sanitizeMoney = (value: string) =>
  value
    .replace(/[,\s]/g, "")
    .replace(/^(rs\.?|pkr)/i, "")
    .replace(/[^\d.-]/g, "");

const moneyString = (fallback?: string) => {
  const base = z.string().transform(sanitizeMoney);
  return fallback === undefined ? base : base.default(fallback);
};

const optionalMoneyString = z.preprocess(
  (value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    if (typeof value === "string" && value.trim() === "") return null;
    return value;
  },
  z.string().transform(sanitizeMoney).nullable().optional(),
);

const optionalDateString = z.preprocess(
  (value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    if (typeof value === "string" && value.trim() === "") return null;
    return value;
  },
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid date")
    .nullable()
    .optional(),
);

const SrNoSchema = z.union([z.number(), z.string()]).optional().nullable();

const TravelRowFieldsSchema = z.object({
  srNo: SrNoSchema,
  travelAgent: z.string().trim().optional().nullable(),
  dateIssued: optionalDateString,
  policyNumber: z.string().trim().optional().nullable(),
  premium: moneyString("0"),
  commissionPercentage: moneyString("0"),
  agentName: z.string().trim().optional().nullable(),
  payableOwn: optionalMoneyString,
  payableInsurance: optionalMoneyString,
  remarks: z.string().trim().optional().nullable(),
});

function parseSrNo(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === "number" ? value : Number(String(value).trim());
  return Number.isInteger(n) && n > 0 ? n : null;
}

function parseRowMoney(premiumRaw: string, commissionRaw: string) {
  const prem = new Decimal(premiumRaw || "0");
  const commPct = new Decimal(commissionRaw || "0");
  if (prem.lt(0)) throw new Error("Validation: Premium cannot be negative.");
  if (commPct.lt(0) || commPct.gt(100)) {
    throw new Error("Validation: Commission % must be between 0 and 100.");
  }
  return { prem, commPct };
}

const canOverridePayables = (role: string) =>
  role === "admin" || role === "management";

async function getOrCreateTravelPosting(dealId: string) {
  const existing = await db.query.travelPostings.findFirst({
    where: eq(travelPostings.dealId, dealId),
  });
  if (existing) return existing;
  const [created] = await db
    .insert(travelPostings)
    .values({
      dealId,
      totalPolicyAmount: "0",
      totalPostingAmount: "0",
    })
    .returning();
  return created;
}

async function nextSrNoForPosting(postingId: string): Promise<number> {
  const rows = await db
    .select({ srNo: travelPostingRows.srNo })
    .from(travelPostingRows)
    .where(eq(travelPostingRows.postingId, postingId));
  const max = rows.reduce((acc, r) => Math.max(acc, Number(r.srNo) || 0), 0);
  return max + 1;
}

/** Sum of row premiums -> header `total_policy_amount`. */
async function recalcPostingPolicyTotal(postingId: string) {
  const rows = await db
    .select({ premium: travelPostingRows.premium })
    .from(travelPostingRows)
    .where(eq(travelPostingRows.postingId, postingId));
  const totalPremium = rows.reduce(
    (acc, r) => acc.plus(r.premium ?? 0),
    new Decimal(0),
  );
  await db
    .update(travelPostings)
    .set({
      totalPolicyAmount: totalPremium.toFixed(2),
      updatedAt: new Date(),
    })
    .where(eq(travelPostings.id, postingId));
}

/**
 * Sum of active transfers -> header `total_posting_amount`. The database
 * balance trigger compares this with the rows' payable-to-own total, so
 * keeping it aligned means posting status / Matched updates automatically.
 */
async function syncPostingTransferTotal(dealId: string) {
  const posting = await db.query.travelPostings.findFirst({
    where: eq(travelPostings.dealId, dealId),
    columns: { id: true },
  });
  if (!posting) return;
  const transfers = await db
    .select({ amount: travelTransfers.amount })
    .from(travelTransfers)
    .where(and(eq(travelTransfers.dealId, dealId), isNull(travelTransfers.deletedAt)));
  const totalTransferred = transfers.reduce(
    (acc, t) => acc.plus(t.amount ?? 0),
    new Decimal(0),
  );
  await db
    .update(travelPostings)
    .set({
      totalPostingAmount: totalTransferred.toFixed(2),
      updatedAt: new Date(),
    })
    .where(eq(travelPostings.id, posting.id));
}

const AddTravelRowSchema = TravelRowFieldsSchema.extend({
  dealId: z.string().uuid(),
});

export async function addTravelPostingRowAction(input: z.infer<typeof AddTravelRowSchema>) {
  return safeActionHandler(async () => {
    const parsed = AddTravelRowSchema.parse(input);
    const scope = await assertDealAccess(parsed.dealId);

    const travelAgent = (parsed.travelAgent ?? "").trim() || null;
    const agentName = (parsed.agentName ?? "").trim() || null;
    if (!travelAgent && !agentName) {
      throw new Error("Validation: Travel agent / passenger or agent name is required.");
    }

    const { prem, commPct } = parseRowMoney(parsed.premium, parsed.commissionPercentage);
    const needsApproval = commPct.gt(45);
    const posting = await getOrCreateTravelPosting(parsed.dealId);
    const srNo = parseSrNo(parsed.srNo) ?? (await nextSrNoForPosting(posting.id));
    const payableCompany = prem.minus(prem.times(commPct).div(100)).toFixed(2);

    const [row] = await db
      .insert(travelPostingRows)
      .values({
        postingId: posting.id,
        srNo: String(srNo),
        travelAgent,
        dateIssued: parsed.dateIssued ?? null,
        agentName,
        policyNumber: parsed.policyNumber?.trim() || null,
        premium: prem.toFixed(2),
        commissionPercentage: commPct.toFixed(4),
        payableCompany,
        payableOwn:
          canOverridePayables(scope.role) && parsed.payableOwn
            ? new Decimal(parsed.payableOwn).toFixed(2)
            : null,
        payableInsurance:
          canOverridePayables(scope.role) && parsed.payableInsurance
            ? new Decimal(parsed.payableInsurance).toFixed(2)
            : null,
        commissionApproval: needsApproval,
        remarks: parsed.remarks || null,
      })
      .returning();

    await recalcPostingPolicyTotal(posting.id);
    revalidatePath(`/deals/${parsed.dealId}`);
    return row;
  });
}

const UpdateTravelRowSchema = TravelRowFieldsSchema.extend({
  rowId: z.string().uuid("Validation: Invalid travel row ID"),
  dealId: z.string().uuid("Validation: Invalid deal ID"),
});

export async function updateTravelPostingRowAction(
  input: z.infer<typeof UpdateTravelRowSchema>,
) {
  return safeActionHandler(async () => {
    const parsed = UpdateTravelRowSchema.parse(input);
    const scope = await assertDealAccess(parsed.dealId);

    const [owned] = await db
      .select({ id: travelPostingRows.id, postingId: travelPostingRows.postingId })
      .from(travelPostingRows)
      .innerJoin(travelPostings, eq(travelPostings.id, travelPostingRows.postingId))
      .where(
        and(
          eq(travelPostingRows.id, parsed.rowId),
          eq(travelPostings.dealId, parsed.dealId),
        ),
      )
      .limit(1);
    if (!owned) throw new Error("Not found: Travel row does not exist on this deal.");

    const travelAgent = (parsed.travelAgent ?? "").trim() || null;
    const agentName = (parsed.agentName ?? "").trim() || null;
    const { prem, commPct } = parseRowMoney(parsed.premium, parsed.commissionPercentage);
    const payableCompany = prem.minus(prem.times(commPct).div(100)).toFixed(2);

    const updates: Partial<typeof travelPostingRows.$inferInsert> = {
      travelAgent,
      agentName,
      dateIssued: parsed.dateIssued ?? null,
      policyNumber: parsed.policyNumber?.trim() || null,
      premium: prem.toFixed(2),
      commissionPercentage: commPct.toFixed(4),
      payableCompany,
      remarks: parsed.remarks || null,
    };
    const srNo = parseSrNo(parsed.srNo);
    if (srNo !== null) updates.srNo = String(srNo);
    if (canOverridePayables(scope.role)) {
      if (parsed.payableOwn !== undefined) {
        updates.payableOwn =
          parsed.payableOwn === null ? null : new Decimal(parsed.payableOwn).toFixed(2);
      }
      if (parsed.payableInsurance !== undefined) {
        updates.payableInsurance =
          parsed.payableInsurance === null
            ? null
            : new Decimal(parsed.payableInsurance).toFixed(2);
      }
    }

    const [updated] = await db
      .update(travelPostingRows)
      .set(updates)
      .where(eq(travelPostingRows.id, owned.id))
      .returning();

    await recalcPostingPolicyTotal(owned.postingId);
    revalidatePath(`/deals/${parsed.dealId}`);
    return updated;
  });
}

const UpdateTravelPostingHeaderSchema = z.object({
  dealId: z.string().uuid("Validation: Invalid deal ID"),
  totalPolicyAmount: moneyString("0"),
  totalPostingAmount: moneyString("0"),
  postingFrom: optionalDateString,
  postingTo: optionalDateString,
});

export async function updateTravelPostingHeaderAction(
  input: z.infer<typeof UpdateTravelPostingHeaderSchema>,
) {
  return safeActionHandler(async () => {
    const parsed = UpdateTravelPostingHeaderSchema.parse(input);
    await assertDealAccess(parsed.dealId);

    const policyTotal = new Decimal(parsed.totalPolicyAmount || "0");
    const postingTotal = new Decimal(parsed.totalPostingAmount || "0");
    if (policyTotal.lt(0) || postingTotal.lt(0)) {
      throw new Error("Validation: Header amounts cannot be negative.");
    }
    const from = parsed.postingFrom ?? null;
    const to = parsed.postingTo ?? null;
    if (from && to && to < from) {
      throw new Error("Validation: Posting To date cannot be before Posting From.");
    }

    const existing = await db.query.travelPostings.findFirst({
      where: eq(travelPostings.dealId, parsed.dealId),
    });
    let header;
    if (!existing) {
      [header] = await db
        .insert(travelPostings)
        .values({
          dealId: parsed.dealId,
          totalPolicyAmount: policyTotal.toFixed(2),
          totalPostingAmount: postingTotal.toFixed(2),
          postingFrom: from,
          postingTo: to,
        })
        .returning();
    } else {
      [header] = await db
        .update(travelPostings)
        .set({
          totalPolicyAmount: policyTotal.toFixed(2),
          totalPostingAmount: postingTotal.toFixed(2),
          postingFrom: from,
          postingTo: to,
          updatedAt: new Date(),
        })
        .where(eq(travelPostings.id, existing.id))
        .returning();
    }

    revalidatePath(`/deals/${parsed.dealId}`);
    return header;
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
        bankName: z.string().trim().optional().nullable(),
        agent: z.string().trim().optional().nullable(),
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
    const { rows, transfers, skipped } = normalizeTravelPostingImport(parsed);

    if (rows.length === 0 && transfers.length === 0) {
      throw new Error(
        "Validation: Nothing to import — no travel agent names or transfer amounts were found in the file.",
      );
    }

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
            totalPolicyAmount: "0",
            totalPostingAmount: "0",
          })
          .returning();
        postingId = created.id;
      } else {
        postingId = existing.id;
      }

      if (rows.length > 0) {
        const existingRows = await tx
          .select({ srNo: travelPostingRows.srNo })
          .from(travelPostingRows)
          .where(eq(travelPostingRows.postingId, postingId));
        const baseSr = existingRows.reduce(
          (acc, r) => Math.max(acc, Number(r.srNo) || 0),
          0,
        );
        await tx.insert(travelPostingRows).values(
          rows.map((row, index) => {
            const prem = new Decimal(row.premium);
            const pct = new Decimal(row.commissionPercentage);
            const commission = prem.times(pct).div(100);
            return {
              postingId,
              srNo: String(row.srNo ?? baseSr + index + 1),
              travelAgent: row.travelAgent,
              dateIssued: row.dateIssued,
              agentName: row.agentName,
              policyNumber: row.policyNumber,
              premium: prem.toFixed(2),
              commissionPercentage: pct.toFixed(4),
              payableCompany: prem.minus(commission).toFixed(2),
              commissionApproval: row.commissionApproval,
              remarks: row.remarks,
            };
          }),
        );
      }

      if (transfers.length > 0) {
        await tx.insert(travelTransfers).values(
          transfers.map((transfer) => ({
            dealId: parsed.dealId,
            transferDate: transfer.transferDate,
            transferMode: transfer.transferMode,
            transferRef: transfer.transferRef,
            bankName: transfer.bankName,
            agent: transfer.agent,
            amount: transfer.amount,
            remarks: transfer.remarks,
            paymentDestination: transfer.paymentDestination,
            createdBy: scope.profileId,
          })),
        );
      }

      // Reconcile header totals: policy amount = sum of premiums, posting amount
      // = active transfers (the database balance trigger compares this to the
      // rows' payable-to-own total).
      const allRows = await tx
        .select({ premium: travelPostingRows.premium })
        .from(travelPostingRows)
        .where(eq(travelPostingRows.postingId, postingId));
      const allTransfers = await tx
        .select({ amount: travelTransfers.amount })
        .from(travelTransfers)
        .where(
          and(
            eq(travelTransfers.dealId, parsed.dealId),
            isNull(travelTransfers.deletedAt),
          ),
        );
      const totalPremium = allRows.reduce(
        (acc, r) => acc.plus(r.premium ?? 0),
        new Decimal(0),
      );
      const totalTransferred = allTransfers.reduce(
        (acc, t) => acc.plus(t.amount ?? 0),
        new Decimal(0),
      );
      await tx
        .update(travelPostings)
        .set({
          totalPolicyAmount: totalPremium.toFixed(2),
          totalPostingAmount: totalTransferred.toFixed(2),
          updatedAt: new Date(),
        })
        .where(eq(travelPostings.id, postingId));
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
    await recalcPostingPolicyTotal(row.postingId);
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

const TravelTransferFieldsSchema = z.object({
  transferDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid transfer date"),
  transferMode: z.enum(["bank_transfer", "cheque", "cash", "online", "other"], {
    message: "Validation: Invalid transfer mode",
  }),
  transferRef: z.string().trim().optional().nullable(),
  bankName: z.string().trim().optional().nullable(),
  agent: z.string().trim().optional().nullable(),
  amount: moneyString("0"),
  remarks: z.string().trim().optional().nullable(),
  paymentDestination: z
    .enum(["company", "insurance_company"], {
      message: "Validation: Invalid payment destination",
    })
    .default("company"),
});

const AddTravelTransferSchema = TravelTransferFieldsSchema.extend({
  dealId: z.string().uuid(),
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
        bankName: parsed.bankName || null,
        agent: parsed.agent || null,
        amount: amt.toFixed(2),
        remarks: parsed.remarks || null,
        paymentDestination: parsed.paymentDestination,
        createdBy: scope.profileId,
      })
      .returning();

    await syncPostingTransferTotal(parsed.dealId);
    await syncTravelTransferAccounts(parsed.dealId);
    revalidatePath(`/deals/${parsed.dealId}`);
    revalidatePath("/accounts/travel-transfers");
    revalidatePath("/accounts/receivables");
    return created;
  });
}

const UpdateTravelTransferSchema = TravelTransferFieldsSchema.extend({
  transferId: z.string().uuid("Validation: Invalid transfer ID"),
  dealId: z.string().uuid("Validation: Invalid deal ID"),
});

export async function updateTravelTransferAction(
  input: z.infer<typeof UpdateTravelTransferSchema>,
) {
  return safeActionHandler(async () => {
    const parsed = UpdateTravelTransferSchema.parse(input);
    await assertDealAccess(parsed.dealId);
    const amt = new Decimal(parsed.amount || "0");
    if (amt.lte(0)) throw new Error("Validation: Transfer amount must be greater than 0.");

    const transfer = await db.query.travelTransfers.findFirst({
      where: and(
        eq(travelTransfers.id, parsed.transferId),
        eq(travelTransfers.dealId, parsed.dealId),
      ),
      columns: { id: true },
    });
    if (!transfer) throw new Error("Not found: Transfer does not belong to this deal.");

    const [updated] = await db
      .update(travelTransfers)
      .set({
        transferDate: parsed.transferDate,
        transferMode: parsed.transferMode,
        transferRef: parsed.transferRef || null,
        bankName: parsed.bankName || null,
        agent: parsed.agent || null,
        amount: amt.toFixed(2),
        remarks: parsed.remarks || null,
        paymentDestination: parsed.paymentDestination,
      })
      .where(eq(travelTransfers.id, transfer.id))
      .returning();

    await syncPostingTransferTotal(parsed.dealId);
    await syncTravelTransferAccounts(parsed.dealId);
    revalidatePath(`/deals/${parsed.dealId}`);
    revalidatePath("/accounts/travel-transfers");
    revalidatePath("/accounts/receivables");
    return updated;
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
    await syncPostingTransferTotal(parsed.dealId);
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