"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { and, eq, getTableColumns, inArray, isNull, or, sql } from "drizzle-orm";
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
  receivables,
  payments,
  accountsAuditLog,
} from "@/db/schema";
import {
  assertAdmin,
  assertManagementOrAdmin,
  assertTeamLeadOrAbove,
  getPermissionLevel,
  getServerVisibilityScope,
  requireSession,
  type ServerVisibilityScope,
} from "@/lib/rbac";
import { levelAllows } from "@/lib/permissions";
import { safeActionHandler } from "@/lib/safe-action";
import { resolveDealProducer } from "@/lib/deal-assignment";
import {
  allocateNetPremium,
  allocateProRata,
  generatePaymentSchedule,
  splitEvenly,
  validateCustomInstallmentSum,
  validatePlanTotal,
  validateTravelTransferMatch,
} from "@/lib/services/payment-schedule.service";
import { effectiveDealPaymentDestination } from "@/lib/services/travel-transfer-accounts.service";
import {
  installmentPaymentState,
  isPlanFullyPaid,
  latestPaidDate,
  mergeInstallmentEvidence,
  latestCollectionEvidence,
  planCollectedTotal,
  resolveInstallmentPaidPeriod,
  resolveInstallmentTag,
  resolvePaidAmount,
} from "@/lib/installments";
import { deriveTaggedPeriod, normalizeTaggedDate } from "@/lib/tagged-period";
import { getDealCorrectionField, isCorrectableDealField } from "@/lib/deal-correction";
import { toDateInput } from "@/lib/format";
import {
  checkDealPolicyConflict,
  checkTravelPolicyConflict,
  validatePolicyNumberBatch,
} from "@/lib/services/duplicate-detection.service";
import { notifyUserSafe } from "@/lib/services/notifications.service";
import { parseAttachmentKey } from "@/lib/services/attachment-access";

import { todayInKarachi } from "@/lib/notifications";
import { moneyField, optionalMoneyField } from "@/lib/money-validation";

function newDecimalOrZero(value: string | null | undefined): Decimal {
  try {
    return new Decimal(value || "0");
  } catch {
    return new Decimal(0);
  }
}

const CustomInstallmentSchema = z.object({
  label: z.string().trim().max(80).optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid date format"),
  amount: moneyField("Instalment Amount"),
  paidDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal("")),
  paidAmount: optionalMoneyField("Paid Amount"),
  paymentStatus: z.enum(["due", "paid"]).optional(),
  grossPremium: optionalMoneyField("Instalment Gross Premium"),
  netPremium: optionalMoneyField("Instalment Net Premium"),
  commissionPercentage: optionalMoneyField("Instalment Commission %"),
  marketingBudgetPercentage: optionalMoneyField("Instalment Marketing Budget %"),
  loading: optionalMoneyField("Instalment Loading"),
  b2bCommission: optionalMoneyField("Instalment B2B Commission"),
  b2bCommissionType: z.enum(["fixed", "percentage"]).optional(),
  b2bCommissionPercentage: optionalMoneyField("Instalment B2B Commission %"),
  b2bTakerName: z.string().trim().max(200).optional().nullable(),
  underwrittenAmount: optionalMoneyField("Instalment Underwritten Amount"),
  paymentDestination: z.enum(["company", "insurance_company"]).optional(),
  paymentMode: z.string().trim().optional().nullable(),
  transactionReference: z.string().trim().optional().nullable(),
  paymentRemarks: z.string().trim().optional().nullable(),
  taggedMonth: z.number().int().min(1).max(12).optional().nullable(),
  taggedYear: z.number().int().min(2000).max(2100).optional().nullable(),
  taggedManually: z.boolean().optional().nullable(),
});

const TravelPolicySchema = z.object({
  serialNumber: z.string().trim(),
  travelAgentName: z.string().trim().min(1, "Validation: Travel agent name required"),
  policyIssueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid date"),
  policyNumber: z.string().trim().min(1, "Validation: Policy number required"),
  premium: moneyField("Travel Premium"),
  commissionPercentage: moneyField("Travel Commission %"),
  agentName: z.string().trim().optional(),
  remarks: z.string().trim().optional(),
});

const TravelTransferSchema = z.object({
  transferDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid date"),
  transferMode: z.enum(["bank_transfer", "cheque", "cash", "online", "other"], {
    message: "Validation: Invalid transfer mode",
  }),
  transferRef: z.string().trim(),
  amount: moneyField("Transfer Amount"),
  remarks: z.string().trim().optional(),
  paymentDestination: z
    .enum(["company", "insurance_company"], {
      message: "Validation: Invalid payment destination",
    })
    .default("company"),
});

const BulkPolicySchema = z.object({
  coverNoteNumber: z.string().trim().optional().nullable(),
  policyNumber: z.string().trim().optional().nullable(),
  grossPremium: moneyField("Bulk Gross Premium"),
  netPremium: moneyField("Bulk Net Premium"),
  remarks: z.string().trim().optional().nullable(),
});

