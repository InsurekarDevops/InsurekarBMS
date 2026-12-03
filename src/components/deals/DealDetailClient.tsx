"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Decimal from "decimal.js";
import { toast } from "sonner";
import {
  ArrowLeft,
  Download,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import {
  SearchableSelect,
  type SearchableOption,
} from "@/components/shared/SearchableSelect";
import { DateField } from "@/components/shared/DateField";
import { DocumentPreviewDialog } from "@/components/shared/DocumentPreviewDialog";
import { MoneyInput } from "@/components/shared/MoneyInput";
import { StatusBadge } from "@/components/shared/StatusBadge";
import {
  saveDealInstallmentsAction,
  softDeleteDealAction,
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
import type { UserRole } from "@/lib/rbac";

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function formatTaggedMonth(
  taggedMonth: number | null,
  taggedYear: number | null,
  dueDate: string | null,
): string {
  if (taggedMonth && taggedYear) {
    return `${MONTH_NAMES[taggedMonth - 1] ?? taggedMonth} ${taggedYear}`;
  }
  if (dueDate && /^\d{4}-\d{2}-\d{2}/.test(dueDate)) {
    const [y, m] = dueDate.split("-");
    const mIdx = Number(m) - 1;
    return `${MONTH_NAMES[mIdx] ?? m} ${y}`;
  }
  return "—";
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
  paymentSchedule: string | null;
  grossPremium: string;
  netPremium: string;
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
  notes: string | null;
  createdAt: string;
}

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
  b2bCommission: string;
  paidAmount: string;
  paymentStatus: string;
  taggedMonth: number | null;
  taggedYear: number | null;
}

interface EditableInstalment {
  id?: string;
  label: string;
  dueDate: string;
  amount: string;
  paymentStatus: "paid" | "due" | "partial" | "overdue";
  taggedMonth: number | null;
  taggedYear: number | null;
}

interface DealDetailProps {
  userRole: UserRole;
  deal: DealInfo;
  lookups: {
    stages: SearchableOption[];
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
      <span className={bold ? "font-semibold tabular-nums" : "tabular-nums"}>
        {value}
      </span>
    </div>
  );
}

function SummaryBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border bg-background px-3 py-2.5">
      <div className="text-[11px] text-muted-foreground leading-tight">
        {label}
      </div>
      <div className="mt-1 text-sm font-semibold tabular-nums">{value}</div>
    </div>
  );
}

