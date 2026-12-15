"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { z } from "zod";
import { db, withScopedTransaction } from "@/db";
import {
  appSettings,
  clients,
  deals,
  dealStages,
  dealStageRemarks,
  profiles,
  dealInstallments,
  dealPolicies,
  insuranceTypes,
  travelPostings,
  travelPostingRows,
  travelTransfers,
  emailHistory,
} from "@/db/schema";
import {
  assertAdmin,
  assertManagementOrAdmin,
  getServerVisibilityScope,
  requireSession,
  type ServerVisibilityScope,
} from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";
import {
  allocateNetPremium,
  deriveTaggedPeriod,
  generatePaymentSchedule,
  validateCustomInstallmentSum,
  validatePlanTotal,
  validateTravelTransferMatch,
} from "@/lib/services/payment-schedule.service";
import {
  checkDealPolicyConflict,
  checkTravelPolicyConflict,
  validatePolicyNumberBatch,
} from "@/lib/services/duplicate-detection.service";
import { notifyUserSafe } from "@/lib/services/notifications.service";

import { todayInKarachi } from "@/lib/notifications";
// Humans type "1,000", "PKR 1 000", "12.5%" etc. Strip presentation characters
// before validating so a grouped amount is never rejected as invalid currency.
const MoneyStringSchema = z.preprocess(
  (value) =>
    typeof value === "string"
      ? value
          .replace(/[,\s]/g, "")
          .replace(/^(rs\.?|pkr)/i, "")
          .replace(/[^\d.]/g, "")
      : value,
  z.string().regex(/^\d+(\.\d{1,4})?$/, "Validation: Invalid currency format"),
);

const CustomInstallmentSchema = z.object({
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid date format"),
  amount: MoneyStringSchema,
});

const TravelPolicySchema = z.object({
  serialNumber: z.string().trim(),
  travelAgentName: z.string().trim().min(1, "Validation: Travel agent name required"),
  policyIssueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid date"),
  policyNumber: z.string().trim().min(1, "Validation: Policy number required"),
  premium: MoneyStringSchema,
  commissionPercentage: MoneyStringSchema,
});

const TravelTransferSchema = z.object({
  transferDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid date"),
  transferMode: z.enum(["bank_transfer", "cheque", "cash", "online", "other"], {
    message: "Validation: Invalid transfer mode",
  }),
  transferRef: z.string().trim(),
  amount: MoneyStringSchema,
  remarks: z.string().trim().optional(),
});

const BulkPolicySchema = z.object({
  coverNoteNumber: z.string().trim().optional().nullable(),
  policyNumber: z.string().trim().optional().nullable(),
  grossPremium: MoneyStringSchema,
  netPremium: MoneyStringSchema,
  remarks: z.string().trim().optional().nullable(),
});

const CreateDealSchema = z.object({
  submissionKey: z.string().min(8, "Validation: Stable submission key required"),
  dealType: z.enum(["fresh", "renewal"]).default("fresh"),
  policyType: z.enum(["single", "bulk"]).default("single"),
  clientId: z.string().uuid("Validation: Invalid client ID"),
  stageId: z.string().uuid("Validation: Invalid stage ID"),
  insuranceCompanyId: z.string().uuid().optional().nullable(),
  insuranceTypeId: z.string().uuid().optional().nullable(),
  sourceId: z.string().uuid().optional().nullable(),
  assignedDoId: z.string().uuid().optional().nullable(),
  city: z.string().trim().max(120).optional().nullable(),

  // Financial fields
  grossPremium: MoneyStringSchema,
  netPremium: MoneyStringSchema,
  commissionPercentage: MoneyStringSchema.default("0"),
  marketingBudgetPercentage: MoneyStringSchema.default("0"),
  loading: MoneyStringSchema.default("0"),

  // B2B Commission fields
  b2bCommission: MoneyStringSchema.default("0"),
  b2bCommissionType: z.enum(["fixed", "percentage"]).default("fixed"),
  b2bCommissionPercentage: MoneyStringSchema.default("0"),
  b2bTakerId: z.string().uuid().optional().nullable(),
  b2bTakerName: z.string().trim().optional().nullable(),

  // Policy fields
  policyNumber: z.string().trim().optional().nullable(),
  coverNoteNumber: z.string().trim().optional().nullable(),
  policyStartDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  policyEndDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  renewalDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),

  // Payment fields
  paymentDestination: z.enum(["company", "insurance_company"]).default("company"),
  paymentMode: z.string().trim().optional().nullable(),
  paymentSchedule: z
    .enum(["Monthly", "Quarterly", "Bi-Annually", "Annually", "Custom"])
    .optional()
    .nullable(),
  paymentReceiveDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  transactionReference: z.string().trim().optional().nullable(),
  paymentRemarks: z.string().trim().optional().nullable(),

  // Payment schedule (auto or custom)
  customInstallments: z.array(CustomInstallmentSchema).optional(),

  // Travel bulk policies (if policyType === "bulk")
  travelPolicies: z.array(TravelPolicySchema).optional(),
  travelTransfers: z.array(TravelTransferSchema).optional(),

  // Standard (non-travel) bulk policy rows
  bulkPolicies: z.array(BulkPolicySchema).optional(),

  notes: z.string().trim().optional().nullable(),
  lostReason: z.string().trim().max(500).optional().nullable(),
});

/**
 * Extended idempotent deal creation with:
 * - Payment schedule generation (Monthly/Quarterly/Bi-Annual/Custom)
 * - Travel bulk policy validation & creation
 * - Duplicate policy number detection
 * - B2B commission tracking
 * - Immutable base_percentage snapshotting (Bug #2 parity)
 */
