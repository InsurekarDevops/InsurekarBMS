"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Decimal from "decimal.js";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import {
  attachInstallmentReceiptAction,
  checkPolicyNumberAction,
  createDealAction,
  saveDealInstallmentsAction,
  updateDealDetailsAction,
  updateDealPaymentProofAction,
} from "@/actions/deals.actions";
import {
  consumeTravelExcessCreditAction,
  recordTravelExcessAction,
} from "@/actions/travel-excess.actions";
import {
  PaymentScheduleBuilder,
  type CustomInstallment,
} from "@/components/deals/PaymentScheduleBuilder";
import {
  TravelBulkPolicies,
  emptyTravelRow,
  emptyTransferRow,
  type TravelPolicyRow,
  type TravelTransferMode,
  type TravelTransferRow,
} from "@/components/deals/TravelBulkPolicies";
import { uploadDocumentToR2 } from "@/lib/r2-client";
import { calculateDealFinancials } from "@/lib/calc";
import { collectPaymentReceiptUploads, hasPaymentReceiptUpload } from "@/lib/deal-receipts";
import { fmtPKR, sanitizeMoneyInput } from "@/lib/format";
import { normalizeMoneyForSubmit, sumMoneyStrings } from "@/lib/money";
import { formatTaggedPeriod } from "@/lib/tagged-period";
import { toast } from "sonner";
import { ArrowLeft, Save } from "lucide-react";

import { todayInKarachi } from "@/lib/notifications";
export interface EditDealInitialData {
  id: string;
  dealNumber: string;
  dealType: "fresh" | "renewal";
  clientId: string;
  stageId: string;
  companyId: string;
  typeId: string;
  sourceId: string;
  assignedDoId: string;
  teamId?: string;
  teamLeadId?: string;
  policyMode: "conventional" | "takaful";
  policyType: "single" | "bulk";
  policyNumber: string;
  coverNoteNumber: string;
  dealDate: string;
  policyStartDate: string;
  policyEndDate: string;
  renewalDate: string;
  paymentSchedule: string;
  grossPremium: string;
  netPremium: string;
  underwrittenPremium?: string;
  commissionPercentage: string;
  marketingBudgetPercentage: string;
  loading: string;
  b2bCommissionType?: "fixed" | "percentage";
  b2bCommission: string;
  b2bCommissionPercentage?: string;
  b2bTakerName: string;
  paymentDestination?: "company" | "insurance_company";
  paymentMode?: string;
  paymentReceiveDate?: string;
  transactionReference?: string;
  paymentRemarks?: string;
  taggedMonth?: number | null;
  taggedYear?: number | null;
  taggedManually?: boolean;
  lostReason?: string;
  city: string;
  notes: string;
  installments?: Array<{
    id?: string;
    label?: string;
    dueDate: string;
    amount: string;
    grossPremium?: string;
    netPremium?: string;
    underwrittenAmount?: string;
    commissionPercentage?: string;
    marketingBudgetPercentage?: string;
    loading?: string;
    b2bCommission?: string;
    b2bCommissionType?: "fixed" | "percentage";
    b2bCommissionPercentage?: string;
    b2bTakerName?: string;
    paidDate?: string;
    paidAmount?: string;
    paymentStatus?: "due" | "paid" | "partial" | "overdue";
    paymentDestination?: "company" | "insurance_company";
    paymentMode?: string;
    transactionReference?: string;
    paymentRemarks?: string;
    taggedMonth?: number | null;
    taggedYear?: number | null;
    taggedManually?: boolean;
    receiptUrl?: string;
  }>;
}

interface NewDealClientProps {
  role: "admin" | "management" | "team_lead" | "do" | "operation" | "accounts";
  currentUserId: string;
  defaultBasePercentage: string;
  editDeal?: EditDealInitialData;
  commissionMatrix?: Record<string, Record<string, string>>;
  openExcessCredits?: Array<{
    id: string;
    clientId: string;
    dealNumber: string;
    excessAmount: string;
    notes: string | null;
  }>;
  clientOptions: SearchableOption[];
  companyOptions: SearchableOption[];
  typeOptions: SearchableOption[];
  stageOptions: SearchableOption[];
  lostStageIds?: string[];
  wonStageIds?: string[];
  sourceOptions: SearchableOption[];
  doOptions: SearchableOption[];
  teamOptions?: SearchableOption[];
}

