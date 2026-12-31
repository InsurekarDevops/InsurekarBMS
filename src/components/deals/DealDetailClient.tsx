"use client";

import { Fragment, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Decimal from "decimal.js";
import { toast } from "sonner";
import { ArrowLeft, Download, Pencil, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DealTravelAndBulkPoliciesCard,
  type DealPolicyItem,
  type TravelRowItem,
  type TravelTransferItem,
} from "./DealTravelAndBulkPoliciesCard";
import { DealInvoicesCard, type DealInvoiceItem } from "./DealInvoicesCard";
import { DealStageRemarksCard } from "./DealStageRemarksCard";
import { DealEmailLogCard, type DealEmailLogEntry } from "./DealEmailLogCard";
import { exportToBrandedPdf } from "@/lib/export-utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import { DateField } from "@/components/shared/DateField";
import { DocumentPreviewDialog } from "@/components/shared/DocumentPreviewDialog";
import { MoneyInput } from "@/components/shared/MoneyInput";
import { DealCorrectionDialog } from "@/components/deals/DealCorrectionDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import {
  addDealStageRemarkAction,
  saveDealInstallmentsAction,
  softDeleteDealAction,
  editDealPaymentDetailsAction,
  updateDealDetailsAction,
  updateDealStageAction,
} from "@/actions/deals.actions";
import { createTaskAction } from "@/actions/support.actions";
import {
  softDeleteDealDocumentAction,
  updateDealDocumentAction,
} from "@/actions/documents.actions";
import { uploadDocumentToR2 } from "@/lib/r2-client";
import { fmtDate, fmtPKR } from "@/lib/format";
import { isValidMoneyAmount, normalizeMoneyForSubmit } from "@/lib/money";
import { deriveTaggedPeriod, formatStoredTaggedPeriod } from "@/lib/tagged-period";
import { todayInKarachi } from "@/lib/notifications";
import { calculateDealFinancials } from "@/lib/calc";
import {
  buildDealPlanSummary,
  recognizeDealIncomeForPlan,
} from "@/lib/services/deal-plan-financials.service";
import type { UserRole } from "@/lib/rbac";

/** Free-text payment modes; the accounting mapper matches on these keywords. */
const PAYMENT_METHOD_OPTIONS = ["Bank Transfer", "IBFT", "Cheque", "Cash", "Online", "Other"];

function formatRowTaggedMonth(row: {
  paidDate?: string | null;
  paymentStatus: string;
  taggedMonth?: number | null;
  taggedYear?: number | null;
}): string {
  return row.paymentStatus === "paid"
    ? formatStoredTaggedPeriod(row.taggedMonth, row.taggedYear, row.paidDate)
    : "—";
}

function toDec(val: string | number | null | undefined): Decimal {
  try {
    return new Decimal(val ?? 0);
  } catch {
    return new Decimal(0);
  }
}

interface DealInfo {
  id: string;
  dealNumber: string;
  dealType: string;
  policyMode?: string | null;
  policyType?: string;
  coverNoteNumber: string | null;
  policyNumber: string | null;
  clientName: string;
  insuranceCompanyId: string | null;
  companyName: string;
  insuranceTypeId: string | null;
  typeName: string;
  sourceId: string | null;
  sourceName: string;
  stageId: string | null;
  stageName: string;
  assignedDoId: string | null;
  doName: string;
  teamLeadId: string | null;
  teamLeadName: string;
  teamId: string | null;
  teamName: string;
  policyStartDate: string | null;
  policyEndDate: string | null;
  dealDate?: string | null;
  renewalDate?: string | null;
  paymentSchedule: string | null;
  grossPremium: string;
  netPremium: string;
  /** Underwritten premium for Quarterly / Bi-Annually plans (Admin/Management). */
  underwrittenPremium?: string | null;
  basePercentage: string | null;
  taggedPremium: string | null;
  commissionPercentage: string;
  marketingBudgetPercentage: string | null;
  loading: string | null;
  b2bCommission: string | null;
  b2bTakerName: string | null;
  commissionBeforeTax: string | null;
  commissionTax: string | null;
  commissionAfterTax: string | null;
  marketingBeforeTax: string | null;
  marketingTax: string | null;
  marketingAfterTax: string | null;
  totalIncome: string | null;
  incomePercentage: string | null;
  wonDate?: string | null;
  lostReason?: string | null;
  city?: string | null;
  paymentDestination?: "company" | "insurance_company" | null;
  paymentMode?: string | null;
  paymentReceiveDate?: string | null;
  taggedMonth?: number | null;
  taggedYear?: number | null;
  taggedManually?: boolean;
  transactionReference?: string | null;
  paymentRemarks?: string | null;
  isWon?: boolean;
  notes: string | null;
  createdAt: string;
}

/** Pre-filled values for the admin/management correction dialog. */
export type DealCorrectionValues = Record<string, string>;

interface InstalmentRow {
  id: string;
  installmentNumber: number;
  label: string | null;
  dueDate: string | null;
  amount: string;
  grossPremium: string;
  netPremium: string;
  loading: string;
  commission: string;
  marketingBudget: string;
  commissionPercentage?: string | null;
  marketingPercentage?: string | null;
  b2bCommission: string;
  paidAmount: string;
  paidDate?: string | null;
  paymentStatus: string;
  taggedMonth: number | null;
  taggedYear: number | null;
  taggedManually?: boolean;
  /** Collection evidence recorded with the instalment. */
  paymentMode: string | null;
  transactionReference: string | null;
  paymentReference: string | null;
  receiptUrl: string | null;
  paymentRemarks: string | null;
}

interface EditableInstalment {
  id?: string;
  label: string;
  taggedMonth?: number | null;
  taggedYear?: number | null;
  taggedManually?: boolean;
  dueDate: string;
  amount: string;
  grossPremium: string;
  netPremium: string;
  commissionPercentage: string;
  marketingBudgetPercentage: string;
  loading: string;
  b2bCommission: string;
  paidDate: string;
  paidAmount: string;
  paymentStatus: "paid" | "due" | "partial" | "overdue";
  paymentMode: string;
  transactionReference: string;
  paymentReference: string;
  receiptUrl: string;
  paymentRemarks: string;
}

interface DealDetailProps {
  userRole: UserRole;
  /** Current values of the correctable deal columns (Admin/Management dialog). */
  correctionValues?: DealCorrectionValues;
  travelPostingApprovalRequired?: boolean;
  /** Posting id + Admin/Management-only sent flag; omitted for everyone else. */
  travelPostingId?: string | null;
  travelPostingSentStatus?: "sent" | "unsent";
  canManagePostingStatus?: boolean;
  travelPostingHeader?: {
    totalPolicyAmount: string;
    totalPostingAmount: string;
    postingFrom: string | null;
    postingTo: string | null;
    status: string;
  } | null;
  travelRows?: TravelRowItem[];
  travelTransfers?: TravelTransferItem[];
  dealPolicies?: DealPolicyItem[];
  dealInvoices?: DealInvoiceItem[];
  stageRemarks?: {
    id: string;
    stageName: string;
    remark: string;
    createdByName: string;
    createdAt: string;
  }[];
  emailLog?: DealEmailLogEntry[];
  deal: DealInfo;
  lookups: {
    stages: SearchableOption[];
    stagesMeta?: { id: string; name: string; isWon: boolean; isLost: boolean }[];
    companies: SearchableOption[];
    types: SearchableOption[];
    sources: SearchableOption[];
    teams: SearchableOption[];
    profiles: SearchableOption[];
  };
  installments: InstalmentRow[];
  stageHistory: Array<{
    id: string;
    fromStageName: string;
    toStageName: string;
    changedByName: string;
    note: string | null;
    createdAt: string;
  }>;
  tasks: Array<{
    id: string;
    title: string;
    assignedToName: string;
    priority: string;
    dueDate: string | null;
    status: string;
    createdAt: string;
  }>;
  tickets: Array<{
    id: string;
    ticketNumber: string;
    subject: string;
    priority: string;
    status: string;
    createdAt: string;
  }>;
  documents: Array<{
    id: string;
    fileName: string;
    docType: string;
    storagePath: string;
    createdAt: string;
  }>;
}

function InfoPair({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1 text-sm">
      <span className="text-muted-foreground shrink-0">{label}</span>
      <span className="font-medium text-right truncate">{value}</span>
    </div>
  );
}

function IncomeRow({
  label,
  value,
  bold = false,
}: {
  label: string;
  value: string;
  bold?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className={bold ? "font-semibold tabular-nums" : "tabular-nums"}>{value}</span>
    </div>
  );
}

function SummaryBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border bg-background px-3 py-2.5">
      <div className="text-xs text-muted-foreground leading-tight">{label}</div>
      <div className="mt-1 text-sm font-semibold tabular-nums">{value}</div>
    </div>
  );
}

