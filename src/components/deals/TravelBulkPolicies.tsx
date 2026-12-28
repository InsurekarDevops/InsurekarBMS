"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Plus, Trash2, AlertCircle, Upload } from "lucide-react";
import { recordTravelExcessAction } from "@/actions/travel-excess.actions";
import { parseTravelWorkbook } from "@/lib/travel-import";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { sanitizeMoneyInput } from "@/lib/format";
import { parseMoneyAmount } from "@/lib/money";
import {
  calculateTravelRowFinancials,
  summarizeTravelRows,
} from "@/lib/travel-posting-calc";
import {
  parseTravelImport,
  parseTravelSheetRows,
  type TravelImportRow,
  type TravelImportTransfer,
  type TravelTransferMode,
} from "@/lib/travel-import";
import * as XLSX from "xlsx";

export type { TravelTransferMode };

export type TravelPolicyRow = TravelImportRow;
export type TravelTransferRow = TravelImportTransfer & { proofFile?: File | null };

export interface OpenClientExcessCredit {
  id: string;
  dealNumber: string;
  excessAmount: string;
  notes: string | null;
}

interface TravelBulkPoliciesProps {
  policies: TravelPolicyRow[];
  onPoliciesChange: (policies: TravelPolicyRow[]) => void;
  transfers: TravelTransferRow[];
  onTransfersChange: (transfers: TravelTransferRow[]) => void;
  duplicateErrors: Record<number, string>;
  onCheckDuplicate: (index: number, policyNumber: string) => Promise<void>;
  disabled?: boolean;
  dealId?: string;
  postingId?: string | null;
  openClientCredits?: OpenClientExcessCredit[];
  appliedCreditIds?: string[];
  onApplyCredit?: (credit: OpenClientExcessCredit) => void;
  onExcessConfirmed?: (excess: {
    excessAmount: string;
    disposition: "carry_forward" | "add_to_loading";
    notes: string;
  }) => void;
}

export function emptyTravelRow(): TravelPolicyRow {
  return {
    id: crypto.randomUUID(),
    serialNumber: "",
    travelAgentName: "",
    policyIssueDate: "",
    policyNumber: "",
    premium: "0",
    commissionPercentage: "0",
    agentName: "",
    remarks: "",
  };
}

export function emptyTransferRow(): TravelTransferRow {
  return {
    id: crypto.randomUUID(),
    transferDate: "",
    bankName: "",
    transferMode: "bank_transfer",
    transferRef: "",
    amount: "0",
    agent: "",
    remarks: "",
    paymentDestination: "company",
  };
}

export const TRAVEL_PAYMENT_DESTINATIONS: Array<{
  value: TravelTransferRow["paymentDestination"];
  label: string;
}> = [
  { value: "company", label: "Paid to Company (receivable)" },
  { value: "insurance_company", label: "Paid directly to Insurance Company" },
];

/**
 * Calculates payable to own company for a travel policy row.
 * Payable = Premium - (Premium Ã— Commission% / 100)
 */
export function payableOf(row: TravelPolicyRow): number {
  const premium = parseMoneyAmount(row.premium, 4);
  const commPct = parseMoneyAmount(row.commissionPercentage, 4);
  if (!premium || !commPct) return premium ? premium.toNumber() : 0;
  const commission = premium.times(commPct).div(100);
  return premium.minus(commission).toNumber();
}

/**
 * TravelBulkPolicies: Specialized travel policy bulk entry with commission & payable tracking.
 *
 * UI Principles:
 * - Right-aligned numbers for easy comparison
 * - Real-time payable calculation per row
 * - Transfer matching validation (must equal total payable)
 * - Duplicate policy number detection
 *
 * Best Practices:
 * - Commission above 45% requires approval (flag but don't block)
 * - Transfer total must match payable total (whole rupee comparison)
 */