export function NewDealClient({
  role,
  currentUserId,
  defaultBasePercentage,
  editDeal,
  commissionMatrix = {},
  openExcessCredits = [],
  clientOptions,
  companyOptions,
  typeOptions,
  stageOptions,
  lostStageIds = [],
  wonStageIds = [],
  sourceOptions,
  doOptions,
  teamOptions = [],
}: NewDealClientProps) {
  const router = useRouter();
  const submittingRef = useRef(false);
  const [submissionKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [createdDeal, setCreatedDeal] = useState<{
    id: string;
    dealNumber: string;
    clientName: string;
    companyName: string;
    typeName: string;
    stageName: string;
    grossPremium: string;
    netPremium: string;
  } | null>(null);

  const [dealType, setDealType] = useState<"fresh" | "renewal">(editDeal?.dealType ?? "fresh");
  const [clientId, setClientId] = useState(editDeal?.clientId ?? "");
  const [stageId, setStageId] = useState(editDeal?.stageId ?? stageOptions[0]?.value ?? "");
  const [companyId, setCompanyId] = useState(editDeal?.companyId ?? "");
  const [typeId, setTypeId] = useState(editDeal?.typeId ?? "");
  const [sourceId, setSourceId] = useState(editDeal?.sourceId ?? "");
  const [assignedDoId, setAssignedDoId] = useState(editDeal?.assignedDoId || currentUserId);
  const [teamId, setTeamId] = useState(editDeal?.teamId ?? "");
  const [teamLeadId, setTeamLeadId] = useState(editDeal?.teamLeadId ?? "");
  const [grossPremium, setGrossPremium] = useState(editDeal?.grossPremium ?? "0");
  const [netPremium, setNetPremium] = useState(editDeal?.netPremium ?? "0");
  const [underwrittenPremium, setUnderwrittenPremium] = useState(
    editDeal?.underwrittenPremium ?? "",
  );
  const [commissionPct, setCommissionPct] = useState(editDeal?.commissionPercentage ?? "0");
  const [marketingPct, setMarketingPct] = useState(editDeal?.marketingBudgetPercentage ?? "0");
  const [policyNumber, setPolicyNumber] = useState(editDeal?.policyNumber ?? "");
  const [coverNoteNumber, setCoverNoteNumber] = useState(editDeal?.coverNoteNumber ?? "");
  const [policyMode, setPolicyMode] = useState<"conventional" | "takaful">(
    editDeal?.policyMode ?? "conventional",
  );
  const [policyType, setPolicyType] = useState<"single" | "bulk">(
    editDeal?.policyType ?? "single",
  );
  const [travelPolicies, setTravelPolicies] = useState<TravelPolicyRow[]>([emptyTravelRow()]);
  const [travelTransfers, setTravelTransfers] = useState<TravelTransferRow[]>([emptyTransferRow()]);
  const [pendingTravelExcess, setPendingTravelExcess] = useState<{
    excessAmount: string;
    disposition: "carry_forward" | "add_to_loading";
    notes: string;
  } | null>(null);
  const [appliedCreditIds, setAppliedCreditIds] = useState<string[]>([]);
  const [bulkRows, setBulkRows] = useState<
    Array<{
      coverNote: string;
      policyNumber: string;
      grossPremium: string;
      netPremium: string;
      remarks: string;
    }>
  >([{ coverNote: "", policyNumber: "", grossPremium: "", netPremium: "", remarks: "" }]);
  const [dealDate, setDealDate] = useState(() => editDeal?.dealDate || todayInKarachi());
  const [policyStartDate, setPolicyStartDate] = useState(editDeal?.policyStartDate ?? "");
  const [policyEndDate, setPolicyEndDate] = useState(editDeal?.policyEndDate ?? "");
  const [renewalDate, setRenewalDate] = useState(editDeal?.renewalDate ?? "");
  const [paymentSchedule, setPaymentSchedule] = useState(editDeal?.paymentSchedule || "Annually");
  const [loadingAmount, setLoadingAmount] = useState(editDeal?.loading ?? "0");
  const [paymentDestination, setPaymentDestination] = useState<"company" | "insurance_company">(
    editDeal?.paymentDestination ?? "company",
  );
  const [paymentMethod, setPaymentMethod] = useState(editDeal?.paymentMode ?? "");
  const [paymentReceiveDate, setPaymentReceiveDate] = useState(
    editDeal?.paymentReceiveDate ?? "",
  );
  const [taggedMonthInput, setTaggedMonthInput] = useState(
    editDeal?.taggedYear && editDeal?.taggedMonth
      ? `${editDeal.taggedYear}-${String(editDeal.taggedMonth).padStart(2, "0")}`
      : "",
  );
  const [taggedMonthManual, setTaggedMonthManual] = useState(
    Boolean(editDeal?.taggedManually),
  );
  const [transactionRef, setTransactionRef] = useState(editDeal?.transactionReference ?? "");
  const [paymentRemarks, setPaymentRemarks] = useState(editDeal?.paymentRemarks ?? "");
  const [b2bTakerName, setB2bTakerName] = useState(editDeal?.b2bTakerName ?? "");
  const [b2bCommissionType, setB2bCommissionType] = useState<"fixed" | "percentage">(
    editDeal?.b2bCommissionType ?? "fixed",
  );
  const [b2bCommission, setB2bCommission] = useState(editDeal?.b2bCommission ?? "0");
  const [b2bCommissionPct, setB2bCommissionPct] = useState(
    editDeal?.b2bCommissionPercentage ?? "0",
  );
  const [notes, setNotes] = useState(editDeal?.notes ?? "");
  const [lostReason, setLostReason] = useState(editDeal?.lostReason ?? "");
  const isLostStage = useMemo(() => lostStageIds.includes(stageId), [lostStageIds, stageId]);
  const [city, setCity] = useState(editDeal?.city ?? "");
  const [customInstallments, setCustomInstallments] = useState<CustomInstallment[]>(() =>
    (editDeal?.installments ?? []).map((i) => ({
      id: i.id,
      label: i.label,
      dueDate: i.dueDate,
      amount: i.amount,
      grossPremium: i.grossPremium,
      netPremium: i.netPremium,
      underwrittenAmount: i.underwrittenAmount,
      commissionPercentage: i.commissionPercentage,
      marketingBudgetPercentage: i.marketingBudgetPercentage,
      loading: i.loading,
      b2bCommission: i.b2bCommission,
      b2bCommissionType: i.b2bCommissionType,
      b2bCommissionPercentage: i.b2bCommissionPercentage,
      b2bTakerName: i.b2bTakerName,
      paidDate: i.paidDate ?? "",
      paidAmount: i.paidAmount ?? "0",
      paymentStatus: i.paymentStatus ?? "due",
      paymentDestination: i.paymentDestination ?? "company",
      paymentMode: i.paymentMode ?? "",
      transactionReference: i.transactionReference ?? "",
      paymentRemarks: i.paymentRemarks ?? "",
      taggedMonth: i.taggedMonth ?? null,
      taggedYear: i.taggedYear ?? null,
      taggedManually: i.taggedManually ?? false,
      receiptUrl: i.receiptUrl ?? "",
    })),
  );
  const [receiptFiles, setReceiptFiles] = useState<File[]>([]);

  const canSeeFullCalculations = role === "admin" || role === "management";
  const selectedTypeLabel = typeOptions.find((t) => t.value === typeId)?.label ?? "";

  const isTravelProduct = useMemo(
    () => selectedTypeLabel.toLowerCase().includes("travel"),
    [selectedTypeLabel],
  );

  const isWonStage = useMemo(() => wonStageIds.includes(stageId), [wonStageIds, stageId]);
  const isStandardBulk = policyType === "bulk" && !isTravelProduct;
  const isTravelBulk = policyType === "bulk" && isTravelProduct;
  const isAnnualPaymentSchedule = paymentSchedule === "Annually";
  const isInstallmentPlan = !isTravelProduct && !isAnnualPaymentSchedule;

  // Travel deals are always entered as a bulk policy sheet.
  useEffect(() => {
    if (isTravelProduct && policyType !== "bulk") setPolicyType("bulk");
  }, [isTravelProduct, policyType]);

  const lockedCommissionRate = useMemo(() => {
    if (!companyId || !typeId) return null;
    const rate = commissionMatrix[companyId]?.[typeId];
    return rate && rate.trim() !== "" ? rate : null;
  }, [companyId, typeId, commissionMatrix]);

  const effectiveCommissionPct = lockedCommissionRate ?? commissionPct;

  // Percentage B2B is always derived from gross premium (DB trigger parity).
  const b2bAmount = useMemo(() => {
    try {
      const gross = new Decimal(grossPremium || 0);
      return b2bCommissionType === "percentage"
        ? gross.times(new Decimal(b2bCommission || 0).div(100))
        : new Decimal(b2bCommission || 0);
    } catch {
      return new Decimal(0);
    }
  }, [grossPremium, b2bCommission, b2bCommissionType]);

  // Single source of truth — mirrors the DB generated columns (gross-based).
  const liveCalc = useMemo(
    () =>
      calculateDealFinancials({
        gross_premium: grossPremium,
        net_premium: netPremium,
        commission_percentage: effectiveCommissionPct,
        marketing_budget_percentage: marketingPct,
        loading: loadingAmount,
        b2b_commission: b2bAmount.toFixed(2),
        base_percentage: defaultBasePercentage,
      }),
    [
      grossPremium,
      netPremium,
      effectiveCommissionPct,
      marketingPct,
      loadingAmount,
      b2bAmount,
      defaultBasePercentage,
    ],
  );

  const [duplicateErrors, setDuplicateErrors] = useState<Record<number, string>>({});

  const handleCheckDuplicate = async (index: number, policyNumber: string) => {
    const trimmed = policyNumber.trim();
    if (!trimmed) return;

    const localDup = travelPolicies.findIndex(
      (p, i) =>
        i !== index &&
        p.policyNumber.replace(/[^A-Za-z0-9]/g, "").toUpperCase() ===
          trimmed.replace(/[^A-Za-z0-9]/g, "").toUpperCase(),
    );
    if (localDup >= 0) {
      setDuplicateErrors((prev) => ({
        ...prev,
        [index]: `Duplicate of row ${localDup + 1} in this deal`,
      }));
      return;
    }

    const res = await checkPolicyNumberAction({ policyNumber: trimmed, kind: "travel" });
    const conflict = res.data?.conflict as { reference?: string } | null | undefined;
    setDuplicateErrors((prev) => {
      const next = { ...prev };
      if (conflict) {
        next[index] = `Already used (${conflict.reference ?? "another deal"})`;
      } else {
        delete next[index];
      }
      return next;
    });
  };

  const fail = (msg: string) => {
    setSubmitError(msg);
    toast.error(msg, { duration: Infinity });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || submittingRef.current) return;
    setSubmitError(null);
    setValidationErrors([]);

    const stepErrors: string[] = [];
    if (!dealType) stepErrors.push("Deal Type is missing.");
    if (!clientId) stepErrors.push("Client is missing.");
    if (!companyId) stepErrors.push("Insurance Company is missing.");
    if (!typeId) stepErrors.push("Insurance Type / Product is missing.");
    if (!stageId) stepErrors.push("Deal Stage is missing.");
    if (!sourceId) stepErrors.push("Lead Source is missing.");
    if (!assignedDoId) stepErrors.push("Assigned DO (Producer) is missing.");

    if (role === "do" && assignedDoId && assignedDoId !== currentUserId) {
      setAssignedDoId(currentUserId);
      stepErrors.push("Development Officers can only assign a deal to themselves.");
    }

    if (
      role === "team_lead" &&
      assignedDoId &&
      assignedDoId !== currentUserId &&
      !doOptions.some((option) => option.value === assignedDoId)
    ) {
      stepErrors.push("Team Leads can only assign a deal to themselves or a member of their team.");
    }

    if (editDeal) {
      if (stepErrors.length > 0) {
        setValidationErrors(stepErrors);
        toast.error(`${stepErrors.length} issue(s) found — check the highlighted list.`);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      submittingRef.current = true;
      setBusy(true);
      try {
        const submittedEditInstallments =
          paymentSchedule !== "Annually" &&
          customInstallments.length > 0
            ? customInstallments.filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.dueDate))
            : [];
        const res = await updateDealDetailsAction({
          dealId: editDeal.id,
          clientId: clientId || null,
          dealType,
          policyNumber: policyNumber.trim() || null,
          coverNoteNumber: coverNoteNumber.trim() || null,
          insuranceCompanyId: companyId || null,
          insuranceTypeId: typeId || null,
          sourceId: sourceId || null,
          assignedDoId: assignedDoId || null,
          teamId: teamId || null,
          teamLeadId: teamLeadId || null,
          city: city.trim() || null,
          policyStartDate: policyStartDate || null,
          policyEndDate: policyEndDate || null,
          renewalDate: renewalDate || null,
          dealDate: dealDate || null,
          grossPremium: normalizeMoneyForSubmit(grossPremium),
          netPremium: normalizeMoneyForSubmit(netPremium),
          commissionPercentage: normalizeMoneyForSubmit(effectiveCommissionPct),
          marketingBudgetPercentage: normalizeMoneyForSubmit(marketingPct),
          loading: normalizeMoneyForSubmit(loadingAmount),
          b2bCommission: b2bAmount.toFixed(2),
          b2bCommissionType,
          b2bCommissionPercentage:
            b2bCommissionType === "percentage" ? normalizeMoneyForSubmit(b2bCommission) : "0",
          b2bTakerName: b2bTakerName.trim() || null,
          underwrittenPremium: underwrittenPremium
            ? normalizeMoneyForSubmit(underwrittenPremium)
            : undefined,
          paymentSchedule: paymentSchedule as
            | "Monthly"
            | "Quarterly"
            | "Bi-Annually"
            | "Annually"
            | "Custom",
          paymentMode: paymentMethod || null,
          paymentReceiveDate: paymentReceiveDate || null,
          taggedMonth: taggedMonthInput ? Number(taggedMonthInput.slice(5, 7)) : null,
          taggedYear: taggedMonthInput ? Number(taggedMonthInput.slice(0, 4)) : null,
          taggedManually: Boolean(taggedMonthInput) && taggedMonthManual,
          transactionReference: transactionRef.trim() || null,
          paymentRemarks: paymentRemarks.trim() || null,
          paymentDestination,
          lostReason: isLostStage ? lostReason.trim() || null : lostReason.trim() || null,
          notes: notes.trim() || null,
          replaceInstallments: submittedEditInstallments.length > 0,
        });
        if (res.error) {
          fail(res.error);
          return;
        }
        if (submittedEditInstallments.length > 0) {
          // Upload any newly attached receipts before persisting the plan.
          const rowsForSave: Parameters<typeof saveDealInstallmentsAction>[0]["installments"] =
            [];
          for (let idx = 0; idx < submittedEditInstallments.length; idx++) {
            const row = submittedEditInstallments[idx];
            let receiptUrl = row.receiptUrl || null;
            if (row.receiptFile) {
              const up = await uploadDocumentToR2({
                file: row.receiptFile,
                folder: "deals",
                entityId: editDeal.id,
                docType: "Instalment Receipt",
              });
              if (!up.error && up.key) receiptUrl = up.key;
            }
            rowsForSave.push({
              id: row.id,
              label: row.label || `Instalment ${idx + 1}`,
              dueDate: row.dueDate || null,
              amount: normalizeMoneyForSubmit(row.amount),
              grossPremium: row.grossPremium ? normalizeMoneyForSubmit(row.grossPremium) : undefined,
              netPremium: row.netPremium ? normalizeMoneyForSubmit(row.netPremium) : undefined,
              underwrittenAmount: row.underwrittenAmount
                ? normalizeMoneyForSubmit(row.underwrittenAmount)
                : undefined,
              commissionPercentage: row.commissionPercentage
                ? normalizeMoneyForSubmit(row.commissionPercentage)
                : undefined,
              marketingBudgetPercentage: row.marketingBudgetPercentage
                ? normalizeMoneyForSubmit(row.marketingBudgetPercentage)
                : undefined,
              loading: row.loading ? normalizeMoneyForSubmit(row.loading) : undefined,
              b2bCommission: row.b2bCommission
                ? normalizeMoneyForSubmit(row.b2bCommission)
                : undefined,
              b2bCommissionType: row.b2bCommissionType,
              b2bCommissionPercentage: row.b2bCommissionPercentage
                ? normalizeMoneyForSubmit(row.b2bCommissionPercentage)
                : undefined,
              b2bTakerName: row.b2bTakerName || null,
              paidDate: row.paidDate || null,
              paidAmount: normalizeMoneyForSubmit(row.paidAmount, "0"),
              paymentStatus: row.paymentStatus ?? "due",
              paymentMode: row.paymentMode || null,
              transactionReference: row.transactionReference || null,
              paymentRemarks: row.paymentRemarks || null,
              receiptUrl,
              taggedMonth: row.taggedMonth ?? null,
              taggedYear: row.taggedYear ?? null,
              taggedManually: row.taggedManually ?? false,
            });
          }
          const saveRes = await saveDealInstallmentsAction({
            dealId: editDeal.id,
            installments: rowsForSave,
            underwrittenPremium: underwrittenPremium
              ? normalizeMoneyForSubmit(underwrittenPremium)
              : undefined,
          });
          if (saveRes.error) {
            fail(saveRes.error);
            return;
          }
        }
        toast.success(`Deal ${editDeal.dealNumber} updated.`);
        router.push(`/deals/${editDeal.id}`);
        router.refresh();
      } finally {
        submittingRef.current = false;
        setBusy(false);
      }
      return;
    }

    // Only rows with a usable due date are persisted by the server, so their
    // receipt uploads must be matched against this same filtered list.
    const submittedInstallments =
      paymentSchedule !== "Annually" && customInstallments.length > 0
        ? customInstallments.filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.dueDate))
        : [];

    if (isLostStage && !lostReason.trim()) {
      stepErrors.push("Lost Reason is missing (required for Lost stage).");
    }

    if (isWonStage) {
      if (!(Number(grossPremium) > 0)) {
        stepErrors.push("Gross Premium must be greater than 0 for a Won deal.");
      }
      if (
        isAnnualPaymentSchedule &&
        !isTravelProduct &&
        !/^\d{4}-\d{2}-\d{2}$/.test(paymentReceiveDate)
      ) {
        stepErrors.push("Payment Receive Date is missing (required for Won deal).");
      }
      const hasTravelTransferProof =
        isTravelProduct && travelTransfers.some((t) => Boolean(t.proofFile));
      if (
        !hasTravelTransferProof &&
        !hasPaymentReceiptUpload({
          receiptFiles,
          installments: isInstallmentPlan ? submittedInstallments : [],
        })
      ) {
        stepErrors.push("Payment Receipt / Proof upload is missing (required for Won deal).");
      }
    }

    if (isWonStage && isTravelProduct && !isTravelBulk) {
      stepErrors.push(
        "Travel deals can only be created in a Won stage as a Bulk Policy with a Balanced posting.",
      );
    }

    if (paymentSchedule === "Custom" && customInstallments.length === 0) {
      stepErrors.push("Custom payment schedule requires at least one instalment row.");
    }

    const travelRows = travelPolicies.filter((p) => p.policyNumber.trim() !== "");
    const transferRows = travelTransfers.filter((t) => Number(t.amount) > 0);

    if (isTravelBulk) {
      if (travelRows.length === 0) {
        if (isWonStage) {
          stepErrors.push("Travel Bulk Policy requires at least one policy row for a Won deal.");
        } else if (!(Number(grossPremium) > 0)) {
          stepErrors.push(
            "Enter Gross Premium (or add at least one travel policy row) to save a pending travel posting.",
          );
        }
      }
      travelRows.forEach((p, idx) => {
        if (!p.travelAgentName.trim() || !p.policyIssueDate) {
          stepErrors.push(
            `Travel row ${idx + 1}: travel agent name and date of issue are required.`,
          );
        }
      });
      transferRows.forEach((t, idx) => {
        if (!t.transferDate || !t.transferMode.trim()) {
          stepErrors.push(`Transfer ${idx + 1}: transfer date and mode are required.`);
        }
      });
    }

    if (stepErrors.length > 0) {
      setValidationErrors(stepErrors);
      toast.error(`${stepErrors.length} missing/invalid item(s) — see details at top of form.`);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    const standardBulkRows = bulkRows
      .filter(
        (r) =>
          r.policyNumber.trim() !== "" || Number(r.grossPremium) > 0 || Number(r.netPremium) > 0,
      )
      .map((r) => ({
        coverNoteNumber: r.coverNote.trim() || null,
        policyNumber: r.policyNumber.trim() || null,
        grossPremium: normalizeMoneyForSubmit(r.grossPremium),
        netPremium: normalizeMoneyForSubmit(r.netPremium),
        remarks: r.remarks.trim() || null,
      }));

    if (isStandardBulk && standardBulkRows.length === 0) {
      fail("Add at least one bulk policy row.");
      return;
    }

    // Bulk totals come from the rows, never from a stale header value.
    const submittedGross = normalizeMoneyForSubmit(
      isStandardBulk
        ? sumMoneyStrings(standardBulkRows.map((r) => r.grossPremium))
        : grossPremium,
    );
    const submittedNet = normalizeMoneyForSubmit(
      isStandardBulk
        ? sumMoneyStrings(standardBulkRows.map((r) => r.netPremium))
        : netPremium,
    );

    submittingRef.current = true;
    setBusy(true);
    const res = await createDealAction({
      submissionKey,
      dealType,
      clientId,
      stageId,
      insuranceCompanyId: companyId,
      insuranceTypeId: typeId,
      sourceId,
      assignedDoId,
      city: city.trim() || null,
      grossPremium: submittedGross,
      netPremium: submittedNet,
      commissionPercentage: normalizeMoneyForSubmit(effectiveCommissionPct),
      marketingBudgetPercentage: normalizeMoneyForSubmit(marketingPct),
      policyNumber: policyNumber || null,
      coverNoteNumber: coverNoteNumber || null,
      dealDate: dealDate || null,
      policyMode,
      policyType,
      policyStartDate: policyStartDate || null,
      policyEndDate: policyEndDate || null,
      renewalDate: renewalDate || null,
      paymentSchedule: paymentSchedule as
        "Monthly" | "Quarterly" | "Bi-Annually" | "Annually" | "Custom",
      customInstallments:
        submittedInstallments.length > 0
          ? submittedInstallments.map(
              ({ receiptFile: _file, paymentStatus, ...rest }) => ({
                ...rest,
                amount: normalizeMoneyForSubmit(rest.amount),
                paidAmount: normalizeMoneyForSubmit(rest.paidAmount),
                grossPremium: normalizeMoneyForSubmit(rest.grossPremium),
                netPremium: normalizeMoneyForSubmit(rest.netPremium),
                commissionPercentage: normalizeMoneyForSubmit(rest.commissionPercentage),
                marketingBudgetPercentage: normalizeMoneyForSubmit(rest.marketingBudgetPercentage),
                loading: normalizeMoneyForSubmit(rest.loading),
                b2bCommission: normalizeMoneyForSubmit(rest.b2bCommission),
                b2bCommissionPercentage: rest.b2bCommissionPercentage
                  ? normalizeMoneyForSubmit(rest.b2bCommissionPercentage)
                  : undefined,
                underwrittenAmount: rest.underwrittenAmount
                  ? normalizeMoneyForSubmit(rest.underwrittenAmount)
                  : undefined,
                taggedMonth: rest.taggedMonth ?? null,
                taggedYear: rest.taggedYear ?? null,
                taggedManually: rest.taggedManually ?? false,
                paymentStatus: paymentStatus === "paid" ? ("paid" as const) : ("due" as const),
              }),
            )
          : undefined,
      travelPolicies: isTravelBulk
        ? travelRows.map((p, idx) => ({
            serialNumber: p.serialNumber || String(idx + 1),
            travelAgentName: p.travelAgentName.trim(),
            policyIssueDate: p.policyIssueDate,
            policyNumber: p.policyNumber.trim(),
            premium: normalizeMoneyForSubmit(p.premium),
            commissionPercentage: normalizeMoneyForSubmit(p.commissionPercentage),
            agentName: p.agentName?.trim() || undefined,
            remarks: p.remarks?.trim() || undefined,
          }))
        : undefined,
      travelTransfers: isTravelBulk
        ? transferRows.map((t) => ({
            transferDate: t.transferDate,
            transferMode: t.transferMode as TravelTransferMode,
            transferRef: t.transferRef.trim(),
            amount: normalizeMoneyForSubmit(t.amount),
            remarks: t.remarks.trim() || undefined,
            paymentDestination: t.paymentDestination,
          }))
        : undefined,
      bulkPolicies: isStandardBulk ? standardBulkRows : undefined,
      loading: normalizeMoneyForSubmit(loadingAmount),
      paymentDestination,
      paymentMode: paymentMethod || null,
      paymentReceiveDate: paymentReceiveDate || null,
      taggedMonth: taggedMonthInput ? Number(taggedMonthInput.slice(5, 7)) : null,
      taggedYear: taggedMonthInput ? Number(taggedMonthInput.slice(0, 4)) : null,
      taggedManually: Boolean(taggedMonthInput) && taggedMonthManual,
      transactionReference: transactionRef || null,
      paymentRemarks: paymentRemarks || null,
      b2bTakerName: b2bTakerName.trim() || null,
      b2bCommissionType,
      b2bCommission: b2bAmount.toFixed(2),
      b2bCommissionPercentage: normalizeMoneyForSubmit(
        b2bCommissionType === "percentage" ? b2bCommission : "0",
      ),
      lostReason: isLostStage ? lostReason.trim() : null,
      notes: notes || null,
    });
    if (res.error) {
      submittingRef.current = false;
      setBusy(false);
      setSubmitError(res.error);
      toast.error(res.error, { duration: 8000 });
      return;
    }

    const createdDealId = res.data?.dealId;
    const travelProofUploads = isTravelBulk
      ? travelTransfers
          .map((t, idx) =>
            t.proofFile
              ? {
                  file: t.proofFile,
                  docType: `Travel Transfer ${idx + 1} Proof`,
                }
              : null,
          )
          .filter(
            (item): item is { file: File; docType: string; installmentNumber?: number } =>
              Boolean(item),
          )
      : [];
    const uploadQueue = [
      ...collectPaymentReceiptUploads({
        receiptFiles,
        installments: isInstallmentPlan ? submittedInstallments : [],
      }),
      ...travelProofUploads,
    ];
    if (createdDealId && uploadQueue.length > 0) {
      let failed = 0;
      let firstKey: string | undefined;
      for (const item of uploadQueue) {
        const up = await uploadDocumentToR2({
          file: item.file,
          folder: "deals",
          entityId: createdDealId,
          docType: item.docType,
        });
        if (up.error || !up.key) {
          failed++;
          continue;
        }
        if (!firstKey) firstKey = up.key;
        if (item.installmentNumber !== undefined) {
          const attached = await attachInstallmentReceiptAction({
            dealId: createdDealId,
            installmentNumber: item.installmentNumber,
            receiptUrl: up.key,
          });
          if (attached.error) failed++;
        }
      }
      if (firstKey) {
        // Persist proof on the deal so Won deals are auditable, not just filed.
        const proof = await updateDealPaymentProofAction({
          dealId: createdDealId,
          storagePath: firstKey,
        });
        if (proof.error) failed++;
      }
      if (failed > 0) {
        toast.warning(
          `Deal created, but ${failed} receipt upload(s) failed. You can retry on the deal page.`,
        );
      }
    }

    if (createdDealId && isTravelProduct) {
      if (pendingTravelExcess) {
        const exRes = await recordTravelExcessAction({
          dealId: createdDealId,
          excessAmount: pendingTravelExcess.excessAmount,
          disposition: pendingTravelExcess.disposition,
          notes: pendingTravelExcess.notes || null,
        });
        if (exRes.error) {
          toast.warning(`Deal created, but excess record failed: ${exRes.error}`);
        }
      }
      for (const creditId of appliedCreditIds) {
        const cRes = await consumeTravelExcessCreditAction({
          excessId: creditId,
          targetDealId: createdDealId,
        });
        if (cRes.error) {
          toast.warning(`Carry-forward credit update warning: ${cRes.error}`);
        }
      }
    }

    setBusy(false);
    toast.success(`Deal ${res.data?.dealNumber ?? ""} created successfully.`);
    if (createdDealId) {
      setCreatedDeal({
        id: createdDealId,
        dealNumber: res.data?.dealNumber ?? "",
        clientName: clientOptions.find((c) => c.value === clientId)?.label ?? "—",
        companyName: companyOptions.find((c) => c.value === companyId)?.label ?? "—",
        typeName: typeOptions.find((t) => t.value === typeId)?.label ?? "—",
        stageName: stageOptions.find((s) => s.value === stageId)?.label ?? "—",
        grossPremium: submittedGross,
        netPremium: submittedNet,
      });
    } else {
      router.push("/deals");
    }
  };

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-5">
      <div>
        <Link
          href={editDeal ? `/deals/${editDeal.id}` : "/deals"}
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground mb-2"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> {editDeal ? `Back to ${editDeal.dealNumber}` : "Back to Deals"}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">
          {editDeal ? `Edit Deal — ${editDeal.dealNumber}` : "New Deal"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {editDeal
            ? "Update policy details, attribution, and financial figures using the standard deal layout."
            : "Create a new policy deal with idempotent submission protection and immutable base percentage snapshotting."}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className={
            isTravelBulk || isInstallmentPlan
              ? "lg:col-span-12 space-y-6 min-w-0"
              : "lg:col-span-8 space-y-6 min-w-0"
          }
        >
          {(validationErrors.length > 0 || submitError) && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive space-y-1.5"
            >
              <p className="font-semibold">
                {validationErrors.length > 0
                  ? `Please fix the following ${validationErrors.length} item(s) before saving:`
                  : "Unable to save deal:"}
              </p>
              {validationErrors.length > 0 ? (
                <ol className="list-decimal list-inside space-y-1 text-xs">
                  {validationErrors.map((err, idx) => (
                    <li key={idx}>{err}</li>
                  ))}
                </ol>
              ) : (
                <p className="text-xs">{submitError}</p>
              )}
            </div>
          )}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Policy &amp; Attribution Details</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Deal Type *</Label>
                <SearchableSelect
                  options={[
                    { value: "fresh", label: "Fresh Business" },
                    { value: "renewal", label: "Renewal Business" },
                  ]}
                  value={dealType}
                  onValueChange={(v) => setDealType(v as "fresh" | "renewal")}
                />
              </div>

              <div className="space-y-1.5">
                <Label>Client *</Label>
                <SearchableSelect
                  options={clientOptions}
                  value={clientId}
                  onValueChange={setClientId}
                  placeholder="Select client..."
                  searchPlaceholder="Search client by name or phone..."
                />
              </div>

              <div className="space-y-1.5">
                <Label>Insurance Company *</Label>
                <SearchableSelect
                  options={companyOptions}
                  value={companyId}
                  onValueChange={setCompanyId}
                  placeholder="Select insurer..."
                  searchPlaceholder="Search insurer..."
                />
              </div>

              <div className="space-y-1.5">
                <Label>Insurance Type *</Label>
                <SearchableSelect
                  options={typeOptions}
                  value={typeId}
                  onValueChange={(value) => {
                    setTypeId(value);
                    const label = typeOptions.find((t) => t.value === value)?.label ?? "";
                    if (label.toLowerCase().includes("travel")) {
                      setPolicyType("bulk");
                    }
                  }}
                  placeholder="Select product/type..."
                  searchPlaceholder="Search insurance type..."
                />
              </div>

              <div className="space-y-1.5">
                <Label>Deal Stage *</Label>
                <SearchableSelect
                  options={stageOptions}
                  value={stageId}
                  onValueChange={setStageId}
                  placeholder="Select stage..."
                  searchPlaceholder="Search stage..."
                />
              </div>
              {isLostStage && (
                <div className="space-y-1.5">
                  <Label htmlFor="lostReason">Lost Reason *</Label>
                  <Input
                    id="lostReason"
                    value={lostReason}
                    onChange={(e) => setLostReason(e.target.value)}
                    placeholder="Enter reason for marking deal as Lost..."
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label>Lead Source *</Label>
                <SearchableSelect
                  options={sourceOptions}
                  value={sourceId}
                  onValueChange={setSourceId}
                  placeholder="Select lead source..."
                  searchPlaceholder="Search source..."
                />
              </div>

              <div className="space-y-1.5">
                <Label>Assigned DO (Producer) *</Label>
                <SearchableSelect
                  options={doOptions}
                  value={assignedDoId}
                  onValueChange={setAssignedDoId}
                  placeholder="Select DO..."
                  searchPlaceholder="Search DO by name or email..."
                  disabled={role === "do"}
                />
                {role === "do" && (
                  <p className="text-xs text-muted-foreground">
                    DOs can only assign deals to themselves.
                  </p>
                )}
                {role === "team_lead" && doOptions.length <= 1 && (
                  <p className="text-xs text-muted-foreground">
                    You have no team members yet, so your own deals stay assigned to you.
                  </p>
                )}
              </div>

              {editDeal && (role === "admin" || role === "management" || role === "team_lead") && (
                <>
                  <div className="space-y-1.5">
                    <Label>Assign Team</Label>
                    <SearchableSelect
                      options={[{ value: "", label: "Unassigned" }, ...teamOptions]}
                      value={teamId}
                      onValueChange={setTeamId}
                      placeholder="Select team..."
                      searchPlaceholder="Search team..."
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Team Lead</Label>
                    <SearchableSelect
                      options={[{ value: "", label: "Unassigned" }, ...doOptions]}
                      value={teamLeadId}
                      onValueChange={setTeamLeadId}
                      placeholder="Select team lead..."
                      searchPlaceholder="Search team lead..."
                    />
                  </div>
                </>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="policyNumber">Policy Number</Label>
                <Input
                  id="policyNumber"
                  value={policyNumber}
                  onChange={(e) => setPolicyNumber(e.target.value)}
                  placeholder="Optional policy #..."
                />
              </div>

              <div className="space-y-1.5">
                <Label>Conventional / Takaful *</Label>
                <SearchableSelect
                  options={[
                    { value: "conventional", label: "Conventional" },
                    { value: "takaful", label: "Takaful" },
                  ]}
                  value={policyMode}
                  onValueChange={(v) => setPolicyMode(v as "conventional" | "takaful")}
                />
              </div>

              <div className="space-y-1.5">
                <Label>Policy Type *</Label>
                <SearchableSelect
                  options={[
                    { value: "single", label: "Single Policy" },
                    { value: "bulk", label: "Bulk Policy" },
                  ]}
                  value={isTravelProduct ? "bulk" : policyType}
                  onValueChange={(v) => setPolicyType(v as "single" | "bulk")}
                  disabled={isTravelProduct}
                />
                {isTravelProduct && (
                  <p className="text-xs text-muted-foreground">
                    Travel products are automatically entered as a Bulk Policy.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="coverNoteNumber">Cover Note Number</Label>
                <Input
                  id="coverNoteNumber"
                  value={coverNoteNumber}
                  onChange={(e) => setCoverNoteNumber(e.target.value)}
                  placeholder="Optional cover note #..."
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="dealCity">City</Label>
                <Input
                  id="dealCity"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g., Lahore, Karachi..."
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="policyStartDate">Policy Start</Label>
                <Input
                  id="policyStartDate"
                  type="date"
                  value={policyStartDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPolicyStartDate(val);
                    // Travel covers vary in length; never auto-fill its end date.
                    if (val && !isTravelProduct) {
                      const d = new Date(val);
                      d.setFullYear(d.getFullYear() + 1);
                      d.setDate(d.getDate() - 1);
                      setPolicyEndDate(todayInKarachi(d));
                    }
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="policyEndDate">
                  Policy End {isTravelProduct ? "" : "(auto +1 solar year)"}
                </Label>
                <Input
                  id="policyEndDate"
                  type="date"
                  value={policyEndDate}
                  onChange={(e) => setPolicyEndDate(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="renewalDate">Renewal Date (next year · 45-day reminder)</Label>
                <Input
                  id="renewalDate"
                  type="date"
                  value={renewalDate}
                  onChange={(e) => setRenewalDate(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label>Payment Mode / Schedule</Label>
                <SearchableSelect
                  options={[
                    { value: "Annually", label: "Annually (Full)" },
                    { value: "Monthly", label: "Monthly" },
                    { value: "Quarterly", label: "Quarterly" },
                    { value: "Bi-Annually", label: "Bi-Annually" },
                    { value: "Custom", label: "Custom" },
                  ]}
                  value={paymentSchedule}
                  onValueChange={setPaymentSchedule}
                />
              </div>
            </CardContent>
          </Card>

          {isTravelProduct && (
            <TravelBulkPolicies
              policies={travelPolicies}
              onPoliciesChange={(next) => {
                setTravelPolicies(next);
                const total = sumMoneyStrings(next.map((r) => r.premium));
                setGrossPremium(total);
                setNetPremium(total);
              }}
              transfers={travelTransfers}
              onTransfersChange={setTravelTransfers}
              duplicateErrors={duplicateErrors}
              onCheckDuplicate={handleCheckDuplicate}
              disabled={busy}
              openClientCredits={openExcessCredits.filter((c) => c.clientId === clientId)}
              appliedCreditIds={appliedCreditIds}
              onApplyCredit={(credit) =>
                setAppliedCreditIds((prev) =>
                  prev.includes(credit.id) ? prev : [...prev, credit.id],
                )
              }
              onExcessConfirmed={setPendingTravelExcess}
            />
          )}

          {!isTravelProduct && policyType === "bulk" && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-base">Bulk Policies</CardTitle>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setBulkRows((prev) => [
                      ...prev,
                      {
                        coverNote: "",
                        policyNumber: "",
                        grossPremium: "",
                        netPremium: "",
                        remarks: "",
                      },
                    ])
                  }
                >
                  + Add Policy Row
                </Button>
              </CardHeader>
              <CardContent className="space-y-3 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50 text-muted-foreground">
                    <tr>
                      <th className="text-left p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cover Note</th>
                      <th className="text-left p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Policy No.</th>
                      <th className="text-right p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Gross (PKR)</th>
                      <th className="text-right p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Net (PKR)</th>
                      <th className="text-left p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Remarks</th>
                      <th className="p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {bulkRows.map((row, idx) => (
                      <tr key={idx}>
                        <td className="p-1.5">
                          <Input
                            value={row.coverNote}
                            onChange={(e) => {
                              const next = [...bulkRows];
                              next[idx] = { ...row, coverNote: e.target.value };
                              setBulkRows(next);
                            }}
                            placeholder="CN-..."
                            className="h-8 text-xs"
                          />
                        </td>
                        <td className="p-1.5">
                          <Input
                            value={row.policyNumber}
                            onChange={(e) => {
                              const next = [...bulkRows];
                              next[idx] = { ...row, policyNumber: e.target.value };
                              setBulkRows(next);
                            }}
                            placeholder="POL-..."
                            className="h-8 text-xs"
                          />
                        </td>
                        <td className="p-1.5">
                          <Input
                            type="text"
                            inputMode="decimal"
                            value={row.grossPremium}
                            onChange={(e) => {
                              const val = sanitizeMoneyInput(e.target.value);
                              const next = [...bulkRows];
                              next[idx] = { ...row, grossPremium: val };
                              setBulkRows(next);
                              setGrossPremium(
                                sumMoneyStrings(next.map((r) => r.grossPremium)),
                              );
                            }}
                            placeholder="0"
                            className="h-8 text-xs text-right tabular-nums"
                          />
                        </td>
                        <td className="p-1.5">
                          <Input
                            type="text"
                            inputMode="decimal"
                            value={row.netPremium}
                            onChange={(e) => {
                              const val = sanitizeMoneyInput(e.target.value);
                              const next = [...bulkRows];
                              next[idx] = { ...row, netPremium: val };
                              setBulkRows(next);
                              setNetPremium(sumMoneyStrings(next.map((r) => r.netPremium)));
                            }}
                            placeholder="0"
                            className="h-8 text-xs text-right tabular-nums"
                          />
                        </td>
                        <td className="p-1.5">
                          <Input
                            value={row.remarks}
                            onChange={(e) => {
                              const next = [...bulkRows];
                              next[idx] = { ...row, remarks: e.target.value };
                              setBulkRows(next);
                            }}
                            placeholder="Optional..."
                            className="h-8 text-xs"
                          />
                        </td>
                        <td className="p-1.5 text-right">
                          {bulkRows.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                const next = bulkRows.filter((_, i) => i !== idx);
                                setBulkRows(next);
                                setGrossPremium(
                                  sumMoneyStrings(next.map((r) => r.grossPremium)),
                                );
                                setNetPremium(
                                  sumMoneyStrings(next.map((r) => r.netPremium)),
                                );
                              }}
                            >
                              Remove
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}

          {!isInstallmentPlan && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Premium &amp; Commission Figures</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="gross">Gross Premium (PKR) *</Label>
                  <Input
                    id="gross"
                    type="text"
                    inputMode="decimal"
                    required
                    value={grossPremium}
                    readOnly={isStandardBulk}
                    className={isStandardBulk ? "bg-muted text-muted-foreground" : undefined}
                    onChange={(e) => setGrossPremium(sanitizeMoneyInput(e.target.value))}
                  />
                  {isStandardBulk && (
                    <p className="text-xs text-muted-foreground">
                      Summed from the bulk policy rows above.
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="net">Net Premium (PKR) *</Label>
                  <Input
                    id="net"
                    type="text"
                    inputMode="decimal"
                    required
                    value={netPremium}
                    readOnly={isStandardBulk}
                    className={isStandardBulk ? "bg-muted text-muted-foreground" : undefined}
                    onChange={(e) => setNetPremium(sanitizeMoneyInput(e.target.value))}
                  />
                  {isStandardBulk && (
                    <p className="text-xs text-muted-foreground">
                      Summed from the bulk policy rows above.
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="commPct">
                    Commission %{" "}
                    {lockedCommissionRate !== null && (
                      <span className="text-xs font-normal text-blue-600 dark:text-blue-400">
                        (Locked from Master Data)
                      </span>
                    )}
                  </Label>
                  <Input
                    id="commPct"
                    type="text"
                    inputMode="decimal"
                    value={effectiveCommissionPct}
                    readOnly={lockedCommissionRate !== null}
                    className={
                      lockedCommissionRate !== null
                        ? "bg-muted text-muted-foreground cursor-not-allowed"
                        : undefined
                    }
                    onChange={(e) => {
                      if (lockedCommissionRate === null) {
                        setCommissionPct(sanitizeMoneyInput(e.target.value));
                      }
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="mktPct">Marketing Budget %</Label>
                  <Input
                    id="mktPct"
                    type="text"
                    inputMode="decimal"
                    value={marketingPct}
                    onChange={(e) => setMarketingPct(sanitizeMoneyInput(e.target.value))}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="loadingAmount">Loading (PKR)</Label>
                  <Input
                    id="loadingAmount"
                    type="text"
                    inputMode="decimal"
                    value={loadingAmount}
                    onChange={(e) => setLoadingAmount(sanitizeMoneyInput(e.target.value))}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>Payment Destination</Label>
                  <SearchableSelect
                    options={[
                      {
                        value: "company",
                        label: "Paid to Company (receivable)",
                      },
                      {
                        value: "insurance_company",
                        label: "Paid directly to Insurance Company",
                      },
                    ]}
                    value={paymentDestination}
                    onValueChange={(v) =>
                      setPaymentDestination(v as "company" | "insurance_company")
                    }
                  />
                </div>

                <div className="md:col-span-2 rounded-md bg-muted/40 border p-3 flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">
                    Tagged Premium ({defaultBasePercentage}% snapshot)
                  </span>
                  <span className="font-semibold">{fmtPKR(liveCalc.tagged_premium)}</span>
                </div>

                {isTravelProduct && (
                  <div className="space-y-1.5">
                    <Label htmlFor="travelTaggedMonthInput">Tag Month</Label>
                    <Input
                      id="travelTaggedMonthInput"
                      type="month"
                      value={taggedMonthInput}
                      onChange={(e) => {
                        setTaggedMonthInput(e.target.value);
                        setTaggedMonthManual(Boolean(e.target.value));
                      }}
                    />
                    <p className="text-xs text-muted-foreground">
                      Travel posting tags in this month ({taggedMonthInput || formatTaggedPeriod(paymentReceiveDate)})
                    </p>
                  </div>
                )}

                <div className="md:col-span-2 space-y-1.5">
                  <Label htmlFor="notes">Notes</Label>
                  <Textarea
                    id="notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional deal remarks..."
                    rows={3}
                  />
                </div>
              </CardContent>
            </Card>
          )}

          {paymentSchedule && paymentSchedule !== "Annually" && (
            <PaymentScheduleBuilder
              scheduleType={
                paymentSchedule as
                  | "Monthly"
                  | "Quarterly"
                  | "Bi-Annually"
                  | "Annually"
                  | "Custom"
              }
              onScheduleTypeChange={(t) => {
                setPaymentSchedule(t);
                if (t === "Custom" && customInstallments.length === 0) {
                  setCustomInstallments([
                    { dueDate: policyStartDate || todayInKarachi(), amount: "" },
                    { dueDate: "", amount: "" },
                  ]);
                }
              }}
              totalAmount={
                Number(netPremium) > 0 ? netPremium : underwrittenPremium || grossPremium
              }
              underwrittenPremium={underwrittenPremium}
              onUnderwrittenPremiumChange={setUnderwrittenPremium}
              canSeeFullCalculations={canSeeFullCalculations}
              basePercentage={defaultBasePercentage}
              policyStartDate={policyStartDate || todayInKarachi()}
              customInstallments={customInstallments}
              onCustomInstallmentsChange={(next) => {
                setCustomInstallments(next);
                const sumG = sumMoneyStrings(
                  next.map((r) => r.grossPremium ?? r.amount),
                );
                const sumN = sumMoneyStrings(
                  next.map((r) => r.netPremium ?? r.grossPremium ?? r.amount),
                );
                const sumLoading = sumMoneyStrings(next.map((r) => r.loading ?? "0"));
                const sumB2b = sumMoneyStrings(next.map((r) => r.b2bCommission ?? "0"));
                const grossDec = new Decimal(sumG);
                if (grossDec.gt(0)) {
                  setGrossPremium(sumG);
                  let weightedComm = new Decimal(0);
                  let weightedMkt = new Decimal(0);
                  for (const r of next) {
                    const rg = new Decimal(r.grossPremium || r.amount || 0);
                    weightedComm = weightedComm.plus(
                      rg.times(new Decimal(r.commissionPercentage || 0)),
                    );
                    weightedMkt = weightedMkt.plus(
                      rg.times(new Decimal(r.marketingBudgetPercentage || 0)),
                    );
                  }
                  const avgComm = weightedComm.div(grossDec);
                  const avgMkt = weightedMkt.div(grossDec);
                  if (avgComm.gt(0)) setCommissionPct(avgComm.toFixed(4));
                  if (avgMkt.gt(0)) setMarketingPct(avgMkt.toFixed(4));
                }
                if (new Decimal(sumN).gt(0)) setNetPremium(sumN);
                if (new Decimal(sumLoading).gt(0)) setLoadingAmount(sumLoading);
                if (new Decimal(sumB2b).gt(0)) {
                  setB2bCommissionType("fixed");
                  setB2bCommission(sumB2b);
                }
              }}
            />
          )}

          {!isTravelProduct && !isInstallmentPlan && (paymentDestination === "company" || isWonStage) && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  {paymentDestination === "company"
                    ? "Payment to Company — Collection Details"
                    : "Collection Details"}
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label>Payment Method</Label>
                  <SearchableSelect
                    options={[
                      { value: "bank_transfer", label: "Bank Transfer" },
                      { value: "ibft", label: "IBFT" },
                      { value: "cheque", label: "Cheque" },
                      { value: "cash", label: "Cash" },
                      { value: "online", label: "Online / Card" },
                      { value: "other", label: "Other" },
                    ]}
                    value={paymentMethod}
                    onValueChange={setPaymentMethod}
                    placeholder="Select method..."
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="paymentReceiveDate">Payment Receive Date</Label>
                  <Input
                    id="paymentReceiveDate"
                    type="date"
                    value={paymentReceiveDate}
                    onChange={(e) => {
                      const next = e.target.value;
                      setPaymentReceiveDate(next);
                      if (!taggedMonthManual && next && next.length >= 7) {
                        setTaggedMonthInput(next.slice(0, 7));
                      }
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="taggedMonthInput">Tag Month</Label>
                  <Input
                    id="taggedMonthInput"
                    type="month"
                    value={taggedMonthInput}
                    onChange={(e) => {
                      setTaggedMonthInput(e.target.value);
                      setTaggedMonthManual(Boolean(e.target.value));
                    }}
                  />
                  <p className="text-xs text-muted-foreground">
                    Deal tags in this month ({taggedMonthInput || formatTaggedPeriod(paymentReceiveDate)})
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="transactionRef">Transaction / Cheque Reference</Label>
                  <Input
                    id="transactionRef"
                    value={transactionRef}
                    onChange={(e) => setTransactionRef(e.target.value)}
                    placeholder="TID / Cheque no."
                  />
                </div>
                <div className="md:col-span-3 space-y-1.5">
                  <Label htmlFor="paymentRemarks">Payment Remarks</Label>
                  <Input
                    id="paymentRemarks"
                    value={paymentRemarks}
                    onChange={(e) => setPaymentRemarks(e.target.value)}
                    placeholder="Collection remarks..."
                  />
                </div>
                <div className="md:col-span-3 space-y-1.5">
                  <Label htmlFor="paymentReceipts">
                    Payment Receipts (attach one or more)
                    {isWonStage && <span className="text-destructive"> *</span>}
                  </Label>
                  <Input
                    id="paymentReceipts"
                    type="file"
                    multiple
                    accept="image/*,.pdf"
                    className="cursor-pointer"
                    onChange={(e) => setReceiptFiles(Array.from(e.target.files ?? []))}
                  />
                  {receiptFiles.length > 0 && (
                    <p className="text-xs text-foreground">
                      Selected: {receiptFiles.map((f) => f.name).join(", ")}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Attach receipts / deposit slips / transfer screenshots.
                  </p>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">B2B Commission</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="b2bTakerName">Name of B2B Commission Taker</Label>
                <Input
                  id="b2bTakerName"
                  value={b2bTakerName}
                  onChange={(e) => setB2bTakerName(e.target.value)}
                  placeholder="Optional taker name..."
                />
              </div>
              <div className="space-y-1.5">
                <Label>B2B Commission Type</Label>
                <SearchableSelect
                  options={[
                    { value: "fixed", label: "Fixed Amount" },
                    { value: "percentage", label: "Percentage (%)" },
                  ]}
                  value={b2bCommissionType}
                  onValueChange={(v) => setB2bCommissionType(v as "fixed" | "percentage")}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="b2bCommission">
                  {b2bCommissionType === "percentage"
                    ? "B2B Commission (%)"
                    : "B2B Commission (PKR)"}
                </Label>
                <Input
                  id="b2bCommission"
                  type="text"
                  inputMode="decimal"
                  value={b2bCommission}
                  onChange={(e) => setB2bCommission(sanitizeMoneyInput(e.target.value))}
                />
              </div>
            </CardContent>
          </Card>

          <div className="flex justify-end gap-3">
            <Link href="/deals">
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </Link>
            <Button type="submit" disabled={busy}>
              <Save className="w-4 h-4 mr-1.5" />
              {busy ? "Saving Deal..." : editDeal ? "Save Changes" : "Create Deal"}
            </Button>
          </div>
        </form>

        {!isTravelProduct && !isInstallmentPlan && (
          <Card className="lg:col-span-4 lg:sticky lg:top-6">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">
                {canSeeFullCalculations ? "Live Calculations" : "Tagged Business"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-sm">
              {canSeeFullCalculations && (
                <>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Gross Premium</span>
                    <span className="font-medium tabular-nums">
                      {fmtPKR(liveCalc.gross_premium)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Net Premium (manual)</span>
                    <span className="font-medium tabular-nums">{fmtPKR(liveCalc.net_premium)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Commission Before Tax</span>
                    <span className="font-medium tabular-nums">
                      {fmtPKR(liveCalc.commission_before_tax)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Commission Tax (17%)</span>
                    <span className="font-medium tabular-nums">
                      {fmtPKR(liveCalc.commission_tax)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Commission After Tax</span>
                    <span className="font-medium tabular-nums">
                      {fmtPKR(liveCalc.commission_after_tax)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Marketing Before Tax</span>
                    <span className="font-medium tabular-nums">
                      {fmtPKR(liveCalc.marketing_before_tax)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Marketing Tax (9%)</span>
                    <span className="font-medium tabular-nums">
                      {fmtPKR(liveCalc.marketing_tax)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Marketing After Tax</span>
                    <span className="font-medium tabular-nums">
                      {fmtPKR(liveCalc.marketing_after_tax)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">B2B Commission</span>
                    <span className="font-medium tabular-nums">
                      {fmtPKR(liveCalc.b2b_commission)}
                    </span>
                  </div>
                  <div className="border-t pt-2.5 flex justify-between font-semibold">
                    <span>Total Income</span>
                    <span className="tabular-nums">{fmtPKR(liveCalc.total_income)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Income %</span>
                    <span className="font-medium tabular-nums">
                      {liveCalc.income_percentage.toFixed(2)}%
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">
                      Tagged Premium % (against base {defaultBasePercentage}%)
                    </span>
                    <span className="font-medium tabular-nums">
                      {liveCalc.tagged_premium_percentage.toFixed(2)}%
                    </span>
                  </div>
                </>
              )}
              <div className="flex justify-between font-semibold">
                <span>Tagged Premium</span>
                <span className="tabular-nums">{fmtPKR(liveCalc.tagged_premium)}</span>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      <Dialog
        open={Boolean(createdDeal)}
        onOpenChange={(open) => {
          if (!open && createdDeal) router.push(`/deals/${createdDeal.id}`);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Deal Created Successfully</DialogTitle>
          </DialogHeader>
          {createdDeal && (
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Deal #</span>
                <span className="font-semibold">{createdDeal.dealNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Client</span>
                <span className="font-medium">{createdDeal.clientName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Insurer</span>
                <span>{createdDeal.companyName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Product</span>
                <span>{createdDeal.typeName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Stage</span>
                <span>{createdDeal.stageName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Gross Premium</span>
                <span className="font-medium">{fmtPKR(Number(createdDeal.grossPremium || 0))}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Net Premium</span>
                <span className="font-medium">{fmtPKR(Number(createdDeal.netPremium || 0))}</span>
              </div>
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => window.location.reload()}>
              Create Another
            </Button>
            <Button
              type="button"
              onClick={() => createdDeal && router.push(`/deals/${createdDeal.id}`)}
            >
              View Deal
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