const CreateDealSchema = z.object({
  submissionKey: z.string().min(8, "Validation: Stable submission key required"),
  dealType: z.enum(["fresh", "renewal"], { message: "Validation: Deal type is required" }),
  policyMode: z.enum(["conventional", "takaful"]).default("conventional"),
  policyType: z.enum(["single", "bulk"]).default("single"),
  clientId: z.string().uuid("Validation: Invalid client ID"),
  stageId: z.string().uuid("Validation: Invalid stage ID"),
  insuranceCompanyId: z.string().uuid("Validation: Insurance company is required"),
  insuranceTypeId: z.string().uuid("Validation: Insurance type is required"),
  sourceId: z.string().uuid("Validation: Lead source is required"),
  assignedDoId: z.string().uuid("Validation: Assigned DO is required"),
  city: z.string().trim().max(120).optional().nullable(),

  // Financial fields
  grossPremium: moneyField("Gross Premium"),
  netPremium: moneyField("Net Premium"),
  commissionPercentage: optionalMoneyField("Commission %"),
  marketingBudgetPercentage: optionalMoneyField("Marketing Budget %"),
  loading: optionalMoneyField("Loading"),

  // B2B Commission fields
  b2bCommission: optionalMoneyField("B2B Commission"),
  b2bCommissionType: z.enum(["fixed", "percentage"]).default("fixed"),
  b2bCommissionPercentage: optionalMoneyField("B2B Commission %"),
  b2bTakerId: z.string().uuid().optional().nullable(),
  b2bTakerName: z.string().trim().optional().nullable(),

  // Policy fields
  policyNumber: z.string().trim().optional().nullable(),
  coverNoteNumber: z.string().trim().optional().nullable(),
  /** Deal booking date / month selected while creating the deal. */
  dealDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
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
  taggedMonth: z.number().int().min(1).max(12).optional().nullable(),
  taggedYear: z.number().int().min(2000).max(2100).optional().nullable(),
  taggedManually: z.boolean().optional().nullable(),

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
        if (targetStage.isWon) {
          throw new Error("Validation: Add at least one travel policy row.");
        }
        if (grossPremium.lte(0)) {
          throw new Error(
            "Validation: Enter Gross Premium (or add travel policy rows) to save a pending travel posting.",
          );
        }
        if (netPremium.lte(0)) netPremium = grossPremium;
      } else {
        grossPremium = travelPolicies.reduce((sum, p) => sum.plus(p.premium || 0), new Decimal(0));
        netPremium = grossPremium;
      }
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

    // 6. Payment schedule validation: paid/payable amount is always Net Premium
    // (Gross Premium drives commission and tagged premium).
    if (parsed.paymentSchedule === "Custom") {
      if (!parsed.customInstallments || parsed.customInstallments.length === 0) {
        throw new Error("Validation: Add at least one custom instalment.");
      }
      const expectedNet = netPremium.gt(0) ? netPremium.toFixed(2) : grossPremium.toFixed(2);
      const netMatch = validateCustomInstallmentSum(
        parsed.customInstallments,
        expectedNet,
      );
      if (!netMatch.valid) {
        throw new Error(
          `Custom Installment Sum Mismatch: Total differs from Net Premium by Rs ${netMatch.difference}`,
        );
      }
    }

    // 5. Determine the originating DO and supervisory Team Lead.
    // A DO's own deal stays attributed to them — it is their production, and
    // their visibility scope is keyed on `assignedDoId`. An Admin/Management
    // user creating a deal no longer becomes the DO by default: with no DO
    // chosen the deal lands unassigned so the Team Lead decides who owns it
    // (/leads/unassigned).
    //
    // A Team Lead is different: they work their own deals too, so with nobody
    // chosen the deal is their own production (`assignedTo || user.id`, the
    // same rule as the old app) instead of silently landing unassigned. When
    // they do pick a DO it must be someone on a team they lead — otherwise a
    // crafted request could credit production to any employee.
    const producer = resolveDealProducer({
      role: session.role,
      profileId: session.profileId,
      requestedDoId: parsed.assignedDoId,
    });
    const assignedDoId = producer.assignedDoId;

    // Only a Team Lead's pick needs the team check; the pure helper decides
    // *whether* to check, the database confirms the person exists and belongs
    // to a team the caller leads.
    if (producer.validateTeam && assignedDoId) {
      // Only teams this user actually leads count. A Team Lead may always
      // assign a deal to themselves, even before they lead any team.
      const ownTeamIds = new Set(scope.ledTeamIds);
      const target = await db.query.profiles.findFirst({
        where: eq(profiles.id, assignedDoId),
        columns: { id: true, teamId: true },
      });
      if (
        !target ||
        (assignedDoId !== session.profileId &&
          (!target.teamId || !ownTeamIds.has(target.teamId)))
      ) {
        throw new Error("Forbidden: You can only assign a deal to a DO on your own team.");
      }
    }

    const doProfile = assignedDoId
      ? await db.query.profiles.findFirst({
          where: eq(profiles.id, assignedDoId),
          with: { team: true },
        })
      : undefined;

    // A posted producer must be a real profile; otherwise the deal would fail
    // on the foreign key with an opaque database error.
    if (assignedDoId && !doProfile) {
      throw new Error("Validation: The selected DO does not exist.");
    }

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
    const dealDate = todayInKarachi();
    // Old app tagged every instalment to the policy start year (fallback
    // current year). Prefer the explicit policy start date, then deal date.
    const paymentYear = Number(
      (parsed.policyStartDate ?? parsed.dealDate ?? todayInKarachi()).slice(0, 4),
    );
    const validTravelTransfers = (parsed.travelTransfers ?? []).filter((t) =>
      new Decimal(t.amount || 0).gt(0),
    );
    // Travel deals with company-destination transfers must stay in Accounts;
    // only an all-direct-to-insurer set of transfers excludes the receivable.
    const effectivePaymentDestination =
      isTravelBulk && validTravelTransfers.length > 0
        ? effectiveDealPaymentDestination(
            validTravelTransfers.map((t) => t.paymentDestination),
          )
        : parsed.paymentDestination;

    const created = await withScopedTransaction(
      async (tx) => {
        const [deal] = await tx
          .insert(deals)
          .values({
            dealNumber,
            submissionKey: parsed.submissionKey,
            dealType: parsed.dealType,
            policyMode: parsed.policyMode,
            policyType: parsed.policyType,
            clientId: parsed.clientId,
            stageId: parsed.stageId,
            insuranceCompanyId: parsed.insuranceCompanyId ?? null,
            insuranceTypeId: parsed.insuranceTypeId ?? null,
            sourceId: parsed.sourceId ?? null,
            assignedDoId,
            // A Team Lead's own deal belongs to a team they lead when one
            // exists, so it also appears in team-wise business totals.
            teamId:
              session.role === "team_lead" &&
              assignedDoId === session.profileId &&
              scope.ledTeamIds.length > 0
                ? (doProfile?.teamId && scope.ledTeamIds.includes(doProfile.teamId)
                    ? doProfile.teamId
                    : scope.ledTeamIds[0])
                : (doProfile?.teamId ?? session.teamId),
            // A Team Lead creating a deal supervises it, whether they kept it
            // for themselves or handed it to one of their DOs.
            teamLeadId:
              session.role === "team_lead"
                ? session.profileId
                : (doProfile?.team?.leadId ?? null),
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
            dealDate,
            policyStartDate: parsed.policyStartDate ?? null,
            policyEndDate: parsed.policyEndDate ?? null,
            renewalDate: parsed.renewalDate ?? null,

            // Payment fields
            paymentDestination: effectivePaymentDestination,
            paymentMode: parsed.paymentMode ?? null,
            paymentSchedule: parsed.paymentSchedule ?? null,
            paymentYear,
            paymentReceiveDate: parsed.paymentReceiveDate ?? null,
            taggedMonth: parsed.taggedMonth ?? null,
            taggedYear: parsed.taggedYear ?? null,
            taggedManually:
              parsed.taggedManually ??
              (parsed.taggedMonth != null && parsed.taggedYear != null),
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
        // Paid amount / payable is always calculated from Net Premium; Gross
        // Premium travels alongside only for commission and tagged premium.
        const hasSuppliedRows = Boolean(
          parsed.customInstallments && parsed.customInstallments.length > 0,
        );
        if (parsed.paymentSchedule && (netPremium.gt(0) || grossPremium.gt(0) || hasSuppliedRows)) {
          const suppliedTotal = (parsed.customInstallments ?? []).reduce(
            (acc, r) => acc.plus(new Decimal(r.amount || "0")),
            new Decimal(0),
          );
          // The plan collects the net premium. Fall back to the supplied rows
          // (custom schedule) and only then to gross for legacy deals.
          const scheduleTotal = netPremium.gt(0)
            ? netPremium
            : suppliedTotal.gt(0)
              ? suppliedTotal
              : grossPremium;
          const schedule = generatePaymentSchedule({
            scheduleType: parsed.paymentSchedule,
            policyStartDate: parsed.policyStartDate || todayInKarachi(),
            totalAmount: scheduleTotal.toFixed(2),
            customInstallments: parsed.customInstallments,
          });

          const planAmounts = schedule.map((inst) => inst.amount);
          const netShares = allocateNetPremium(planAmounts, netPremium.toFixed(2));
          const grossShares = allocateProRata(planAmounts, grossPremium.toFixed(2));
          const defaultCommPct = new Decimal(commissionPct.toFixed(4));
          const defaultMktPct = new Decimal(parsed.marketingBudgetPercentage || "0");
          const headerTagManually =
            parsed.taggedManually ??
            (parsed.taggedMonth != null && parsed.taggedYear != null);

          const installmentValues = schedule.map((inst, idx) => {
            const supplied = parsed.customInstallments?.[idx];
            const isAnnualWon =
              parsed.paymentSchedule === "Annually" && Boolean(targetStage.isWon);
            const isPaid = supplied?.paymentStatus === "paid" || isAnnualWon;
            let paidDateInput: string | null = null;
            if (isPaid) {
              if (isAnnualWon) {
                paidDateInput =
                  normalizeTaggedDate(parsed.paymentReceiveDate) ??
                  normalizeTaggedDate(parsed.policyStartDate);
                if (!paidDateInput) {
                  if (isTravelBulk) {
                    // Travel bulk creation does not expose a collection-date field.
                    paidDateInput = todayInKarachi();
                  } else {
                    throw new Error(
                      "Validation: Payment Receive Date is required when an Annually scheduled deal is Won.",
                    );
                  }
                }
              } else {
                paidDateInput = supplied?.paidDate ?? null;
              }
            }
            const paidPeriod = resolveInstallmentPaidPeriod({
              paidDate: paidDateInput,
              isPaid,
              installmentNumber: idx + 1,
            });
            const suppliedTagged =
              supplied?.taggedMonth !== undefined && supplied?.taggedMonth !== null;
            const rowTag = resolveInstallmentTag({
              isPaid,
              derived: {
                taggedMonth: paidPeriod.taggedMonth,
                taggedYear: paidPeriod.taggedYear,
              },
              taggedMonth: supplied?.taggedMonth ?? (schedule.length === 1 ? parsed.taggedMonth : null),
              taggedYear: supplied?.taggedYear ?? (schedule.length === 1 ? parsed.taggedYear : null),
              taggedManually: suppliedTagged
                ? supplied?.taggedManually
                : schedule.length === 1
                  ? headerTagManually
                  : false,
            });
            const rowAmount = supplied?.amount
              ? new Decimal(supplied.amount)
              : new Decimal(inst.amount || "0");
            const suppliedNet = new Decimal(supplied?.netPremium || "0");
            const rowNetDec = suppliedNet.gt(0)
              ? suppliedNet
              : newDecimalOrZero(netShares[idx]);
            const suppliedGross = new Decimal(supplied?.grossPremium || "0");
            const rowGrossDec = suppliedGross.gt(0)
              ? suppliedGross
              : newDecimalOrZero(grossShares[idx]);
            // Payable always tracks net premium (fall back to amount for legacy
            // rows that carry no net figure at all).
            const payableDec = rowNetDec.gt(0) ? rowNetDec : rowAmount;
            const paidAmtVal = isPaid
              ? (() => {
                  const explicitPaid = new Decimal(supplied?.paidAmount || "0");
                  return (explicitPaid.gt(0) ? explicitPaid : payableDec).toFixed(2);
                })()
              : "0.00";
            const suppliedCommRaw = supplied?.commissionPercentage;
            const suppliedMktRaw = supplied?.marketingBudgetPercentage;
            const rowCommPctDec =
              suppliedCommRaw && suppliedCommRaw.trim() !== ""
                ? new Decimal(suppliedCommRaw)
                : defaultCommPct;
            const rowMktPctDec =
              suppliedMktRaw && suppliedMktRaw.trim() !== ""
                ? new Decimal(suppliedMktRaw)
                : defaultMktPct;
            const rowB2bType = supplied?.b2bCommissionType ?? parsed.b2bCommissionType ?? "fixed";
            const rowB2bPct = new Decimal(
              supplied?.b2bCommissionPercentage || parsed.b2bCommissionPercentage || "0",
            );
            const computedB2b =
              rowB2bType === "percentage" && rowGrossDec.gt(0)
                ? rowGrossDec.times(rowB2bPct).div(100)
                : new Decimal(supplied?.b2bCommission || "0");
            return {
              dealId: deal.id,
              installmentNumber: idx + 1,
              label: supplied?.label || inst.label,
              amount: payableDec.toFixed(2),
              grossPremium: rowGrossDec.toFixed(2),
              netPremium: rowNetDec.toFixed(2),
              commissionPercentage: rowCommPctDec.toFixed(4),
              commission: rowGrossDec.times(rowCommPctDec).div(100).toFixed(2),
              marketingBudget: rowGrossDec.times(rowMktPctDec).div(100).toFixed(2),
              marketingPercentage: rowMktPctDec.toFixed(4),
              loading: supplied?.loading ? new Decimal(supplied.loading).toFixed(2) : "0.00",
              b2bCommission: computedB2b.toFixed(2),
              b2bCommissionType: rowB2bType,
              b2bCommissionPercentage: rowB2bPct.toFixed(4),
              b2bTakerName: supplied?.b2bTakerName || parsed.b2bTakerName || null,
              underwrittenAmount: supplied?.underwrittenAmount
                ? new Decimal(supplied.underwrittenAmount).toFixed(2)
                : "0.00",
              dueDate: supplied?.dueDate || inst.dueDate,
              paidDate: paidPeriod.paidDate,
              paidAmount: paidAmtVal,
              paymentStatus: (isPaid ? "paid" : "due") as "paid" | "due",
              collectionStatus: (isPaid ? "paid" : "due") as "paid" | "due",
              paymentDestination: supplied?.paymentDestination || "company",
              paymentMode: supplied?.paymentMode || null,
              transactionReference: supplied?.transactionReference || null,
              paymentRemarks: supplied?.paymentRemarks || null,
              taggedMonth: rowTag.taggedMonth,
              taggedYear: rowTag.taggedYear,
              taggedManually: rowTag.taggedManually,
            };
          });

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
          const totalPremium =
            travelPolicies.length > 0
              ? travelPolicies.reduce((sum, p) => sum.plus(p.premium || 0), new Decimal(0))
              : grossPremium;
          const transfers = validTravelTransfers;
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

          if (travelPolicies.length > 0) {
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
                  // payable_own / payable_insurance are manual overrides only: NULL
                  // means "use the computed payable" (premium − commission) and the
                  // posting trigger falls back to that. Writing the commission into
                  // payable_insurance recorded an override nobody asked for.
                  payableOwn: null,
                  payableInsurance: null,
                  agentName: policy.agentName || null,
                  remarks: policy.remarks || null,
                  companyId: parsed.insuranceCompanyId ?? null,
                  commissionApproval: commPct.gt(45),
                };
              }),
            );
          }

          if (transfers.length > 0) {
            await tx.insert(travelTransfers).values(
              transfers.map((transfer) => ({
                dealId: deal.id,
                transferDate: transfer.transferDate,
                transferMode: transfer.transferMode,
                transferRef: transfer.transferRef || null,
                amount: new Decimal(transfer.amount || 0).toFixed(2),
                remarks: transfer.remarks || null,
                paymentDestination: transfer.paymentDestination,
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
 * Links a receipt uploaded during deal creation to its specific schedule row.
 * The upload key must belong to this deal's private `deals/<dealId>/` folder.
 */
export async function attachInstallmentReceiptAction(input: {
  dealId: string;
  installmentNumber: number;
  receiptUrl: string;
}) {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();
    const parsed = z
      .object({
        dealId: z.string().uuid("Validation: Invalid deal ID"),
        installmentNumber: z.number().int().min(1).max(60),
        receiptUrl: z.string().trim().min(1).max(500),
      })
      .parse(input);

    const existingDeal = await db.query.deals.findFirst({
      where: buildDealScopeWhere(scope, parsed.dealId),
      columns: { id: true },
    });
    if (!existingDeal) {
      throw new Error("Forbidden: Deal not found or access denied.");
    }

    const attachment = parseAttachmentKey(parsed.receiptUrl);
    if (!attachment || attachment.folder !== "deals" || attachment.entityId !== parsed.dealId) {
      throw new Error("Validation: Invalid receipt file for this deal.");
    }

    const updated = await db
      .update(dealInstallments)
      .set({ receiptUrl: parsed.receiptUrl, updatedAt: new Date() })
      .where(
        and(
          eq(dealInstallments.dealId, parsed.dealId),
          eq(dealInstallments.installmentNumber, parsed.installmentNumber),
        ),
      )
      .returning({ id: dealInstallments.id });
    if (updated.length === 0) {
      throw new Error("Not found: Instalment not found on this deal.");
    }

    revalidatePath(`/deals/${parsed.dealId}`);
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
  paymentDestination: z.enum(["company", "insurance_company"]).optional().nullable(),
  transactionReference: z.string().trim().optional().nullable(),
  paymentRemarks: z.string().trim().optional().nullable(),
  taggedMonth: z.number().int().min(1).max(12).optional().nullable(),
  taggedYear: z.number().int().min(2000).max(2100).optional().nullable(),
  taggedManually: z.boolean().optional().nullable(),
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
    .regex(/^\d+(\.\d{1,4})?$/)
    .optional()
    .nullable(),
  marketingBudgetPercentage: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,4})?$/)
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
      const effectiveGross = new Decimal(gross);
      // Applies to every role: a Won deal with no premium cannot be invoiced,
      // received or reported, so a DO moving the stage must be stopped too.
      if (!effectiveGross.gt(0)) {
        throw new Error("Validation: Gross Premium must be greater than zero to mark a deal Won.");
      }

      // The plan must collect exactly the net premium being won. A plan left
      // at an old (or gross-based) figure is refused here rather than producing
      // invoices and receivables that disagree with the instalments.
      const effectiveNetRaw = parsed.netPremium ?? existing.netPremium ?? "0";
      const effectiveNet = new Decimal(effectiveNetRaw).gt(0)
        ? new Decimal(effectiveNetRaw)
        : effectiveGross;
      const planRows = await db
        .select({ amount: dealInstallments.amount })
        .from(dealInstallments)
        .where(eq(dealInstallments.dealId, parsed.dealId));
      if (planRows.length > 0) {
        const planCheck = validatePlanTotal(
          planRows.map((r) => r.amount),
          effectiveNet.toFixed(2),
        );
        if (!planCheck.valid) {
          throw new Error(
            `Validation: The instalment plan totals Rs ${planCheck.total} but this deal's Net Premium is Rs ${effectiveNet.toFixed(2)} (difference Rs ${planCheck.difference}). Rebalance the plan before marking the deal Won.`,
          );
        }
      }

      patch.wonDate = wonDate;
      patch.paymentReceiveDate = wonDate;

      // Tag month: an explicit choice survives a Won date change; otherwise
      // the tag follows the Won/payment date.
      const suppliedWonTag =
        parsed.taggedMonth != null && parsed.taggedYear != null
          ? {
              taggedMonth: parsed.taggedMonth,
              taggedYear: parsed.taggedYear,
              taggedManually: parsed.taggedManually ?? true,
            }
          : null;
      const derivedWonTag = deriveTaggedPeriod(wonDate);
      if (suppliedWonTag) {
        patch.taggedMonth = suppliedWonTag.taggedMonth;
        patch.taggedYear = suppliedWonTag.taggedYear;
        patch.taggedManually = suppliedWonTag.taggedManually;
      } else if (existing.taggedManually && existing.taggedMonth && existing.taggedYear) {
        patch.taggedMonth = existing.taggedMonth;
        patch.taggedYear = existing.taggedYear;
        patch.taggedManually = true;
      } else {
        patch.taggedMonth = derivedWonTag.taggedMonth;
        patch.taggedYear = derivedWonTag.taggedYear;
        patch.taggedManually = false;
      }

      patch.paymentMode = mode;
      patch.paymentDestination =
        parsed.paymentDestination ?? existing.paymentDestination ?? "company";
      patch.transactionReference = ref;
      if (parsed.paymentRemarks !== undefined) {
        patch.paymentRemarks = parsed.paymentRemarks;
      }

      if (canSeeFinancials) {
        patch.grossPremium = new Decimal(gross).toFixed(2);
        patch.netPremium = new Decimal(parsed.netPremium ?? existing.netPremium ?? "0").toFixed(2);
        patch.commissionPercentage = new Decimal(
          parsed.commissionPercentage ?? existing.commissionPercentage ?? "0",
        ).toFixed(4);
        patch.marketingBudgetPercentage = new Decimal(
          parsed.marketingBudgetPercentage ?? existing.marketingBudgetPercentage ?? "0",
        ).toFixed(4);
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

    // The database creates the receivable when a deal turns Won. If the plan
    // already collected part of the premium, book that money now instead of
    // leaving the receivable open until the plan is saved again.
    if (targetStage?.isWon) {
      const planRows = await db
        .select()
        .from(dealInstallments)
        .where(eq(dealInstallments.dealId, parsed.dealId));

      const suppliedWonTag =
        parsed.taggedMonth && parsed.taggedYear
          ? {
              taggedMonth: parsed.taggedMonth,
              taggedYear: parsed.taggedYear,
              taggedManually: true,
            }
          : null;
      const fallbackWonDate =
        toDateInput(updated?.wonDate) || toDateInput(updated?.paymentReceiveDate) || null;

      // Keep paid plan rows in step with the Won stage. An explicit Won tag
      // propagates to every fully paid row; otherwise a row's manual tag wins
      // and its auto tag follows its paid date. Unpaid rows never carry a tag.
      for (const row of planRows) {
        const isPaid = row.paymentStatus === "paid";
        if (!isPaid) {
          if (row.taggedMonth != null || row.taggedYear != null || row.taggedManually) {
            await db
              .update(dealInstallments)
              .set({
                taggedMonth: null,
                taggedYear: null,
                taggedManually: false,
                updatedAt: new Date(),
              })
              .where(eq(dealInstallments.id, row.id));
          }
          continue;
        }
        if (suppliedWonTag) {
          await db
            .update(dealInstallments)
            .set({
              taggedMonth: suppliedWonTag.taggedMonth,
              taggedYear: suppliedWonTag.taggedYear,
              taggedManually: suppliedWonTag.taggedManually,
              updatedAt: new Date(),
            })
            .where(eq(dealInstallments.id, row.id));
        } else if (row.taggedManually && row.taggedMonth && row.taggedYear) {
          // preserve the explicit row tag
        } else {
          const nextTag = deriveTaggedPeriod(toDateInput(row.paidDate) || fallbackWonDate);
          await db
            .update(dealInstallments)
            .set({
              taggedMonth: nextTag.taggedMonth,
              taggedYear: nextTag.taggedYear,
              taggedManually: false,
              updatedAt: new Date(),
            })
            .where(eq(dealInstallments.id, row.id));
        }
      }
      const planCollected = planCollectedTotal(planRows);
      if (planCollected.gt(0)) {
        const settlement = await postPlanCollectionToReceivable({
          dealId: parsed.dealId,
          collected: planCollected,
          collectedOn: latestPaidDate(planRows) ?? todayInKarachi(),
          paymentMode: updated?.paymentMode ?? existing.paymentMode ?? null,
          transactionReference:
            updated?.transactionReference ?? existing.transactionReference ?? null,
          actorId: scope.profileId,
          notes: "Recorded from the deal's instalment plan when the deal was marked Won.",
        });
        if (settlement.posted) {
          revalidatePath("/accounts/installments");
          revalidatePath("/accounts/receivables");
          revalidatePath("/accounts/payments");
        }
      }
    }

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

const BulkSoftDeleteDealsSchema = z.object({
  dealIds: z.array(z.string().uuid("Validation: Invalid deal ID")).min(1).max(200),
  reason: z.string().trim().max(200).optional().nullable(),
});

/**
 * Bulk soft delete in one statement.
 *
 * The bulk bar used to call `softDeleteDealAction` once per selected row, so
 * deleting 20 deals meant 20 sequential round-trips with a frozen-looking pill.
 */
export async function softDeleteDealsAction(input: z.infer<typeof BulkSoftDeleteDealsSchema>) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const { dealIds, reason } = BulkSoftDeleteDealsSchema.parse(input);

    const deleted = await db
      .update(deals)
      .set({
        deletedAt: new Date(),
        deletedBy: session.profileId,
        deleteReason: reason || "Bulk deleted from deals list",
        updatedAt: new Date(),
      })
      .where(and(inArray(deals.id, dealIds), isNull(deals.deletedAt)))
      .returning({ id: deals.id });

    revalidatePath("/deals");
    revalidatePath("/dashboard");
    revalidateTag("dashboard", { expire: 0 });
    revalidatePath("/pipeline");
    return { deletedCount: deleted.length, requested: dealIds.length };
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
  dealDate: z.string().optional().nullable(),
  grossPremium: moneyField("Gross Premium"),
  netPremium: moneyField("Net Premium"),
  commissionPercentage: moneyField("Commission %"),
  marketingBudgetPercentage: optionalMoneyField("Marketing Budget %"),
  loading: optionalMoneyField("Loading"),
  b2bCommission: optionalMoneyField("B2B Commission"),
  b2bCommissionType: z.enum(["fixed", "percentage"]).optional().nullable(),
  b2bCommissionPercentage: optionalMoneyField("B2B Commission %").optional(),
  b2bTakerName: z.string().trim().max(200).optional().nullable(),
  underwrittenPremium: optionalMoneyField("Underwritten Premium").optional(),
  paymentDestination: z.enum(["company", "insurance_company"]).optional().nullable(),
  paymentMode: z.string().trim().max(80).optional().nullable(),
  paymentSchedule: z
    .enum(["Monthly", "Quarterly", "Bi-Annually", "Annually", "Custom"])
    .optional()
    .nullable(),
  paymentReceiveDate: z.string().optional().nullable(),
  transactionReference: z.string().trim().max(200).optional().nullable(),
  paymentRemarks: z.string().trim().max(1000).optional().nullable(),
  taggedMonth: z.number().int().min(1).max(12).optional().nullable(),
  taggedYear: z.number().int().min(2000).max(2100).optional().nullable(),
  taggedManually: z.boolean().optional().nullable(),
  lostReason: z.string().trim().max(500).optional().nullable(),
  /** Set by the full Edit Deal form: installments are saved right after, so
   *  don't reject a premium change against the old plan rows. */
  replaceInstallments: z.boolean().optional(),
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

    const canEditFinancials =
      scope.role === "admin" || scope.role === "management" || scope.role === "accounts";
    const gross = new Decimal(parsed.grossPremium);
    const net = new Decimal(parsed.netPremium);
    const commPct = new Decimal(
      canEditFinancials ? parsed.commissionPercentage : (existing.commissionPercentage ?? "0"),
    );
    const mktPct = new Decimal(
      canEditFinancials
        ? parsed.marketingBudgetPercentage
        : (existing.marketingBudgetPercentage ?? "0"),
    );
    const loading = new Decimal(canEditFinancials ? parsed.loading : (existing.loading ?? "0"));
    const b2bComm = new Decimal(
      canEditFinancials ? parsed.b2bCommission : (existing.b2bCommission ?? "0"),
    );

    // A premium change must not silently diverge from the payment plan or the
    // receivable already raised against the old figure.
    const premiumChanged =
      !new Decimal(existing.grossPremium ?? "0").eq(gross) ||
      !new Decimal(existing.netPremium ?? "0").eq(net);

    let receivableRow: { id: string; paidAmount: string } | undefined;
    let singlePlanRowId: { id: string; paymentStatus: string } | undefined;
    if (premiumChanged) {
      const planRows = await db
        .select({
          id: dealInstallments.id,
          amount: dealInstallments.amount,
          paymentStatus: dealInstallments.paymentStatus,
        })
        .from(dealInstallments)
        .where(eq(dealInstallments.dealId, parsed.dealId));
      if (!parsed.replaceInstallments) {
        if (planRows.length === 1) {
          // Single-payment (Annual) deal: keep the single installment row in sync
          // with the updated premium instead of blocking the edit.
          singlePlanRowId = { id: planRows[0].id, paymentStatus: planRows[0].paymentStatus };
        } else if (planRows.length > 1) {
          const planCheck = validatePlanTotal(
            planRows.map((r) => r.amount),
            net.toFixed(2),
          );
          if (!planCheck.valid) {
            throw new Error(
              `Validation: The instalment plan totals Rs ${planCheck.total} but the new Net Premium is Rs ${net.toFixed(2)} (difference Rs ${planCheck.difference}). Rebalance the instalment plan before changing the premium.`,
            );
          }
        }
      }

      const [row] = await db
        .select({ id: receivables.id, paidAmount: receivables.paidAmount })
        .from(receivables)
        .where(eq(receivables.dealId, parsed.dealId))
        .limit(1);
      receivableRow = row;
      if (row && new Decimal(row.paidAmount ?? "0").gt(net)) {
        throw new Error(
          `Validation: Rs ${row.paidAmount} has already been received against this deal, so the Net Premium cannot be set to Rs ${net.toFixed(2)}. Settle the difference through Accounts first.`,
        );
      }
    }

    // Tag month consistency: the deal header edit must also reach the
    // installment rows that the Dashboard actually routes by. Explicit manual
    // tags win; otherwise the tag follows the paid/Won date.
    const receiveDateChanged =
      parsed.paymentReceiveDate !== undefined &&
      (parsed.paymentReceiveDate || null) !==
        (toDateInput(existing.paymentReceiveDate) || null);
    const effectiveReceiveDate =
      parsed.paymentReceiveDate !== undefined
        ? parsed.paymentReceiveDate || null
        : toDateInput(existing.paymentReceiveDate) || null;
    let nextTaggedMonth =
      parsed.taggedMonth !== undefined ? parsed.taggedMonth : existing.taggedMonth;
    let nextTaggedYear =
      parsed.taggedYear !== undefined ? parsed.taggedYear : existing.taggedYear;
    let hasCompleteHeaderTag = nextTaggedMonth != null && nextTaggedYear != null;
    const requestedTagChanged =
      nextTaggedMonth !== existing.taggedMonth || nextTaggedYear !== existing.taggedYear;
    let nextTaggedManually = !hasCompleteHeaderTag
      ? false
      : parsed.taggedManually !== undefined
        ? Boolean(parsed.taggedManually)
        : requestedTagChanged
          ? true
          : Boolean(existing.taggedManually);
    if (!nextTaggedManually && receiveDateChanged) {
      // A non-manual header tag always mirrors the payment/Won date.
      const derived = deriveTaggedPeriod(effectiveReceiveDate);
      nextTaggedMonth = derived.taggedMonth;
      nextTaggedYear = derived.taggedYear;
      hasCompleteHeaderTag = nextTaggedMonth != null && nextTaggedYear != null;
    }
    const headerTagChanged =
      nextTaggedMonth !== existing.taggedMonth ||
      nextTaggedYear !== existing.taggedYear ||
      (parsed.taggedManually !== undefined &&
        Boolean(parsed.taggedManually) !== Boolean(existing.taggedManually));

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
        teamLeadId:
          parsed.teamLeadId !== undefined ? parsed.teamLeadId || null : existing.teamLeadId,
        teamId: parsed.teamId !== undefined ? parsed.teamId || null : existing.teamId,
        policyStartDate: parsed.policyStartDate || null,
        policyEndDate: parsed.policyEndDate || null,
        renewalDate: parsed.renewalDate || null,
        dealDate: parsed.dealDate || existing.dealDate || null,
        paymentYear: Number(
          (
            parsed.policyStartDate ||
            parsed.dealDate ||
            existing.policyStartDate ||
            existing.dealDate ||
            todayInKarachi()
          ).slice(0, 4),
        ),
        grossPremium: gross.toFixed(2),
        netPremium: net.toFixed(2),
        basePremium: net.toFixed(2),
        commissionPercentage: commPct.toFixed(4),
        marketingBudgetPercentage: mktPct.toFixed(4),
        loading: loading.toFixed(2),
        b2bCommission: b2bComm.toFixed(2),
        ...(canEditFinancials
          ? {
              b2bCommissionType: parsed.b2bCommissionType ?? existing.b2bCommissionType,
              b2bCommissionPercentage: parsed.b2bCommissionPercentage
                ? new Decimal(parsed.b2bCommissionPercentage).toFixed(4)
                : existing.b2bCommissionPercentage,
              underwrittenPremium: parsed.underwrittenPremium
                ? new Decimal(parsed.underwrittenPremium).toFixed(2)
                : existing.underwrittenPremium,
            }
          : {}),
        b2bTakerName:
          parsed.b2bTakerName !== undefined ? parsed.b2bTakerName || null : existing.b2bTakerName,
        paymentDestination: parsed.paymentDestination ?? existing.paymentDestination,
        paymentMode:
          parsed.paymentMode !== undefined ? parsed.paymentMode || null : existing.paymentMode,
        paymentSchedule:
          parsed.paymentSchedule !== undefined
            ? parsed.paymentSchedule || null
            : existing.paymentSchedule,
        paymentReceiveDate:
          parsed.paymentReceiveDate !== undefined
            ? parsed.paymentReceiveDate || null
            : existing.paymentReceiveDate,
        transactionReference:
          parsed.transactionReference !== undefined
            ? parsed.transactionReference || null
            : existing.transactionReference,
        paymentRemarks:
          parsed.paymentRemarks !== undefined
            ? parsed.paymentRemarks || null
            : existing.paymentRemarks,
        taggedMonth: nextTaggedMonth,
        taggedYear: nextTaggedYear,
        taggedManually: nextTaggedManually,
        lostReason:
          parsed.lostReason !== undefined ? parsed.lostReason || null : existing.lostReason,
        notes: parsed.notes !== undefined ? parsed.notes || null : existing.notes,
        updatedAt: new Date(),
      })
      .where(whereClause)
      .returning();

    if (singlePlanRowId) {
      await db
        .update(dealInstallments)
        .set({
          amount: net.toFixed(2),
          grossPremium: gross.toFixed(2),
          netPremium: net.toFixed(2),
          ...(singlePlanRowId.paymentStatus === "paid" ? { paidAmount: net.toFixed(2) } : {}),
          updatedAt: new Date(),
        })
        .where(eq(dealInstallments.id, singlePlanRowId.id));
    }

    if (headerTagChanged || receiveDateChanged) {
      const planRows = await db
        .select({
          id: dealInstallments.id,
          paymentStatus: dealInstallments.paymentStatus,
          paidDate: dealInstallments.paidDate,
          taggedMonth: dealInstallments.taggedMonth,
          taggedYear: dealInstallments.taggedYear,
          taggedManually: dealInstallments.taggedManually,
        })
        .from(dealInstallments)
        .where(eq(dealInstallments.dealId, parsed.dealId));

      for (const row of planRows) {
        const isPaid = row.paymentStatus === "paid";
        const singleRow = planRows.length === 1;
        const nextPaidDate =
          singleRow && isPaid && receiveDateChanged
            ? parsed.paymentReceiveDate || null
            : toDateInput(row.paidDate) || null;
        if (headerTagChanged && isPaid && hasCompleteHeaderTag && nextTaggedManually) {
          await db
            .update(dealInstallments)
            .set({
              taggedMonth: nextTaggedMonth,
              taggedYear: nextTaggedYear,
              taggedManually: true,
              ...(singleRow ? { paidDate: nextPaidDate } : {}),
              updatedAt: new Date(),
            })
            .where(eq(dealInstallments.id, row.id));
        } else if (!headerTagChanged && row.taggedManually) {
          // Only the date changed; an explicit row tag stays authoritative.
          await db
            .update(dealInstallments)
            .set({
              ...(singleRow && isPaid ? { paidDate: nextPaidDate } : {}),
              updatedAt: new Date(),
            })
            .where(eq(dealInstallments.id, row.id));
        } else {
          const derived = isPaid
            ? deriveTaggedPeriod(nextPaidDate)
            : { taggedMonth: null, taggedYear: null };
          await db
            .update(dealInstallments)
            .set({
              taggedMonth: derived.taggedMonth,
              taggedYear: derived.taggedYear,
              taggedManually: false,
              ...(singleRow ? { paidDate: isPaid ? nextPaidDate : row.paidDate } : {}),
              updatedAt: new Date(),
            })
            .where(eq(dealInstallments.id, row.id));
        }
      }
    }

    // Keep the deal's receivable in step with the corrected premium. Invoices
    // already issued are documents and are not rewritten here.
    if (receivableRow) {
      const paid = new Decimal(receivableRow.paidAmount ?? "0");
      const outstanding = Decimal.max(0, net.minus(paid));
      await db
        .update(receivables)
        .set({
          grossPremium: gross.toFixed(2),
          netPremium: net.toFixed(2),
          totalAmount: net.toFixed(2),
          outstandingAmount: outstanding.toFixed(2),
          status: outstanding.lte(0) ? "paid" : paid.gt(0) ? "partial" : "open",
        })
        .where(eq(receivables.id, receivableRow.id));
    }

    revalidatePath(`/deals/${parsed.dealId}`);
    revalidatePath("/deals");
    revalidatePath("/dashboard");
    revalidateTag("dashboard", { expire: 0 });
    revalidatePath("/accounts");
    return updated;
  });
}

/**
 * Corrects the deal columns the normal edit form does not own (settlement, B2B
 * and underwriting metadata). The allowed keys come from
 * `src/lib/deal-correction.ts`, which is derived from the live schema catalog
 * and excludes generated, audit and trigger-owned columns — so a crafted
 * request cannot reach `gross_premium`, `b2b_tax_amount` or `deal_number`.
 */
export async function updateDealCorrectionAction(input: {
  dealId: string;
  values: Record<string, string | null>;
}) {
  return safeActionHandler(async () => {
    await assertManagementOrAdmin();
    const dealId = z.string().uuid("Validation: Invalid deal ID").parse(input.dealId);
    const scope = await getServerVisibilityScope();
    const whereClause = buildDealScopeWhere(scope, dealId);

    const existing = await db.query.deals.findFirst({ where: whereClause });
    if (!existing) {
      throw new Error("Forbidden: Deal not found or access denied.");
    }

    const patch: Record<string, unknown> = {};
    // `values` arrives keyed by database column name; Drizzle writes by the
    // schema's property name, so map one to the other through the table.
    const propertyByColumn = new Map(
      Object.entries(getTableColumns(deals)).map(([property, column]) => [column.name, property]),
    );
    for (const [key, raw] of Object.entries(input.values ?? {})) {
      if (!isCorrectableDealField(key)) continue;
      const field = getDealCorrectionField(key);
      const property = propertyByColumn.get(key);
      if (!field || !property) continue;
      const value = raw === null || raw === undefined ? "" : String(raw).trim();

      if (value === "") {
        // Only clearing is allowed for free-text/date/reference/number fields;
        // a select keeps its current value instead of becoming NULL.
        if (
          field.type === "text" ||
          field.type === "date" ||
          field.type === "reference" ||
          field.type === "number"
        ) {
          patch[property] = null;
        }
        continue;
      }

      if (field.type === "date") {
        const normalized = toDateInput(value);
        if (!normalized) throw new Error(`Validation: ${field.label} is not a valid date.`);
        patch[property] = normalized;
        continue;
      }

      if (field.type === "number") {
        if (!/^-?\d+(\.\d{1,4})?$/.test(value)) {
          throw new Error(`Validation: ${field.label} must be a number.`);
        }
        const decimals = field.decimals ?? 2;
        const amount = new Decimal(value);
        patch[property] =
          field.key === "payment_year" ? amount.toNumber() : amount.toFixed(decimals);
        continue;
      }

      if (field.type === "select") {
        const options = field.options ?? [];
        if (!options.some((option) => option.value === value)) {
          throw new Error(`Validation: ${field.label} has an unsupported value.`);
        }
        patch[property] = field.key === "b2b_tax_deduct" ? value === "true" : value;
        continue;
      }

      if (value.length > 500) {
        throw new Error(`Validation: ${field.label} is too long.`);
      }
      patch[property] = value;
    }

    if (Object.keys(patch).length === 0) {
      return { updated: false, fields: 0 };
    }

    // A B2B taker change must keep the linked profile and typed name in step.
    if (patch.b2bTakerId) {
      const [profile] = await db
        .select({ fullName: profiles.fullName, email: profiles.email })
        .from(profiles)
        .where(eq(profiles.id, String(patch.b2bTakerId)))
        .limit(1);
      if (profile) patch.b2bTakerName = profile.fullName || profile.email;
    }

    await db
      .update(deals)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(deals.id, dealId));

    revalidatePath(`/deals/${dealId}`);
    revalidatePath("/deals");
    revalidatePath("/dashboard");
    revalidateTag("dashboard", { expire: 0 });
    revalidatePath("/accounts/b2b");
    revalidatePath("/accounts/installments");
    return { updated: true, fields: Object.keys(patch).length };
  });
}