export function DealDetailClient({
  userRole,
  correctionValues = {},
  travelPostingApprovalRequired = false,
  travelPostingId = null,
  travelPostingSentStatus = "unsent",
  canManagePostingStatus = false,
  travelPostingHeader = null,
  travelRows = [],
  travelTransfers = [],
  dealPolicies = [],
  dealInvoices = [],
  stageRemarks = [],
  emailLog = [],
  deal,
  lookups,
  installments: initialInstallments,
  stageHistory,
  tasks,
  tickets,
  documents,
}: DealDetailProps) {
  const router = useRouter();
  const canManage = userRole === "admin" || userRole === "management";
  const canEditDeal = canManage || !deal.isWon;
  const isTravel = /travel/i.test(deal.typeName);

  const [stageId, setStageId] = useState(deal.stageId ?? "");
  const [stageBusy, setStageBusy] = useState(false);
  const [wonDialogStageId, setWonDialogStageId] = useState<string | null>(null);
  const [wonDateInput, setWonDateInput] = useState(deal.wonDate ?? todayInKarachi());
  const [wonPayMode, setWonPayMode] = useState(deal.paymentMode ?? "");
  const [wonPayDestination, setWonPayDestination] = useState<"company" | "insurance_company">(
    deal.paymentDestination === "insurance_company" ? "insurance_company" : "company",
  );
  const [wonTxnRef, setWonTxnRef] = useState(deal.transactionReference ?? "");
  const [wonRemarks, setWonRemarks] = useState(deal.paymentRemarks ?? "");
  const [wonGross, setWonGross] = useState(deal.grossPremium ?? "");
  const [wonNet, setWonNet] = useState(deal.netPremium ?? "");
  const [wonCommPct, setWonCommPct] = useState(deal.commissionPercentage ?? "");
  const [wonMktPct, setWonMktPct] = useState(deal.marketingBudgetPercentage ?? "");
  const [wonLoading, setWonLoading] = useState(deal.loading ?? "");
  const [wonB2b, setWonB2b] = useState(deal.b2bCommission ?? "");
  const [wonB2bTaker, setWonB2bTaker] = useState(deal.b2bTakerName ?? "");
  const [lostDialogStageId, setLostDialogStageId] = useState<string | null>(null);
  const [lostReasonInput, setLostReasonInput] = useState(deal.lostReason ?? "");

  const [editOpen, setEditOpen] = useState(false);
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);
  const [uploadDocOpen, setUploadDocOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<{
    id: string;
    fileName: string;
    docType: string;
  } | null>(null);
  const [deletingDoc, setDeletingDoc] = useState<{
    id: string;
    fileName: string;
  } | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    id: string;
    fileName: string;
    docType: string;
  } | null>(null);

  const [rows, setRows] = useState<EditableInstalment[]>(() =>
    initialInstallments.map((i) => ({
      id: i.id,
      label: i.label || `Instalment ${i.installmentNumber}`,
      taggedMonth: i.taggedMonth ?? null,
      taggedYear: i.taggedYear ?? null,
      taggedManually: i.taggedManually ?? false,
      dueDate: i.dueDate ?? "",
      amount: String(Number(i.amount) > 0 ? i.amount : i.grossPremium || "0"),
      grossPremium: String(i.grossPremium ?? i.amount ?? "0"),
      netPremium: String(i.netPremium ?? i.amount ?? "0"),
      commissionPercentage: String(
        Number(i.commissionPercentage ?? 0) > 0
          ? i.commissionPercentage
          : (deal.commissionPercentage ?? "0"),
      ),
      marketingBudgetPercentage: String(
        Number(i.marketingPercentage ?? 0) > 0
          ? i.marketingPercentage
          : (deal.marketingBudgetPercentage ?? "0"),
      ),
      loading: String(i.loading ?? "0"),
      b2bCommission: String(i.b2bCommission ?? "0"),
      paidDate: i.paidDate ?? "",
      paidAmount: i.paidAmount ?? "0",
      paymentStatus:
        i.paymentStatus === "paid"
          ? "paid"
          : i.paymentStatus === "partial"
            ? "partial"
            : i.paymentStatus === "overdue"
              ? "overdue"
              : "due",
      paymentMode: i.paymentMode ?? "",
      transactionReference: i.transactionReference ?? "",
      paymentReference: i.paymentReference ?? "",
      receiptUrl: i.receiptUrl ?? "",
      paymentRemarks: i.paymentRemarks ?? "",
    })),
  );
  const [savingPlan, setSavingPlan] = useState(false);
  const [paymentRowIndex, setPaymentRowIndex] = useState<number | null>(null);
  const [expandedInstIdx, setExpandedInstIdx] = useState<number | null>(null);
  const [editPaymentOpen, setEditPaymentOpen] = useState(false);
  const [savingPayment, setSavingPayment] = useState(false);
  const [payForm, setPayForm] = useState({
    paymentDestination: (deal.paymentDestination === "insurance_company"
      ? "insurance_company"
      : "company") as "company" | "insurance_company",
    paymentMode: deal.paymentMode ?? "",
    paymentReceiveDate: deal.paymentReceiveDate ?? "",
    tagMonth:
      deal.taggedYear && deal.taggedMonth
        ? `${deal.taggedYear}-${String(deal.taggedMonth).padStart(2, "0")}`
        : (deal.paymentReceiveDate ?? "").slice(0, 7),
    tagMonthManual: Boolean(deal.taggedManually),
    transactionReference: deal.transactionReference ?? "",
    paymentRemarks: deal.paymentRemarks ?? "",
  });

  const handleSaveAdminPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingPayment) return;
    setSavingPayment(true);
    const res = await editDealPaymentDetailsAction({
      dealId: deal.id,
      paymentDestination: payForm.paymentDestination,
      paymentMode: payForm.paymentMode || null,
      paymentReceiveDate: payForm.paymentReceiveDate || null,
      taggedYear: payForm.tagMonth ? Number(payForm.tagMonth.slice(0, 4)) : null,
      taggedMonth: payForm.tagMonth ? Number(payForm.tagMonth.slice(5, 7)) : null,
      taggedManually: Boolean(payForm.tagMonth) && payForm.tagMonthManual,
      transactionReference: payForm.transactionReference || null,
      paymentRemarks: payForm.paymentRemarks || null,
    });
    setSavingPayment(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Payment details updated.");
    setEditPaymentOpen(false);
    router.refresh();
  };
  const [proofBusy, setProofBusy] = useState(false);
  const [underwrittenPremium, setUnderwrittenPremium] = useState(deal.underwrittenPremium ?? "");

  const handleStageChange = async (nextStageId: string) => {
    if (!nextStageId || nextStageId === deal.stageId) return;
    const meta = lookups.stagesMeta?.find((s) => s.id === nextStageId);
    if (meta?.isWon) {
      setWonDialogStageId(nextStageId);
      return;
    }
    if (meta?.isLost) {
      setLostDialogStageId(nextStageId);
      return;
    }
    setStageId(nextStageId);
    setStageBusy(true);
    const res = await updateDealStageAction({
      dealId: deal.id,
      stageId: nextStageId,
    });
    setStageBusy(false);
    if (res.error) {
      toast.error(res.error);
      setStageId(deal.stageId ?? "");
      return;
    }
    toast.success("Deal stage updated.");
    router.refresh();
  };

  const confirmWonStage = async () => {
    if (!wonDialogStageId) return;
    setStageBusy(true);
    const res = await updateDealStageAction({
      dealId: deal.id,
      stageId: wonDialogStageId,
      wonDate: wonDateInput,
      paymentMode: wonPayMode,
      paymentDestination: wonPayDestination,
      transactionReference: wonTxnRef,
      paymentRemarks: wonRemarks,
      grossPremium: canManage ? wonGross || undefined : undefined,
      netPremium: canManage ? wonNet || undefined : undefined,
      commissionPercentage: canManage ? wonCommPct || undefined : undefined,
      marketingBudgetPercentage: canManage ? wonMktPct || undefined : undefined,
      loading: canManage ? wonLoading || undefined : undefined,
      b2bCommission: canManage ? wonB2b || undefined : undefined,
      b2bTakerName: canManage ? wonB2bTaker.trim() || undefined : undefined,
    });
    setStageBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    setStageId(wonDialogStageId);
    setWonDialogStageId(null);
    toast.success("Deal marked as Won.");
    router.refresh();
  };

  const confirmLostStage = async () => {
    if (!lostDialogStageId) return;
    setStageBusy(true);
    const res = await updateDealStageAction({
      dealId: deal.id,
      stageId: lostDialogStageId,
      lostReason: lostReasonInput,
    });
    setStageBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    setStageId(lostDialogStageId);
    setLostDialogStageId(null);
    toast.success("Deal stage updated.");
    router.refresh();
  };

  const updateRowField = (index: number, patch: Partial<EditableInstalment>) =>
    setRows((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));

  /**
   * Receipts live in private storage. The uploaded key is kept on the row and
   * persisted with the plan; viewing goes through the scope-checked
   * `/api/documents/file` route rather than a public URL.
   */
  const handleProofUpload = async (file: File) => {
    if (paymentRowIndex === null) return;
    const index = paymentRowIndex;
    setProofBusy(true);
    const res = await uploadDocumentToR2({
      file,
      folder: "deals",
      entityId: deal.id,
      docType: "Instalment Receipt",
    });
    setProofBusy(false);
    if (res.error || !res.key) {
      toast.error(res.error ?? "Upload failed");
      return;
    }
    updateRowField(index, { receiptUrl: res.key });
    toast.success("Proof attached. Save the instalment plan to keep it.");
  };

  const handleSavePlan = async () => {
    const normalizedRows = rows.map((r, idx) => ({
      id: r.id,
      label: r.label || `Instalment ${idx + 1}`,
      dueDate: r.dueDate || null,
      amount: normalizeMoneyForSubmit(r.amount, ""),
      grossPremium: normalizeMoneyForSubmit(r.grossPremium, "0"),
      netPremium: normalizeMoneyForSubmit(r.netPremium, "0"),
      commissionPercentage: normalizeMoneyForSubmit(r.commissionPercentage, "0"),
      marketingBudgetPercentage: normalizeMoneyForSubmit(r.marketingBudgetPercentage, "0"),
      loading: normalizeMoneyForSubmit(r.loading, "0"),
      b2bCommission: normalizeMoneyForSubmit(r.b2bCommission, "0"),
      paidDate: r.paidDate || null,
      paidAmount: normalizeMoneyForSubmit(r.paidAmount, "0"),
      paymentStatus: r.paymentStatus,
      taggedMonth: r.taggedMonth ?? null,
      taggedYear: r.taggedYear ?? null,
      taggedManually: r.taggedManually ?? false,
      paymentMode: r.paymentMode.trim() || null,
      transactionReference: r.transactionReference.trim() || null,
      paymentReference: r.paymentReference.trim() || null,
      receiptUrl: r.receiptUrl.trim() || null,
      paymentRemarks: r.paymentRemarks.trim() || null,
    }));
    for (let idx = 0; idx < normalizedRows.length; idx++) {
      if (!isValidMoneyAmount(normalizedRows[idx].amount)) {
        toast.error(
          `Validation: Instalment ${idx + 1} Amount must be a valid amount (numbers only, up to 4 decimal places).`,
        );
        return;
      }
    }
    setSavingPlan(true);
    const res = await saveDealInstallmentsAction({
      dealId: deal.id,
      installments: normalizedRows,
      underwrittenPremium:
        canManage && underwrittenPremium.trim()
          ? normalizeMoneyForSubmit(underwrittenPremium, "0")
          : undefined,
    });
    setSavingPlan(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(res.data?.message ?? "Instalment plan saved.");
    router.refresh();
  };

  const incomeStats = useMemo(() => {
    const gross = toDec(deal.grossPremium);
    const net = toDec(deal.netPremium);
    const basePct = toDec(deal.basePercentage ?? "13");
    const commPct = toDec(deal.commissionPercentage);
    const mktPct = toDec(deal.marketingBudgetPercentage ?? "0");
    const loading = toDec(deal.loading ?? "0");
    const b2bComm = toDec(deal.b2bCommission ?? "0");

    // One engine, one answer: recompute through calc.ts (identical to the DB
    // generated columns) and prefer the stored column when the row has it.
    const calc = calculateDealFinancials({
      gross_premium: deal.grossPremium,
      net_premium: deal.netPremium,
      commission_percentage: deal.commissionPercentage,
      marketing_budget_percentage: deal.marketingBudgetPercentage,
      loading: deal.loading,
      b2b_commission: deal.b2bCommission,
      base_percentage: deal.basePercentage ?? "13",
    });
    const stored = (value: string | null | undefined, fallback: number) =>
      value === null || value === undefined || value === "" ? toDec(fallback) : toDec(value);

    const commBefore = stored(deal.commissionBeforeTax, calc.commission_before_tax);
    const commTax = stored(deal.commissionTax, calc.commission_tax);
    const commAfter = stored(deal.commissionAfterTax, calc.commission_after_tax);
    const mktBefore = stored(deal.marketingBeforeTax, calc.marketing_before_tax);
    const mktTax = stored(deal.marketingTax, calc.marketing_tax);
    const mktAfter = stored(deal.marketingAfterTax, calc.marketing_after_tax);
    const totalIncome = stored(deal.totalIncome, calc.total_income);
    const incomePct = stored(deal.incomePercentage, calc.income_percentage);
    const taggedAuto = stored(deal.taggedPremium, calc.tagged_premium);
    // Tagged premium is a percentage of Gross Premium, not of net.
    const taggedPct = gross.gt(0) ? taggedAuto.div(gross).mul(100) : new Decimal(0);

    return {
      gross,
      net,
      basePct,
      commPct,
      mktPct,
      loading,
      b2bComm,
      taggedAuto,
      commBefore,
      commTax,
      commAfter,
      mktBefore,
      mktTax,
      mktAfter,
      totalIncome,
      incomePct,
      taggedPct,
    };
  }, [deal]);

  // "Tag only when paid": a deal with instalments recognises commission,
  // marketing, total income and tagged premium only up to the collected share
  // of the plan. A single-payment deal (no rows) keeps the full deal figures.
  const recognized = useMemo(
    () => recognizeDealIncomeForPlan(incomeStats, rows),
    [rows, incomeStats],
  );

  const planSummary = useMemo(
    () => buildDealPlanSummary(recognized, rows),
    [rows, recognized],
  );

  // The deal's Gross Premium is the premium on the deal — never the sum of
  // whatever instalments happen to exist (a 24,500 plan used to rewrite an
  // 820,000 deal's headline figure).
  const totalGrossDisplay = recognized.gross;

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <Link
            href="/deals"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground mb-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to deals
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight">{deal.dealNumber}</h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            {deal.clientName} · Created {fmtDate(deal.createdAt)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Stage:</span>
          <div className="w-48">
            <SearchableSelect
              options={lookups.stages}
              value={stageId}
              onValueChange={handleStageChange}
              placeholder="Select stage..."
              searchPlaceholder="Search stage..."
              disabled={stageBusy}
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              void exportToBrandedPdf({
                filename: `${deal.dealNumber}.pdf`,
                title: `Deal Summary — ${deal.dealNumber}`,
                subtitle: `${deal.clientName} · ${deal.stageName}`,
                orientation: "portrait",
                summaryPairs: [
                  { label: "Deal #", value: deal.dealNumber },
                  { label: "Client", value: deal.clientName },
                  { label: "Deal Type", value: deal.dealType },
                  { label: "Insurer", value: deal.companyName },
                  { label: "Product", value: deal.typeName },
                  { label: "Stage", value: deal.stageName },
                  { label: "City", value: deal.city || "—" },
                  { label: "Assigned DO", value: deal.doName },
                  { label: "Gross Premium", value: fmtPKR(totalGrossDisplay.toNumber()) },
                  { label: "Tagged Premium", value: fmtPKR(recognized.taggedAuto.toNumber()) },
                ],
              })
            }
          >
            <Download className="w-3.5 h-3.5 mr-1.5" /> Download PDF
          </Button>
          {canEditDeal && (
            <Button variant="outline" size="sm" asChild>
              <Link href={`/deals/${deal.id}/edit`}>
                <Pencil className="w-3.5 h-3.5 mr-1.5" /> Edit Deal
              </Link>
            </Button>
          )}
          {canManage && (
            <Button variant="outline" size="sm" onClick={() => setCorrectionOpen(true)}>
              <SlidersHorizontal className="w-3.5 h-3.5 mr-1.5" /> Correct Record
            </Button>
          )}
          {canManage && (
            <Button variant="destructive" size="sm" onClick={() => setDeleteOpen(true)}>
              <Trash2 className="w-3.5 h-3.5 mr-1.5" /> Delete Deal
            </Button>
          )}
        </div>
      </div>

      {/* Admin-only Edit Payment Details Dialog */}
      <Dialog open={editPaymentOpen} onOpenChange={setEditPaymentOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Edit Payment Details (Admin)</DialogTitle>
            <DialogDescription>
              Updates deal payment details and logs the change to the Activity Log.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveAdminPayment} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Payment Destination</Label>
              <Select
                value={payForm.paymentDestination}
                onValueChange={(v) =>
                  setPayForm((p) => ({
                    ...p,
                    paymentDestination: v as "company" | "insurance_company",
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="company">Paid to Own Account</SelectItem>
                  <SelectItem value="insurance_company">
                    Paid directly to Insurance Company
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Payment Mode</Label>
                <Input
                  value={payForm.paymentMode}
                  onChange={(e) => setPayForm((p) => ({ ...p, paymentMode: e.target.value }))}
                  placeholder="Online / IBFT / Cheque / Cash"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Payment Receive Date</Label>
                <Input
                  type="date"
                  value={payForm.paymentReceiveDate}
                  onChange={(e) => {
                    const next = e.target.value;
                    setPayForm((p) => ({
                      ...p,
                      paymentReceiveDate: next,
                      tagMonth: p.tagMonthManual
                        ? p.tagMonth
                        : next && next.length >= 7
                          ? next.slice(0, 7)
                          : p.tagMonth,
                    }));
                  }}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Tag Month</Label>
                <Input
                  type="month"
                  value={payForm.tagMonth}
                  onChange={(e) =>
                    setPayForm((p) => ({
                      ...p,
                      tagMonth: e.target.value,
                      tagMonthManual: Boolean(e.target.value),
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Transaction / Cheque Reference</Label>
                <Input
                  value={payForm.transactionReference}
                  onChange={(e) =>
                    setPayForm((p) => ({ ...p, transactionReference: e.target.value }))
                  }
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Payment Remarks</Label>
              <Input
                value={payForm.paymentRemarks}
                onChange={(e) => setPayForm((p) => ({ ...p, paymentRemarks: e.target.value }))}
                placeholder="Optional payment remarks..."
              />
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setEditPaymentOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingPayment}>
                {savingPayment ? "Saving..." : "Save Payment Details"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Top 2-Column Info + Premium & Income */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-base font-semibold">Deal Information</CardTitle>
            {userRole === "admin" && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={() => setEditPaymentOpen(true)}
              >
                <Pencil className="w-3 h-3 mr-1" /> Edit Payment
              </Button>
            )}
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-1">
              <InfoPair label="Cover Note #" value={deal.coverNoteNumber || "—"} />
              <InfoPair label="Policy #" value={deal.policyNumber || "—"} />
              <InfoPair label="Client" value={deal.clientName} />
              <InfoPair label="Insurance Company" value={deal.companyName} />
              <InfoPair
                label="Deal Type"
                value={
                  <Badge variant="outline" className="capitalize">
                    {deal.dealType}
                  </Badge>
                }
              />
              <InfoPair label="Product" value={deal.typeName} />
              <InfoPair
                label="Conventional / Takaful"
                value={deal.policyMode === "takaful" ? "Takaful" : "Conventional"}
              />
              <InfoPair label="Source" value={deal.sourceName} />
              <InfoPair label="Stage" value={deal.stageName} />
              <InfoPair label="Team" value={deal.teamName} />
              <InfoPair label="Assigned DO" value={deal.doName} />
              <InfoPair label="Team Lead" value={deal.teamLeadName} />
              <InfoPair label="Deal Date" value={fmtDate(deal.dealDate)} />
              <InfoPair label="Policy Start" value={fmtDate(deal.policyStartDate)} />
              <InfoPair label="Policy End" value={fmtDate(deal.policyEndDate)} />
              <InfoPair label="Renewal Date" value={fmtDate(deal.renewalDate)} />
              <InfoPair label="Gross Premium" value={fmtPKR(totalGrossDisplay.toNumber())} />
              <InfoPair label="Net Premium" value={fmtPKR(recognized.net.toNumber())} />
              <InfoPair
                label="Payment Destination"
                value={
                  deal.paymentDestination === "insurance_company"
                    ? "Paid directly to Insurance Company"
                    : "Paid to Own Account"
                }
              />
              <InfoPair label="Payment Mode" value={deal.paymentMode || "—"} />
              <InfoPair label="Payment Date" value={fmtDate(deal.paymentReceiveDate)} />
              <InfoPair
                label="Tagged Month"
                value={formatStoredTaggedPeriod(
                  deal.taggedMonth,
                  deal.taggedYear,
                  deal.paymentReceiveDate,
                )}
              />
              <InfoPair label="Transaction Reference" value={deal.transactionReference || "—"} />
              <InfoPair label="City" value={deal.city || "—"} />
              {deal.lostReason && <InfoPair label="Lost Reason" value={deal.lostReason} />}
            </div>
            {deal.notes && (
              <div className="mt-4 pt-3 border-t border-border text-sm">
                <div className="text-xs text-muted-foreground mb-1">Notes</div>
                <p className="text-foreground whitespace-pre-wrap">{deal.notes}</p>
              </div>
            )}
          </CardContent>
        </Card>

        {(canManage || !isTravel) && (
          <Card className="lg:col-span-1">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">
                {canManage ? "Premium & Income" : "Tagged Premium"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-0.5">
              {!canManage ? (
                <IncomeRow
                  label="Tagged Premium (auto)"
                  value={fmtPKR(recognized.taggedAuto.toNumber())}
                  bold
                />
              ) : (
                <>
                  <IncomeRow label="Gross Premium" value={fmtPKR(recognized.gross.toNumber())} />
                  <IncomeRow label="Net Premium" value={fmtPKR(recognized.net.toNumber())} />
                  <IncomeRow
                    label="Tagged Premium (auto)"
                    value={fmtPKR(recognized.taggedAuto.toNumber())}
                    bold
                  />
                  <IncomeRow label="Commission %" value={`${recognized.commPct.toFixed(2)}%`} />
                  <IncomeRow label="Marketing %" value={`${recognized.mktPct.toFixed(2)}%`} />
                  <IncomeRow label="Loading" value={fmtPKR(recognized.loading.toNumber())} />
                  <IncomeRow
                    label="B2B Commission"
                    value={fmtPKR(recognized.b2bComm.toNumber())}
                  />
                  <div className="flex items-center justify-between gap-4 py-1 text-sm">
                    <span className="text-muted-foreground">Name of B2B Commission Taker</span>
                    <span className="font-medium text-right">{deal.b2bTakerName || "—"}</span>
                  </div>

                  <div className="my-2 border-t border-border" />

                  <IncomeRow
                    label="Commission Before Tax"
                    value={fmtPKR(recognized.commBefore.toNumber())}
                  />
                  <IncomeRow
                    label="Commission Tax (17%)"
                    value={fmtPKR(recognized.commTax.toNumber())}
                  />
                  <IncomeRow
                    label="Commission After Tax"
                    value={fmtPKR(recognized.commAfter.toNumber())}
                  />
                  <IncomeRow
                    label="Marketing Before Tax"
                    value={fmtPKR(recognized.mktBefore.toNumber())}
                  />
                  <IncomeRow
                    label="Marketing Tax (9%)"
                    value={fmtPKR(recognized.mktTax.toNumber())}
                  />
                  <IncomeRow
                    label="Marketing After Tax"
                    value={fmtPKR(recognized.mktAfter.toNumber())}
                  />
                  <IncomeRow
                    label="Total Income"
                    value={fmtPKR(recognized.totalIncome.toNumber())}
                    bold
                  />
                  <IncomeRow label="Income %" value={`${recognized.incomePct.toFixed(2)}%`} />
                  <IncomeRow
                    label={`Tagged Premium % (base ${recognized.basePct.toFixed(0)}%)`}
                    value={`${recognized.taggedPct.toFixed(2)}%`}
                  />
                  <IncomeRow
                    label="Tagged Premium"
                    value={fmtPKR(recognized.taggedAuto.toNumber())}
                    bold
                  />
                </>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Instalment Plan */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">
            Instalment Plan — {deal.paymentSchedule || "Custom"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {canManage && (rows.length === 2 || rows.length === 4) && (
            <div className="flex flex-wrap items-end gap-3 rounded-md border bg-muted/30 p-3">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Underwritten Premium</Label>
                <MoneyInput
                  value={underwrittenPremium}
                  onChange={(e) => setUnderwrittenPremium(e.target.value)}
                  className="w-48 text-right tabular-nums"
                />
              </div>
              <p className="pb-2 text-xs text-muted-foreground">
                Split evenly across {rows.length} periods
                {underwrittenPremium.trim() && /^\d+(\.\d{1,2})?$/.test(underwrittenPremium.trim())
                  ? ` (${fmtPKR(Number(underwrittenPremium.trim()) / rows.length)} each)`
                  : ""}{" "}
                and saved with the plan.
              </p>
            </div>
          )}
          {rows.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border text-xs text-muted-foreground">
                  <tr>
                    <th className="text-left pb-2 pr-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Instalment
                    </th>
                    <th className="text-left pb-2 px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Due Date
                    </th>
                    <th className="text-left pb-2 px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Amount Due
                    </th>
                    <th className="text-left pb-2 px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Paid Date
                    </th>
                    <th className="text-left pb-2 px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Tagged Month
                    </th>
                    <th className="text-left pb-2 px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Paid Amount
                    </th>
                    <th className="text-left pb-2 px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Payment Status
                    </th>
                    <th className="text-right pb-2 pl-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((row, idx) => {
                    const isExpanded = expandedInstIdx === idx;
                    return (
                    <Fragment key={row.id ?? `new-${idx}`}>
                    <tr className="align-top">
                      <td className="py-3 pr-3 font-medium whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setExpandedInstIdx(isExpanded ? null : idx)}
                          className="inline-flex items-center gap-1 underline decoration-muted-foreground/60 underline-offset-4 hover:text-primary hover:decoration-primary transition-colors cursor-pointer"
                          title="Toggle instalment details"
                        >
                          {row.label || `Instalment ${idx + 1}`}
                          <span className="text-xs no-underline">{isExpanded ? "▾" : "▸"}</span>
                        </button>
                      </td>
                      <td className="py-3 px-3 min-w-[170px]">
                        <DateField
                          value={row.dueDate}
                          onChange={(d) =>
                            setRows((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, dueDate: d } : item)),
                            )
                          }
                        />
                      </td>
                      <td className="py-3 px-3 min-w-[160px]">
                        <MoneyInput
                          value={row.amount}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, amount: e.target.value } : item,
                              ),
                            )
                          }
                          className="text-right tabular-nums"
                        />
                      </td>
                      <td className="py-3 px-3 min-w-[160px]">
                        <DateField
                          value={row.paidDate}
                          onChange={(d) =>
                            setRows((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      paidDate: d,
                                      ...(item.taggedManually
                                        ? {}
                                        : deriveTaggedPeriod(d)),
                                    }
                                  : item,
                              ),
                            )
                          }
                        />
                      </td>
                      <td className="py-3 px-3 text-muted-foreground whitespace-nowrap">
                        {formatRowTaggedMonth(row)}
                      </td>
                      <td className="py-3 px-3 min-w-[160px]">
                        <MoneyInput
                          value={row.paidAmount}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, paidAmount: e.target.value } : item,
                              ),
                            )
                          }
                          className="text-right tabular-nums"
                        />
                        {/* Method / reference / proof for this collection. Kept
                            on one extra line so the table layout is unchanged. */}
                        <button
                          type="button"
                          className="mt-1 block text-left text-xs text-muted-foreground underline decoration-muted-foreground/40 underline-offset-2 hover:text-foreground"
                          onClick={() => setPaymentRowIndex(idx)}
                        >
                          {[row.paymentMode, row.transactionReference]
                            .filter(Boolean)
                            .join(" · ") ||
                            (row.receiptUrl ? "Proof attached" : "Add method / proof")}
                        </button>
                      </td>
                      <td className="py-3 px-3 min-w-[130px]">
                        <Select
                          value={row.paymentStatus}
                          onValueChange={(v) =>
                            setRows((prev) =>
                              prev.map((item, i) => {
                                if (i !== idx) return item;
                                const nextStatus = v as EditableInstalment["paymentStatus"];
                                // Marking a period Paid means "collected in full".
                                // Leaving the amount at 0 used to save it as
                                // "due", so the money only landed in Accounts
                                // after the amount was retyped by hand.
                                const collected = Number(item.paidAmount || "0");
                                return {
                                  ...item,
                                  paymentStatus: nextStatus,
                                  paidAmount:
                                    nextStatus === "paid" && !(collected > 0)
                                      ? item.amount
                                      : item.paidAmount,
                                };
                              }),
                            )
                          }
                        >
                          <SelectTrigger className="h-9">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="paid">Paid</SelectItem>
                            <SelectItem value="due">Due</SelectItem>
                            <SelectItem value="partial">Partial</SelectItem>
                            <SelectItem value="overdue">Overdue</SelectItem>
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-muted-foreground hover:text-destructive"
                          onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          Remove
                        </Button>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="bg-muted/20">
                        <td colSpan={8} className="p-4 space-y-4">
                          <div className="space-y-2">
                            <p className="text-xs font-semibold text-foreground">
                              {row.label || `Instalment ${idx + 1}`} — Premium &amp; Commission
                            </p>
                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                              <div className="space-y-1">
                                <Label className="text-xs">Gross Premium (PKR)</Label>
                                <Input
                                  value={row.grossPremium}
                                  className="tabular-nums"
                                  onChange={(e) =>
                                    updateRowField(idx, { grossPremium: e.target.value })
                                  }
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs">Net Premium (PKR)</Label>
                                <Input
                                  value={row.netPremium}
                                  className="tabular-nums"
                                  onChange={(e) =>
                                    updateRowField(idx, { netPremium: e.target.value })
                                  }
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs">Commission %</Label>
                                <Input
                                  value={row.commissionPercentage}
                                  className="tabular-nums"
                                  onChange={(e) =>
                                    updateRowField(idx, { commissionPercentage: e.target.value })
                                  }
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs">Marketing Budget %</Label>
                                <Input
                                  value={row.marketingBudgetPercentage}
                                  className="tabular-nums"
                                  onChange={(e) =>
                                    updateRowField(idx, {
                                      marketingBudgetPercentage: e.target.value,
                                    })
                                  }
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs">Loading (PKR)</Label>
                                <Input
                                  value={row.loading}
                                  className="tabular-nums"
                                  onChange={(e) =>
                                    updateRowField(idx, { loading: e.target.value })
                                  }
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs">B2B Commission</Label>
                                <Input
                                  value={row.b2bCommission}
                                  className="tabular-nums"
                                  onChange={(e) =>
                                    updateRowField(idx, { b2bCommission: e.target.value })
                                  }
                                />
                              </div>
                            </div>
                          </div>
                          <div className="space-y-2 border-t pt-3">
                          <p className="text-xs font-semibold text-foreground">
                            {row.label || `Instalment ${idx + 1}`} — Collection Details
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            <div className="space-y-1">
                              <Label className="text-xs">Payment Method</Label>
                              <Input
                                value={row.paymentMode ?? ""}
                                placeholder="Online Transfer / IBFT / Cheque"
                                onChange={(e) => updateRowField(idx, { paymentMode: e.target.value })}
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-xs">Transaction / Cheque Ref</Label>
                              <Input
                                value={row.transactionReference ?? ""}
                                placeholder="Reference #"
                                onChange={(e) =>
                                  updateRowField(idx, { transactionReference: e.target.value })
                                }
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-xs">Tag Month</Label>
                              <Input
                                type="month"
                                value={
                                  row.taggedYear && row.taggedMonth
                                    ? `${row.taggedYear}-${String(row.taggedMonth).padStart(2, "0")}`
                                    : (row.paidDate || row.dueDate || "").slice(0, 7)
                                }
                                onChange={(e) => {
                                  const v = e.target.value;
                                  if (v && v.length >= 7) {
                                    updateRowField(idx, {
                                      taggedYear: Number(v.slice(0, 4)),
                                      taggedMonth: Number(v.slice(5, 7)),
                                      taggedManually: true,
                                    });
                                  } else {
                                    updateRowField(idx, {
                                      taggedYear: null,
                                      taggedMonth: null,
                                      taggedManually: false,
                                    });
                                  }
                                }}
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-xs">Payment Remarks</Label>
                              <Input
                                value={row.paymentRemarks ?? ""}
                                placeholder="Optional remarks..."
                                onChange={(e) =>
                                  updateRowField(idx, { paymentRemarks: e.target.value })
                                }
                              />
                            </div>
                          </div>
                          <div className="flex items-center justify-between pt-1">
                            <p className="text-xs text-muted-foreground">
                              Click <strong>Save Instalment Plan</strong> below to save changes.
                            </p>
                          </div>
                          </div>
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground py-2">
              Single-payment deal (no separate instalments added yet).
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setRows((prev) => [
                  ...prev,
                  {
                    label: `Instalment ${prev.length + 1}`,
                    dueDate: todayInKarachi(),
                    amount: "0",
                    grossPremium: "0",
                    netPremium: "0",
                    commissionPercentage: deal.commissionPercentage ?? "0",
                    marketingBudgetPercentage: deal.marketingBudgetPercentage ?? "0",
                    loading: "0",
                    b2bCommission: "0",
                    paidDate: "",
                    paidAmount: "0",
                    paymentStatus: "due",
                    paymentMode: "",
                    transactionReference: "",
                    paymentReference: "",
                    receiptUrl: "",
                    paymentRemarks: "",
                  },
                ])
              }
            >
              Add Instalment
            </Button>
            <Button type="button" size="sm" disabled={savingPlan} onClick={handleSavePlan}>
              {savingPlan ? "Saving..." : "Save Instalment Plan"}
            </Button>
          </div>

          <p className="text-xs text-muted-foreground">
            Open any instalment to fill in its premium &amp; commission details or mark it Paid —
            you can also add one or more new instalments below.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <SummaryBox label="Collected (Paid)" value={fmtPKR(planSummary.collected.toNumber())} />
            <SummaryBox
              label="Outstanding Premium"
              value={fmtPKR(planSummary.outstanding.toNumber())}
            />
            <SummaryBox
              label="Gross Premium (all instalments)"
              value={fmtPKR(planSummary.grossAll.toNumber())}
            />
            <SummaryBox
              label="Net Premium (all instalments)"
              value={fmtPKR(planSummary.netAll.toNumber())}
            />
            <SummaryBox label="Tagged Premium" value={fmtPKR(planSummary.tagged.toNumber())} />
            {(canManage || userRole === "accounts") && (
              <>
                <SummaryBox label="B2B Commission" value={fmtPKR(planSummary.b2b.toNumber())} />
                <SummaryBox
                  label="Commission Before Tax"
                  value={fmtPKR(planSummary.commBefore.toNumber())}
                />
                <SummaryBox
                  label="Commission Tax (17%)"
                  value={fmtPKR(planSummary.commTax.toNumber())}
                />
                <SummaryBox
                  label="Commission After Tax"
                  value={fmtPKR(planSummary.commAfter.toNumber())}
                />
                <SummaryBox
                  label="Marketing Before Tax"
                  value={fmtPKR(planSummary.mktBefore.toNumber())}
                />
                <SummaryBox
                  label="Marketing Tax (9%)"
                  value={fmtPKR(planSummary.mktTax.toNumber())}
                />
                <SummaryBox
                  label="Marketing After Tax"
                  value={fmtPKR(planSummary.mktAfter.toNumber())}
                />
                <SummaryBox label="Loading" value={fmtPKR(planSummary.loading.toNumber())} />
                <SummaryBox
                  label="Total Income"
                  value={fmtPKR(planSummary.totalIncome.toNumber())}
                />
              </>
            )}
          </div>

          {rows.length > 0 && planSummary.grossAll.minus(recognized.gross).abs().gt("0.01") && (
            <p className="text-xs text-destructive">
              Instalments total {fmtPKR(planSummary.grossAll.toNumber())} but this deal&apos;s Gross
              Premium is {fmtPKR(recognized.gross.toNumber())}. Adjust the amounts so the plan adds
              up to the gross premium before saving.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Stage History */}
      {canManage && (
        <Card>
          <CardHeader className="pb-3 flex flex-row items-center gap-2">
            <CardTitle className="text-base font-semibold">Stage History</CardTitle>
            <Badge variant="secondary" className="text-xs">
              Admin &amp; Management
            </Badge>
          </CardHeader>
          <CardContent>
            {stageHistory.length === 0 ? (
              <p className="text-xs text-muted-foreground">No stage changes recorded yet.</p>
            ) : (
              <div className="space-y-2 text-sm">
                {stageHistory.map((h) => (
                  <div
                    key={h.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-b border-border last:border-0"
                  >
                    <div>
                      <span className="text-muted-foreground">{h.fromStageName}</span> →{" "}
                      <span className="font-medium">{h.toStageName}</span>
                      {h.note && (
                        <span className="text-xs text-muted-foreground ml-2">({h.note})</span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {h.changedByName} · {fmtDate(h.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Tasks */}
      <Card>
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <CardTitle className="text-base font-semibold">Tasks</CardTitle>
          <Button size="sm" onClick={() => setTaskOpen(true)}>
            <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Task
          </Button>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-y border-border bg-muted/40 text-xs text-muted-foreground">
              <tr>
                <th className="text-left px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Task
                </th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Assigned To
                </th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Priority
                </th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Due
                </th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Status
                </th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Created
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {tasks.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-2.5 font-medium">{t.title}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{t.assignedToName}</td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={t.priority} />
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">{fmtDate(t.dueDate)}</td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={t.status} />
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">{fmtDate(t.createdAt)}</td>
                </tr>
              ))}
              {tasks.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center py-6 text-xs text-muted-foreground">
                    No tasks for this deal yet
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Related Tickets */}
      <Card>
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <CardTitle className="text-base font-semibold">Related Tickets</CardTitle>
          <Link
            href={`/tickets/new?dealId=${deal.id}`}
            className="text-xs font-medium text-primary hover:underline"
          >
            + Raise ticket
          </Link>
        </CardHeader>
        <CardContent>
          {tickets.length === 0 ? (
            <p className="text-xs text-muted-foreground">No tickets linked to this record.</p>
          ) : (
            <div className="divide-y divide-border text-sm">
              {tickets.map((t) => (
                <Link
                  key={t.id}
                  href={`/tickets/${t.id}`}
                  className="flex items-center justify-between py-2 hover:bg-muted/40 px-2 rounded"
                >
                  <div>
                    <span className="font-medium mr-2">{t.ticketNumber}</span>
                    <span>{t.subject}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={t.priority} />
                    <StatusBadge status={t.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Documents & Receipts */}
      <Card>
        <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base font-semibold">Documents &amp; Receipts</CardTitle>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={documents.length === 0}
              onClick={() => {
                documents.forEach((doc, idx) => {
                  setTimeout(() => {
                    const a = document.createElement("a");
                    a.href = `/api/documents/file?dealDocumentId=${doc.id}&download=1`;
                    a.download = doc.fileName;
                    a.rel = "noopener";
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                  }, idx * 200);
                });
              }}
            >
              <Download className="w-3.5 h-3.5 mr-1.5" />
              Download All ({documents.length})
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setUploadDocOpen(true)}
            >
              <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Document or Receipt
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {documents.length === 0 ? (
            <p className="text-xs text-muted-foreground">No documents or receipts uploaded yet.</p>
          ) : (
            <div className="divide-y divide-border">
              {documents.map((doc) => (
                <div
                  key={doc.id}
                  className="flex flex-wrap items-center justify-between gap-4 py-2.5 text-sm"
                >
                  <div>
                    <div className="font-medium">{doc.fileName}</div>
                    <div className="text-xs text-muted-foreground">
                      {doc.docType} · {fmtDate(doc.createdAt)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setPreviewDoc({
                          id: doc.id,
                          fileName: doc.fileName,
                          docType: doc.docType,
                        })
                      }
                    >
                      View
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setEditingDoc({
                          id: doc.id,
                          fileName: doc.fileName,
                          docType: doc.docType,
                        })
                      }
                    >
                      <Pencil className="w-3.5 h-3.5 mr-1.5" />
                      Update Document or Receipt
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      aria-label={`Delete ${doc.fileName}`}
                      onClick={() => setDeletingDoc({ id: doc.id, fileName: doc.fileName })}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Dialogs */}
      <DealTravelAndBulkPoliciesCard
        dealId={deal.id}
        dealNetPremium={deal.netPremium}
        isTravel={deal.typeName.toLowerCase().includes("travel")}
        showBulkPolicies={deal.policyType === "bulk" && !isTravel}
        canManage={canManage}
        approvalRequired={travelPostingApprovalRequired}
        travelPostingId={travelPostingId}
        travelPostingSentStatus={travelPostingSentStatus}
        canManagePostingStatus={canManagePostingStatus}
        travelPostingHeader={travelPostingHeader}
        travelRows={travelRows}
        travelTransfers={travelTransfers}
        policies={dealPolicies}
      />

      {(deal.stageName === "Invoice Issued" || dealInvoices.length > 0) && (
        <DealInvoicesCard invoices={dealInvoices} />
      )}

      <DealStageRemarksCard
        dealId={deal.id}
        stageId={deal.stageId}
        remarks={stageRemarks}
        onAdded={() => router.refresh()}
      />

      <DealEmailLogCard dealId={deal.id} entries={emailLog} />

      <EditDealDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        deal={deal}
        lookups={lookups}
        onSaved={() => router.refresh()}
      />

      {canManage && (
        <DealCorrectionDialog
          open={correctionOpen}
          onOpenChange={setCorrectionOpen}
          dealId={deal.id}
          dealNumber={deal.dealNumber}
          values={correctionValues}
          lookups={{ companies: lookups.companies, profiles: lookups.profiles }}
        />
      )}

      <Dialog
        open={wonDialogStageId !== null}
        onOpenChange={(v) => !v && setWonDialogStageId(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Premium &amp; Commission Details — {deal.dealNumber}</DialogTitle>
            <DialogDescription>
              Enter these details to mark the deal as Won. Cancelling keeps the current stage.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label>Won Date *</Label>
              <DateField value={wonDateInput} onChange={setWonDateInput} />
            </div>
            <div className="space-y-1.5">
              <Label>Payment Mode *</Label>
              <Select value={wonPayMode} onValueChange={setWonPayMode}>
                <SelectTrigger>
                  <SelectValue placeholder="Select mode..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="IBFT">IBFT</SelectItem>
                  <SelectItem value="Cheque">Cheque</SelectItem>
                  <SelectItem value="Cash">Cash</SelectItem>
                  <SelectItem value="Pay Order">Pay Order</SelectItem>
                  <SelectItem value="Online Payment">Online Payment</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Payment Destination *</Label>
              <Select
                value={wonPayDestination}
                onValueChange={(v) =>
                  setWonPayDestination(v as "company" | "insurance_company")
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select destination..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="company">Own Account</SelectItem>
                  <SelectItem value="insurance_company">Insurance Company</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Transaction / Cheque Reference *</Label>
              <Input
                value={wonTxnRef}
                onChange={(e) => setWonTxnRef(e.target.value)}
                placeholder="TID / Cheque no."
              />
            </div>
            <div className="space-y-1.5">
              <Label>Payment Remarks</Label>
              <Input value={wonRemarks} onChange={(e) => setWonRemarks(e.target.value)} />
            </div>
            {canManage && (
              <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
                <p className="text-xs font-medium text-muted-foreground">
                  Premium &amp; Commission
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Gross Premium (PKR) *</Label>
                    <Input
                      type="number"
                      value={wonGross}
                      onChange={(e) => setWonGross(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Net Premium (PKR)</Label>
                    <Input
                      type="number"
                      value={wonNet}
                      onChange={(e) => setWonNet(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Commission %</Label>
                    <Input
                      type="number"
                      step="0.001"
                      value={wonCommPct}
                      onChange={(e) => setWonCommPct(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Marketing Budget %</Label>
                    <Input
                      type="number"
                      step="0.001"
                      value={wonMktPct}
                      onChange={(e) => setWonMktPct(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Loading (PKR)</Label>
                    <Input
                      type="number"
                      value={wonLoading}
                      onChange={(e) => setWonLoading(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>B2B Commission (PKR)</Label>
                    <Input
                      type="number"
                      value={wonB2b}
                      onChange={(e) => setWonB2b(e.target.value)}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label>B2B Commission Taker</Label>
                  <Input value={wonB2bTaker} onChange={(e) => setWonB2bTaker(e.target.value)} />
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setWonDialogStageId(null)}
              disabled={stageBusy}
            >
              Cancel
            </Button>
            <Button
              onClick={confirmWonStage}
              disabled={stageBusy || (canManage && !(Number(wonGross) > 0))}
            >
              {stageBusy ? "Saving..." : "Save & Mark Won"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={lostDialogStageId !== null}
        onOpenChange={(v) => !v && setLostDialogStageId(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Lost Reason</DialogTitle>
            <DialogDescription>Provide the reason this deal was lost.</DialogDescription>
          </DialogHeader>
          <div className="py-2 space-y-1.5">
            <Label>Lost Reason *</Label>
            <Textarea
              rows={3}
              value={lostReasonInput}
              onChange={(e) => setLostReasonInput(e.target.value)}
              placeholder="Enter lost reason..."
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setLostDialogStageId(null)}
              disabled={stageBusy}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={confirmLostStage}
              disabled={stageBusy || !lostReasonInput.trim()}
            >
              {stageBusy ? "Saving..." : "Confirm"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteDealDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        dealId={deal.id}
        dealNumber={deal.dealNumber}
        onDeleted={() => router.push("/deals")}
      />

      <AddTaskDialog
        open={taskOpen}
        onOpenChange={setTaskOpen}
        dealId={deal.id}
        profiles={lookups.profiles}
        onCreated={() => router.refresh()}
      />

      <UploadDealDocumentDialog
        open={uploadDocOpen}
        onOpenChange={setUploadDocOpen}
        dealId={deal.id}
        onUploaded={() => router.refresh()}
      />

      {editingDoc && (
        <EditDealDocumentDialog
          open={Boolean(editingDoc)}
          onOpenChange={(v) => {
            if (!v) setEditingDoc(null);
          }}
          document={editingDoc}
          onSaved={() => {
            setEditingDoc(null);
            router.refresh();
          }}
        />
      )}

      {deletingDoc && (
        <DeleteDealDocumentDialog
          open={Boolean(deletingDoc)}
          onOpenChange={(v) => {
            if (!v) setDeletingDoc(null);
          }}
          document={deletingDoc}
          onDeleted={() => {
            setDeletingDoc(null);
            router.refresh();
          }}
        />
      )}

      {previewDoc && (
        <DocumentPreviewDialog
          open={Boolean(previewDoc)}
          onOpenChange={(v) => {
            if (!v) setPreviewDoc(null);
          }}
          fileName={previewDoc.fileName}
          docType={previewDoc.docType}
          previewUrl={`/api/documents/file?dealDocumentId=${previewDoc.id}`}
          downloadUrl={`/api/documents/file?dealDocumentId=${previewDoc.id}&download=1`}
        />
      )}
      {paymentRowIndex !== null && rows[paymentRowIndex] && (
        <Dialog
          open
          onOpenChange={(v) => {
            if (!v) setPaymentRowIndex(null);
          }}
        >
          <DialogContent className="sm:max-w-[520px]">
            <DialogHeader>
              <DialogTitle>
                Payment Details —{" "}
                {rows[paymentRowIndex].label || `Instalment ${paymentRowIndex + 1}`}
              </DialogTitle>
              <DialogDescription>
                Method, reference and proof for this collection. They are stored with the plan when
                you press Save Instalment Plan.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Payment Method</Label>
                <Select
                  value={rows[paymentRowIndex].paymentMode}
                  onValueChange={(v) => updateRowField(paymentRowIndex, { paymentMode: v })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select method" />
                  </SelectTrigger>
                  <SelectContent>
                    {PAYMENT_METHOD_OPTIONS.map((mode) => (
                      <SelectItem key={mode} value={mode}>
                        {mode}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Transaction Reference</Label>
                  <Input
                    value={rows[paymentRowIndex].transactionReference}
                    onChange={(e) =>
                      updateRowField(paymentRowIndex, { transactionReference: e.target.value })
                    }
                    placeholder="TID / IBFT ref"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Cheque / Payment Reference</Label>
                  <Input
                    value={rows[paymentRowIndex].paymentReference}
                    onChange={(e) =>
                      updateRowField(paymentRowIndex, { paymentReference: e.target.value })
                    }
                    placeholder="Cheque no. or voucher"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Remarks</Label>
                <Input
                  value={rows[paymentRowIndex].paymentRemarks}
                  onChange={(e) =>
                    updateRowField(paymentRowIndex, { paymentRemarks: e.target.value })
                  }
                  placeholder="Optional collection notes"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Receipt / Proof</Label>
                {rows[paymentRowIndex].receiptUrl ? (
                  <div className="flex items-center gap-3 text-xs">
                    <a
                      className="underline underline-offset-2 hover:text-foreground"
                      href={`/api/documents/file?key=${encodeURIComponent(
                        rows[paymentRowIndex].receiptUrl,
                      )}&name=receipt`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      View proof
                    </a>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs text-muted-foreground hover:text-destructive"
                      onClick={() => updateRowField(paymentRowIndex, { receiptUrl: "" })}
                    >
                      Remove
                    </Button>
                  </div>
                ) : (
                  <Input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp"
                    disabled={proofBusy}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) void handleProofUpload(file);
                    }}
                  />
                )}
                {proofBusy && <p className="text-xs text-muted-foreground">Uploading proof...</p>}
              </div>
            </div>
            <DialogFooter>
              <Button type="button" onClick={() => setPaymentRowIndex(null)}>
                Done
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function EditDealDialog({
  open,
  onOpenChange,
  deal,
  lookups,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  deal: DealInfo;
  lookups: DealDetailProps["lookups"];
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [city, setCity] = useState(deal.city ?? "");
  const [dealType, setDealType] = useState<"fresh" | "renewal">(
    deal.dealType === "renewal" ? "renewal" : "fresh",
  );
  const [coverNoteNumber, setCoverNoteNumber] = useState(deal.coverNoteNumber ?? "");
  const [policyNumber, setPolicyNumber] = useState(deal.policyNumber ?? "");
  const [companyId, setCompanyId] = useState(deal.insuranceCompanyId ?? "");
  const [typeId, setTypeId] = useState(deal.insuranceTypeId ?? "");
  const [sourceId, setSourceId] = useState(deal.sourceId ?? "");
  const [doId, setDoId] = useState(deal.assignedDoId ?? "");
  const [tlId, setTlId] = useState(deal.teamLeadId ?? "");
  const [teamId, setTeamId] = useState(deal.teamId ?? "");
  const [paymentDestination, setPaymentDestination] = useState<"company" | "insurance_company">(
    deal.paymentDestination === "insurance_company" ? "insurance_company" : "company",
  );
  const [startDate, setStartDate] = useState(deal.policyStartDate ?? "");
  const [endDate, setEndDate] = useState(deal.policyEndDate ?? "");
  const [renewalDate, setRenewalDate] = useState(deal.renewalDate ?? "");
  const [gross, setGross] = useState(deal.grossPremium ?? "0");
  const [net, setNet] = useState(deal.netPremium ?? "0");
  const [commPct, setCommPct] = useState(deal.commissionPercentage ?? "0");
  const [mktPct, setMktPct] = useState(deal.marketingBudgetPercentage ?? "0");
  const [loading, setLoading] = useState(deal.loading ?? "0");
  const [b2bComm, setB2bComm] = useState(deal.b2bCommission ?? "0");
  const [b2bTaker, setB2bTaker] = useState(deal.b2bTakerName ?? "");
  const [notes, setNotes] = useState(deal.notes ?? "");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await updateDealDetailsAction({
      dealId: deal.id,
      city: city.trim() || null,
      dealType,
      coverNoteNumber: coverNoteNumber || null,
      policyNumber: policyNumber || null,
      insuranceCompanyId: companyId || null,
      insuranceTypeId: typeId || null,
      sourceId: sourceId || null,
      assignedDoId: doId || null,
      teamLeadId: tlId || null,
      teamId: teamId || null,
      policyStartDate: startDate || null,
      policyEndDate: endDate || null,
      renewalDate: renewalDate || null,
      grossPremium: normalizeMoneyForSubmit(gross),
      netPremium: normalizeMoneyForSubmit(net),
      commissionPercentage: normalizeMoneyForSubmit(commPct),
      marketingBudgetPercentage: normalizeMoneyForSubmit(mktPct),
      loading: normalizeMoneyForSubmit(loading),
      b2bCommission: normalizeMoneyForSubmit(b2bComm),
      b2bTakerName: b2bTaker || null,
      paymentDestination,
      notes: notes || null,
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Deal updated.");
    onOpenChange(false);
    onSaved();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Deal — {deal.dealNumber}</DialogTitle>
          <DialogDescription>
            Update policy metadata, attribution, and financial figures.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Deal Type</Label>
              <Select value={dealType} onValueChange={(v) => setDealType(v as "fresh" | "renewal")}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="fresh">Fresh</SelectItem>
                  <SelectItem value="renewal">Renewal</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>City</Label>
              <Input
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Lahore"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Insurance Company</Label>
              <SearchableSelect
                options={lookups.companies}
                value={companyId}
                onValueChange={setCompanyId}
                placeholder="Select insurer..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>Cover Note #</Label>
              <Input value={coverNoteNumber} onChange={(e) => setCoverNoteNumber(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Policy #</Label>
              <Input value={policyNumber} onChange={(e) => setPolicyNumber(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Product</Label>
              <SearchableSelect
                options={lookups.types}
                value={typeId}
                onValueChange={setTypeId}
                placeholder="Select product..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>Source</Label>
              <SearchableSelect
                options={lookups.sources}
                value={sourceId}
                onValueChange={setSourceId}
                placeholder="Select source..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>Assigned DO</Label>
              <SearchableSelect
                options={lookups.profiles}
                value={doId}
                onValueChange={setDoId}
                placeholder="Select DO..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>Team Lead</Label>
              <SearchableSelect
                options={lookups.profiles}
                value={tlId}
                onValueChange={setTlId}
                placeholder="Select Team Lead..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>Team</Label>
              <SearchableSelect
                options={lookups.teams}
                value={teamId}
                onValueChange={setTeamId}
                placeholder="Select team..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>B2B Taker Name</Label>
              <Input value={b2bTaker} onChange={(e) => setB2bTaker(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Payment Destination</Label>
              <Select
                value={paymentDestination}
                onValueChange={(v) =>
                  setPaymentDestination(v as "company" | "insurance_company")
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="company">Own Account</SelectItem>
                  <SelectItem value="insurance_company">Insurance Company</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Policy Start</Label>
              <DateField value={startDate} onChange={setStartDate} />
            </div>
            <div className="space-y-1.5">
              <Label>Policy End</Label>
              <DateField value={endDate} onChange={setEndDate} />
            </div>
            <div className="space-y-1.5">
              <Label>Renewal Date (next year · 45-day reminder)</Label>
              <DateField value={renewalDate} onChange={setRenewalDate} />
            </div>
            <MoneyInput
              label="Gross Premium"
              value={gross}
              onChange={(e) => setGross(e.target.value)}
            />
            <MoneyInput label="Net Premium" value={net} onChange={(e) => setNet(e.target.value)} />
            <div className="space-y-1.5">
              <Label>Commission %</Label>
              <Input value={commPct} onChange={(e) => setCommPct(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Marketing %</Label>
              <Input value={mktPct} onChange={(e) => setMktPct(e.target.value)} />
            </div>
            <MoneyInput
              label="Loading"
              value={loading}
              onChange={(e) => setLoading(e.target.value)}
            />
            <MoneyInput
              label="B2B Commission"
              value={b2bComm}
              onChange={(e) => setB2bComm(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Notes</Label>
            <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDealDialog({
  open,
  onOpenChange,
  dealId,
  dealNumber,
  onDeleted,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  dealId: string;
  dealNumber: string;
  onDeleted: () => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const handleDelete = async () => {
    setBusy(true);
    const res = await softDeleteDealAction({ dealId, reason });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(`${dealNumber} moved to archive.`);
    onOpenChange(false);
    onDeleted();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete {dealNumber}?</DialogTitle>
          <DialogDescription>
            This soft-deletes the deal (preserving audit history). You can optionally record a
            reason below.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label>Reason (optional)</Label>
          <Textarea
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Duplicate entry, cancelled policy, etc."
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={busy} onClick={handleDelete}>
            {busy ? "Deleting..." : "Confirm Delete"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AddTaskDialog({
  open,
  onOpenChange,
  dealId,
  profiles,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  dealId: string;
  profiles: SearchableOption[];
  onCreated: () => void;
}) {
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<"low" | "medium" | "high" | "urgent">("medium");
  const [startDate, setStartDate] = useState(() => todayInKarachi());
  const [dueDate, setDueDate] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startDate || !dueDate) {
      toast.error("Start date and due date are required.");
      return;
    }
    if (startDate > dueDate) {
      toast.error("Due date must be on or after the start date.");
      return;
    }
    setBusy(true);
    const res = await createTaskAction({
      title,
      priority,
      startDate,
      dueDate,
      assignedTo: assignedTo || undefined,
      description: description || undefined,
      dealId,
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Task added.");
    setTitle("");
    setDescription("");
    setStartDate(todayInKarachi());
    setDueDate("");
    onOpenChange(false);
    onCreated();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Deal Task</DialogTitle>
          <DialogDescription>Create a follow-up task linked to this deal.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="space-y-1.5">
            <Label>Task Title</Label>
            <Input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Follow up for policy copy"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Priority</Label>
              <Select
                value={priority}
                onValueChange={(v) => setPriority(v as "low" | "medium" | "high" | "urgent")}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="urgent">Urgent</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Start Date *</Label>
              <DateField value={startDate} onChange={setStartDate} />
            </div>
            <div className="space-y-1.5">
              <Label>Due Date *</Label>
              <DateField value={dueDate} onChange={setDueDate} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Assign To</Label>
            <SearchableSelect
              options={profiles}
              value={assignedTo}
              onValueChange={setAssignedTo}
              placeholder="Default to me"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Description</Label>
            <Textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Adding..." : "Create Task"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const DEAL_DOC_TYPES = [
  "Payment Receipt",
  "B2B Commission Receipt",
  "Policy Copy",
  "Cover Note",
  "CNIC / KYC",
  "Endorsement",
  "Invoice / Debit Note",
  "Other",
];

function UploadDealDocumentDialog({
  open,
  onOpenChange,
  dealId,
  onUploaded,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  dealId: string;
  onUploaded: () => void;
}) {
  const [docType, setDocType] = useState("Payment Receipt");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (files.length === 0) {
      toast.error("Please choose at least one file.");
      return;
    }
    setBusy(true);
    let uploadedCount = 0;
    for (const file of files) {
      const res = await uploadDocumentToR2({
        file,
        folder: "deals",
        entityId: dealId,
        docType,
      });
      if (res.error) {
        toast.error(`${file.name}: ${res.error}`);
      } else {
        uploadedCount++;
      }
    }
    setBusy(false);
    if (uploadedCount > 0) {
      toast.success(`Uploaded ${uploadedCount} document(s).`);
      setFiles([]);
      onOpenChange(false);
      onUploaded();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Document or Receipt</DialogTitle>
          <DialogDescription>Files are stored privately and linked to this deal.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleUpload} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Document Type</Label>
            <Select value={docType} onValueChange={setDocType}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DEAL_DOC_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="deal-doc-files">Files (max 4.5 MB each)</Label>
            <Input
              id="deal-doc-files"
              type="file"
              multiple
              accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
              className="cursor-pointer"
              onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
            />
            {files.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {files.length} file(s) selected: {files.map((f) => f.name).join(", ")}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || files.length === 0}>
              {busy ? "Uploading..." : "Upload Document"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditDealDocumentDialog({
  open,
  onOpenChange,
  document,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  document: { id: string; fileName: string; docType: string };
  onSaved: () => void;
}) {
  const [fileName, setFileName] = useState(document.fileName);
  const [docType, setDocType] = useState(document.docType);
  const [busy, setBusy] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await updateDealDocumentAction({
      documentId: document.id,
      fileName,
      docType,
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Document details updated.");
    onSaved();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Update Document or Receipt</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-1.5">
            <Label>File Name</Label>
            <Input required value={fileName} onChange={(e) => setFileName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Document Type</Label>
            <Select value={docType} onValueChange={setDocType}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from(new Set([...DEAL_DOC_TYPES, docType])).map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDealDocumentDialog({
  open,
  onOpenChange,
  document,
  onDeleted,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  document: { id: string; fileName: string };
  onDeleted: () => void;
}) {
  const [busy, setBusy] = useState(false);

  const handleDelete = async () => {
    setBusy(true);
    const res = await softDeleteDealDocumentAction({
      documentId: document.id,
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Document archived.");
    onDeleted();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove Document?</DialogTitle>
          <DialogDescription>
            &ldquo;{document.fileName}&rdquo; will be soft-deleted from this deal&apos;s active
            documents.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={busy} onClick={handleDelete}>
            {busy ? "Removing..." : "Confirm Remove"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