export async function createDealAction(input: z.input<typeof CreateDealSchema>) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = CreateDealSchema.parse(input);

    // 1. Check idempotency key first
    const existing = await db.query.deals.findFirst({
      where: eq(deals.submissionKey, parsed.submissionKey),
    });
    if (existing) {
      return { dealId: existing.id, dealNumber: existing.dealNumber };
    }

    const scope = await getServerVisibilityScope();

    // 2. The posted client must be visible to the caller (never trust a UUID).
    const visibleClient = await db.query.clients.findFirst({
      where: and(eq(clients.id, parsed.clientId), buildClientScopeWhere(scope)),
      columns: { id: true },
    });
    if (!visibleClient) {
      throw new Error("Forbidden: Client not found or access denied.");
    }

    // 3. Stage rules (the DB trigger only guards stage *changes*, not inserts).
    const targetStage = await db.query.dealStages.findFirst({
      where: eq(dealStages.id, parsed.stageId),
      columns: { isWon: true, isLost: true },
    });
    if (!targetStage) {
      throw new Error("Validation: Deal stage not found.");
    }
    const lostReason = parsed.lostReason?.trim() || null;
    if (targetStage.isLost && !lostReason) {
      throw new Error("Validation: Lost reason is required when creating a deal in a lost stage.");
    }

    // 4. Bulk rows are the authoritative source for bulk deal totals.
    const travelPolicies = parsed.travelPolicies ?? [];
    const insuranceTypeRow = parsed.insuranceTypeId
      ? await db.query.insuranceTypes.findFirst({
          where: eq(insuranceTypes.id, parsed.insuranceTypeId),
          columns: { name: true },
        })
      : null;
    const isTravelProduct = /travel/i.test(insuranceTypeRow?.name ?? "");
    const isTravelBulk = isTravelProduct && parsed.policyType === "bulk";
    const isStandardBulk = parsed.policyType === "bulk" && !isTravelProduct;
    const bulkPolicies = (parsed.bulkPolicies ?? []).filter(
      (p) =>
        (p.policyNumber ?? "").trim() !== "" ||
        new Decimal(p.grossPremium || 0).gt(0) ||
        new Decimal(p.netPremium || 0).gt(0),
    );

    let grossPremium = new Decimal(parsed.grossPremium);
    let netPremium = new Decimal(parsed.netPremium);

    if (isTravelBulk) {
      if (travelPolicies.length === 0) {
        throw new Error("Validation: Add at least one travel policy row.");
      }
      grossPremium = travelPolicies.reduce((sum, p) => sum.plus(p.premium || 0), new Decimal(0));
      netPremium = grossPremium;
    }

    if (isStandardBulk) {
      if (bulkPolicies.length === 0) {
        throw new Error("Validation: Add at least one bulk policy row.");
      }
      grossPremium = bulkPolicies.reduce((sum, p) => sum.plus(p.grossPremium || 0), new Decimal(0));
      netPremium = bulkPolicies.reduce((sum, p) => sum.plus(p.netPremium || 0), new Decimal(0));
    }

    // A deal born Won must carry real premium (receivables/reports depend on it).
    if (targetStage.isWon && grossPremium.lte(0)) {
      throw new Error("Validation: A Won deal requires a gross premium greater than 0.");
    }

    // Travel deals reach Won through a balanced posting; a single travel policy
    // has no posting (the DB guard would block the later stage move too).
    if (targetStage.isWon && isTravelProduct && !isTravelBulk) {
      throw new Error(
        "Validation: Travel deals can only be created in a Won stage as a Bulk Policy with a Balanced posting.",
      );
    }

    // 5. Duplicate policy detection (single, standard bulk and travel bulk).
    if (parsed.policyType === "single" && parsed.policyNumber) {
      const conflict = await checkDealPolicyConflict(parsed.policyNumber);
      if (conflict) {
        throw new Error(
          `Duplicate Policy: ${parsed.policyNumber} already exists in ${conflict.source} - ${conflict.dealNumber} (${conflict.clientName})`,
        );
      }
    }

    if (isStandardBulk) {
      const batchResult = await validatePolicyNumberBatch(
        bulkPolicies.map((p, index) => ({ index, policyNumber: p.policyNumber ?? "" })),
      );
      if (batchResult.length > 0) {
        const first = batchResult[0];
        throw new Error(`Duplicate Policy (row ${first.index + 1}): ${first.error}`);
      }
    }

    if (isTravelBulk) {
      const seen = new Map<string, number>();
      for (let index = 0; index < travelPolicies.length; index += 1) {
        const policy = travelPolicies[index];
        const normalized = policy.policyNumber.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
        const firstIndex = seen.get(normalized);
        if (firstIndex !== undefined) {
          throw new Error(
            `Duplicate Travel Policy: row ${index + 1} repeats row ${firstIndex + 1} in this deal.`,
          );
        }
        seen.set(normalized, index);

        const conflict = await checkTravelPolicyConflict(policy.policyNumber);
        if (conflict) {
          throw new Error(
            `Duplicate Travel Policy: ${policy.policyNumber} is already used (${conflict.reference}).`,
          );
        }
      }

      if (parsed.travelTransfers && parsed.travelTransfers.length > 0) {
        const matchResult = validateTravelTransferMatch(travelPolicies, parsed.travelTransfers);
        if (!matchResult.valid) {
          throw new Error(
            `Transfer Mismatch: Transfer total differs from payable by Rs ${Math.abs(matchResult.difference)}`,
          );
        }
      }
    }

    // 6. Payment schedule validation: the plan collects the Gross Premium
    // (receivables and invoices are raised against gross too), so a custom
    // schedule must add up to gross — matching net was the old, wrong rule.
    if (parsed.paymentSchedule === "Custom") {
      if (!parsed.customInstallments || parsed.customInstallments.length === 0) {
        throw new Error("Validation: Add at least one custom instalment.");
      }
      const grossMatch = validateCustomInstallmentSum(
        parsed.customInstallments,
        grossPremium.toFixed(2),
      );
      if (!grossMatch.valid) {
        throw new Error(
          `Custom Installment Sum Mismatch: Total differs from Gross Premium by Rs ${grossMatch.difference}`,
        );
      }
    }

    // 5. Determine originating DO and supervisory Team Lead
    const assignedDoId =
      session.role === "do" ? session.profileId : (parsed.assignedDoId ?? session.profileId);

    const doProfile = await db.query.profiles.findFirst({
      where: eq(profiles.id, assignedDoId),
      with: { team: true },
    });

    // 6. Snapshot base_percentage immutably at deal creation
    const baseSetting = await db.query.appSettings.findFirst({
      where: eq(appSettings.key, "tagged_premium_base_percentage"),
    });
    const basePct = new Decimal(baseSetting?.value ?? "13");
    const netDec = netPremium;

    // Company/type commission is locked by the master matrix — enforce it here
    // too so a crafted request cannot bypass the read-only field.
    let commissionPct = new Decimal(parsed.commissionPercentage);
    if (parsed.insuranceCompanyId && parsed.insuranceTypeId) {
      const matrixSetting = await db.query.appSettings.findFirst({
        where: eq(appSettings.key, "company_commission_matrix"),
      });
      if (matrixSetting?.value) {
        try {
          const matrix = JSON.parse(matrixSetting.value) as Record<string, Record<string, string>>;
          const locked = matrix[parsed.insuranceCompanyId]?.[parsed.insuranceTypeId];
          if (locked && locked.trim() !== "" && new Decimal(locked).gte(0)) {
            commissionPct = new Decimal(locked);
          }
        } catch {
          // A malformed setting must never block deal creation.
        }
      }
    }

    // Atomic deal numbering. Two concurrent saves used to read the same MAX()
    // and emit the same `DEAL-xxxxxx`; the sequence (migration 0034) removes
    // that race. The legacy MAX()+1 path stays as a fallback so the app keeps
    // working before that migration is applied.
    let dealNumber: string;
    try {
      const seq = await db.execute<{ next_num: string }>(
        sql`SELECT nextval('deal_number_seq')::text AS next_num`,
      );
      const nextNum = seq[0]?.next_num;
      if (!nextNum) throw new Error("Deal number sequence returned no value");
      dealNumber = `DEAL-${nextNum.padStart(6, "0")}`;
    } catch {
      const latestDeal = await db.execute<{ max_num: string | null }>(
        sql`SELECT MAX(CAST(SUBSTRING(deal_number FROM 6) AS INTEGER))::text AS max_num FROM deals WHERE deal_number ~ '^DEAL-[0-9]+$'`,
      );
      const nextNum = (Number(latestDeal[0]?.max_num || "1000") || 1000) + 1;
      dealNumber = `DEAL-${String(nextNum).padStart(6, "0")}`;
    }

    // 7. Create the deal and every dependent row atomically. A partial save
    // (deal without its policies / instalments / travel posting) is worse than
    // a clean failure, so everything happens inside one transaction.
    const created = await withScopedTransaction(
      async (tx) => {
        const [deal] = await tx
          .insert(deals)
          .values({
            dealNumber,
            submissionKey: parsed.submissionKey,
            dealType: parsed.dealType,
            policyType: parsed.policyType,
            clientId: parsed.clientId,
            stageId: parsed.stageId,
            insuranceCompanyId: parsed.insuranceCompanyId ?? null,
            insuranceTypeId: parsed.insuranceTypeId ?? null,
            sourceId: parsed.sourceId ?? null,
            assignedDoId,
            teamId: doProfile?.teamId ?? session.teamId,
            teamLeadId: doProfile?.team?.leadId ?? null,
            city: parsed.city ?? null,

            // Financial fields (bulk totals are derived server-side from the rows)
            grossPremium: grossPremium.toFixed(2),
            netPremium: netDec.toFixed(2),
            basePercentage: basePct.toFixed(4),
            commissionPercentage: commissionPct.toFixed(4),
            marketingBudgetPercentage: new Decimal(parsed.marketingBudgetPercentage).toFixed(4),
            loading: new Decimal(parsed.loading).toFixed(2),

            // B2B Commission fields
            b2bCommission: new Decimal(parsed.b2bCommission).toFixed(2),
            b2bCommissionType: parsed.b2bCommissionType,
            b2bCommissionPercentage: new Decimal(parsed.b2bCommissionPercentage).toFixed(4),
            b2bTakerId: parsed.b2bTakerId ?? null,
            b2bTakerName: parsed.b2bTakerName ?? null,

            // Policy fields
            policyNumber: parsed.policyNumber ?? null,
            coverNoteNumber: parsed.coverNoteNumber ?? null,
            policyStartDate: parsed.policyStartDate ?? null,
            policyEndDate: parsed.policyEndDate ?? null,
            renewalDate: parsed.renewalDate ?? null,

            // Payment fields
            paymentDestination: parsed.paymentDestination,
            paymentMode: parsed.paymentMode ?? null,
            paymentSchedule: parsed.paymentSchedule ?? null,
            paymentReceiveDate: parsed.paymentReceiveDate ?? null,
            transactionReference: parsed.transactionReference ?? null,
            paymentRemarks: parsed.paymentRemarks ?? null,
            wonDate: targetStage.isWon
              ? (parsed.paymentReceiveDate ?? parsed.policyStartDate ?? todayInKarachi())
              : null,

            notes: parsed.notes ?? null,
            lostReason,
            createdBy: session.profileId,
          })
          .returning();

        // 8. Generate and create instalments (all schedules, including Quarterly, Bi-Annually, Monthly, Annually, Custom).
        // The plan collects the Gross Premium; net premium travels alongside as
        // each period's pro-rata share so Won/net rollups still reconcile.
        if (parsed.paymentSchedule && grossPremium.gt(0)) {
          const schedule = generatePaymentSchedule({
            scheduleType: parsed.paymentSchedule,
            policyStartDate: parsed.policyStartDate || todayInKarachi(),
            totalAmount: grossPremium.toFixed(2),
            customInstallments: parsed.customInstallments,
          });

          const planAmounts = schedule.map((inst) => inst.amount);
          const netShares = allocateNetPremium(planAmounts, netPremium.toFixed(2));

          const installmentValues = schedule.map((inst, idx) => ({
            dealId: deal.id,
            installmentNumber: idx + 1,
            label: inst.label,
            amount: inst.amount,
            grossPremium: inst.amount,
            netPremium: netShares[idx] ?? "0.00",
            dueDate: inst.dueDate,
            paidAmount: "0.00",
            paymentStatus: "due" as const,
            collectionStatus: "due" as const,
          }));

          if (installmentValues.length > 0) {
            await tx.insert(dealInstallments).values(installmentValues);
          }
        }

        // 9. Standard (non-travel) bulk policy sheet.
        if (isStandardBulk && bulkPolicies.length > 0) {
          await tx.insert(dealPolicies).values(
            bulkPolicies.map((policy, index) => ({
              dealId: deal.id,
              rowNumber: String(index + 1),
              coverNoteNumber: policy.coverNoteNumber || null,
              policyNumber: policy.policyNumber?.trim() || null,
              grossPremium: new Decimal(policy.grossPremium || 0).toFixed(2),
              netPremium: new Decimal(policy.netPremium || 0).toFixed(2),
              remarks: policy.remarks || null,
            })),
          );
        }

        // 10. Travel bulk posting: header + policy rows + amount transfers.
        if (isTravelBulk) {
          const totalPremium = travelPolicies.reduce(
            (sum, p) => sum.plus(p.premium || 0),
            new Decimal(0),
          );
          const transfers = (parsed.travelTransfers ?? []).filter((t) =>
            new Decimal(t.amount || 0).gt(0),
          );
          const totalTransferred = transfers.reduce(
            (sum, t) => sum.plus(t.amount || 0),
            new Decimal(0),
          );

          const [posting] = await tx
            .insert(travelPostings)
            .values({
              dealId: deal.id,
              totalPolicyAmount: totalPremium.toFixed(2),
              totalPostingAmount: totalTransferred.toFixed(2),
              postingFrom: parsed.policyStartDate ?? null,
              postingTo: parsed.policyEndDate ?? null,
            })
            .returning();

          await tx.insert(travelPostingRows).values(
            travelPolicies.map((policy, index) => {
              const premium = new Decimal(policy.premium || 0);
              const commPct = new Decimal(policy.commissionPercentage || 0);
              const commission = premium.times(commPct).div(100);
              return {
                postingId: posting.id,
                srNo: String(index + 1),
                travelAgent: policy.travelAgentName || null,
                dateIssued: policy.policyIssueDate || null,
                policyNumber: policy.policyNumber.trim(),
                premium: premium.toFixed(2),
                commissionPercentage: commPct.toFixed(4),
                payableCompany: premium.minus(commission).toFixed(2),
                payableOwn: premium.minus(commission).toFixed(2),
                payableInsurance: commission.toFixed(2),
                companyId: parsed.insuranceCompanyId ?? null,
                commissionApproval: commPct.gt(45),
              };
            }),
          );

          if (transfers.length > 0) {
            await tx.insert(travelTransfers).values(
              transfers.map((transfer) => ({
                dealId: deal.id,
                transferDate: transfer.transferDate,
                transferMode: transfer.transferMode,
                transferRef: transfer.transferRef || null,
                amount: new Decimal(transfer.amount || 0).toFixed(2),
                remarks: transfer.remarks || null,
                createdBy: session.profileId,
              })),
            );
          }

          // Re-fire the balance trigger now that both rows and transfers exist.
          await tx
            .update(travelPostings)
            .set({
              totalPostingAmount: totalTransferred.toFixed(2),
              updatedAt: new Date(),
            })
            .where(eq(travelPostings.id, posting.id));

          const [statusRow] = await tx
            .select({ status: travelPostings.status })
            .from(travelPostings)
            .where(eq(travelPostings.id, posting.id))
            .limit(1);

          const postingStatus = statusRow?.status ?? "pending";
          if (targetStage.isWon && postingStatus !== "balanced") {
            throw new Error(
              `Validation: Travel deal cannot be created in a Won stage until the posting is Balanced (current: ${postingStatus}).`,
            );
          }
        }

        return deal;
      },
      {
        userId: session.profileId,
        teamId: session.teamId ?? undefined,
        role: session.role,
      },
    );

    revalidatePath("/deals");
    revalidatePath("/dashboard");
    revalidateTag("dashboard", { expire: 0 });

    // Bell: only when someone else owns the new deal.
    if (created.assignedDoId && created.assignedDoId !== session.profileId) {
      await notifyUserSafe({
        userId: created.assignedDoId,
        type: "deal_assigned",
        title: "Deal assigned",
        body: `${created.dealNumber} · ${created.dealType === "renewal" ? "Renewal" : "Fresh"}`,
        href: `/deals/${created.id}`,
        entityType: "deal",
        entityId: created.id,
        actorId: session.profileId,
      });
    }

    return { dealId: created.id, dealNumber: created.dealNumber };
  });
}