const SaveInstalmentRowSchema = z.object({
  id: z.string().uuid().optional(),
  label: z.string().trim().max(100).optional().nullable(),
  dueDate: z.string().optional().nullable(),
  amount: moneyField("Instalment Amount"),
  grossPremium: optionalMoneyField("Instalment Gross Premium").optional(),
  netPremium: optionalMoneyField("Instalment Net Premium").optional(),
  underwrittenAmount: optionalMoneyField("Instalment Underwritten Amount").optional(),
  commissionPercentage: optionalMoneyField("Instalment Commission %").optional(),
  marketingBudgetPercentage: optionalMoneyField("Instalment Marketing %").optional(),
  loading: optionalMoneyField("Instalment Loading").optional(),
  b2bCommission: optionalMoneyField("Instalment B2B Commission").optional(),
  b2bCommissionType: z.enum(["fixed", "percentage"]).optional().nullable(),
  b2bCommissionPercentage: optionalMoneyField("Instalment B2B Commission %").optional(),
  b2bTakerName: z.string().trim().max(200).optional().nullable(),
  paidDate: z.string().optional().nullable(),
  paidAmount: optionalMoneyField("Paid Amount").nullable(),
  paymentStatus: z.enum(["pending", "paid", "partial", "overdue", "due"]).default("due"),
  // Per-instalment collection evidence. The columns already existed but were
  // never written, so every save wiped them: a claim of "paid" had no method,
  // reference or proof behind it.
  paymentMode: z.string().trim().max(40).optional().nullable(),
  transactionReference: z.string().trim().max(120).optional().nullable(),
  paymentReference: z.string().trim().max(120).optional().nullable(),
  receiptUrl: z.string().trim().max(500).optional().nullable(),
  paymentRemarks: z.string().trim().max(500).optional().nullable(),
  // Explicit tag month/year (editable by the user); falls back to the paid
  // date's month/year when not supplied.
  taggedMonth: z.number().int().min(1).max(12).optional().nullable(),
  taggedYear: z.number().int().min(2000).max(2100).optional().nullable(),
  taggedManually: z.boolean().optional().nullable(),
});