export function TravelBulkPolicies({
  policies,
  onPoliciesChange,
  transfers,
  onTransfersChange,
  duplicateErrors,
  onCheckDuplicate,
  disabled = false,
  dealId,
  postingId,
  openClientCredits = [],
  appliedCreditIds = [],
  onApplyCredit,
  onExcessConfirmed,
}: TravelBulkPoliciesProps) {
  const handleAddPolicy = () => {
    onPoliciesChange([...policies, emptyTravelRow()]);
  };

  // Bulk import: load the agent's xlsx/xls/csv (header-driven, policies +
  // transfers) or paste rows from Excel/Sheets. Rows are appended to whatever
  // is already on screen, never replacing it.
  const [importOpen, setImportOpen] = React.useState(false);
  const [excessOpen, setExcessOpen] = React.useState(false);
  const [excessDisposition, setExcessDisposition] = React.useState<
    "carry_forward" | "add_to_loading"
  >("carry_forward");
  const [excessNotes, setExcessNotes] = React.useState("");
  const [importText, setImportText] = React.useState("");
  const [fileImport, setFileImport] = React.useState<{
    policies: TravelImportRow[];
    transfers: TravelImportTransfer[];
    errors: string[];
  } | null>(null);
  const textImport = React.useMemo(() => parseTravelImport(importText), [importText]);
  const importPreview = fileImport ?? {
    policies: textImport.rows,
    transfers: [] as TravelImportTransfer[],
    errors: textImport.errors,
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (/\.(xlsx|xlsm|xlsb|xls)$/i.test(file.name)) {
      const policies: TravelImportRow[] = [];
      const transfers: TravelImportTransfer[] = [];
      const errors: string[] = [];
      try {
        const workbook = XLSX.read(await file.arrayBuffer(), {
          type: "array",
          cellDates: true,
        });
        for (const name of workbook.SheetNames) {
          const sheet = workbook.Sheets[name];
          if (!sheet) continue;
          const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
            header: 1,
            raw: true,
            defval: "",
            blankrows: false,
          });
          const parsed = parseTravelSheetRows(matrix);
          policies.push(...parsed.policies);
          transfers.push(...parsed.transfers);
          errors.push(...parsed.errors.map((message) => `${name}: ${message}`));
        }
      } catch {
        errors.push("This workbook could not be read. Re-save it as .xlsx and try again.");
      }
      if (policies.length === 0 && transfers.length === 0 && errors.length === 0) {
        errors.push("No travel policy rows found in this workbook.");
      }
      setFileImport({ policies, transfers, errors });
      setImportText("");
      return;
    }

    setFileImport(null);
    setImportText(await file.text());
  };

  const handleImportRows = async () => {
    const imported = importPreview.policies;
    const importedTransfers = importPreview.transfers;
    if (imported.length === 0 && importedTransfers.length === 0) return;

    const next = [...policies, ...imported];
    onPoliciesChange(next);
    if (importedTransfers.length > 0) {
      onTransfersChange([...transfers, ...importedTransfers]);
    }
    setImportOpen(false);
    setImportText("");
    setFileImport(null);
    // Duplicate policy numbers must surface before the deal is saved.
    for (let index = policies.length; index < next.length; index++) {
      const value = next[index].policyNumber.trim();
      if (value) await onCheckDuplicate(index, value);
    }
  };

  const handleRemovePolicy = (id: string) => {
    onPoliciesChange(policies.filter((p) => p.id !== id));
  };

  const handleUpdatePolicy = (id: string, field: keyof TravelPolicyRow, value: string) => {
    onPoliciesChange(policies.map((p) => (p.id === id ? { ...p, [field]: value } : p)));
  };

  const handlePolicyNumberBlur = async (index: number, value: string) => {
    if (value.trim()) {
      await onCheckDuplicate(index, value);
    }
  };

  const handleAddTransfer = () => {
    onTransfersChange([...transfers, emptyTransferRow()]);
  };

  const handleRemoveTransfer = (id: string) => {
    onTransfersChange(transfers.filter((t) => t.id !== id));
  };

  const handleUpdateTransfer = (id: string, field: keyof TravelTransferRow, value: string) => {
    onTransfersChange(transfers.map((t) => (t.id === id ? { ...t, [field]: value } : t)));
  };

  const totals = React.useMemo(() => {
    let totalPremium = new Decimal(0);
    let totalCommission = new Decimal(0);
    let totalPayable = new Decimal(0);
    let highCommissionCount = 0;

    policies.forEach((p) => {
      const premium = parseMoneyAmount(p.premium, 4) ?? new Decimal(0);
      const commPct = parseMoneyAmount(p.commissionPercentage, 4) ?? new Decimal(0);
      const commission = premium.times(commPct).div(100);
      const payable = premium.minus(commission);

      totalPremium = totalPremium.plus(premium);
      totalCommission = totalCommission.plus(commission);
      totalPayable = totalPayable.plus(payable);

      if (commPct.gt(45)) {
        highCommissionCount++;
      }
    });

    const totalTransferred = transfers.reduce((sum, t) => {
      const amount = parseMoneyAmount(t.amount, 4);
      return amount ? sum.plus(amount) : sum;
    }, new Decimal(0));

    // Whole rupee comparison (same as old system)
    const difference = Math.round(totalTransferred.minus(totalPayable).toNumber());
    const isMatched = difference === 0;

    return {
      premium: totalPremium.toNumber(),
      commission: totalCommission.toNumber(),
      payable: totalPayable.toNumber(),
      transferred: totalTransferred.toNumber(),
      difference,
      isMatched,
      highCommissionCount,
    };
  }, [policies, transfers]);

  return (
    <div className="space-y-4">
      {openClientCredits.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50/80 dark:border-amber-800 dark:bg-amber-950/40 p-3.5 space-y-2">
          <div className="text-xs font-semibold text-amber-900 dark:text-amber-200">
            Carry-Forward Credit Available for this Client
          </div>
          <div className="space-y-1.5">
            {openClientCredits.map((credit) => {
              const isApplied = appliedCreditIds.includes(credit.id);
              return (
                <div
                  key={credit.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <span className="text-amber-900 dark:text-amber-100">
                    <span className="font-semibold tabular-nums">
                      Rs {Number(credit.excessAmount).toLocaleString("en-PK")}
                    </span>{" "}
                    remaining from <span className="font-semibold">{credit.dealNumber}</span>
                    {credit.notes ? ` — ${credit.notes}` : ""}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant={isApplied ? "secondary" : "outline"}
                    disabled={disabled || isApplied}
                    className="h-7 text-xs"
                    onClick={() => {
                      const creditRow: TravelTransferRow = {
                        ...emptyTransferRow(),
                        transferMode: "online",
                        amount: credit.excessAmount,
                        remarks: `Carry-Forward Credit from ${credit.dealNumber}`,
                      };
                      onTransfersChange([...transfers, creditRow]);
                      onApplyCredit?.(credit);
                      toast.success(
                        `Applied Rs ${Number(credit.excessAmount).toLocaleString("en-PK")} credit from ${credit.dealNumber}.`,
                      );
                    }}
                  >
                    {isApplied ? "Credit Applied" : "Apply Credit"}
                  </Button>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Travel Bulk Policies</CardTitle>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center cursor-pointer">
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  disabled={disabled}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    const buf = await file.arrayBuffer();
                    const res = parseTravelWorkbook(buf);
                    if (res.error) {
                      toast.error(res.error);
                      return;
                    }
                    onPoliciesChange(res.policies);
                    if (res.transfers.length > 0) {
                      onTransfersChange(res.transfers);
                    }
                    toast.success(
                      `Imported ${res.policies.length} travel policies${res.transfers.length > 0 ? ` and ${res.transfers.length} transfers` : ""}.`,
                    );
                  }}
                />
                <span className="inline-flex items-center justify-center rounded-md border border-input bg-background px-3 h-8 text-xs font-medium hover:bg-accent hover:text-accent-foreground">
                  <Upload className="w-3.5 h-3.5 mr-1.5" />
                  Import Excel
                </span>
              </label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setImportOpen(true)}
                disabled={disabled}
              >
                <Upload className="w-4 h-4 mr-1" />
                Paste CSV
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAddPolicy}
                disabled={disabled}
              >
                <Plus className="w-4 h-4 mr-1" />
                Add Row
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="max-h-[60vh] overflow-auto">
            <table className="w-full text-sm min-w-[1220px]">
              <thead className="sticky top-0 z-20 bg-muted border-b">
                <tr>
                  <th className="w-10 px-2 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">
                    #
                  </th>
                  <th className="min-w-[180px] px-2 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">
                    Travel Agent
                  </th>
                  <th className="w-[125px] px-2 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">
                    Issue Date
                  </th>
                  <th className="w-[120px] px-2 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">
                    Policy No.
                  </th>
                  <th className="w-[95px] px-2 py-2 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">
                    Premium
                  </th>
                  <th className="w-[75px] px-2 py-2 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">
                    Comm %
                  </th>
                  <th className="w-[100px] px-2 py-2 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">
                    Payable (Own)
                  </th>
                  <th className="w-[110px] px-2 py-2 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">
                    Payable (Ins.)
                  </th>
                  <th className="min-w-[180px] px-2 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">
                    Agent Name
                  </th>
                  <th className="min-w-[200px] px-2 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">
                    Remarks
                  </th>
                  <th className="w-10 px-1.5 py-2 text-center text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">
                    Act
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {policies.length === 0 && (
                  <tr>
                    <td colSpan={11} className="px-3 py-8 text-center text-muted-foreground">
                      No travel policies yet. Click &quot;Add Row&quot; to begin.
                    </td>
                  </tr>
                )}
                {policies.map((policy, index) => {
                  const payable = payableOf(policy);
                  const commPct = parseFloat(policy.commissionPercentage) || 0;
                  const needsApproval = commPct > 45;

                  const rowFin = calculateTravelRowFinancials({
                    premium: policy.premium,
                    commissionPercentage: policy.commissionPercentage,
                  });
                  return (
                    <tr key={policy.id} className="hover:bg-muted/30">
                      <td className="px-2.5 py-2 text-xs text-muted-foreground tabular-nums">
                        {index + 1}
                      </td>
                      <td className="px-2.5 py-2">
                        <Input
                          value={policy.travelAgentName}
                          onChange={(e) =>
                            handleUpdatePolicy(policy.id, "travelAgentName", e.target.value)
                          }
                          disabled={disabled}
                          className="h-8 text-xs"
                          placeholder="Travel agent..."
                        />
                      </td>
                      <td className="px-2.5 py-2">
                        <Input
                          type="date"
                          value={policy.policyIssueDate}
                          onChange={(e) =>
                            handleUpdatePolicy(policy.id, "policyIssueDate", e.target.value)
                          }
                          disabled={disabled}
                          className="h-8 text-xs"
                        />
                      </td>
                      <td className="px-2.5 py-2">
                        <div className="space-y-1">
                          <Input
                            value={policy.policyNumber}
                            onChange={(e) =>
                              handleUpdatePolicy(policy.id, "policyNumber", e.target.value)
                            }
                            onBlur={(e) => handlePolicyNumberBlur(index, e.target.value)}
                            disabled={disabled}
                            className={cn(
                              "h-8 text-xs font-mono",
                              duplicateErrors[index] &&
                                "border-destructive focus-visible:ring-destructive",
                            )}
                            placeholder="Policy #..."
                          />
                          {duplicateErrors[index] && (
                            <p className="text-xs text-destructive flex items-center gap-1">
                              <AlertCircle className="w-3 h-3" />
                              {duplicateErrors[index]}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="px-2.5 py-2">
                        <Input
                          type="text"
                          inputMode="decimal"
                          value={policy.premium}
                          onChange={(e) =>
                            handleUpdatePolicy(
                              policy.id,
                              "premium",
                              sanitizeMoneyInput(e.target.value),
                            )
                          }
                          disabled={disabled}
                          className="h-8 text-xs text-right tabular-nums"
                        />
                      </td>
                      <td className="px-2.5 py-2">
                        <div className="space-y-1">
                          <Input
                            type="text"
                            inputMode="decimal"
                            value={policy.commissionPercentage}
                            onChange={(e) =>
                              handleUpdatePolicy(
                                policy.id,
                                "commissionPercentage",
                                sanitizeMoneyInput(e.target.value),
                              )
                            }
                            disabled={disabled}
                            className={cn(
                              "h-8 text-xs text-right tabular-nums",
                              needsApproval && "border-amber-500 focus-visible:ring-amber-500",
                            )}
                          />
                          {needsApproval && (
                            <Badge
                              variant="outline"
                              className="text-xs bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950 dark:text-amber-400"
                            >
                              Needs Approval
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-2.5 py-2 text-right tabular-nums text-xs font-medium">
                        Rs {rowFin.payableOwn.toNumber().toLocaleString("en-PK", { maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-2.5 py-2 text-right tabular-nums text-xs font-medium">
                        <div>
                          Rs {rowFin.payableInsurance.toNumber().toLocaleString("en-PK", { maximumFractionDigits: 2 })}
                        </div>
                        <div className="text-[10px] font-normal text-muted-foreground">
                          Loading: Rs {rowFin.loading.toNumber().toLocaleString("en-PK", { maximumFractionDigits: 2 })}
                        </div>
                      </td>
                      <td className="px-2.5 py-2">
                        <Input
                          value={policy.agentName ?? ""}
                          onChange={(e) =>
                            handleUpdatePolicy(policy.id, "agentName", e.target.value)
                          }
                          disabled={disabled}
                          className="h-8 text-xs"
                          placeholder="Agent name..."
                        />
                      </td>
                      <td className="px-2.5 py-2">
                        <Input
                          value={policy.remarks ?? ""}
                          onChange={(e) =>
                            handleUpdatePolicy(policy.id, "remarks", e.target.value)
                          }
                          disabled={disabled}
                          className="h-8 text-xs"
                          placeholder="Remarks..."
                        />
                      </td>
                      <td className="px-2 py-2 text-center">
                        <Button
                          type="button"
                          size="icon"
                          aria-label="Remove policy"
                          variant="ghost"
                          onClick={() => handleRemovePolicy(policy.id)}
                          disabled={disabled}
                          className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {policies.length > 0 && (() => {
                const travelSum = summarizeTravelRows(
                  policies.map((p) => ({
                    premium: p.premium,
                    commissionPercentage: p.commissionPercentage,
                  })),
                );
                return (
                  <tfoot className="bg-muted/50 border-t font-semibold">
                    <tr>
                      <td colSpan={4} className="px-2.5 py-2 text-xs text-left">
                        Totals ({policies.length})
                      </td>
                      <td className="px-2.5 py-2 text-xs text-right tabular-nums">
                        Rs {travelSum.premium.toNumber().toLocaleString("en-PK", { maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-2.5 py-2 text-xs text-right tabular-nums">
                        Rs {travelSum.commissionAmount.toNumber().toLocaleString("en-PK", { maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-2.5 py-2 text-xs text-right tabular-nums">
                        Rs {travelSum.payableOwn.toNumber().toLocaleString("en-PK", { maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-2.5 py-2 text-xs text-right tabular-nums">
                        <div>
                          Rs {travelSum.payableInsurance.toNumber().toLocaleString("en-PK", { maximumFractionDigits: 2 })}
                        </div>
                        <div className="text-[10px] font-normal text-muted-foreground">
                          Loading: Rs {travelSum.loading.toNumber().toLocaleString("en-PK", { maximumFractionDigits: 2 })}
                        </div>
                      </td>
                      <td colSpan={3}></td>
                    </tr>
                  </tfoot>
                );
              })()}
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Amount Transfer Details */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CardTitle className="text-base">Amount Transfer Details</CardTitle>
              <Badge variant={totals.isMatched ? "success" : "warning"}>
                {totals.isMatched
                  ? "MATCHED"
                  : totals.difference > 0
                    ? `EXCESS Rs ${totals.difference.toLocaleString("en-PK")}`
                    : `DEFICIT Rs ${Math.abs(totals.difference).toLocaleString("en-PK")}`}
              </Badge>
              {totals.difference > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs border-amber-400 text-amber-700 hover:bg-amber-50 dark:text-amber-300"
                  onClick={() => setExcessOpen(true)}
                >
                  Resolve Excess
                </Button>
              )}
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleAddTransfer}
              disabled={disabled}
            >
              <Plus className="w-4 h-4 mr-1" />
              Add Transfer
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {transfers.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-4 border border-dashed rounded-md">
              No transfers recorded. Add transfer records to match payable.
            </p>
          )}

          {transfers.length > 0 && (
            <div className="border rounded-md max-h-[50vh] overflow-auto">
              <table className="w-full text-xs min-w-[980px]">
                <thead className="sticky top-0 z-20 bg-muted border-b">
                  <tr>
                    <th className="w-12 px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">
                      #
                    </th>
                    <th className="w-[150px] px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">
                      Transfer Date
                    </th>
                    <th className="w-[160px] px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">
                      Payment Mode
                    </th>
                    <th className="min-w-[220px] px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">
                      Payment Destination
                    </th>
                    <th className="min-w-[150px] px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">
                      Reference
                    </th>
                    <th className="w-[150px] px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">
                      Amount (PKR)
                    </th>
                    <th className="min-w-[160px] px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">
                      Remarks
                    </th>
                    <th className="min-w-[170px] px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">
                      Payment Proof
                    </th>
                    <th className="w-[72px] px-3 py-2 text-center text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {transfers.map((transfer, index) => (
                    <tr key={transfer.id} className="hover:bg-muted/30">
                      <td className="px-3 py-2 text-xs text-muted-foreground tabular-nums">
                        {index + 1}
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          aria-label="Transfer date"
                          type="date"
                          value={transfer.transferDate}
                          onChange={(e) =>
                            handleUpdateTransfer(transfer.id, "transferDate", e.target.value)
                          }
                          disabled={disabled}
                          className="h-8 text-xs"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <Select
                          value={transfer.transferMode || "bank_transfer"}
                          onValueChange={(v) =>
                            handleUpdateTransfer(transfer.id, "transferMode", v)
                          }
                          disabled={disabled}
                        >
                          <SelectTrigger
                            aria-label="Payment mode"
                            className="h-8 w-full text-xs"
                          >
                            <SelectValue placeholder="Select..." />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                            <SelectItem value="cheque">Cheque</SelectItem>
                            <SelectItem value="cash">Cash</SelectItem>
                            <SelectItem value="online">Online</SelectItem>
                            <SelectItem value="other">Other</SelectItem>
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="px-3 py-2">
                        <Select
                          value={transfer.paymentDestination || "company"}
                          onValueChange={(v) =>
                            handleUpdateTransfer(transfer.id, "paymentDestination", v)
                          }
                          disabled={disabled}
                        >
                          <SelectTrigger
                            aria-label="Payment destination"
                            className="h-8 w-full text-xs"
                          >
                            <SelectValue placeholder="Select..." />
                          </SelectTrigger>
                          <SelectContent>
                            {TRAVEL_PAYMENT_DESTINATIONS.map((option) => (
                              <SelectItem key={option.value} value={option.value}>
                                {option.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          aria-label="Reference"
                          value={transfer.transferRef}
                          onChange={(e) =>
                            handleUpdateTransfer(transfer.id, "transferRef", e.target.value)
                          }
                          disabled={disabled}
                          className="h-8 text-xs font-mono"
                          placeholder="TXN-..."
                        />
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          aria-label="Transfer amount"
                          type="text"
                          inputMode="decimal"
                          value={transfer.amount}
                          onChange={(e) =>
                            handleUpdateTransfer(
                              transfer.id,
                              "amount",
                              sanitizeMoneyInput(e.target.value),
                            )
                          }
                          disabled={disabled}
                          className="h-8 text-xs text-right tabular-nums"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          aria-label="Transfer remarks"
                          value={transfer.remarks}
                          onChange={(e) =>
                            handleUpdateTransfer(transfer.id, "remarks", e.target.value)
                          }
                          disabled={disabled}
                          className="h-8 text-xs"
                          placeholder="Optional..."
                        />
                      </td>
                      <td className="px-3 py-2 min-w-[170px]">
                        <Input
                          aria-label="Transfer payment proof"
                          type="file"
                          accept="image/*,.pdf"
                          disabled={disabled}
                          className="h-8 text-xs cursor-pointer"
                          onChange={(e) => {
                            const file = e.target.files?.[0] ?? null;
                            onTransfersChange(
                              transfers.map((t) =>
                                t.id === transfer.id ? { ...t, proofFile: file } : t,
                              ),
                            );
                          }}
                        />
                      </td>
                      <td className="px-3 py-2 text-center">
                        <Button
                          type="button"
                          size="icon"
                          aria-label="Remove transfer"
                          variant="ghost"
                          onClick={() => handleRemoveTransfer(transfer.id)}
                          disabled={disabled}
                          className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-muted/50 border-t font-semibold">
                  <tr>
                    <td colSpan={5} className="px-3 py-2 text-xs text-right">
                      Total Transferred:
                    </td>
                    <td className="px-3 py-2 text-xs text-right tabular-nums">
                      {totals.transferred.toLocaleString("en-PK", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </td>
                    <td colSpan={2} className="px-3 py-2" />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {/* Matching Summary */}
          {(policies.length > 0 || transfers.length > 0) && (
            <div
              className={cn(
                "rounded-md border p-3 space-y-1 text-sm",
                totals.isMatched
                  ? "bg-emerald-50 border-emerald-200 dark:bg-emerald-950 dark:border-emerald-800"
                  : "bg-amber-50 border-amber-200 dark:bg-amber-950 dark:border-amber-800",
              )}
            >
              <div className="flex justify-between">
                <span className="text-muted-foreground">Total Payable to Own Company:</span>
                <span className="font-semibold tabular-nums">
                  PKR{" "}
                  {totals.payable.toLocaleString("en-PK", {
                    minimumFractionDigits: 2,
                  })}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Total Transferred:</span>
                <span className="font-semibold tabular-nums">
                  PKR{" "}
                  {totals.transferred.toLocaleString("en-PK", {
                    minimumFractionDigits: 2,
                  })}
                </span>
              </div>
              <div className="flex justify-between pt-1 border-t">
                <span className="text-muted-foreground">Difference:</span>
                <span
                  className={cn(
                    "font-semibold tabular-nums",
                    totals.isMatched
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-amber-600 dark:text-amber-400",
                  )}
                >
                  {totals.difference >= 0 ? "+" : ""}
                  {totals.difference.toLocaleString("en-PK")}
                </span>
              </div>
              {totals.isMatched ? (
                <div className="flex items-center gap-1.5 pt-1 text-emerald-600 dark:text-emerald-400">
                  <Badge
                    variant="outline"
                    className="bg-emerald-100 text-emerald-700 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-400"
                  >
                    MATCHED
                  </Badge>
                  <span className="text-xs">Transfer total matches payable exactly</span>
                </div>
              ) : (
                <p className="text-xs text-amber-600 dark:text-amber-400 pt-1">
                  Transfer total must match payable before saving.
                </p>
              )}
            </div>
          )}

          {totals.highCommissionCount > 0 && (
            <div className="rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-950 p-3 text-sm">
              <p className="text-amber-700 dark:text-amber-400">
                <strong>Approval Required:</strong> {totals.highCommissionCount}{" "}
                {totals.highCommissionCount === 1 ? "policy has" : "policies have"} commission above
                45%. These will be flagged for management approval.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={excessOpen} onOpenChange={setExcessOpen}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Excess Amount — Rs {totals.difference.toLocaleString("en-PK")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-sm text-muted-foreground">
              Transferred amount exceeds Payable to own company by{" "}
              <span className="font-semibold text-foreground">
                Rs {totals.difference.toLocaleString("en-PK")}
              </span>
              . Choose how to handle this excess:
            </p>
            <div className="space-y-1.5">
              <Label>Excess Handling *</Label>
              <Select
                value={excessDisposition}
                onValueChange={(v) =>
                  setExcessDisposition(v as "carry_forward" | "add_to_loading")
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="carry_forward">Carry forward in next posting</SelectItem>
                  <SelectItem value="add_to_loading">Add in Loading</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="excess-notes">Notes</Label>
              <Textarea
                id="excess-notes"
                value={excessNotes}
                onChange={(e) => setExcessNotes(e.target.value)}
                placeholder="Optional remarks..."
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setExcessOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={async () => {
                const payload = {
                  excessAmount: totals.difference.toFixed(2),
                  disposition: excessDisposition,
                  notes: excessNotes.trim(),
                };
                if (dealId) {
                  const res = await recordTravelExcessAction({
                    dealId,
                    postingId: postingId ?? null,
                    excessAmount: payload.excessAmount,
                    disposition: payload.disposition,
                    notes: payload.notes || null,
                  });
                  if (res.error) {
                    toast.error(res.error);
                    return;
                  }
                } else {
                  onExcessConfirmed?.(payload);
                }
                toast.success(
                  excessDisposition === "carry_forward"
                    ? `Excess Rs ${totals.difference.toLocaleString("en-PK")} marked to Carry forward in next posting.`
                    : `Excess Rs ${totals.difference.toLocaleString("en-PK")} marked to Add in Loading.`,
                );
                setExcessOpen(false);
              }}
            >
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="sm:max-w-[640px]">
          <DialogHeader>
            <DialogTitle>Import Travel Policies</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Upload the agent&apos;s Excel workbook (.xlsx / .xls / .csv) â€” policy rows and any
              transfer rows are detected from their headers â€” or paste rows from Excel/Google
              Sheets. Paste columns in order:{" "}
              <span className="font-medium text-foreground">
                Travel Agent, Issue Date, Policy Number, Premium, Commission %
              </span>
              . A header row is ignored and imported rows are added below existing ones.
            </p>
            <Input
              type="file"
              accept=".xlsx,.xls,.xlsm,.xlsb,.csv,text/csv,text/plain"
              onChange={handleImportFile}
            />
            <Textarea
              value={importText}
              onChange={(e) => {
                setFileImport(null);
                setImportText(e.target.value);
              }}
              rows={8}
              className="font-mono text-xs"
              placeholder={
                "Al-Haram Travel,15/12/2026,TP-10231,125,000.00,20\nFalcon Travel,2026-12-14,TP-10232,80000,17.5"
              }
            />
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">
                {importPreview.policies.length} policy row(s)
                {importPreview.transfers.length > 0
                  ? ` and ${importPreview.transfers.length} transfer row(s)`
                  : ""}{" "}
                ready to import
              </span>
              {importPreview.errors.length > 0 && (
                <span className="text-destructive">
                  {importPreview.errors.length} line(s) need fixing
                </span>
              )}
            </div>
            {importPreview.errors.length > 0 && (
              <div className="max-h-28 overflow-y-auto rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive space-y-1">
                {importPreview.errors.map((message, index) => (
                  <p key={`${message}-${index}`} className="flex items-start gap-1">
                    <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                    {message}
                  </p>
                ))}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleImportRows}
              disabled={importPreview.policies.length === 0 && importPreview.transfers.length === 0}
            >
              Import {importPreview.policies.length > 0 ? `${importPreview.policies.length} Rows` : "Rows"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}