/**
 * Stores the first uploaded receipt as the deal's payment proof. Called after
 * the post-create upload so Won deals carry proof instead of only a document row.
 */
export async function updateDealPaymentProofAction(input: { dealId: string; storagePath: string }) {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();
    const dealId = z.string().uuid().parse(input.dealId);
    const storagePath = z.string().trim().min(1).parse(input.storagePath);

    const existing = await db.query.deals.findFirst({
      where: buildDealScopeWhere(scope, dealId),
      columns: { id: true },
    });
    if (!existing) {
      throw new Error("Forbidden: Deal not found or access denied.");
    }

    await db.update(deals).set({ paymentProofUrl: storagePath }).where(eq(deals.id, dealId));
    revalidatePath(`/deals/${dealId}`);
    return { updated: true };
  });
}

/**
 * Live duplicate feedback for policy numbers as the user types/blurs a row.
 */
export async function checkPolicyNumberAction(input: {
  policyNumber: string;
  kind?: "deal" | "travel";
}) {
  return safeActionHandler(async () => {
    await requireSession();
    const policyNumber = z.string().trim().min(1).parse(input.policyNumber);
    const conflict =
      input.kind === "travel"
        ? await checkTravelPolicyConflict(policyNumber)
        : await checkDealPolicyConflict(policyNumber);
    return { conflict };
  });
}