const SaveDealInstallmentsSchema = z.object({
  dealId: z.string().uuid("Validation: Invalid deal ID"),
  installments: z.array(SaveInstalmentRowSchema).max(60),
  /**
   * Underwritten premium for Quarterly / Bi-Annually plans. Admin/Management
   * only (it is a financial figure); it is split evenly across the periods and
   * stored on the deal as well.
   */
  underwrittenPremium: optionalMoneyField("Underwritten Premium", { maxDecimals: 2 }),
});

export async function saveDealInstallmentsAction(
  input: z.input<typeof SaveDealInstallmentsSchema>,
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

    // Paid amount / payable is always net premium. The plan must add up to the
    // deal's Net Premium; Gross Premium drives commission and tagged premium.
    const planAmounts = parsed.installments.map((row) => new Decimal(row.amount).toFixed(2));
    if (planAmounts.length > 0) {
      const expectedNet =
        existingDeal.netPremium && new Decimal(existingDeal.netPremium).gt(0)
          ? existingDeal.netPremium
          : (existingDeal.grossPremium ?? "0");
      const planCheck = validatePlanTotal(planAmounts, expectedNet);
      if (!planCheck.valid) {
        throw new Error(
          `Validation: Instalments total Rs ${planCheck.total} but this deal's Net Premium is Rs ${expectedNet} (difference Rs ${planCheck.difference}). Adjust the instalment amounts so the plan adds up to the net premium.`,
        );
      }
    }
    const netShares = allocateNetPremium(planAmounts, existingDeal.netPremium ?? "0");
    const grossShares = allocateProRata(planAmounts, existingDeal.grossPremium ?? "0");

    // Underwritten premium (Quarterly / Bi-Annually plans): a financial figure,
    // so Admin/Management only. Split evenly across the periods and stored both
    // per instalment and on the deal.
    const canManageUnderwriting = scope.role === "admin" || scope.role === "management";
    const underwrittenDec =
      parsed.underwrittenPremium && new Decimal(parsed.underwrittenPremium).gt(0)
        ? new Decimal(parsed.underwrittenPremium)
        : null;
    if (underwrittenDec && !canManageUnderwriting) {
      throw new Error("Forbidden: Only Admin or Management can amend the underwritten premium.");
    }
    const underwrittenShares =
      underwrittenDec && planAmounts.length > 0
        ? splitEvenly(underwrittenDec.toFixed(2), planAmounts.length)
        : [];

    const dealCommPct = new Decimal(existingDeal.commissionPercentage ?? "0");
    const dealMktPct = new Decimal(existingDeal.marketingBudgetPercentage ?? "0");

    const preparedRows = parsed.installments.map((row, idx) => {
      const prev = row.id ? existingById.get(row.id) : undefined;
      const amt = new Decimal(row.amount).toFixed(2);
      // "Paid" is the instruction, the amount is its default (see
      // resolvePaidAmount): the status dropdown sends 0, and saving that
      // back used to turn a paid period into "due" until it was retyped.
      const paidAmtDec = resolvePaidAmount({
        amount: amt,
        paidAmount: row.paidAmount,
        paymentStatus: row.paymentStatus,
      });
      // One shared definition of paid/partial/due (src/lib/installments.ts).
      const state = installmentPaymentState({
        amount: amt,
        paidAmount: paidAmtDec.toFixed(2),
        paymentStatus: row.paymentStatus,
      });
      const isPaid = state === "paid";
      const paidPeriod = resolveInstallmentPaidPeriod({
        paidDate: row.paidDate,
        isPaid,
        installmentNumber: idx + 1,
      });
      const rowTag = resolveInstallmentTag({
        isPaid,
        derived: {
          taggedMonth: paidPeriod.taggedMonth,
          taggedYear: paidPeriod.taggedYear,
        },
        taggedMonth: row.taggedMonth,
        taggedYear: row.taggedYear,
        taggedManually: row.taggedManually,
        previous: prev
          ? {
              taggedMonth: prev.taggedMonth,
              taggedYear: prev.taggedYear,
              taggedManually: prev.taggedManually,
            }
          : null,
      });
      const grossDec = row.grossPremium
        ? new Decimal(row.grossPremium)
        : newDecimalOrZero(grossShares[idx]);
      const netDec = row.netPremium
        ? new Decimal(row.netPremium)
        : newDecimalOrZero(netShares[idx]);
      const dealCommPct = new Decimal(existingDeal.commissionPercentage ?? "0");
      const firstRowCommPct = parsed.installments
        .map((r) => new Decimal(r.commissionPercentage ?? "0"))
        .find((d) => d.gt(0));
      const fallbackCommPct = firstRowCommPct ?? dealCommPct;

      const dealMktPct = new Decimal(existingDeal.marketingBudgetPercentage ?? "0");
      const firstRowMktPct = parsed.installments
        .map((r) => new Decimal(r.marketingBudgetPercentage ?? "0"))
        .find((d) => d.gt(0));
      const fallbackMktPct = firstRowMktPct ?? dealMktPct;

      const rawCommPct =
        row.commissionPercentage !== undefined && row.commissionPercentage !== null
          ? new Decimal(row.commissionPercentage)
          : (prev?.commissionPercentage ? new Decimal(prev.commissionPercentage) : fallbackCommPct);
      const commPctDec = rawCommPct.gt(0) ? rawCommPct : fallbackCommPct;

      const rawMktPct =
        row.marketingBudgetPercentage !== undefined && row.marketingBudgetPercentage !== null
          ? new Decimal(row.marketingBudgetPercentage)
          : (prev?.marketingPercentage ? new Decimal(prev.marketingPercentage) : fallbackMktPct);
      const mktPctDec = rawMktPct.gt(0) ? rawMktPct : fallbackMktPct;
      const b2bType = row.b2bCommissionType ?? prev?.b2bCommissionType ?? "fixed";
      const b2bPctDec = row.b2bCommissionPercentage
        ? new Decimal(row.b2bCommissionPercentage)
        : prev?.b2bCommissionPercentage
          ? new Decimal(prev.b2bCommissionPercentage)
          : new Decimal(existingDeal.b2bCommissionPercentage ?? "0");
      const b2bDec =
        row.b2bCommission !== undefined && row.b2bCommission !== null
          ? new Decimal(row.b2bCommission)
          : b2bType === "percentage"
            ? grossDec.times(b2bPctDec).div(100)
            : newDecimalOrZero(prev?.b2bCommission);
      const loadingDec =
        row.loading !== undefined && row.loading !== null
          ? new Decimal(row.loading)
          : newDecimalOrZero(prev?.loading);
      return {
        dealId: parsed.dealId,
        installmentNumber: idx + 1,
        label: row.label || `Instalment ${idx + 1}`,
        amount: amt,
        grossPremium: grossDec.toFixed(2),
        // Pro-rata share of the deal's net premium (never the paid amount).
        netPremium: netDec.toFixed(2),
        loading: loadingDec.toFixed(2),
        commissionPercentage: commPctDec.toFixed(4),
        commission: grossDec.times(commPctDec).div(100).toFixed(2),
        marketingBudget: grossDec.times(mktPctDec).div(100).toFixed(2),
        marketingPercentage: mktPctDec.toFixed(4),
        b2bCommission: b2bDec.toFixed(2),
        b2bCommissionType: b2bType,
        b2bCommissionPercentage: b2bPctDec.toFixed(4),
        b2bTakerName: row.b2bTakerName ?? prev?.b2bTakerName ?? existingDeal.b2bTakerName,
        underwrittenAmount:
          row.underwrittenAmount !== undefined && row.underwrittenAmount !== null
            ? new Decimal(row.underwrittenAmount).toFixed(2)
            : (underwrittenShares[idx] ?? prev?.underwrittenAmount ?? "0"),
        paidAmount: paidAmtDec.toFixed(2),
        paymentStatus: state,
        collectionStatus: state,
        dueDate: row.dueDate || null,
        paidDate: paidPeriod.paidDate,
        // `undefined` means "row did not carry the field" (e.g. an older
        // client), whereas "" is the user clearing it.
        paymentMode: mergeInstallmentEvidence(row.paymentMode, prev?.paymentMode),
        transactionReference: mergeInstallmentEvidence(
          row.transactionReference,
          prev?.transactionReference,
        ),
        paymentReference: mergeInstallmentEvidence(
          row.paymentReference,
          prev?.paymentReference,
        ),
        receiptUrl: mergeInstallmentEvidence(row.receiptUrl, prev?.receiptUrl),
        paymentRemarks: mergeInstallmentEvidence(row.paymentRemarks, prev?.paymentRemarks),
        taggedMonth: rowTag.taggedMonth,
        taggedYear: rowTag.taggedYear,
        taggedManually: rowTag.taggedManually,
        createdBy: scope.profileId,
      };
    });

    await db.transaction(async (tx) => {
      await tx.delete(dealInstallments).where(eq(dealInstallments.dealId, parsed.dealId));

      if (preparedRows.length === 0) return;

      await tx.insert(dealInstallments).values(preparedRows);
    });

    if (underwrittenDec && parsed.installments.length > 0) {
      await db
        .update(deals)
        .set({ underwrittenPremium: underwrittenDec.toFixed(2), updatedAt: new Date() })
        .where(eq(deals.id, parsed.dealId));
    }

    // Roll the saved plan up to the deal header so Gross/Net/commission always
    // describe the same figures the installments carry. A uniform rate (e.g.
    // 21% on every row) rolls up to exactly that rate.
    if (preparedRows.length > 0) {
      const totals = preparedRows.reduce(
        (acc, r) => ({
          gross: acc.gross.plus(r.grossPremium),
          net: acc.net.plus(r.netPremium),
          loading: acc.loading.plus(r.loading),
          b2b: acc.b2b.plus(r.b2bCommission),
          comm: acc.comm.plus(r.commission),
          mkt: acc.mkt.plus(r.marketingBudget),
        }),
        {
          gross: new Decimal(0),
          net: new Decimal(0),
          loading: new Decimal(0),
          b2b: new Decimal(0),
          comm: new Decimal(0),
          mkt: new Decimal(0),
        },
      );
      await db
        .update(deals)
        .set({
          grossPremium: totals.gross.toFixed(2),
          netPremium: totals.net.toFixed(2),
          loading: totals.loading.toFixed(2),
          b2bCommission: totals.b2b.toFixed(2),
          commissionPercentage: totals.gross.gt(0)
            ? totals.comm.div(totals.gross).times(100).toFixed(4)
            : dealCommPct.toFixed(4),
          marketingBudgetPercentage: totals.gross.gt(0)
            ? totals.mkt.div(totals.gross).times(100).toFixed(4)
            : dealMktPct.toFixed(4),
          updatedAt: new Date(),
        })
        .where(eq(deals.id, parsed.dealId));
    }

    // A fully collected plan means the money is in, so the deal belongs in Won
    // rather than sitting in a pre-won stage while the plan says "paid" (the
    // installments and the accounting ledger used to be unlinked). Promotion
    // reuses the same fields the "Mark Won" dialog collects, so a plan still
    // cannot produce a Won deal without a payment mode and reference.
    const savedPlan = await db
      .select()
      .from(dealInstallments)
      .where(eq(dealInstallments.dealId, parsed.dealId));

    // Keep the deal header tag representative of the installment rows so the
    // Detail page and any header-level consumer never show a stale month.
    if (savedPlan.length === 1) {
      const only = savedPlan[0];
      await db
        .update(deals)
        .set({
          taggedMonth: only.taggedMonth,
          taggedYear: only.taggedYear,
          taggedManually: only.taggedManually,
          updatedAt: new Date(),
        })
        .where(eq(deals.id, parsed.dealId));
    } else if (savedPlan.length > 1) {
      const latestPaid = savedPlan
        .filter((r) => r.paymentStatus === "paid" && r.taggedMonth && r.taggedYear)
        .sort((a, b) => b.installmentNumber - a.installmentNumber)[0];
      if (latestPaid) {
        await db
          .update(deals)
          .set({
            taggedMonth: latestPaid.taggedMonth,
            taggedYear: latestPaid.taggedYear,
            taggedManually: latestPaid.taggedManually,
            updatedAt: new Date(),
          })
          .where(eq(deals.id, parsed.dealId));
      }
    }

    const fullyPaid = isPlanFullyPaid(savedPlan);
    // Stage changes and the accounting ledger are Admin/Management territory
    // (`updateDealStageAction` already blocks a Won stage for everyone else), so
    // a DO saving their own plan never promotes a deal or posts a receipt.
    const canSettle = scope.role === "admin" || scope.role === "management";
    let won = false;
    let message: string | undefined;

    if (fullyPaid && !canSettle) {
      message =
        "Plan saved and fully marked collected. Admin/Management confirm the receipt and mark the deal Won.";
    }

    if (fullyPaid && canSettle) {
      const currentStage = existingDeal.stageId
        ? await db.query.dealStages.findFirst({
            where: eq(dealStages.id, existingDeal.stageId),
          })
        : undefined;
      const alreadyWon = Boolean(currentStage?.isWon);
      const gross = new Decimal(existingDeal.grossPremium ?? "0");
      const collected = planCollectedTotal(savedPlan);
      const collectedOn = latestPaidDate(savedPlan) ?? todayInKarachi();

      if (!alreadyWon) {
        // Several stages can be flagged `is_won` (e.g. "Policy Issued" and the
        // terminal "Won"). Promotion goes to the last one in pipeline order.
        const wonStage = await db.query.dealStages.findFirst({
          where: eq(dealStages.isWon, true),
          orderBy: (t, { desc: sort }) => [sort(t.sortOrder)],
        });
        const mode = existingDeal.paymentMode?.trim();
        const ref = existingDeal.transactionReference?.trim();

        if (!wonStage) {
          message =
            "Plan saved. No Won stage is configured, so the deal stayed in its current stage.";
        } else if (!gross.gt(0)) {
          message = "Plan saved. Set the Gross Premium before this deal can be marked Won.";
        } else if (!mode || !ref) {
          message =
            "Plan saved and fully collected. Add the Payment Mode and Transaction Reference (Mark Won) to move this deal into Won.";
        } else {
          await withScopedTransaction(
            async (tx) => {
              await tx
                .update(deals)
                .set({
                  stageId: wonStage.id,
                  wonDate: existingDeal.wonDate ?? collectedOn,
                  paymentReceiveDate: existingDeal.paymentReceiveDate ?? collectedOn,
                  updatedAt: new Date(),
                })
                .where(whereClause);
            },
            { userId: scope.profileId, role: scope.role },
          );
          won = true;
        }
      } else {
        won = true;
      }

      // Once the deal is Won the database has created its receivable. Record the
      // collection there too, through a real `payments` row so the FIFO /
      // commission-payable triggers run instead of the figures being rewritten.
      if (won) {
        const receivable = await db.query.receivables.findFirst({
          where: eq(receivables.dealId, parsed.dealId),
        });
        if (receivable) {
          const gap = Decimal.min(
            collected.minus(new Decimal(receivable.paidAmount ?? "0")),
            new Decimal(receivable.outstandingAmount ?? "0"),
          );
          if (gap.gt(0)) {
            const level = await getPermissionLevel("operations.payments");
            if (!levelAllows(level, "add")) {
              message = `Plan saved and collected Rs ${collected.toFixed(2)}. Accounts must record the receipt (you cannot post payments).`;
            } else {
              const method = toPaymentMethod(existingDeal.paymentMode);
              await db.transaction(async (tx) => {
                const [payment] = await tx
                  .insert(payments)
                  .values({
                    receivableId: receivable.id,
                    amount: gap.toFixed(2),
                    paymentDate: collectedOn,
                    paymentMethod: method,
                    transactionReference: existingDeal.transactionReference ?? null,
                    receivedBy: scope.profileId,
                    notes: "Recorded from the deal's instalment plan (fully collected).",
                  })
                  .returning();
                await tx.insert(accountsAuditLog).values({
                  entityType: "payment",
                  entityId: payment.id,
                  action: "create",
                  actorId: scope.profileId,
                  newValue: {
                    receivableId: receivable.id,
                    receivableNumber: receivable.receivableNumber,
                    dealId: parsed.dealId,
                    amount: gap.toFixed(2),
                    paymentDate: collectedOn,
                    paymentMethod: method,
                    transactionReference: existingDeal.transactionReference ?? null,
                    source: "deal_installment_plan",
                  },
                });
              });
              message = `Plan saved, deal marked Won and Rs ${gap.toFixed(2)} recorded as received.`;
              revalidatePath("/dashboard");
              revalidateTag("dashboard", { expire: 0 });
              revalidatePath("/accounts/installments");
              revalidatePath("/accounts/receivables");
              revalidatePath("/accounts/payments");
            }
          } else if (!message) {
            message = "Plan saved. All instalments are collected.";
          }
        }
      }
    }

    // Whatever the stage, money the plan says was collected is real money and
    // must reach Accounts. This used to run only for a fully paid plan saved by
    // Admin/Management, so a paid annual deal (or any partial collection) kept
    // showing as outstanding until someone retyped the amount. The helper books
    // only the difference against the receivable, so it cannot double-post what
    // the Won promotion above already recorded.
    const planCollected = planCollectedTotal(savedPlan);
    if (planCollected.gt(0)) {
      // Prefer the method / reference recorded on the instalment rows; the
      // deal header is only a fallback for plans saved before that existed.
      const evidence = latestCollectionEvidence(savedPlan);
      const settlement = await postPlanCollectionToReceivable({
        dealId: parsed.dealId,
        collected: planCollected,
        collectedOn: latestPaidDate(savedPlan) ?? todayInKarachi(),
        paymentMode: evidence.paymentMode ?? existingDeal.paymentMode,
        transactionReference: evidence.transactionReference ?? existingDeal.transactionReference,
        actorId: scope.profileId,
        notes: "Recorded from the deal's instalment plan.",
      });
      if (settlement.posted) {
        message = `Plan saved and Rs ${settlement.amount} recorded as received.`;
        revalidatePath("/dashboard");
        revalidateTag("dashboard", { expire: 0 });
        revalidatePath("/accounts/installments");
        revalidatePath("/accounts/receivables");
        revalidatePath("/accounts/payments");
      } else if (settlement.denied) {
        message ??= `Plan saved and collected Rs ${planCollected.toFixed(2)}. Accounts must record the receipt (you cannot post payments).`;
      }
    }

    revalidatePath(`/deals/${parsed.dealId}`);
    revalidatePath("/deals");
    revalidatePath("/dashboard");
    revalidateTag("dashboard", { expire: 0 });
    revalidatePath("/accounts/installments");
    return { saved: true, count: parsed.installments.length, won, message };
  });
}