export function DealDetailClient({
  userRole,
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

  const [stageId, setStageId] = useState(deal.stageId ?? "");
  const [stageBusy, setStageBusy] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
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
      dueDate: i.dueDate ?? "",
      amount: String(
        Number(i.amount) > 0 ? i.amount : i.grossPremium || "0",
      ),
      paymentStatus:
        i.paymentStatus === "paid"
          ? "paid"
          : i.paymentStatus === "partial"
            ? "partial"
            : i.paymentStatus === "overdue"
              ? "overdue"
              : "due",
      taggedMonth: i.taggedMonth,
      taggedYear: i.taggedYear,
    })),
  );
  const [savingPlan, setSavingPlan] = useState(false);

  const handleStageChange = async (nextStageId: string) => {
    setStageId(nextStageId);
    if (!nextStageId || nextStageId === deal.stageId) return;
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

  const handleSavePlan = async () => {
    for (let idx = 0; idx < rows.length; idx++) {
      if (!/^\d+(\.\d{1,4})?$/.test(rows[idx].amount.trim())) {
        toast.error(`Instalment ${idx + 1}: enter a valid numeric amount.`);
        return;
      }
    }
    setSavingPlan(true);
    const res = await saveDealInstallmentsAction({
      dealId: deal.id,
      installments: rows.map((r, idx) => ({
        id: r.id,
        label: r.label || `Instalment ${idx + 1}`,
        dueDate: r.dueDate || null,
        amount: r.amount.trim(),
        paymentStatus: r.paymentStatus,
        taggedMonth: r.taggedMonth,
        taggedYear: r.taggedYear,
      })),
    });
    setSavingPlan(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Instalment plan saved.");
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

    const taggedAuto =
      deal.taggedPremium && toDec(deal.taggedPremium).gt(0)
        ? toDec(deal.taggedPremium)
        : net.mul(basePct).div(100);

    const commBefore =
      deal.commissionBeforeTax && toDec(deal.commissionBeforeTax).gt(0)
        ? toDec(deal.commissionBeforeTax)
        : net.mul(commPct).div(100);
    const commTax =
      deal.commissionTax && toDec(deal.commissionTax).gt(0)
        ? toDec(deal.commissionTax)
        : commBefore.mul("0.17");
    const commAfter =
      deal.commissionAfterTax && toDec(deal.commissionAfterTax).gt(0)
        ? toDec(deal.commissionAfterTax)
        : commBefore.sub(commTax);

    const mktBefore =
      deal.marketingBeforeTax && toDec(deal.marketingBeforeTax).gt(0)
        ? toDec(deal.marketingBeforeTax)
        : net.mul(mktPct).div(100);
    const mktTax =
      deal.marketingTax && toDec(deal.marketingTax).gt(0)
        ? toDec(deal.marketingTax)
        : mktBefore.mul("0.09");
    const mktAfter =
      deal.marketingAfterTax && toDec(deal.marketingAfterTax).gt(0)
        ? toDec(deal.marketingAfterTax)
        : mktBefore.sub(mktTax);

    const totalIncome =
      deal.totalIncome && toDec(deal.totalIncome).gt(0)
        ? toDec(deal.totalIncome)
        : commAfter.add(mktAfter);

    const incomePct =
      deal.incomePercentage && toDec(deal.incomePercentage).gt(0)
        ? toDec(deal.incomePercentage)
        : net.gt(0)
          ? totalIncome.div(net).mul(100)
          : new Decimal(0);

    const taggedPct = net.gt(0)
      ? taggedAuto.div(net).mul(100)
      : new Decimal(0);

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

  const planSummary = useMemo(() => {
    if (rows.length === 0) {
      return {
        collected: new Decimal(0),
        outstanding: incomeStats.gross,
        grossAll: incomeStats.gross,
        netAll: incomeStats.net,
        b2b: incomeStats.b2bComm,
        tagged: incomeStats.taggedAuto,
        commBefore: incomeStats.commBefore,
        commTax: incomeStats.commTax,
        commAfter: incomeStats.commAfter,
        mktBefore: incomeStats.mktBefore,
        mktTax: incomeStats.mktTax,
        mktAfter: incomeStats.mktAfter,
        loading: incomeStats.loading,
        totalIncome: incomeStats.totalIncome,
      };
    }

    let collected = new Decimal(0);
    let grossAll = new Decimal(0);
    for (const r of rows) {
      const amt = toDec(r.amount);
      grossAll = grossAll.add(amt);
      if (r.paymentStatus === "paid") {
        collected = collected.add(amt);
      }
    }
    const outstanding = Decimal.max(0, grossAll.sub(collected));
    const ratio = incomeStats.gross.gt(0)
      ? grossAll.div(incomeStats.gross)
      : new Decimal(1);
    const netAll = incomeStats.net.gt(0)
      ? incomeStats.net.mul(ratio)
      : grossAll;
    const commBefore = netAll.mul(incomeStats.commPct).div(100);
    const commTax = commBefore.mul("0.17");
    const commAfter = commBefore.sub(commTax);
    const mktBefore = netAll.mul(incomeStats.mktPct).div(100);
    const mktTax = mktBefore.mul("0.09");
    const mktAfter = mktBefore.sub(mktTax);
    const tagged = netAll.mul(incomeStats.basePct).div(100);

    return {
      collected,
      outstanding,
      grossAll,
      netAll,
      b2b: incomeStats.b2bComm,
      tagged,
      commBefore,
      commTax,
      commAfter,
      mktBefore,
      mktTax,
      mktAfter,
      loading: incomeStats.loading,
      totalIncome: commAfter.add(mktAfter),
    };
  }, [rows, incomeStats]);

  const totalGrossDisplay =
    rows.length > 0 ? planSummary.grossAll : incomeStats.gross;

  return (
    <div className="p-6 max-w-[1280px] mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <Link
            href="/deals"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground mb-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to deals
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">
            {deal.dealNumber}
          </h1>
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
            onClick={() => setEditOpen(true)}
          >
            <Pencil className="w-3.5 h-3.5 mr-1.5" /> Edit Deal
          </Button>
          {canManage && (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="w-3.5 h-3.5 mr-1.5" /> Delete Deal
            </Button>
          )}
        </div>
      </div>

      {/* Top 2-Column Info + Premium & Income */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">
              Deal Information
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-1">
              <InfoPair
                label="Cover Note #"
                value={deal.coverNoteNumber || "—"}
              />
              <InfoPair label="Policy #" value={deal.policyNumber || "—"} />
              <InfoPair
                label="Deal Type"
                value={
                  <Badge variant="outline" className="capitalize">
                    {deal.dealType}
                  </Badge>
                }
              />
              <InfoPair label="Insurance Company" value={deal.companyName} />
              <InfoPair label="Product" value={deal.typeName} />
              <InfoPair label="Source" value={deal.sourceName} />
              <InfoPair label="Stage" value={deal.stageName} />
              <InfoPair label="Assigned DO" value={deal.doName} />
              <InfoPair label="Team" value={deal.teamName} />
              <InfoPair
                label="Policy Start"
                value={fmtDate(deal.policyStartDate)}
              />
              <InfoPair label="Policy End" value={fmtDate(deal.policyEndDate)} />
              <InfoPair
                label="Gross Premium"
                value={fmtPKR(totalGrossDisplay.toNumber())}
              />
            </div>
            {deal.notes && (
              <div className="mt-4 pt-3 border-t border-border text-sm">
                <div className="text-xs text-muted-foreground mb-1">Notes</div>
                <p className="text-foreground whitespace-pre-wrap">
                  {deal.notes}
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-1">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">
              Premium &amp; Income
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-0.5">
            <IncomeRow
              label="Gross Premium"
              value={fmtPKR(incomeStats.gross.toNumber())}
            />
            <IncomeRow
              label="Net Premium"
              value={fmtPKR(incomeStats.net.toNumber())}
            />
            <IncomeRow
              label="Tagged Premium (auto)"
              value={fmtPKR(incomeStats.taggedAuto.toNumber())}
              bold
            />
            <IncomeRow
              label="Commission %"
              value={`${incomeStats.commPct.toFixed(2)}%`}
            />
            <IncomeRow
              label="Marketing %"
              value={`${incomeStats.mktPct.toFixed(2)}%`}
            />
            <IncomeRow
              label="Loading"
              value={fmtPKR(incomeStats.loading.toNumber())}
            />
            <IncomeRow
              label="B2B Commission"
              value={fmtPKR(incomeStats.b2bComm.toNumber())}
            />
            <div className="flex items-center justify-between gap-4 py-1 text-sm">
              <span className="text-muted-foreground">
                Name of B2B Commission Taker
              </span>
              <span className="font-medium text-right">
                {deal.b2bTakerName || "—"}
              </span>
            </div>

            <div className="my-2 border-t border-border" />

            <IncomeRow
              label="Commission Before Tax"
              value={fmtPKR(incomeStats.commBefore.toNumber())}
            />
            <IncomeRow
              label="Commission Tax (17%)"
              value={fmtPKR(incomeStats.commTax.toNumber())}
            />
            <IncomeRow
              label="Commission After Tax"
              value={fmtPKR(incomeStats.commAfter.toNumber())}
            />
            <IncomeRow
              label="Marketing Before Tax"
              value={fmtPKR(incomeStats.mktBefore.toNumber())}
            />
            <IncomeRow
              label="Marketing Tax (9%)"
              value={fmtPKR(incomeStats.mktTax.toNumber())}
            />
            <IncomeRow
              label="Marketing After Tax"
              value={fmtPKR(incomeStats.mktAfter.toNumber())}
            />
            <IncomeRow
              label="Total Income"
              value={fmtPKR(incomeStats.totalIncome.toNumber())}
              bold
            />
            <IncomeRow
              label="Income %"
              value={`${incomeStats.incomePct.toFixed(2)}%`}
            />
            <IncomeRow
              label={`Tagged Premium % (base ${incomeStats.basePct.toFixed(0)}%)`}
              value={`${incomeStats.taggedPct.toFixed(2)}%`}
            />
            <IncomeRow
              label="Tagged Premium"
              value={fmtPKR(incomeStats.taggedAuto.toNumber())}
              bold
            />
          </CardContent>
        </Card>
      </div>

      {/* Instalment Plan */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">
            Instalment Plan — {deal.paymentSchedule || "Custom"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {rows.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border text-xs text-muted-foreground">
                  <tr>
                    <th className="text-left pb-2 pr-3 font-medium">
                      Instalment
                    </th>
                    <th className="text-left pb-2 px-3 font-medium">
                      Due Date
                    </th>
                    <th className="text-left pb-2 px-3 font-medium">Amount</th>
                    <th className="text-left pb-2 px-3 font-medium">
                      Payment Status
                    </th>
                    <th className="text-left pb-2 px-3 font-medium">
                      Tagged Month
                    </th>
                    <th className="text-right pb-2 pl-3 font-medium" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((row, idx) => (
                    <tr key={row.id ?? `new-${idx}`} className="align-top">
                      <td className="py-3 pr-3 font-medium whitespace-nowrap">
                        <span className="underline decoration-muted-foreground/40 underline-offset-4">
                          {row.label || `Instalment ${idx + 1}`}
                        </span>
                      </td>
                      <td className="py-3 px-3 min-w-[170px]">
                        <DateField
                          value={row.dueDate}
                          onChange={(d) =>
                            setRows((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, dueDate: d } : item,
                              ),
                            )
                          }
                        />
                      </td>
                      <td className="py-3 px-3 min-w-[200px]">
                        <MoneyInput
                          value={row.amount}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, amount: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          className="text-right tabular-nums"
                        />
                      </td>
                      <td className="py-3 px-3 min-w-[130px]">
                        <Select
                          value={row.paymentStatus}
                          onValueChange={(v) =>
                            setRows((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      paymentStatus:
                                        v as EditableInstalment["paymentStatus"],
                                    }
                                  : item,
                              ),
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
                      <td className="py-3 px-3 text-muted-foreground whitespace-nowrap">
                        {formatTaggedMonth(
                          row.taggedMonth,
                          row.taggedYear,
                          row.dueDate,
                        )}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-muted-foreground hover:text-destructive"
                          onClick={() =>
                            setRows((prev) => prev.filter((_, i) => i !== idx))
                          }
                        >
                          Remove
                        </Button>
                      </td>
                    </tr>
                  ))}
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
                    dueDate: new Date().toISOString().slice(0, 10),
                    amount: "0",
                    paymentStatus: "due",
                    taggedMonth: null,
                    taggedYear: null,
                  },
                ])
              }
            >
              Add Instalment
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={savingPlan}
              onClick={handleSavePlan}
            >
              {savingPlan ? "Saving..." : "Save Instalment Plan"}
            </Button>
          </div>

          <p className="text-xs text-muted-foreground">
            Open any instalment to fill in its premium &amp; commission details
            or mark it Paid — you can also add one or more new instalments
            below.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <SummaryBox
              label="Collected (Paid)"
              value={fmtPKR(planSummary.collected.toNumber())}
            />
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
            <SummaryBox
              label="B2B Commission"
              value={fmtPKR(planSummary.b2b.toNumber())}
            />
            <SummaryBox
              label="Tagged Premium"
              value={fmtPKR(planSummary.tagged.toNumber())}
            />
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
            <SummaryBox
              label="Loading"
              value={fmtPKR(planSummary.loading.toNumber())}
            />
            <SummaryBox
              label="Total Income"
              value={fmtPKR(planSummary.totalIncome.toNumber())}
            />
          </div>
        </CardContent>
      </Card>

      {/* Stage History */}
      {canManage && (
        <Card>
          <CardHeader className="pb-3 flex flex-row items-center gap-2">
            <CardTitle className="text-base font-semibold">
              Stage History
            </CardTitle>
            <Badge variant="secondary" className="text-[11px]">
              Admin &amp; Management
            </Badge>
          </CardHeader>
          <CardContent>
            {stageHistory.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No stage changes recorded yet.
              </p>
            ) : (
              <div className="space-y-2 text-sm">
                {stageHistory.map((h) => (
                  <div
                    key={h.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-b border-border last:border-0"
                  >
                    <div>
                      <span className="text-muted-foreground">
                        {h.fromStageName}
                      </span>{" "}
                      → <span className="font-medium">{h.toStageName}</span>
                      {h.note && (
                        <span className="text-xs text-muted-foreground ml-2">
                          ({h.note})
                        </span>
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
                <th className="text-left px-4 py-2.5 font-medium">Task</th>
                <th className="text-left px-4 py-2.5 font-medium">
                  Assigned To
                </th>
                <th className="text-left px-4 py-2.5 font-medium">Priority</th>
                <th className="text-left px-4 py-2.5 font-medium">Due</th>
                <th className="text-left px-4 py-2.5 font-medium">Status</th>
                <th className="text-left px-4 py-2.5 font-medium">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {tasks.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-2.5 font-medium">{t.title}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">
                    {t.assignedToName}
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={t.priority} />
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">
                    {fmtDate(t.dueDate)}
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={t.status} />
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">
                    {fmtDate(t.createdAt)}
                  </td>
                </tr>
              ))}
              {tasks.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="text-center py-6 text-xs text-muted-foreground"
                  >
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
          <CardTitle className="text-base font-semibold">
            Related Tickets
          </CardTitle>
          <Link
            href={`/tickets/new?dealId=${deal.id}`}
            className="text-xs font-medium text-primary hover:underline"
          >
            + Raise ticket
          </Link>
        </CardHeader>
        <CardContent>
          {tickets.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No tickets linked to this record.
            </p>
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
          <CardTitle className="text-base font-semibold">
            Documents &amp; Receipts
          </CardTitle>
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
                    a.href = `/api/r2/download?dealDocumentId=${doc.id}&download=1`;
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
            <p className="text-xs text-muted-foreground">
              No documents or receipts uploaded yet.
            </p>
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
                      Edit Document or Receipt
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      aria-label={`Delete ${doc.fileName}`}
                      onClick={() =>
                        setDeletingDoc({ id: doc.id, fileName: doc.fileName })
                      }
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
      <EditDealDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        deal={deal}
        lookups={lookups}
        onSaved={() => router.refresh()}
      />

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
          previewUrl={`/api/r2/download?dealDocumentId=${previewDoc.id}`}
          downloadUrl={`/api/r2/download?dealDocumentId=${previewDoc.id}&download=1`}
        />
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
  const [dealType, setDealType] = useState<"fresh" | "renewal">(
    deal.dealType === "renewal" ? "renewal" : "fresh",
  );
  const [coverNoteNumber, setCoverNoteNumber] = useState(
    deal.coverNoteNumber ?? "",
  );
  const [policyNumber, setPolicyNumber] = useState(deal.policyNumber ?? "");
  const [companyId, setCompanyId] = useState(deal.insuranceCompanyId ?? "");
  const [typeId, setTypeId] = useState(deal.insuranceTypeId ?? "");
  const [sourceId, setSourceId] = useState(deal.sourceId ?? "");
  const [doId, setDoId] = useState(deal.assignedDoId ?? "");
  const [tlId, setTlId] = useState(deal.teamLeadId ?? "");
  const [teamId, setTeamId] = useState(deal.teamId ?? "");
  const [startDate, setStartDate] = useState(deal.policyStartDate ?? "");
  const [endDate, setEndDate] = useState(deal.policyEndDate ?? "");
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
      grossPremium: gross.trim() || "0",
      netPremium: net.trim() || "0",
      commissionPercentage: commPct.trim() || "0",
      marketingBudgetPercentage: mktPct.trim() || "0",
      loading: loading.trim() || "0",
      b2bCommission: b2bComm.trim() || "0",
      b2bTakerName: b2bTaker || null,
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
              <Select
                value={dealType}
                onValueChange={(v) => setDealType(v as "fresh" | "renewal")}
              >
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
              <Input
                value={coverNoteNumber}
                onChange={(e) => setCoverNoteNumber(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Policy #</Label>
              <Input
                value={policyNumber}
                onChange={(e) => setPolicyNumber(e.target.value)}
              />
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
              <Input
                value={b2bTaker}
                onChange={(e) => setB2bTaker(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Policy Start</Label>
              <DateField value={startDate} onChange={setStartDate} />
            </div>
            <div className="space-y-1.5">
              <Label>Policy End</Label>
              <DateField value={endDate} onChange={setEndDate} />
            </div>
            <MoneyInput
              label="Gross Premium"
              value={gross}
              onChange={(e) => setGross(e.target.value)}
            />
            <MoneyInput
              label="Net Premium"
              value={net}
              onChange={(e) => setNet(e.target.value)}
            />
            <div className="space-y-1.5">
              <Label>Commission %</Label>
              <Input
                value={commPct}
                onChange={(e) => setCommPct(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Marketing %</Label>
              <Input
                value={mktPct}
                onChange={(e) => setMktPct(e.target.value)}
              />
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
            <Textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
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
            This soft-deletes the deal (preserving audit history). You can
            optionally record a reason below.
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
  const [priority, setPriority] = useState<
    "low" | "medium" | "high" | "urgent"
  >("medium");
  const [dueDate, setDueDate] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await createTaskAction({
      title,
      priority,
      dueDate: dueDate || undefined,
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
    setDueDate("");
    onOpenChange(false);
    onCreated();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Deal Task</DialogTitle>
          <DialogDescription>
            Create a follow-up task linked to this deal.
          </DialogDescription>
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
                onValueChange={(v) =>
                  setPriority(v as "low" | "medium" | "high" | "urgent")
                }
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
              <Label>Due Date</Label>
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
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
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
      toast.success(`Uploaded ${uploadedCount} document(s) to R2.`);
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
          <DialogDescription>
            Files are stored privately in Cloudflare R2 and linked to this deal.
          </DialogDescription>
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
                {files.length} file(s) selected:{" "}
                {files.map((f) => f.name).join(", ")}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy || files.length === 0}>
              {busy ? "Uploading..." : "Upload to R2"}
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
          <DialogTitle>Edit Document or Receipt</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-1.5">
            <Label>File Name</Label>
            <Input
              required
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
            />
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
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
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
            &ldquo;{document.fileName}&rdquo; will be soft-deleted from this
            deal&apos;s active documents.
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