function buildClientScopeWhere(scope: ServerVisibilityScope) {
  const notDeleted = isNull(clients.deletedAt);
  if (scope.all) return notDeleted;
  if (scope.role === "team_lead") {
    return scope.ledTeamIds.length > 0
      ? and(
          notDeleted,
          or(
            inArray(clients.teamId, scope.ledTeamIds),
            eq(clients.teamLeadId, scope.profileId),
            eq(clients.doId, scope.profileId),
          ),
        )
      : and(notDeleted, eq(clients.doId, scope.profileId));
  }
  return and(
    notDeleted,
    or(eq(clients.doId, scope.profileId), eq(clients.createdBy, scope.profileId)),
  );
}

function buildDealScopeWhere(scope: ServerVisibilityScope, dealId: string) {
  if (scope.all) return and(eq(deals.id, dealId), isNull(deals.deletedAt));
  if (scope.role === "team_lead") {
    if (scope.ledTeamIds.length > 0) {
      return and(
        eq(deals.id, dealId),
        isNull(deals.deletedAt),
        or(
          inArray(deals.teamId, scope.ledTeamIds),
          eq(deals.teamLeadId, scope.profileId),
          eq(deals.assignedDoId, scope.profileId),
        ),
      );
    }
    return and(
      eq(deals.id, dealId),
      isNull(deals.deletedAt),
      or(eq(deals.teamLeadId, scope.profileId), eq(deals.assignedDoId, scope.profileId)),
    );
  }
  return and(
    eq(deals.id, dealId),
    isNull(deals.deletedAt),
    eq(deals.assignedDoId, scope.profileId),
  );
}