/** Map the deal's free-text payment mode onto the `payment_method_type` enum. */
function toPaymentMethod(
  mode: string | null | undefined,
): "cash" | "cheque" | "ibft" | "bank_transfer" | "online" | "other" {
  const value = (mode ?? "").toLowerCase();
  if (value.includes("cash")) return "cash";
  if (value.includes("cheque") || value.includes("check")) return "cheque";
  if (value.includes("ibft")) return "ibft";
  if (value.includes("online") || value.includes("card")) return "online";
  if (value.includes("bank")) return "bank_transfer";
  return "other";
}

/**
 * Books what an instalment plan says has been collected against the deal's
 * receivable, through a real `payments` row so the FIFO / commission-payable
 * triggers run instead of the figures being rewritten.
 *
 * Idempotent: only the gap between the plan total and the amount the receivable
 * has already received is posted, so saving the same plan twice (or marking the
 * deal Won after collecting) cannot double-count a rupee.
 */
async function postPlanCollectionToReceivable(params: {
  dealId: string;
  collected: Decimal;
  collectedOn: string;
  paymentMode: string | null;
  transactionReference: string | null;
  actorId: string;
  notes: string;
}): Promise<{ posted: boolean; amount?: string; denied?: boolean }> {
  const receivable = await db.query.receivables.findFirst({
    where: eq(receivables.dealId, params.dealId),
  });
  // No receivable yet: the deal is not Won, so there is nothing to settle.
  if (!receivable) return { posted: false };

  const gap = Decimal.min(
    params.collected.minus(new Decimal(receivable.paidAmount ?? "0")),
    new Decimal(receivable.outstandingAmount ?? "0"),
  );
  if (gap.lte(0)) return { posted: false };

  // Posting money is an Accounts operation, never an implicit side effect of
  // editing a plan for a role that cannot add payments.
  const level = await getPermissionLevel("operations.payments");
  if (!levelAllows(level, "add")) return { posted: false, denied: true };

  const method = toPaymentMethod(params.paymentMode);
  await db.transaction(async (tx) => {
    const [payment] = await tx
      .insert(payments)
      .values({
        receivableId: receivable.id,
        amount: gap.toFixed(2),
        paymentDate: params.collectedOn,
        paymentMethod: method,
        transactionReference: params.transactionReference,
        receivedBy: params.actorId,
        notes: params.notes,
      })
      .returning();
    await tx.insert(accountsAuditLog).values({
      entityType: "payment",
      entityId: payment.id,
      action: "create",
      actorId: params.actorId,
      newValue: {
        receivableId: receivable.id,
        receivableNumber: receivable.receivableNumber,
        dealId: params.dealId,
        amount: gap.toFixed(2),
        paymentDate: params.collectedOn,
        paymentMethod: method,
        transactionReference: params.transactionReference,
        source: "deal_installment_plan",
      },
    });
  });

  return { posted: true, amount: gap.toFixed(2) };
}

