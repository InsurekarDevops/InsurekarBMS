"use client";

import * as React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export interface TravelPolicyRow {
  id: string;
  serialNumber: string;
  travelAgentName: string;
  policyIssueDate: string;
  policyNumber: string;
  premium: string;
  commissionPercentage: string;
}

export interface TravelTransferRow {
  id: string;
  transferDate: string;
  transferMode: string;
  transferRef: string;
  amount: string;
  remarks: string;
}

interface TravelBulkPoliciesProps {
  policies: TravelPolicyRow[];
  onPoliciesChange: (policies: TravelPolicyRow[]) => void;
  transfers: TravelTransferRow[];
  onTransfersChange: (transfers: TravelTransferRow[]) => void;
  duplicateErrors: Record<number, string>;
  onCheckDuplicate: (index: number, policyNumber: string) => Promise<void>;
  disabled?: boolean;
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
  };
}

export function emptyTransferRow(): TravelTransferRow {
  return {
    id: crypto.randomUUID(),
    transferDate: "",
    transferMode: "",
    transferRef: "",
    amount: "0",
    remarks: "",
  };
}

/**
 * Calculates payable to own company for a travel policy row.
 * Payable = Premium - (Premium × Commission% / 100)
 */
export function payableOf(row: TravelPolicyRow): number {
  const premium = parseFloat(row.premium) || 0;
  const commPct = parseFloat(row.commissionPercentage) || 0;
  const commission = (premium * commPct) / 100;
  return premium - commission;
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
}: TravelBulkPoliciesProps) {
  const handleAddPolicy = () => {
    onPoliciesChange([...policies, emptyTravelRow()]);
  };

  const handleRemovePolicy = (id: string) => {
    onPoliciesChange(policies.filter((p) => p.id !== id));
  };

  const handleUpdatePolicy = (
    id: string,
    field: keyof TravelPolicyRow,
    value: string
  ) => {
    onPoliciesChange(
      policies.map((p) => (p.id === id ? { ...p, [field]: value } : p))
    );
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

  const handleUpdateTransfer = (
    id: string,
    field: keyof TravelTransferRow,
    value: string
  ) => {
    onTransfersChange(
      transfers.map((t) => (t.id === id ? { ...t, [field]: value } : t))
    );
  };

  const totals = React.useMemo(() => {
    let totalPremium = 0;
    let totalCommission = 0;
    let totalPayable = 0;
    let highCommissionCount = 0;

    policies.forEach((p) => {
      const premium = parseFloat(p.premium) || 0;
      const commPct = parseFloat(p.commissionPercentage) || 0;
      const commission = (premium * commPct) / 100;
      const payable = premium - commission;

      totalPremium += premium;
      totalCommission += commission;
      totalPayable += payable;

      if (commPct > 45) {
        highCommissionCount++;
      }
    });

    const totalTransferred = transfers.reduce(
      (sum, t) => sum + (parseFloat(t.amount) || 0),
      0
    );

    // Whole rupee comparison (same as old system)
    const difference = Math.round(totalTransferred - totalPayable);
    const isMatched = difference === 0;

    return {
      premium: totalPremium,
      commission: totalCommission,
      payable: totalPayable,
      transferred: totalTransferred,
      difference,
      isMatched,
      highCommissionCount,
    };
  }, [policies, transfers]);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Travel Policy Rows</CardTitle>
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
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 border-b">
                <tr>
                  <th className="px-3 py-2 text-left font-medium text-xs">#</th>
                  <th className="px-3 py-2 text-left font-medium text-xs">
                    Travel Agent
                  </th>
                  <th className="px-3 py-2 text-left font-medium text-xs">
                    Issue Date
                  </th>
                  <th className="px-3 py-2 text-left font-medium text-xs">
                    Policy Number
                  </th>
                  <th className="px-3 py-2 text-right font-medium text-xs">
                    Premium (PKR)
                  </th>
                  <th className="px-3 py-2 text-right font-medium text-xs">
                    Comm. %
                  </th>
                  <th className="px-3 py-2 text-right font-medium text-xs">
                    Payable
                  </th>
                  <th className="px-3 py-2 text-center font-medium text-xs">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {policies.length === 0 && (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-3 py-8 text-center text-muted-foreground"
                    >
                      No travel policies yet. Click "Add Row" to begin.
                    </td>
                  </tr>
                )}
                {policies.map((policy, index) => {
                  const payable = payableOf(policy);
                  const commPct = parseFloat(policy.commissionPercentage) || 0;
                  const needsApproval = commPct > 45;

                  return (
                    <tr key={policy.id} className="hover:bg-muted/30">
                      <td className="px-3 py-2 text-xs text-muted-foreground">
                        {index + 1}
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          value={policy.travelAgentName}
                          onChange={(e) =>
                            handleUpdatePolicy(
                              policy.id,
                              "travelAgentName",
                              e.target.value
                            )
                          }
                          disabled={disabled}
                          className="h-8 text-xs"
                          placeholder="Agent name..."
                        />
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          type="date"
                          value={policy.policyIssueDate}
                          onChange={(e) =>
                            handleUpdatePolicy(
                              policy.id,
                              "policyIssueDate",
                              e.target.value
                            )
                          }
                          disabled={disabled}
                          className="h-8 text-xs"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <div className="space-y-1">
                          <Input
                            value={policy.policyNumber}
                            onChange={(e) =>
                              handleUpdatePolicy(
                                policy.id,
                                "policyNumber",
                                e.target.value
                              )
                            }
                            onBlur={(e) =>
                              handlePolicyNumberBlur(index, e.target.value)
                            }
                            disabled={disabled}
                            className={cn(
                              "h-8 text-xs font-mono",
                              duplicateErrors[index] &&
                                "border-destructive focus-visible:ring-destructive"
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
                      <td className="px-3 py-2">
                        <Input
                          type="text"
                          inputMode="decimal"
                          value={policy.premium}
                          onChange={(e) =>
                            handleUpdatePolicy(
                              policy.id,
                              "premium",
                              e.target.value
                            )
                          }
                          disabled={disabled}
                          className="h-8 text-xs text-right tabular-nums"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <div className="space-y-1">
                          <Input
                            type="text"
                            inputMode="decimal"
                            value={policy.commissionPercentage}
                            onChange={(e) =>
                              handleUpdatePolicy(
                                policy.id,
                                "commissionPercentage",
                                e.target.value
                              )
                            }
                            disabled={disabled}
                            className={cn(
                              "h-8 text-xs text-right tabular-nums",
                              needsApproval &&
                                "border-amber-500 focus-visible:ring-amber-500"
                            )}
                          />
                          {needsApproval && (
                            <Badge
                              variant="outline"
                              className="text-[10px] bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950 dark:text-amber-400"
                            >
                              Needs Approval
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-xs font-medium">
                        {payable.toLocaleString("en-PK", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <Button
                          type="button"
                          size="icon"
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
              {policies.length > 0 && (
                <tfoot className="bg-muted/50 border-t font-semibold">
                  <tr>
                    <td colSpan={4} className="px-3 py-2 text-xs text-right">
                      Totals:
                    </td>
                    <td className="px-3 py-2 text-xs text-right tabular-nums">
                      {totals.premium.toLocaleString("en-PK", {
                        minimumFractionDigits: 2,
                      })}
                    </td>
                    <td className="px-3 py-2"></td>
                    <td className="px-3 py-2 text-xs text-right tabular-nums">
                      {totals.payable.toLocaleString("en-PK", {
                        minimumFractionDigits: 2,
                      })}
                    </td>
                    <td></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Transfer Records */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Transfer Records</CardTitle>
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

          {transfers.map((transfer, index) => (
            <div
              key={transfer.id}
              className="grid grid-cols-12 gap-2 items-start"
            >
              <div className="col-span-1 flex items-center justify-center pt-9">
                <span className="text-xs font-medium text-muted-foreground">
                  #{index + 1}
                </span>
              </div>
              <div className="col-span-2 space-y-1.5">
                <Label className="text-xs">Transfer Date</Label>
                <Input
                  type="date"
                  value={transfer.transferDate}
                  onChange={(e) =>
                    handleUpdateTransfer(
                      transfer.id,
                      "transferDate",
                      e.target.value
                    )
                  }
                  disabled={disabled}
                  className="h-8 text-xs"
                />
              </div>
              <div className="col-span-2 space-y-1.5">
                <Label className="text-xs">Mode</Label>
                <Input
                  value={transfer.transferMode}
                  onChange={(e) =>
                    handleUpdateTransfer(
                      transfer.id,
                      "transferMode",
                      e.target.value
                    )
                  }
                  disabled={disabled}
                  className="h-8 text-xs"
                  placeholder="Bank/Cash..."
                />
              </div>
              <div className="col-span-2 space-y-1.5">
                <Label className="text-xs">Reference</Label>
                <Input
                  value={transfer.transferRef}
                  onChange={(e) =>
                    handleUpdateTransfer(
                      transfer.id,
                      "transferRef",
                      e.target.value
                    )
                  }
                  disabled={disabled}
                  className="h-8 text-xs font-mono"
                  placeholder="TXN-..."
                />
              </div>
              <div className="col-span-2 space-y-1.5">
                <Label className="text-xs">Amount (PKR)</Label>
                <Input
                  type="text"
                  inputMode="decimal"
                  value={transfer.amount}
                  onChange={(e) =>
                    handleUpdateTransfer(transfer.id, "amount", e.target.value)
                  }
                  disabled={disabled}
                  className="h-8 text-xs text-right tabular-nums"
                />
              </div>
              <div className="col-span-2 space-y-1.5">
                <Label className="text-xs">Remarks</Label>
                <Input
                  value={transfer.remarks}
                  onChange={(e) =>
                    handleUpdateTransfer(
                      transfer.id,
                      "remarks",
                      e.target.value
                    )
                  }
                  disabled={disabled}
                  className="h-8 text-xs"
                  placeholder="Optional..."
                />
              </div>
              <div className="col-span-1 flex items-center justify-center pt-9">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  onClick={() => handleRemoveTransfer(transfer.id)}
                  disabled={disabled}
                  className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </div>
          ))}

          {/* Matching Summary */}
          {(policies.length > 0 || transfers.length > 0) && (
            <div
              className={cn(
                "rounded-md border p-3 space-y-1 text-sm",
                totals.isMatched
                  ? "bg-emerald-50 border-emerald-200 dark:bg-emerald-950 dark:border-emerald-800"
                  : "bg-amber-50 border-amber-200 dark:bg-amber-950 dark:border-amber-800"
              )}
            >
              <div className="flex justify-between">
                <span className="text-muted-foreground">
                  Total Payable to Own Company:
                </span>
                <span className="font-semibold tabular-nums">
                  PKR{" "}
                  {totals.payable.toLocaleString("en-PK", {
                    minimumFractionDigits: 2,
                  })}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">
                  Total Transferred:
                </span>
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
                      : "text-amber-600 dark:text-amber-400"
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
                    ✓ MATCHED
                  </Badge>
                  <span className="text-xs">
                    Transfer total matches payable exactly
                  </span>
                </div>
              ) : (
                <p className="text-xs text-amber-600 dark:text-amber-400 pt-1">
                  ⚠️ Transfer total must match payable before saving.
                </p>
              )}
            </div>
          )}

          {totals.highCommissionCount > 0 && (
            <div className="rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-950 p-3 text-sm">
              <p className="text-amber-700 dark:text-amber-400">
                <strong>Approval Required:</strong> {totals.highCommissionCount}{" "}
                {totals.highCommissionCount === 1 ? "policy has" : "policies have"}{" "}
                commission above 45%. These will be flagged for management
                approval.
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