const UpdateDealStageSchema = z.object({
  dealId: z.string().uuid("Validation: Invalid deal ID"),
  stageId: z.string().uuid("Validation: Invalid stage ID"),
  wonDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  paymentMode: z.string().trim().optional().nullable(),
  transactionReference: z.string().trim().optional().nullable(),
  paymentRemarks: z.string().trim().optional().nullable(),
  lostReason: z.string().trim().max(500).optional().nullable(),
  grossPremium: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/)
    .optional()
    .nullable(),
  netPremium: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/)
    .optional()
    .nullable(),
  commissionPercentage: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,3})?$/)
    .optional()
    .nullable(),
  marketingBudgetPercentage: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,3})?$/)
    .optional()
    .nullable(),
  loading: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/)
    .optional()
    .nullable(),
  b2bCommission: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/)
    .optional()
    .nullable(),
  b2bTakerName: z.string().trim().max(160).optional().nullable(),
});

export async function updateDealStageAction(input: z.infer<typeof UpdateDealStageSchema>) {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();
    const parsed = UpdateDealStageSchema.parse(input);
    const whereClause = buildDealScopeWhere(scope, parsed.dealId);

    const existing = await db.query.deals.findFirst({ where: whereClause });
    if (!existing) {
      throw new Error("Forbidden: Deal not found or access denied.");
    }

    if (existing.stageId && scope.role !== "admin" && scope.role !== "management") {
      const st = await db.query.dealStages.findFirst({
        where: eq(dealStages.id, existing.stageId),
      });
      if (st?.isWon) {
        throw new Error("Forbidden: Only Admin or Management can edit a Won deal.");
      }
    }

    const targetStage = await db.query.dealStages.findFirst({
      where: eq(dealStages.id, parsed.stageId),
    });

    const patch: Record<string, unknown> = {
      stageId: parsed.stageId,
      updatedAt: new Date(),
    };

    if (targetStage?.isWon) {
      const canSeeFinancials = scope.role === "admin" || scope.role === "management";
      const wonDate = parsed.wonDate || existing.wonDate || todayInKarachi();
      const mode = parsed.paymentMode ?? existing.paymentMode;
      const ref = parsed.transactionReference ?? existing.transactionReference;
      if (!mode || !ref) {
        throw new Error(
          "Validation: Payment Mode and Transaction Reference are required before marking a deal Won.",
        );
      }

      const gross = parsed.grossPremium ?? existing.grossPremium ?? "0";
      if (canSeeFinancials && !new Decimal(gross).gt(0)) {
        throw new Error("Validation: Gross Premium must be greater than zero to mark a deal Won.");
      }

      patch.wonDate = wonDate;
      patch.paymentReceiveDate = wonDate;
      patch.paymentMode = mode;
      patch.transactionReference = ref;
      if (parsed.paymentRemarks !== undefined) {
        patch.paymentRemarks = parsed.paymentRemarks;
      }

      if (canSeeFinancials) {
        patch.grossPremium = new Decimal(gross).toFixed(2);
        patch.netPremium = new Decimal(parsed.netPremium ?? existing.netPremium ?? "0").toFixed(2);
        patch.commissionPercentage = new Decimal(
          parsed.commissionPercentage ?? existing.commissionPercentage ?? "0",
        ).toFixed(3);
        patch.marketingBudgetPercentage = new Decimal(
          parsed.marketingBudgetPercentage ?? existing.marketingBudgetPercentage ?? "0",
        ).toFixed(3);
        patch.loading = new Decimal(parsed.loading ?? existing.loading ?? "0").toFixed(2);
        patch.b2bCommission = new Decimal(
          parsed.b2bCommission ?? existing.b2bCommission ?? "0",
        ).toFixed(2);
        patch.b2bTakerName = parsed.b2bTakerName ?? existing.b2bTakerName ?? null;
      }
    }

    if (targetStage?.isLost) {
      const lostReason = parsed.lostReason?.trim();
      if (!lostReason) {
        throw new Error("Validation: Lost reason is required when moving a deal to a lost stage.");
      }
      patch.lostReason = lostReason;
    }

    // The database trigger writes the single stage-history row; the
    // app.current_user_id context supplies changed_by for direct-Postgres calls.
    const updated = await withScopedTransaction(
      async (tx) => {
        const [row] = await tx.update(deals).set(patch).where(whereClause).returning();
        return row;
      },
      { userId: scope.profileId, role: scope.role },
    );

    revalidatePath(`/deals/${parsed.dealId}`);
    revalidatePath("/deals");
    revalidatePath("/dashboard");
    revalidateTag("dashboard", { expire: 0 });
    revalidatePath("/pipeline");
    return updated;
  });
}

