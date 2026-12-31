"use client";

import * as React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { DateField } from "@/components/shared/DateField";
import { Plus, Trash2 } from "lucide-react";
import Decimal from "decimal.js";
import { calculateDealFinancials } from "@/lib/calc";
import { fmtPKR, sanitizeMoneyInput } from "@/lib/format";
import { normalizeMoneyForSubmit, parseMoneyAmount } from "@/lib/money";
import { todayInKarachi } from "@/lib/notifications";
import { planCollectedTotal, planDueTotal, planOutstandingTotal } from "@/lib/installments";
import { deriveTaggedPeriod, formatTaggedPeriod } from "@/lib/tagged-period";

export type PaymentScheduleType = "Monthly" | "Quarterly" | "Bi-Annually" | "Annually" | "Custom";

export interface CustomInstallment {
  /** Present for rows that already exist in the saved plan. */
  id?: string;
  label?: string;
  dueDate: string;
  amount: string;
  paidDate?: string;
  paidAmount?: string;
  paymentStatus?: "due" | "paid" | "partial" | "overdue";
  taggedMonth?: number | null;
  taggedYear?: number | null;
  /** True when the user explicitly chose the Tag Month for this row. */
  taggedManually?: boolean;
  grossPremium?: string;
  netPremium?: string;
  commissionPercentage?: string;
  marketingBudgetPercentage?: string;
  loading?: string;
  b2bCommission?: string;
  b2bCommissionType?: "fixed" | "percentage";
  b2bCommissionPercentage?: string;
  b2bTakerName?: string;
  underwrittenAmount?: string;
  receiptUrl?: string;
  paymentDestination?: "company" | "insurance_company";
  paymentMode?: string;
  transactionReference?: string;
  paymentRemarks?: string;
  receiptFile?: File | null;
}

interface PaymentScheduleBuilderProps {
  scheduleType: PaymentScheduleType;
  onScheduleTypeChange: (type: PaymentScheduleType) => void;
  customInstallments: CustomInstallment[];
  onCustomInstallmentsChange: (installments: CustomInstallment[]) => void;
  totalAmount: string;
  underwrittenPremium?: string;
  onUnderwrittenPremiumChange?: (val: string) => void;
  canSeeFullCalculations?: boolean;
  basePercentage?: string;
  policyStartDate: string;
  disabled?: boolean;
}

const SCHEDULE_OPTIONS = [
  { value: "Monthly", label: "Monthly (12 installments)" },
  { value: "Quarterly", label: "Quarterly (4 installments)" },
  { value: "Bi-Annually", label: "Bi-Annually (2 installments)" },
  { value: "Annually", label: "Annually (1 payment)" },
  { value: "Custom", label: "Custom Schedule" },
];

