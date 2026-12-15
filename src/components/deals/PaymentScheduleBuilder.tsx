"use client";

import * as React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { DateField } from "@/components/shared/DateField";
import { Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { sanitizeMoneyInput } from "@/lib/format";

export type PaymentScheduleType = "Monthly" | "Quarterly" | "Bi-Annually" | "Annually" | "Custom";

export interface CustomInstallment {
  dueDate: string;
  amount: string;
}

interface PaymentScheduleBuilderProps {
  scheduleType: PaymentScheduleType;
  onScheduleTypeChange: (type: PaymentScheduleType) => void;
  customInstallments: CustomInstallment[];
  onCustomInstallmentsChange: (installments: CustomInstallment[]) => void;
  totalAmount: string;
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

/**
 * PaymentScheduleBuilder: UI for selecting and building payment schedules.
 * Supports Monthly/Quarterly/Bi-Annual auto-generation and Custom manual entry.
 *
 * UI Invariance: Matches existing card, label, button styling.
 * Best Practice: Real-time validation of custom installment totals.
 */
export function PaymentScheduleBuilder({
  scheduleType,
  onScheduleTypeChange,
  customInstallments,
  onCustomInstallmentsChange,
  totalAmount,
  policyStartDate,
  disabled = false,
}: PaymentScheduleBuilderProps) {
  const isCustom = scheduleType === "Custom";

  const handleAddCustom = () => {
    onCustomInstallmentsChange([...customInstallments, { dueDate: "", amount: "0" }]);
  };

  const handleRemoveCustom = (index: number) => {
    onCustomInstallmentsChange(customInstallments.filter((_, i) => i !== index));
  };

  const handleUpdateCustom = (index: number, field: keyof CustomInstallment, value: string) => {
    onCustomInstallmentsChange(
      customInstallments.map((ins, i) => (i === index ? { ...ins, [field]: value } : ins)),
    );
  };

  const customSum = React.useMemo(() => {
    return customInstallments.reduce((sum, ins) => sum + (parseFloat(ins.amount) || 0), 0);
  }, [customInstallments]);

  const totalExpected = parseFloat(totalAmount) || 0;
  const customDifference = customSum - totalExpected;
  const customIsValid = Math.abs(customDifference) < 0.01;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Payment Schedule</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <Label>Schedule Type</Label>
          <SearchableSelect
            options={SCHEDULE_OPTIONS}
            value={scheduleType}
            onValueChange={(v) => onScheduleTypeChange(v as PaymentScheduleType)}
            disabled={disabled}
            placeholder="Select payment schedule..."
          />
          <p className="text-xs text-muted-foreground">
            {isCustom
              ? "Define your own installment dates and amounts"
              : "Installments will be auto-generated with even distribution"}
          </p>
        </div>

        {isCustom && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-medium">Custom Installments</Label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAddCustom}
                disabled={disabled}
              >
                <Plus className="w-4 h-4 mr-1" />
                Add Installment
              </Button>
            </div>

            {customInstallments.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-4 border border-dashed rounded-md">
                No installments yet. Click "Add Installment" to begin.
              </p>
            )}

            {customInstallments.map((ins, i) => (
              <div key={i} className="grid grid-cols-12 gap-2 items-start">
                <div className="col-span-1 flex items-center justify-center pt-9">
                  <span className="text-xs font-medium text-muted-foreground">#{i + 1}</span>
                </div>
                <div className="col-span-5 space-y-1.5">
                  <Label htmlFor={`ins-date-${i}`} className="text-xs">
                    Due Date
                  </Label>
                  <DateField
                    value={ins.dueDate}
                    onChange={(v) => handleUpdateCustom(i, "dueDate", v)}
                    disabled={disabled}
                  />
                </div>
                <div className="col-span-5 space-y-1.5">
                  <Label htmlFor={`ins-amount-${i}`} className="text-xs">
                    Amount (PKR)
                  </Label>
                  <Input
                    id={`ins-amount-${i}`}
                    type="text"
                    inputMode="decimal"
                    value={ins.amount}
                    onChange={(e) =>
                      handleUpdateCustom(i, "amount", sanitizeMoneyInput(e.target.value))
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="col-span-1 flex items-center justify-center pt-9">
                  <Button
                    type="button"
                    size="icon"
                    aria-label="Remove instalment"
                    variant="ghost"
                    onClick={() => handleRemoveCustom(i)}
                    disabled={disabled}
                    className="h-9 w-9 text-destructive hover:text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            ))}

            {customInstallments.length > 0 && (
              <div
                className={cn(
                  "rounded-md border p-3 space-y-1 text-sm",
                  customIsValid
                    ? "bg-emerald-50 border-emerald-200 dark:bg-emerald-950 dark:border-emerald-800"
                    : "bg-amber-50 border-amber-200 dark:bg-amber-950 dark:border-amber-800",
                )}
              >
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Total Installments:</span>
                  <span className="font-semibold tabular-nums">
                    PKR{" "}
                    {customSum.toLocaleString("en-PK", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Expected (Gross Premium):</span>
                  <span className="font-semibold tabular-nums">
                    PKR{" "}
                    {totalExpected.toLocaleString("en-PK", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </div>
                <div className="flex justify-between pt-1 border-t">
                  <span className="text-muted-foreground">Difference:</span>
                  <span
                    className={cn(
                      "font-semibold tabular-nums",
                      customIsValid
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-amber-600 dark:text-amber-400",
                    )}
                  >
                    {customDifference >= 0 ? "+" : ""}
                    {customDifference.toLocaleString("en-PK", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </div>
                {!customIsValid && (
                  <p className="text-xs text-amber-600 dark:text-amber-400 pt-1">
                    ⚠️ Installment total must match Net Premium before saving.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {!isCustom && scheduleType !== "Annually" && (() => {
          const count =
            scheduleType === "Monthly"
              ? 12
              : scheduleType === "Quarterly"
                ? 4
                : scheduleType === "Bi-Annually"
                  ? 2
                  : 1;
          const labels =
            count === 12
              ? Array.from({ length: 12 }, (_, idx) => `Month ${idx + 1}`)
              : count === 4
                ? ["1st Quarter", "2nd Quarter", "3rd Quarter", "4th Quarter"]
                : ["1st Half", "2nd Half"];
          const monthStep = 12 / count;
          const baseStart = new Date((policyStartDate || new Date().toISOString().slice(0, 10)) + "T00:00:00");
          const per = Math.floor((totalExpected / count) * 100) / 100;
          const rem = Math.round((totalExpected - per * (count - 1)) * 100) / 100;
          return (
            <div className="rounded-lg border overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 text-muted-foreground border-b">
                  <tr>
                    <th className="text-left py-2 px-3 font-medium">Instalment</th>
                    <th className="text-left py-2 px-3 font-medium">Due Date</th>
                    <th className="text-right py-2 px-3 font-medium">Amount Due (PKR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {labels.map((label, idx) => {
                    const d = new Date(baseStart);
                    d.setMonth(d.getMonth() + Math.round(idx * monthStep));
                    const amt = idx === count - 1 ? rem : per;
                    return (
                      <tr key={label}>
                        <td className="py-2 px-3 font-medium">{label}</td>
                        <td className="py-2 px-3 text-muted-foreground tabular-nums">
                          {Number.isNaN(d.getTime()) ? "—" : d.toISOString().slice(0, 10)}
                        </td>
                        <td className="py-2 px-3 text-right font-semibold tabular-nums">
                          {amt.toLocaleString("en-PK", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })()}
      </CardContent>
    </Card>
  );
}