const LogDealEmailSchema = z.object({
  dealId: z.string().uuid("Validation: Invalid deal ID"),
  recipient: z.string().trim().email("Validation: Enter a valid recipient email").max(200),
  subject: z.string().trim().min(1, "Validation: Subject is required").max(200),
  body: z.string().trim().max(5000).optional(),
  status: z.enum(["sent", "logged", "failed"]).default("logged"),
});

/**
 * Log an email against a deal. The platform does not deliver mail itself, so
 * the entry records what was sent elsewhere; `status` keeps that distinction.
 */
export async function logDealEmailAction(input: z.input<typeof LogDealEmailSchema>) {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();
    const parsed = LogDealEmailSchema.parse(input);

    const deal = await db.query.deals.findFirst({
      where: buildDealScopeWhere(scope, parsed.dealId),
      columns: { id: true, clientId: true },
    });
    if (!deal) {
      throw new Error("Forbidden: Deal not found or access denied.");
    }

    const [created] = await db
      .insert(emailHistory)
      .values({
        dealId: parsed.dealId,
        clientId: deal.clientId,
        recipient: parsed.recipient,
        subject: parsed.subject,
        body: parsed.body || null,
        sentBy: scope.profileId,
        status: parsed.status,
      })
      .returning();

    revalidatePath(`/deals/${parsed.dealId}`);
    return created;
  });
}

export async function addDealStageRemarkAction(input: {
  dealId: string;
  stageId?: string | null;
  remark: string;
}) {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();
    const dealId = z.string().uuid().parse(input.dealId);
    const stageId = input.stageId ? z.string().uuid().parse(input.stageId) : null;
    const remark = z.string().trim().min(1, "Validation: Remark is required").parse(input.remark);

    const existing = await db.query.deals.findFirst({
      where: buildDealScopeWhere(scope, dealId),
      columns: { id: true },
    });
    if (!existing) {
      throw new Error("Forbidden: Deal not found or access denied.");
    }

    const [created] = await db
      .insert(dealStageRemarks)
      .values({
        dealId,
        stageId,
        remark,
        createdBy: scope.profileId,
      })
      .returning();
    revalidatePath(`/deals/${dealId}`);
    revalidatePath("/pipeline");
    return created;
  });
}

const SoftDeleteDealSchema = z.object({
  dealId: z.string().uuid("Validation: Invalid deal ID"),
  reason: z.string().trim().max(500).optional(),
});