function addMonthsIso(baseIso: string, months: number): string {
  const base = baseIso ? new Date(`${baseIso.slice(0, 10)}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return todayInKarachi();
  const d = new Date(base.getFullYear(), base.getMonth() + months, base.getDate());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function buildAutoRows(
  scheduleType: PaymentScheduleType,
  totalAmount: string,
  policyStartDate: string,
): CustomInstallment[] {
  const count =
    scheduleType === "Monthly"
      ? 12
      : scheduleType === "Quarterly"
        ? 4
        : scheduleType === "Bi-Annually"
          ? 2
          : 0;
  if (count === 0) return [];

  const stepMonths = scheduleType === "Monthly" ? 1 : scheduleType === "Quarterly" ? 3 : 6;
  const total = parseMoneyAmount(totalAmount, 4) ?? new Decimal(0);
  const perInstallment = total.div(count).toDecimalPlaces(2, Decimal.ROUND_DOWN);
  const baseStart = policyStartDate || todayInKarachi();

  const labels =
    scheduleType === "Quarterly"
      ? ["1st Quarter", "2nd Quarter", "3rd Quarter", "4th Quarter"]
      : scheduleType === "Bi-Annually"
        ? ["1st Half", "2nd Half"]
        : Array.from({ length: count }, (_, i) => `Month ${i + 1}`);

  return Array.from({ length: count }, (_, i) => {
    const amt =
      i === count - 1 && total.gt(0)
        ? Decimal.max(
            new Decimal(0),
            total.minus(perInstallment.times(count - 1)),
          ).toFixed(2)
        : perInstallment.toFixed(2);
    return {
      label: labels[i],
      dueDate: addMonthsIso(baseStart, i * stepMonths),
      amount: amt,
      paidDate: "",
      paidAmount: "0",
      paymentStatus: "due" as const,
    };
  });
}

function formatRowTaggedMonth(
  row: Pick<CustomInstallment, "paidDate" | "paymentStatus" | "taggedMonth" | "taggedYear">,
): string {
  if (row.paymentStatus !== "paid") return "-";
  if (row.taggedMonth && row.taggedYear) {
    return formatTaggedPeriod(`${row.taggedYear}-${String(row.taggedMonth).padStart(2, "0")}-01`, "-");
  }
  return formatTaggedPeriod(row.paidDate, "-");
}

function rowTagValue(
  row: Pick<CustomInstallment, "paidDate" | "paymentStatus" | "taggedMonth" | "taggedYear">,
): string {
  if (row.paymentStatus !== "paid") return "";
  if (row.taggedMonth && row.taggedYear) {
    return `${row.taggedYear}-${String(row.taggedMonth).padStart(2, "0")}`;
  }
  return (row.paidDate || "").slice(0, 7);
}

export function PaymentScheduleBuilder({
  scheduleType,
  onScheduleTypeChange,
  customInstallments,
  onCustomInstallmentsChange,
  totalAmount,
  underwrittenPremium = "",
  onUnderwrittenPremiumChange,
  canSeeFullCalculations = false,
  basePercentage = "13",
  policyStartDate,
  disabled = false,
}: PaymentScheduleBuilderProps) {
  const isCustom = scheduleType === "Custom";
  const [expandedIdx, setExpandedIdx] = React.useState<number | null>(0);

  // The effect below must read the latest rows without re-running every time a
  // payment field is edited (that would rebuild the rows it is looking at).
  const rowsRef = React.useRef(customInstallments);
  rowsRef.current = customInstallments;
  const lastPolicyStartRef = React.useRef(policyStartDate);

  // Auto-populate period heads for Quarterly / Bi-Annually / Monthly when the
  // schedule or Policy Start Date changes, while preserving entered values.
  React.useEffect(() => {
    const current = rowsRef.current;
    const startChanged = lastPolicyStartRef.current !== policyStartDate;
    lastPolicyStartRef.current = policyStartDate;

    if (scheduleType === "Annually") return;
    if (scheduleType === "Custom") {
      if (current.length === 0) {
        onCustomInstallmentsChange([
          {
            label: "Instalment 1",
            dueDate: policyStartDate || todayInKarachi(),
            amount: totalAmount || "0",
            paidDate: "",
            paidAmount: "0",
            paymentStatus: "due",
          },
        ]);
      }
      return;
    }

    const expectedCount = scheduleType === "Monthly" ? 12 : scheduleType === "Quarterly" ? 4 : 2;
    const generated = buildAutoRows(scheduleType, totalAmount, policyStartDate);

    if (current.length === expectedCount) {
      if (!startChanged) return;
      onCustomInstallmentsChange(
        current.map((prev, i) => ({
          ...prev,
          dueDate: generated[i]?.dueDate ?? prev.dueDate,
        })),
      );
      return;
    }

    onCustomInstallmentsChange(
      generated.map((row, i) => {
        const prev = current[i];
        if (!prev) return row;
        return {
          ...prev,
          label: row.label,
          dueDate: row.dueDate,
          amount: parseFloat(prev.amount || "0") > 0 ? prev.amount : row.amount,
        };
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scheduleType, policyStartDate, totalAmount]);

  const handleAddCustom = () => {
    onCustomInstallmentsChange([
      ...customInstallments,
      {
        label: `Instalment ${customInstallments.length + 1}`,
        dueDate: "",
        amount: "0",
        paidDate: "",
        paidAmount: "0",
        paymentStatus: "due",
      },
    ]);
  };

  const handleRemoveRow = (index: number) => {
    onCustomInstallmentsChange(customInstallments.filter((_, i) => i !== index));
  };

  const handleUpdateRow = (index: number, patch: Partial<CustomInstallment>) => {
    onCustomInstallmentsChange(
      customInstallments.map((ins, i) => (i === index ? { ...ins, ...patch } : ins)),
    );
  };

  const handleStatusChange = (index: number, nextStatus: "due" | "paid") => {
    const row = customInstallments[index];
    if (!row) return;
    if (nextStatus === "paid") {
      const paidAmt = parseFloat(row.paidAmount || "0") > 0 ? row.paidAmount : row.amount;
      const derived = deriveTaggedPeriod(row.paidDate);
      const tagPatch = row.taggedManually
        ? {}
        : { taggedMonth: derived.taggedMonth, taggedYear: derived.taggedYear };
      handleUpdateRow(index, {
        paymentStatus: "paid",
        paidAmount: paidAmt || "0",
        ...tagPatch,
      });
    } else {
      handleUpdateRow(index, {
        paymentStatus: "due",
        paidDate: "",
        paidAmount: "0",
        taggedMonth: null,
        taggedYear: null,
        taggedManually: false,
      });
    }
  };

  const handlePaidDateChange = (index: number, nextDate: string) => {
    const row = customInstallments[index];
    if (!row) return;
    const nextStatus = nextDate ? "paid" : row.paymentStatus;
    if (row.taggedManually) {
      handleUpdateRow(index, {
        paidDate: nextDate,
        paymentStatus: nextStatus,
        paidAmount:
          nextDate && !(parseFloat(row.paidAmount || "0") > 0) ? row.amount : row.paidAmount,
      });
      return;
    }
    const derived = nextDate && nextStatus === "paid"
      ? deriveTaggedPeriod(nextDate)
      : { taggedMonth: null, taggedYear: null };
    handleUpdateRow(index, {
      paidDate: nextDate,
      paymentStatus: nextStatus,
      paidAmount:
        nextDate && !(parseFloat(row.paidAmount || "0") > 0) ? row.amount : row.paidAmount,
      taggedMonth: derived.taggedMonth,
      taggedYear: derived.taggedYear,
      taggedManually: false,
    });
  };

  const handleTagMonthChange = (index: number, value: string) => {
    const row = customInstallments[index];
    if (!row) return;
    if (value && value.length >= 7) {
      handleUpdateRow(index, {
        taggedMonth: Number(value.slice(5, 7)),
        taggedYear: Number(value.slice(0, 4)),
        taggedManually: true,
      });
      return;
    }
    const derived = deriveTaggedPeriod(row.paidDate);
    handleUpdateRow(index, {
      taggedMonth: derived.taggedMonth,
      taggedYear: derived.taggedYear,
      taggedManually: false,
    });
  };

  const summary = React.useMemo(() => {
    // Shared helpers: partial rows count what was received, paid rows without
    // an amount count in full, and collected is capped at the amount due.
    const totalDue = planDueTotal(customInstallments).toNumber();
    const totalPaid = planCollectedTotal(customInstallments).toNumber();
    const outstanding = planOutstandingTotal(customInstallments).toNumber();
    return { totalDue, totalPaid, outstanding };
  }, [customInstallments]);

  const handleUnderwrittenChange = (raw: string) => {
    const clean = sanitizeMoneyInput(raw);
    onUnderwrittenPremiumChange?.(clean);
    const total = parseMoneyAmount(clean, 4) ?? new Decimal(0);
    const count = customInstallments.length;
    if (count > 0) {
      const perPeriod = total.div(count).toDecimalPlaces(2, Decimal.ROUND_DOWN);
      onCustomInstallmentsChange(
        customInstallments.map((ins, i) => {
          const amt =
            i === count - 1 && total.gt(0)
              ? Decimal.max(new Decimal(0), total.minus(perPeriod.times(count - 1))).toFixed(2)
              : perPeriod.toFixed(2);
          return { ...ins, amount: amt };
        }),
      );
    }
  };

  const liveTotals = React.useMemo(() => {
    let gross = new Decimal(0);
    let net = new Decimal(0);
    let loading = new Decimal(0);
    let commBefore = new Decimal(0);
    let commTax = new Decimal(0);
    let commAfter = new Decimal(0);
    let mktBefore = new Decimal(0);
    let mktTax = new Decimal(0);
    let mktAfter = new Decimal(0);
    let totalIncome = new Decimal(0);
    let tagged = new Decimal(0);

    for (const row of customInstallments) {
      const g = normalizeMoneyForSubmit(row.grossPremium, "0");
      const n = normalizeMoneyForSubmit(row.netPremium, "0");
      const ld = normalizeMoneyForSubmit(row.loading, "0");
      const cp = normalizeMoneyForSubmit(row.commissionPercentage, "0");
      const mp = normalizeMoneyForSubmit(row.marketingBudgetPercentage, "0");
      const b2b = normalizeMoneyForSubmit(row.b2bCommission, "0");
      const gDec = parseMoneyAmount(g, 4) ?? new Decimal(0);
      gross = gross.plus(gDec);
      net = net.plus(parseMoneyAmount(n, 4) ?? new Decimal(0));
      const ldDec = parseMoneyAmount(ld, 4) ?? new Decimal(0);
      loading = loading.plus(ldDec);
      const b2bDec = parseMoneyAmount(b2b, 4) ?? new Decimal(0);
      if (gDec.gt(0) || ldDec.gt(0) || b2bDec.gt(0)) {
        const c = calculateDealFinancials({
          gross_premium: g,
          net_premium: n,
          commission_percentage: cp,
          marketing_budget_percentage: mp,
          loading: ld,
          b2b_commission: b2b,
          base_percentage: Number(basePercentage) || 13,
        });
        commBefore = commBefore.plus(c.commission_before_tax);
        commTax = commTax.plus(c.commission_tax);
        commAfter = commAfter.plus(c.commission_after_tax);
        mktBefore = mktBefore.plus(c.marketing_before_tax);
        mktTax = mktTax.plus(c.marketing_tax);
        mktAfter = mktAfter.plus(c.marketing_after_tax);
        totalIncome = totalIncome.plus(c.total_income);
        tagged = tagged.plus(c.tagged_premium);
      }
    }

    return {
      gross: gross.toNumber(),
      net: net.toNumber(),
      loading: loading.toNumber(),
      commBefore: commBefore.toNumber(),
      commTax: commTax.toNumber(),
      commAfter: commAfter.toNumber(),
      mktBefore: mktBefore.toNumber(),
      mktTax: mktTax.toNumber(),
      mktAfter: mktAfter.toNumber(),
      totalIncome: totalIncome.toNumber(),
      tagged: tagged.toNumber(),
      underwritten: (parseMoneyAmount(underwrittenPremium, 4) ?? new Decimal(0)).toNumber(),
    };
  }, [customInstallments, underwrittenPremium, basePercentage]);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
        <div>
          <CardTitle className="text-base">{scheduleType} Instalment Plan</CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            Mark any period Paid with its Paid Date to count it as collected; unpaid periods stay in
            Outstanding.
          </p>
        </div>
        {isCustom && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleAddCustom}
            disabled={disabled}
          >
            <Plus className="w-4 h-4 mr-1" />
            Add Instalment
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
          <div className="space-y-1.5">
            <Label className="text-xs">Schedule Type</Label>
            <SearchableSelect
              options={SCHEDULE_OPTIONS}
              value={scheduleType}
              onValueChange={(v) => onScheduleTypeChange(v as PaymentScheduleType)}
              disabled={disabled}
              placeholder="Select payment schedule..."
            />
          </div>
          {onUnderwrittenPremiumChange && (
            <div className="space-y-1.5">
              <Label htmlFor="psb-underwritten" className="text-xs">
                Underwritten Business (Underwritten Premium)
              </Label>
              <Input
                id="psb-underwritten"
                type="text"
                inputMode="decimal"
                placeholder="0"
                className="text-right tabular-nums"
                value={underwrittenPremium}
                onChange={(e) => handleUnderwrittenChange(e.target.value)}
                disabled={disabled}
              />
              <p className="text-[11px] text-muted-foreground">
                Divided evenly across the {customInstallments.length} periods as the amount due.
              </p>
            </div>
          )}
        </div>

        <div className="border rounded-md overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/50 border-b">
              <tr>
                <th className="text-left p-2.5">Instalment</th>
                <th className="text-left p-2.5">Due Date</th>
                <th className="text-right p-2.5">Amount Due</th>
                <th className="text-left p-2.5">Paid Date</th>
                <th className="text-left p-2.5">Tagged Month</th>
                <th className="text-right p-2.5">Paid Amount</th>
                <th className="text-left p-2.5">Status</th>
                {isCustom && <th className="p-2.5" />}
              </tr>
            </thead>
            <tbody>
              {customInstallments.map((row, idx) => {
                const isOpen = expandedIdx === idx;
                return (
                  <React.Fragment key={idx}>
                    <tr className="border-t">
                      <td className="p-2 font-medium whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setExpandedIdx(isOpen ? null : idx)}
                          className="underline decoration-dotted underline-offset-4 hover:text-primary inline-flex items-center gap-1"
                        >
                          <span>{row.label || `Instalment ${idx + 1}`}</span>
                          <span className="text-[10px]">{isOpen ? "▾" : "▸"}</span>
                        </button>
                      </td>
                      <td className="p-2 min-w-[140px]">
                        <DateField
                          value={row.dueDate}
                          onChange={(v) => {
                            if (
                              idx === 0 &&
                              v &&
                              (scheduleType === "Monthly" ||
                                scheduleType === "Quarterly" ||
                                scheduleType === "Bi-Annually")
                            ) {
                              const step =
                                scheduleType === "Monthly"
                                  ? 1
                                  : scheduleType === "Quarterly"
                                    ? 3
                                    : 6;
                              onCustomInstallmentsChange(
                                customInstallments.map((ins, i) => ({
                                  ...ins,
                                  dueDate: i === 0 ? v : addMonthsIso(v, i * step),
                                })),
                              );
                            } else {
                              handleUpdateRow(idx, { dueDate: v });
                            }
                          }}
                          disabled={disabled}
                        />
                      </td>
                      <td className="p-2 min-w-[115px]">
                        <Input
                          className="h-8 text-right tabular-nums"
                          value={row.amount}
                          onChange={(e) =>
                            handleUpdateRow(idx, {
                              amount: sanitizeMoneyInput(e.target.value),
                            })
                          }
                          disabled={disabled}
                        />
                      </td>
                      <td className="p-2 min-w-[140px]">
                        <DateField
                          value={row.paidDate || ""}
                          onChange={(v) => handlePaidDateChange(idx, v)}
                          disabled={disabled}
                          placeholder="Paid date"
                        />
                      </td>
                      <td className="p-2 min-w-[130px]">
                        <Input
                          type="month"
                          className="h-8 text-xs"
                          value={rowTagValue(row)}
                          onChange={(e) => handleTagMonthChange(idx, e.target.value)}
                          disabled={disabled || row.paymentStatus !== "paid"}
                          aria-label={`Tag Month for ${row.label || `Instalment ${idx + 1}`}`}
                        />
                      </td>
                      <td className="p-2 min-w-[115px]">
                        <Input
                          className="h-8 text-right tabular-nums"
                          value={row.paidAmount || "0"}
                          onChange={(e) => {
                            const clean = sanitizeMoneyInput(e.target.value);
                            const num = parseFloat(clean) || 0;
                            const nextStatus = num > 0 ? "paid" : "due";
                            const tagPatch =
                              num <= 0
                                ? {
                                    taggedMonth: null,
                                    taggedYear: null,
                                    taggedManually: false,
                                  }
                                : row.taggedManually || row.paymentStatus === "paid"
                                  ? {}
                                  : deriveTaggedPeriod(row.paidDate);
                            handleUpdateRow(idx, {
                              paidAmount: clean,
                              paymentStatus: nextStatus,
                              paidDate: num > 0 ? row.paidDate || "" : "",
                              ...tagPatch,
                            });
                          }}
                          disabled={disabled}
                        />
                      </td>
                      <td className="p-2 min-w-[100px]">
                        <Select
                          value={row.paymentStatus || "due"}
                          onValueChange={(v) => handleStatusChange(idx, v as "due" | "paid")}
                          disabled={disabled}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="due">Due</SelectItem>
                            <SelectItem value="paid">Paid</SelectItem>
                          </SelectContent>
                        </Select>
                      </td>
                      {isCustom && (
                        <td className="p-2 text-right">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-destructive"
                            disabled={disabled || customInstallments.length <= 1}
                            onClick={() => handleRemoveRow(idx)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      )}
                    </tr>
                    {isOpen && (
                      <tr className="border-t bg-muted/20">
                        <td colSpan={isCustom ? 8 : 7} className="p-4 space-y-4">
                          <div>
                            <div className="text-xs font-semibold mb-2">
                              {row.label || `Instalment ${idx + 1}`} — Premium &amp; Commission
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5">
                              <div className="space-y-1">
                                <Label className="text-[11px]">Gross Premium (PKR)</Label>
                                <Input
                                  className="h-8 text-right tabular-nums"
                                  value={row.grossPremium ?? row.amount}
                                  onChange={(e) => {
                                    const val = sanitizeMoneyInput(e.target.value);
                                    handleUpdateRow(idx, {
                                      grossPremium: val,
                                      amount: val,
                                    });
                                  }}
                                  disabled={disabled}
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-[11px]">Net Premium (PKR)</Label>
                                <Input
                                  className="h-8 text-right tabular-nums"
                                  value={row.netPremium ?? ""}
                                  onChange={(e) =>
                                    handleUpdateRow(idx, {
                                      netPremium: sanitizeMoneyInput(e.target.value),
                                    })
                                  }
                                  disabled={disabled}
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-[11px]">Commission %</Label>
                                <Input
                                  className="h-8 text-right tabular-nums"
                                  value={row.commissionPercentage ?? ""}
                                  onChange={(e) =>
                                    handleUpdateRow(idx, {
                                      commissionPercentage: sanitizeMoneyInput(e.target.value),
                                    })
                                  }
                                  disabled={disabled}
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-[11px]">Marketing Budget %</Label>
                                <Input
                                  className="h-8 text-right tabular-nums"
                                  value={row.marketingBudgetPercentage ?? ""}
                                  onChange={(e) =>
                                    handleUpdateRow(idx, {
                                      marketingBudgetPercentage: sanitizeMoneyInput(e.target.value),
                                    })
                                  }
                                  disabled={disabled}
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-[11px]">Loading (PKR)</Label>
                                <Input
                                  className="h-8 text-right tabular-nums"
                                  value={row.loading ?? ""}
                                  onChange={(e) =>
                                    handleUpdateRow(idx, {
                                      loading: sanitizeMoneyInput(e.target.value),
                                    })
                                  }
                                  disabled={disabled}
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-[11px]">B2B Commission</Label>
                                <Input
                                  className="h-8 text-right tabular-nums"
                                  value={row.b2bCommission ?? ""}
                                  onChange={(e) =>
                                    handleUpdateRow(idx, {
                                      b2bCommission: sanitizeMoneyInput(e.target.value),
                                    })
                                  }
                                  disabled={disabled}
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-[11px]">Payment Destination</Label>
                                <Select
                                  value={row.paymentDestination ?? "company"}
                                  onValueChange={(v) =>
                                    handleUpdateRow(idx, {
                                      paymentDestination: v as "company" | "insurance_company",
                                    })
                                  }
                                  disabled={disabled}
                                >
                                  <SelectTrigger className="h-8 text-xs">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="company">Paid to Company</SelectItem>
                                    <SelectItem value="insurance_company">
                                      Direct to Insurance Co.
                                    </SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                            </div>
                          </div>

                          <div className="border-t pt-3">
                            <div className="text-xs font-semibold mb-2">
                              {row.label || `Instalment ${idx + 1}`} — Payment Collection Details
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                              <div className="space-y-1">
                                <Label className="text-[11px]">Payment Method</Label>
                                <Select
                                  value={row.paymentMode || ""}
                                  onValueChange={(v) => handleUpdateRow(idx, { paymentMode: v })}
                                  disabled={disabled}
                                >
                                  <SelectTrigger className="h-8 text-xs">
                                    <SelectValue placeholder="Select method..." />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                                    <SelectItem value="cheque">Cheque</SelectItem>
                                    <SelectItem value="cash">Cash</SelectItem>
                                    <SelectItem value="online">Online / Card</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="space-y-1">
                                <Label className="text-[11px]">Payment Receive Date</Label>
                                <DateField
                                  value={row.paidDate || ""}
                                  onChange={(v) =>
                                    handleUpdateRow(idx, {
                                      paidDate: v,
                                      paymentStatus: v ? "paid" : row.paymentStatus,
                                      paidAmount:
                                        v && !(parseFloat(row.paidAmount || "0") > 0)
                                          ? row.grossPremium || row.amount
                                          : row.paidAmount,
                                      ...(row.taggedManually
                                        ? {}
                                        : {
                                            ...deriveTaggedPeriod(v),
                                            taggedManually: false,
                                          }),
                                    })
                                  }
                                  disabled={disabled}
                                  placeholder="Receive date"
                                />
                                <p className="text-[10px] text-muted-foreground">
                                  Tagged Month: {formatRowTaggedMonth(row)}
                                </p>
                              </div>
                              <div className="space-y-1">
                                <Label className="text-[11px]">Transaction / Cheque Ref</Label>
                                <Input
                                  className="h-8 text-xs font-mono"
                                  value={row.transactionReference ?? ""}
                                  onChange={(e) =>
                                    handleUpdateRow(idx, { transactionReference: e.target.value })
                                  }
                                  placeholder="TID / Cheque no."
                                  disabled={disabled}
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-[11px]">Payment Remarks</Label>
                                <Input
                                  className="h-8 text-xs"
                                  value={row.paymentRemarks ?? ""}
                                  onChange={(e) =>
                                    handleUpdateRow(idx, { paymentRemarks: e.target.value })
                                  }
                                  placeholder="Collection remarks..."
                                  disabled={disabled}
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-[11px]">Payment Receipt</Label>
                                <Input
                                  type="file"
                                  accept="image/*,.pdf"
                                  className="h-8 text-xs cursor-pointer"
                                  disabled={disabled}
                                  onChange={(e) =>
                                    handleUpdateRow(idx, {
                                      receiptFile: e.target.files?.[0] ?? null,
                                    })
                                  }
                                />
                                {row.receiptFile && (
                                  <p className="text-[10px] text-muted-foreground truncate">
                                    {row.receiptFile.name}
                                  </p>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg border bg-muted/30 p-3 text-xs">
          <div>
            <div className="text-muted-foreground">Total Scheduled</div>
            <div className="text-sm font-semibold tabular-nums">{fmtPKR(summary.totalDue)}</div>
          </div>
          <div>
            <div className="text-muted-foreground">Collected (Paid)</div>
            <div className="text-sm font-semibold tabular-nums text-emerald-700">
              {fmtPKR(summary.totalPaid)}
            </div>
          </div>
          <div>
            <div className="text-muted-foreground">Outstanding</div>
            <div className="text-sm font-semibold tabular-nums text-amber-700">
              {fmtPKR(summary.outstanding)}
            </div>
          </div>
        </div>

        <div className="rounded-lg border bg-card p-4 space-y-2.5 text-xs">
          <div className="text-sm font-semibold">
            {canSeeFullCalculations
              ? `Premium & Commission — total of the ${customInstallments.length} periods`
              : `Tagged Business — total of the ${customInstallments.length} periods`}
          </div>
          {canSeeFullCalculations ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-2">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Gross Premium</span>
                <span className="font-medium tabular-nums">{fmtPKR(liveTotals.gross)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Net Premium</span>
                <span className="font-medium tabular-nums">{fmtPKR(liveTotals.net)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Loading</span>
                <span className="font-medium tabular-nums">{fmtPKR(liveTotals.loading)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Commission Before Tax</span>
                <span className="font-medium tabular-nums">{fmtPKR(liveTotals.commBefore)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Marketing Before Tax</span>
                <span className="font-medium tabular-nums">{fmtPKR(liveTotals.mktBefore)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Commission Tax (17%)</span>
                <span className="font-medium tabular-nums">{fmtPKR(liveTotals.commTax)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Marketing Tax (9%)</span>
                <span className="font-medium tabular-nums">{fmtPKR(liveTotals.mktTax)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Commission After Tax</span>
                <span className="font-medium tabular-nums">{fmtPKR(liveTotals.commAfter)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Marketing After Tax</span>
                <span className="font-medium tabular-nums">{fmtPKR(liveTotals.mktAfter)}</span>
              </div>
              <div className="flex justify-between font-semibold">
                <span>Total Income</span>
                <span className="tabular-nums">{fmtPKR(liveTotals.totalIncome)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Underwritten Premium</span>
                <span className="font-medium tabular-nums">{fmtPKR(liveTotals.underwritten)}</span>
              </div>
              <div className="flex justify-between font-semibold">
                <span>Tagged Premium</span>
                <span className="tabular-nums">{fmtPKR(liveTotals.tagged)}</span>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-2">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Underwritten Premium</span>
                <span className="font-medium tabular-nums">{fmtPKR(liveTotals.underwritten)}</span>
              </div>
              <div className="flex justify-between font-semibold">
                <span>Tagged Premium</span>
                <span className="tabular-nums">{fmtPKR(liveTotals.tagged)}</span>
              </div>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