const AssignDealOwnerSchema = z.object({
  dealId: z.string().uuid("Validation: Invalid deal ID"),
  field: z.enum(["assignedDoId", "teamLeadId"]),
  userId: z.string().uuid("Validation: Select a valid user"),
});

export async function assignDealOwnerAction(input: z.infer<typeof AssignDealOwnerSchema>) {
  return safeActionHandler(async () => {
    const session = await assertTeamLeadOrAbove();
    const scope = await getServerVisibilityScope();
    const { dealId, field, userId } = AssignDealOwnerSchema.parse(input);

    const deal = await db.query.deals.findFirst({
      where: eq(deals.id, dealId),
      columns: {
        id: true,
        dealNumber: true,
        teamId: true,
        teamLeadId: true,
        assignedDoId: true,
      },
    });
    if (!deal) throw new Error("Not found: Deal does not exist.");

    // Team Leads hand out work inside their own teams only; Admin/Management
    // can move a deal anywhere. A DO's deal is never re-assigned by another DO
    // because `assertTeamLeadOrAbove()` already excludes them.
    if (!scope.all) {
      const dealInScope =
        (deal.teamId !== null && scope.ledTeamIds.includes(deal.teamId)) ||
        deal.teamLeadId === session.profileId ||
        deal.assignedDoId === session.profileId ||
        (deal.teamId === null && deal.teamLeadId === null && deal.assignedDoId === null);
      if (!dealInScope) {
        throw new Error("Forbidden: This deal is outside the teams you lead.");
      }
    }

    const patch: Record<string, unknown> = { [field]: userId, updatedAt: new Date() };

    if (field === "assignedDoId") {
      const target = await db.query.profiles.findFirst({
        where: eq(profiles.id, userId),
        with: { team: true },
      });
      if (!target) throw new Error("Not found: The selected user does not exist.");
      const assigningSelf = userId === session.profileId;
      if (
        !scope.all &&
        !assigningSelf &&
        (!target.teamId || !scope.ledTeamIds.includes(target.teamId))
      ) {
        throw new Error("Forbidden: That user is not in a team you lead.");
      }
      // Keep team ownership in step with the new DO so team scoping and
      // production attribution both follow the assignment.
      if (assigningSelf && !scope.all) {
        patch.teamId =
          deal.teamId && scope.ledTeamIds.includes(deal.teamId)
            ? deal.teamId
            : (target.teamId && scope.ledTeamIds.includes(target.teamId)
                ? target.teamId
                : (scope.ledTeamIds[0] ?? deal.teamId ?? null));
        patch.teamLeadId = session.profileId;
      } else {
        patch.teamId = target.teamId ?? deal.teamId ?? null;
        patch.teamLeadId = target.team?.leadId ?? deal.teamLeadId ?? null;
      }
    } else {
      if (!scope.all && userId !== session.profileId) {
        throw new Error(
          "Forbidden: Only Admin or Management can hand a deal to another Team Lead.",
        );
      }
      if (!scope.all && !deal.teamId && scope.ledTeamIds.length > 0) {
        patch.teamId = scope.ledTeamIds[0];
      }
    }

    await db.update(deals).set(patch).where(eq(deals.id, dealId));

    if (userId !== session.profileId) {
      await notifyUserSafe({
        userId,
        type: "deal_assigned",
        title: field === "assignedDoId" ? "Deal assigned" : "Deal team updated",
        body: deal.dealNumber ? `Deal ${deal.dealNumber}` : "A deal was assigned to you",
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

const EditDealPaymentSchema = z.object({
  dealId: z.string().uuid("Validation: Invalid deal ID"),
  paymentDestination: z.enum(["company", "insurance_company"]),
  paymentMode: z.string().trim().max(60).optional().nullable(),
  paymentReceiveDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable()
    .or(z.literal("")),
  taggedMonth: z.number().int().min(1).max(12).optional().nullable(),
  taggedYear: z.number().int().min(2000).max(2100).optional().nullable(),
  taggedManually: z.boolean().optional().nullable(),
  transactionReference: z.string().trim().max(160).optional().nullable(),
  paymentRemarks: z.string().trim().max(500).optional().nullable(),
});

/**
 * Admin-only edit of deal payment details with full audit logging.
 */
export async function editDealPaymentDetailsAction(
  input: z.infer<typeof EditDealPaymentSchema>,
) {
  return safeActionHandler(async () => {
    const session = await assertAdmin();
    const parsed = EditDealPaymentSchema.parse(input);

    const existing = await db.query.deals.findFirst({
      where: and(eq(deals.id, parsed.dealId), isNull(deals.deletedAt)),
      columns: {
        id: true,
        dealNumber: true,
        paymentDestination: true,
        paymentMode: true,
        paymentReceiveDate: true,
        taggedMonth: true,
        taggedYear: true,
        taggedManually: true,
        transactionReference: true,
        paymentRemarks: true,
      },
    });
    if (!existing) throw new Error("Not found: Deal does not exist.");

    const nextReceiveDate = parsed.paymentReceiveDate || null;
    const nextTaggedMonth =
      parsed.taggedMonth !== undefined ? parsed.taggedMonth : existing.taggedMonth;
    const nextTaggedYear =
      parsed.taggedYear !== undefined ? parsed.taggedYear : existing.taggedYear;
    const hasCompleteTag = nextTaggedMonth != null && nextTaggedYear != null;
    const dateChanged = (nextReceiveDate ?? null) !== (existing.paymentReceiveDate ?? null);
    const tagChanged =
      nextTaggedMonth !== existing.taggedMonth ||
      nextTaggedYear !== existing.taggedYear ||
      (parsed.taggedManually !== undefined &&
        Boolean(parsed.taggedManually) !== Boolean(existing.taggedManually));
    const nextTaggedManually = !hasCompleteTag
      ? false
      : parsed.taggedManually !== undefined
        ? Boolean(parsed.taggedManually)
        : tagChanged
          ? true
          : Boolean(existing.taggedManually);

    await db.transaction(async (tx) => {
      await tx
        .update(deals)
        .set({
          paymentDestination: parsed.paymentDestination,
          paymentMode: parsed.paymentMode || null,
          paymentReceiveDate: nextReceiveDate,
          taggedMonth: nextTaggedMonth,
          taggedYear: nextTaggedYear,
          taggedManually: nextTaggedManually,
          transactionReference: parsed.transactionReference || null,
          paymentRemarks: parsed.paymentRemarks || null,
          updatedAt: new Date(),
        })
        .where(eq(deals.id, parsed.dealId));

      // Single-payment deals keep one instalment row; mirror the header tag and
      // paid date so the Dashboard and Deal Detail agree with the dialog.
      if (tagChanged || dateChanged) {
        const planRows = await tx
          .select({
            id: dealInstallments.id,
            paymentStatus: dealInstallments.paymentStatus,
            paidDate: dealInstallments.paidDate,
            taggedMonth: dealInstallments.taggedMonth,
            taggedYear: dealInstallments.taggedYear,
            taggedManually: dealInstallments.taggedManually,
          })
          .from(dealInstallments)
          .where(eq(dealInstallments.dealId, parsed.dealId));
        if (planRows.length === 1) {
          const only = planRows[0];
          const isPaid = only.paymentStatus === "paid";
          const nextPaidDate = dateChanged && isPaid ? nextReceiveDate : only.paidDate;
          if (hasCompleteTag && nextTaggedManually && isPaid) {
            await tx
              .update(dealInstallments)
              .set({
                taggedMonth: nextTaggedMonth,
                taggedYear: nextTaggedYear,
                taggedManually: true,
                paidDate: nextPaidDate,
                updatedAt: new Date(),
              })
              .where(eq(dealInstallments.id, only.id));
          } else if (!only.taggedManually || tagChanged) {
            const derived = isPaid
              ? deriveTaggedPeriod(toDateInput(nextPaidDate))
              : { taggedMonth: null, taggedYear: null };
            await tx
              .update(dealInstallments)
              .set({
                taggedMonth: derived.taggedMonth,
                taggedYear: derived.taggedYear,
                taggedManually: false,
                ...(isPaid ? { paidDate: nextPaidDate } : {}),
                updatedAt: new Date(),
              })
              .where(eq(dealInstallments.id, only.id));
          } else if (isPaid && dateChanged) {
            // Explicit row tag survives a paid-date correction.
            await tx
              .update(dealInstallments)
              .set({ paidDate: nextPaidDate, updatedAt: new Date() })
              .where(eq(dealInstallments.id, only.id));
          }
        }
      }

      await tx.insert(accountsAuditLog).values({
        entityType: "deal_payment",
        entityId: parsed.dealId,
        action: "payment_details_edited",
        actorId: session.profileId,
        oldValue: {
          dealNumber: existing.dealNumber,
          paymentDestination: existing.paymentDestination,
          paymentMode: existing.paymentMode,
          paymentReceiveDate: existing.paymentReceiveDate,
          taggedMonth: existing.taggedMonth,
          taggedYear: existing.taggedYear,
          taggedManually: existing.taggedManually,
          transactionReference: existing.transactionReference,
          paymentRemarks: existing.paymentRemarks,
        },
        newValue: {
          dealNumber: existing.dealNumber,
          paymentDestination: parsed.paymentDestination,
          paymentMode: parsed.paymentMode || null,
          paymentReceiveDate: nextReceiveDate,
          taggedMonth: nextTaggedMonth,
          taggedYear: nextTaggedYear,
          taggedManually: nextTaggedManually,
          transactionReference: parsed.transactionReference || null,
          paymentRemarks: parsed.paymentRemarks || null,
        },
      });
    });

    revalidatePath(`/deals/${parsed.dealId}`);
    revalidatePath("/deals");
    revalidatePath("/dashboard");
    revalidatePath("/activity");
    revalidateTag("dashboard", "max");
    return { updated: true };
  });
}