export async function softDeleteDealAction(input: z.infer<typeof SoftDeleteDealSchema>) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const { dealId, reason } = SoftDeleteDealSchema.parse(input);

    const [deleted] = await db
      .update(deals)
      .set({
        deletedAt: new Date(),
        deletedBy: session.profileId,
        deleteReason: reason || "Deleted from deal detail view",
        updatedAt: new Date(),
      })
      .where(and(eq(deals.id, dealId), isNull(deals.deletedAt)))
      .returning({ id: deals.id });

    if (!deleted) {
      throw new Error("Not found: Deal not found or already deleted.");
    }

    revalidatePath("/deals");
    revalidatePath("/dashboard");
    revalidateTag("dashboard", { expire: 0 });
    revalidatePath("/pipeline");
    return { deleted: true };
  });
}

const UpdateDealDetailsSchema = z.object({
  dealId: z.string().uuid("Validation: Invalid deal ID"),
  clientId: z.string().uuid().optional().nullable(),
  city: z.string().trim().max(120).optional().nullable(),
  dealType: z.enum(["fresh", "renewal"]),
  coverNoteNumber: z.string().trim().max(100).optional().nullable(),
  policyNumber: z.string().trim().max(100).optional().nullable(),
  insuranceCompanyId: z.string().uuid().optional().nullable(),
  insuranceTypeId: z.string().uuid().optional().nullable(),
  sourceId: z.string().uuid().optional().nullable(),
  assignedDoId: z.string().uuid().optional().nullable(),
  teamLeadId: z.string().uuid().optional().nullable(),
  teamId: z.string().uuid().optional().nullable(),
  policyStartDate: z.string().optional().nullable(),
  policyEndDate: z.string().optional().nullable(),
  renewalDate: z.string().optional().nullable(),
  grossPremium: MoneyStringSchema,
  netPremium: MoneyStringSchema,
  commissionPercentage: MoneyStringSchema,
  marketingBudgetPercentage: MoneyStringSchema.default("0"),
  loading: MoneyStringSchema.default("0"),
  b2bCommission: MoneyStringSchema.default("0"),
  b2bTakerName: z.string().trim().max(200).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export async function updateDealDetailsAction(input: z.infer<typeof UpdateDealDetailsSchema>) {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();
    const parsed = UpdateDealDetailsSchema.parse(input);
    const whereClause = buildDealScopeWhere(scope, parsed.dealId);

    const existing = await db.query.deals.findFirst({ where: whereClause });
    if (!existing) {
      throw new Error("Forbidden: Deal not found or access denied.");
    }

    if (existing.stageId && scope.role !== "admin" && scope.role !== "management") {
      const st = await db.query.dealStages.findFirst({
        where: eq(dealStages.id, existing.stageId),
      });
      if (st?.isWon) {
        throw new Error("Forbidden: Only Admin or Management can edit a Won deal.");
      }
    }

    const gross = new Decimal(parsed.grossPremium);
    const net = new Decimal(parsed.netPremium);
    const commPct = new Decimal(parsed.commissionPercentage);
    const mktPct = new Decimal(parsed.marketingBudgetPercentage);
    const loading = new Decimal(parsed.loading);
    const b2bComm = new Decimal(parsed.b2bCommission);

    // Commission/marketing tax, total income, income % and tagged premium are
    // PostgreSQL GENERATED ALWAYS columns. Writing to them raises
    // "column ... can only be updated to DEFAULT", so let the database
    // recompute them from the input columns below.
    const [updated] = await db
      .update(deals)
      .set({
        clientId: parsed.clientId ?? existing.clientId,
        city: parsed.city ?? existing.city,
        dealType: parsed.dealType,
        coverNoteNumber: parsed.coverNoteNumber || null,
        policyNumber: parsed.policyNumber || null,
        insuranceCompanyId: parsed.insuranceCompanyId || null,
        insuranceTypeId: parsed.insuranceTypeId || null,
        sourceId: parsed.sourceId || null,
        assignedDoId: parsed.assignedDoId || null,
        teamLeadId: parsed.teamLeadId || null,
        teamId: parsed.teamId || null,
        policyStartDate: parsed.policyStartDate || null,
        policyEndDate: parsed.policyEndDate || null,
        renewalDate: parsed.renewalDate || null,
        grossPremium: gross.toFixed(2),
        netPremium: net.toFixed(2),
        basePremium: net.toFixed(2),
        commissionPercentage: commPct.toFixed(4),
        marketingBudgetPercentage: mktPct.toFixed(4),
        loading: loading.toFixed(2),
        b2bCommission: b2bComm.toFixed(2),
        b2bTakerName: parsed.b2bTakerName || null,
        notes: parsed.notes || null,
        updatedAt: new Date(),
      })
      .where(whereClause)
      .returning();

    revalidatePath(`/deals/${parsed.dealId}`);
    revalidatePath("/deals");
    revalidatePath("/dashboard");
    revalidateTag("dashboard", { expire: 0 });
    return updated;
  });
}

const SaveInstalmentRowSchema = z.object({
  id: z.string().uuid().optional(),
  label: z.string().trim().max(100).optional().nullable(),
  dueDate: z.string().optional().nullable(),
  amount: MoneyStringSchema,
  paidDate: z.string().optional().nullable(),
  paidAmount: MoneyStringSchema.optional().nullable(),
  paymentStatus: z.enum(["pending", "paid", "partial", "overdue", "due"]).default("due"),
  taggedMonth: z.number().int().min(1).max(12).optional().nullable(),
  taggedYear: z.number().int().min(2000).max(2100).optional().nullable(),
});

const SaveDealInstallmentsSchema = z.object({
  dealId: z.string().uuid("Validation: Invalid deal ID"),
  installments: z.array(SaveInstalmentRowSchema).max(60),
});

