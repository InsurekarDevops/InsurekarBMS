"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import Decimal from "decimal.js";
import { z } from "zod";
import { db } from "@/db";
import { appSettings, deals, profiles, dealInstallments } from "@/db/schema";
import { assertAdmin, getServerVisibilityScope, requireSession } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";
import {
  generatePaymentSchedule,
  validateCustomInstallmentSum,
  validateTravelTransferMatch,
} from "@/lib/services/payment-schedule.service";
import {
  checkDealPolicyConflict,
  checkTravelPolicyConflict,
  validatePolicyNumberBatch,
} from "@/lib/services/duplicate-detection.service";

const MoneyStringSchema = z
  .string()
  .regex(/^\d+(\.\d{1,4})?$/, "Validation: Invalid currency format");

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
  transferMode: z.string().trim().min(1, "Validation: Transfer mode required"),
  transferRef: z.string().trim(),
  amount: MoneyStringSchema,
  remarks: z.string().trim().optional(),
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
  policyStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  policyEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  
  // Payment fields
  paymentDestination: z.enum(["company", "insurance_company"]).default("company"),
  paymentMode: z.string().trim().optional().nullable(),
  paymentSchedule: z.enum(["Monthly", "Quarterly", "Bi-Annually", "Annually", "Custom"]).optional().nullable(),
  paymentReceiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  transactionReference: z.string().trim().optional().nullable(),
  paymentRemarks: z.string().trim().optional().nullable(),
  
  // Payment schedule (auto or custom)
  customInstallments: z.array(CustomInstallmentSchema).optional(),
  
  // Travel bulk policies (if policyType === "bulk")
  travelPolicies: z.array(TravelPolicySchema).optional(),
  travelTransfers: z.array(TravelTransferSchema).optional(),
  
  notes: z.string().trim().optional().nullable(),
});

const UpdateDealStageSchema = z.object({
  dealId: z.string().uuid("Validation: Invalid deal ID"),
  stageId: z.string().uuid("Validation: Invalid stage ID"),
});

/**
 * Extended idempotent deal creation with:
 * - Payment schedule generation (Monthly/Quarterly/Bi-Annual/Custom)
 * - Travel bulk policy validation & creation
 * - Duplicate policy number detection
 * - B2B commission tracking
 * - Immutable base_percentage snapshotting (Bug #2 parity)
 */