export async function saveDealInstallmentsAction(
  input: z.infer<typeof SaveDealInstallmentsSchema>,
) {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();
    const parsed = SaveDealInstallmentsSchema.parse(input);
    const whereClause = buildDealScopeWhere(scope, parsed.dealId);

    const existingDeal = await db.query.deals.findFirst({ where: whereClause });
    if (!existingDeal) {
      throw new Error("Forbidden: Deal not found or access denied.");
    }

    const existingRows = await db
      .select()
      .from(dealInstallments)
      .where(eq(dealInstallments.dealId, parsed.dealId));
    const existingById = new Map(existingRows.map((r) => [r.id, r]));

    // The plan collects the deal's Gross Premium — the same figure receivables
    // and invoices are raised against. Saving a plan that does not add up to it
    // used to quietly rewrite the premium (a 24,500 plan on an 820,000 deal), so
    // the mismatch is now refused with the exact figures.
    const planAmounts = parsed.installments.map((row) => new Decimal(row.amount).toFixed(2));
    if (planAmounts.length > 0) {
      const planCheck = validatePlanTotal(planAmounts, existingDeal.grossPremium ?? "0");
      if (!planCheck.valid) {
        throw new Error(
          `Validation: Instalments total Rs ${planCheck.total} but this deal's Gross Premium is Rs ${existingDeal.grossPremium ?? "0"} (difference Rs ${planCheck.difference}). Adjust the instalment amounts so the plan adds up to the gross premium.`,
        );
      }
    }
    const netShares = allocateNetPremium(planAmounts, existingDeal.netPremium ?? "0");

    await db.transaction(async (tx) => {
      await tx.delete(dealInstallments).where(eq(dealInstallments.dealId, parsed.dealId));

      if (parsed.installments.length === 0) return;

      await tx.insert(dealInstallments).values(
        parsed.installments.map((row, idx) => {
          const prev = row.id ? existingById.get(row.id) : undefined;
          const amt = new Decimal(row.amount).toFixed(2);
          const paidAmtDec = new Decimal(
            row.paidAmount ?? (row.paymentStatus === "paid" ? amt : "0"),
          );
          const isPaid = row.paymentStatus === "paid" || paidAmtDec.gte(amt);
          const effectivePaidDate =
            row.paidDate || (isPaid ? (prev?.paidDate ?? todayInKarachi()) : null);
          const derived = deriveTaggedPeriod(effectivePaidDate);
          const normalizedStatus = isPaid ? "paid" : "due";
          return {
            dealId: parsed.dealId,
            installmentNumber: idx + 1,
            label: row.label || `Instalment ${idx + 1}`,
            amount: amt,
            grossPremium: amt,
            // Pro-rata share of the deal's net premium (never the paid amount).
            netPremium: netShares[idx] ?? "0.00",
            loading: prev?.loading ?? "0",
            commission: prev?.commission ?? "0",
            commissionPercentage: prev?.commissionPercentage ?? existingDeal.commissionPercentage,
            marketingBudget: prev?.marketingBudget ?? "0",
            marketingPercentage:
              prev?.marketingPercentage ?? existingDeal.marketingBudgetPercentage,
            b2bCommission: prev?.b2bCommission ?? "0",
            b2bCommissionType: prev?.b2bCommissionType ?? "fixed",
            b2bCommissionPercentage: prev?.b2bCommissionPercentage ?? "0",
            b2bTakerName: prev?.b2bTakerName ?? existingDeal.b2bTakerName,
            paidAmount: paidAmtDec.toFixed(2),
            paymentStatus: normalizedStatus,
            collectionStatus: isPaid ? "paid" : paidAmtDec.gt(0) ? "partial" : "due",
            dueDate: row.dueDate || null,
            paidDate: effectivePaidDate,
            taggedMonth: isPaid ? (row.taggedMonth ?? derived.taggedMonth) : null,
            taggedYear: isPaid ? (row.taggedYear ?? derived.taggedYear) : null,
            createdBy: scope.profileId,
          };
        }),
      );
    });

    revalidatePath(`/deals/${parsed.dealId}`);
    revalidatePath("/deals");
    revalidatePath("/accounts/installments");
    return { saved: true, count: parsed.installments.length };
  });
}

const AssignDealOwnerSchema = z.object({
  dealId: z.string().uuid("Validation: Invalid deal ID"),
  field: z.enum(["assignedDoId", "teamLeadId"]),
  userId: z.string().uuid("Validation: Select a valid user"),
});

export async function assignDealOwnerAction(input: z.infer<typeof AssignDealOwnerSchema>) {
  return safeActionHandler(async () => {
    const session = await assertAdmin();
    const { dealId, field, userId } = AssignDealOwnerSchema.parse(input);
    const [deal] = await db
      .select({ dealNumber: deals.dealNumber })
      .from(deals)
      .where(eq(deals.id, dealId));
    await db
      .update(deals)
      .set({
        [field]: userId,
        updatedAt: new Date(),
      })
      .where(eq(deals.id, dealId));

    if (userId !== session.profileId) {
      await notifyUserSafe({
        userId,
        type: "deal_assigned",
        title: field === "assignedDoId" ? "Deal assigned" : "Deal team updated",
        body: deal?.dealNumber ? `Deal ${deal.dealNumber}` : "A deal was assigned to you",
        href: `/deals/${dealId}`,
        entityType: "deal",
        entityId: dealId,
        actorId: session.profileId,
      });
    }

    revalidatePath("/leads/unassigned");
    revalidatePath("/deals");
    return { updated: true };
  });
}