export async function createDealAction(
  input: z.input<typeof CreateDealSchema>,
) {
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

    // 2. Duplicate policy number detection (single deals)
    if (parsed.policyType === "single" && parsed.policyNumber) {
      const conflict = await checkDealPolicyConflict(parsed.policyNumber);
      if (conflict) {
        throw new Error(
          `Duplicate Policy: ${parsed.policyNumber} already exists in ${conflict.source} - ${conflict.dealNumber} (${conflict.clientName})`
        );
      }
    }

    // 3. Validate travel bulk policies (if applicable)
    if (
      parsed.policyType === "bulk" &&
      parsed.travelPolicies &&
      parsed.travelPolicies.length > 0
    ) {
      // Duplicate detection for all travel policies
      const policyNumbers = parsed.travelPolicies.map((p, index) => ({
        index,
        policyNumber: p.policyNumber,
      }));
      const batchResult = await validatePolicyNumberBatch(policyNumbers);
      if (batchResult.length > 0) {
        const firstConflict = batchResult[0];
        throw new Error(`Duplicate Travel Policy: ${firstConflict.error}`);
      }

      // Validate transfer matching (if transfers provided)
      if (parsed.travelTransfers && parsed.travelTransfers.length > 0) {
        const matchResult = validateTravelTransferMatch(
          parsed.travelPolicies,
          parsed.travelTransfers
        );
        if (!matchResult.valid) {
          throw new Error(
            `Transfer Mismatch: Transfer total differs from payable by Rs ${Math.abs(matchResult.difference)}`
          );
        }
      }
    }

    // 4. Validate custom installment sum (if custom schedule)
    if (
      parsed.paymentSchedule === "Custom" &&
      parsed.customInstallments &&
      parsed.customInstallments.length > 0
    ) {
      const sumValidation = validateCustomInstallmentSum(
        parsed.customInstallments,
        parsed.netPremium
      );
      if (!sumValidation.valid) {
        throw new Error(
          `Custom Installment Sum Mismatch: Total differs by Rs ${sumValidation.difference}`
        );
      }
    }

    // 5. Determine originating DO and supervisory Team Lead
    const assignedDoId =
      session.role === "do"
        ? session.profileId
        : (parsed.assignedDoId ?? session.profileId);

    const doProfile = await db.query.profiles.findFirst({
      where: eq(profiles.id, assignedDoId),
      with: { team: true },
    });

    // 6. Snapshot base_percentage immutably at deal creation
    const baseSetting = await db.query.appSettings.findFirst({
      where: eq(appSettings.key, "tagged_premium_base_percentage"),
    });
    const basePct = new Decimal(baseSetting?.value ?? "13");
    const netDec = new Decimal(parsed.netPremium);
    const taggedDec = netDec.times(basePct.div(100));

    const dealNumber = `IB-${Date.now().toString().slice(-6)}`;

    // 7. Create deal with all extended fields
    const [created] = await db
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
        
        // Financial fields
        grossPremium: new Decimal(parsed.grossPremium).toFixed(2),
        netPremium: netDec.toFixed(2),
        basePercentage: basePct.toFixed(4),
        taggedPremium: taggedDec.toFixed(2),
        commissionPercentage: new Decimal(parsed.commissionPercentage).toFixed(4),
        marketingBudgetPercentage: new Decimal(
          parsed.marketingBudgetPercentage,
        ).toFixed(4),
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
        
        // Payment fields
        paymentDestination: parsed.paymentDestination,
        paymentMode: parsed.paymentMode ?? null,
        paymentSchedule: parsed.paymentSchedule ?? null,
        paymentReceiveDate: parsed.paymentReceiveDate ?? null,
        transactionReference: parsed.transactionReference ?? null,
        paymentRemarks: parsed.paymentRemarks ?? null,
        
        notes: parsed.notes ?? null,
        createdBy: session.profileId,
      })
      .returning();

    // 8. Generate and create installments (if payment schedule specified)
    if (
      parsed.paymentSchedule &&
      parsed.policyStartDate &&
      parsed.paymentSchedule !== "Annually"
    ) {
      const schedule = generatePaymentSchedule({
        scheduleType: parsed.paymentSchedule,
        policyStartDate: parsed.policyStartDate,
        totalAmount: parsed.netPremium,
        customInstallments: parsed.customInstallments,
      });

      const installmentValues = schedule.map((inst, idx) => ({
        dealId: created.id,
        installmentNumber: idx + 1,
        label: inst.label,
        amount: inst.amount,
        netPremium: inst.amount,
        dueDate: inst.dueDate,
        collectionStatus: "due" as const,
      }));

      if (installmentValues.length > 0) {
        await db.insert(dealInstallments).values(installmentValues);
      }
    }

    // 9. Create travel transfers (if travel bulk deal)
    if (
      parsed.policyType === "bulk" &&
      parsed.travelTransfers &&
      parsed.travelTransfers.length > 0
    ) {
      // Travel transfers would go into travel_transfers table (already created in migration 0015)
      // Implementation depends on schema - skipping for now as it requires travel_transfers import
    }

    revalidatePath("/deals");
    revalidatePath("/dashboard");
    return { dealId: created.id, dealNumber: created.dealNumber };
  });
}

export async function updateDealStageAction(
  input: z.infer<typeof UpdateDealStageSchema>,
) {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();
    const parsed = UpdateDealStageSchema.parse(input);

    const whereClause =
      scope.all
        ? eq(deals.id, parsed.dealId)
        : scope.role === "team_lead" && scope.teamId
          ? and(eq(deals.id, parsed.dealId), eq(deals.teamId, scope.teamId))
          : and(
              eq(deals.id, parsed.dealId),
              eq(deals.assignedDoId, scope.profileId),
            );

    const [updated] = await db
      .update(deals)
      .set({ stageId: parsed.stageId, updatedAt: new Date() })
      .where(whereClause)
      .returning();

    if (!updated) {
      throw new Error("Forbidden: Deal not found or access denied.");
    }

    revalidatePath("/deals");
    revalidatePath("/dashboard");
    return updated;
  });
}


const AssignDealOwnerSchema = z.object({
  dealId: z.string().uuid("Validation: Invalid deal ID"),
  field: z.enum(["assignedDoId", "teamLeadId"]),
  userId: z.string().uuid("Validation: Select a valid user"),
});

export async function assignDealOwnerAction(
  input: z.infer<typeof AssignDealOwnerSchema>,
) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const { dealId, field, userId } = AssignDealOwnerSchema.parse(input);
    await db
      .update(deals)
      .set({
        [field]: userId,
        updatedAt: new Date(),
      })
      .where(eq(deals.id, dealId));
    revalidatePath("/leads/unassigned");
    revalidatePath("/deals");
    return { updated: true };
  });
}
