"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { Check, Clock, Download, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import {
  addDealPolicyAction,
  addTravelPostingRowAction,
  addTravelTransferAction,
  approveTravelCommissionAction,
  deleteDealPolicyAction,
  deleteTravelPostingRowAction,
  deleteTravelTransferAction,
  importTravelPostingRowsAction,
  setTravelPostingSentStatusAction,
} from "@/actions/travel-posting.actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { fmtPKR, sanitizeMoneyInput } from "@/lib/format";
import { parseTravelWorkbook } from "@/lib/travel-import";
import type { TravelTransferMode } from "@/components/deals/TravelBulkPolicies";

import { todayInKarachi } from "@/lib/notifications";
export interface TravelRowItem {
  id: string;
  travelAgent: string;
  policyNumber: string | null;
  premium: string;
  commissionPercentage: string;
  commissionApproval: boolean;
  remarks: string | null;
}

export interface TravelTransferItem {
  id: string;
  transferDate: string;
  transferMode: string;
  transferRef: string | null;
  amount: string;
  remarks: string | null;
  paymentDestination: string;
}

export function travelDestinationLabel(destination: string): string {
  return destination === "insurance_company"
    ? "Paid directly to Insurance Company"
    : "Paid to Company (receivable)";
}

export interface DealPolicyItem {
  id: string;
  coverNoteNumber: string | null;
  policyNumber: string | null;
  remarks: string | null;
  grossPremium: string;
  netPremium: string;
}

export function DealTravelAndBulkPoliciesCard({
  dealId,
  dealNetPremium,
  isTravel,
  showBulkPolicies = false,
  canManage,
  approvalRequired,
  travelPostingId = null,
  travelPostingSentStatus = "unsent",
  canManagePostingStatus = false,
  travelRows,
  travelTransfers = [],
  policies,
}: {
  dealId: string;
  dealNetPremium: string;
  isTravel: boolean;
  showBulkPolicies?: boolean;
  canManage: boolean;
  approvalRequired: boolean;
  travelPostingId?: string | null;
  travelPostingSentStatus?: "sent" | "unsent";
  canManagePostingStatus?: boolean;
  travelRows: TravelRowItem[];
  travelTransfers?: TravelTransferItem[];
  policies: DealPolicyItem[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [importing, setImporting] = useState(false);

  const [travelAgent, setTravelAgent] = useState("");
  const [policyNumber, setPolicyNumber] = useState("");
  const [premium, setPremium] = useState("");
  const [commPct, setCommPct] = useState("");
  const [travelRemarks, setTravelRemarks] = useState("");

  const [coverNoteNumber, setCoverNoteNumber] = useState("");
  const [bulkPolicyNumber, setBulkPolicyNumber] = useState("");
  const [bulkRemarks, setBulkRemarks] = useState("");
  const [bulkGross, setBulkGross] = useState("");
  const [bulkNet, setBulkNet] = useState("");

  const [trDate, setTrDate] = useState(() => todayInKarachi());
  const [trMode, setTrMode] = useState<TravelTransferMode>("bank_transfer");
  const [trDestination, setTrDestination] = useState<"company" | "insurance_company">("company");
  const [trRef, setTrRef] = useState("");
  const [trAmount, setTrAmount] = useState("");
  const [trRemarks, setTrRemarks] = useState("");

  const totalTransferred = travelTransfers.reduce(
    (acc, t) => acc.plus(new Decimal(t.amount || 0)),
    new Decimal(0),
  );

  const postedNet = travelRows.reduce(
    (acc, r) => acc.plus(new Decimal(r.premium || 0)),
    new Decimal(0),
  );
  const targetNet = new Decimal(dealNetPremium || 0);
  const diff = postedNet.minus(targetNet);
  const balanceLabel = diff.isZero()
    ? "Matched"
    : diff.gt(0)
      ? `Excess ${fmtPKR(Number(diff.toFixed(2)))}`
      : `Deficit ${fmtPKR(Number(diff.abs().toFixed(2)))}`;

  const handleAddTravelRow = () => {
    if (!travelAgent.trim()) {
      toast.error("Travel agent / passenger is required");
      return;
    }
    startTransition(async () => {
      const res = await addTravelPostingRowAction({
        dealId,
        travelAgent: travelAgent.trim(),
        policyNumber: policyNumber.trim() || null,
        premium: premium.trim() || "0",
        commissionPercentage: commPct.trim() || "0",
        remarks: travelRemarks.trim() || null,
      });
      if (res.error) {
        toast.error(res.error ?? "Failed to add travel row");
        return;
      }
      toast.success("Travel row added");
      setTravelAgent("");
      setPolicyNumber("");
      setPremium("");
      setCommPct("");
      setTravelRemarks("");
      router.refresh();
    });
  };

  /**
   * Bulk import straight onto the saved deal: the New Deal form already reads
   * an agent's workbook, and this reuses that exact parser so the same sheet
   * lands in Travel Posting without retyping it row by row.
   */
  const handleImportWorkbook = async (file: File) => {
    if (importing) return;
    setImporting(true);
    try {
      const result = parseTravelWorkbook(await file.arrayBuffer());
      if (result.error) {
        toast.error(result.error);
        return;
      }
      const res = await importTravelPostingRowsAction({
        dealId,
        rows: result.policies.map((row) => ({
          travelAgent: row.travelAgentName,
          policyNumber: row.policyNumber || null,
          premium: row.premium || "0",
          commissionPercentage: row.commissionPercentage || "0",
          remarks: null,
        })),
        transfers: result.transfers.map((transfer) => ({
          // Sheets commonly list transfers without a date; the row is still
          // real money, so it is booked on the import date rather than dropped.
          transferDate: transfer.transferDate || todayInKarachi(),
          transferMode: transfer.transferMode,
          transferRef: transfer.transferRef || null,
          amount: transfer.amount || "0",
          remarks: transfer.remarks || null,
          paymentDestination: transfer.paymentDestination,
        })),
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      const imported = res.data;
      const parts = [
        `${imported?.importedRows ?? 0} travel ${imported?.importedRows === 1 ? "row" : "rows"}`,
      ];
      if (imported?.importedTransfers) {
        parts.push(`${imported.importedTransfers} transfers`);
      }
      toast.success(
        `Imported ${parts.join(" and ")}${imported?.skipped ? ` (${imported.skipped} incomplete rows skipped)` : ""}.`,
      );
      router.refresh();
    } finally {
      setImporting(false);
    }
  };

  const handleExportCsv = () => {
    const header = [
      "Travel Agent / Passenger",
      "Policy #",
      "Premium",
      "Commission %",
      "Approval Flag",
      "Remarks",
    ];
    const lines = [
      header.join(","),
      ...travelRows.map((r) =>
        [
          `"${r.travelAgent.replace(/"/g, '""')}"`,
          `"${r.policyNumber ?? ""}"`,
          r.premium,
          r.commissionPercentage,
          r.commissionApproval ? "YES (>45%)" : "NO",
          `"${(r.remarks ?? "").replace(/"/g, '""')}"`,
        ].join(","),
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `travel-posting-${dealId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddPolicy = () => {
    startTransition(async () => {
      const res = await addDealPolicyAction({
        dealId,
        coverNoteNumber: coverNoteNumber.trim() || null,
        policyNumber: bulkPolicyNumber.trim() || null,
        remarks: bulkRemarks.trim() || null,
        grossPremium: bulkGross.trim() || "0",
        netPremium: bulkNet.trim() || "0",
      });
      if (res.error) {
        toast.error(res.error ?? "Failed to add policy");
        return;
      }
      toast.success("Cover note / policy added");
      setCoverNoteNumber("");
      setBulkPolicyNumber("");
      setBulkRemarks("");
      setBulkGross("");
      setBulkNet("");
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      {isTravel && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
            <div className="space-y-1">
              <CardTitle className="text-base">Travel Posting</CardTitle>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>Posted Premium: {fmtPKR(Number(postedNet.toFixed(2)))}</span>
                <Badge variant={diff.isZero() ? "secondary" : "destructive"}>{balanceLabel}</Badge>
                {approvalRequired && (
                  <Badge variant="destructive">Commission &gt;45% Approval Required</Badge>
                )}
                {travelPostingId && canManagePostingStatus && (
                  <span className="flex items-center gap-2">
                    <Badge
                      variant={travelPostingSentStatus === "sent" ? "default" : "secondary"}
                      className="gap-1"
                    >
                      {travelPostingSentStatus === "sent" ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <Clock className="h-3 w-3" />
                      )}
                      {travelPostingSentStatus === "sent" ? "Sent" : "Unsent"}
                    </Badge>
                    <Select
                      value={travelPostingSentStatus}
                      disabled={isPending}
                      onValueChange={(value) =>
                        startTransition(async () => {
                          const res = await setTravelPostingSentStatusAction({
                            postingId: travelPostingId,
                            sentStatus: value === "sent" ? "sent" : "unsent",
                          });
                          if (res.error) {
                            toast.error(res.error);
                            return;
                          }
                          toast.success(
                            value === "sent" ? "Posting marked Sent" : "Posting marked Unsent",
                          );
                          router.refresh();
                        })
                      }
                    >
                      <SelectTrigger
                        aria-label="Change posting status"
                        className="h-7 w-24 text-xs"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="sent">Sent</SelectItem>
                        <SelectItem value="unsent">Unsent</SelectItem>
                      </SelectContent>
                    </Select>
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {canManage && approvalRequired && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isPending}
                  onClick={() =>
                    startTransition(async () => {
                      const res = await approveTravelCommissionAction({ dealId });
                      if (!res.error) {
                        toast.success("Travel commission approved");
                        router.refresh();
                      } else {
                        toast.error(res.error ?? "Failed to approve");
                      }
                    })
                  }
                >
                  Approve &gt;45%
                </Button>
              )}
              <label className="inline-flex items-center cursor-pointer">
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  disabled={isPending || importing}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void handleImportWorkbook(file);
                  }}
                />
                <span className="inline-flex items-center justify-center rounded-md border border-input bg-background px-3 h-8 text-xs font-medium hover:bg-accent hover:text-accent-foreground">
                  <Upload className="h-3.5 w-3.5 mr-1" />
                  {importing ? "Importing..." : "Import Excel"}
                </span>
              </label>
              <Button size="sm" variant="outline" onClick={handleExportCsv}>
                <Download className="h-3.5 w-3.5 mr-1" />
                Export CSV
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <Input
                placeholder="Travel Agent / Passenger *"
                value={travelAgent}
                onChange={(e) => setTravelAgent(e.target.value)}
              />
              <Input
                placeholder="Policy #"
                value={policyNumber}
                onChange={(e) => setPolicyNumber(e.target.value)}
              />
              <Input
                placeholder="Premium"
                value={premium}
                onChange={(e) => setPremium(sanitizeMoneyInput(e.target.value))}
              />
              <Input
                placeholder="Comm %"
                value={commPct}
                onChange={(e) => setCommPct(sanitizeMoneyInput(e.target.value))}
              />
              <div className="flex gap-1">
                <Input
                  placeholder="Remarks"
                  value={travelRemarks}
                  onChange={(e) => setTravelRemarks(e.target.value)}
                />
                <Button
                  size="icon"
                  aria-label="Add travel row"
                  disabled={isPending}
                  onClick={handleAddTravelRow}
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {travelRows.length > 0 && (
              <div className="border rounded-md overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="text-left p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Travel Agent / Passenger</th>
                      <th className="text-left p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Policy #</th>
                      <th className="text-right p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Premium</th>
                      <th className="text-right p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Comm %</th>
                      <th className="text-left p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Remarks</th>
                      <th className="p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground" />
                    </tr>
                  </thead>
                  <tbody>
                    {travelRows.map((r) => (
                      <tr key={r.id} className="border-t">
                        <td className="p-2 font-medium">{r.travelAgent}</td>
                        <td className="p-2">{r.policyNumber ?? "—"}</td>
                        <td className="p-2 text-right">{fmtPKR(Number(r.premium))}</td>
                        <td className="p-2 text-right">
                          {r.commissionPercentage}%
                          {r.commissionApproval && (
                            <Badge variant="destructive" className="ml-1 text-xs">
                              &gt;45%
                            </Badge>
                          )}
                        </td>
                        <td className="p-2">{r.remarks ?? "—"}</td>
                        <td className="p-2 text-right">
                          <Button
                            size="icon"
                            aria-label="Delete travel row"
                            variant="ghost"
                            className="h-6 w-6"
                            disabled={isPending}
                            onClick={() =>
                              startTransition(async () => {
                                await deleteTravelPostingRowAction({
                                  rowId: r.id,
                                  dealId,
                                });
                                router.refresh();
                              })
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {isTravel && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
            <CardTitle className="text-base">Amount Transfer Details</CardTitle>
            <Badge
              variant={totalTransferred.minus(postedNet).isZero() ? "secondary" : "destructive"}
            >
              Transferred: {fmtPKR(Number(totalTransferred.toFixed(2)))}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
              <Input type="date" value={trDate} onChange={(e) => setTrDate(e.target.value)} />
              <Select value={trMode} onValueChange={(v) => setTrMode(v as TravelTransferMode)}>
                <SelectTrigger className="h-9 w-full text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                  <SelectItem value="cheque">Cheque</SelectItem>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="online">Online</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={trDestination}
                onValueChange={(v) => setTrDestination(v as "company" | "insurance_company")}
              >
                <SelectTrigger className="h-9 w-full text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="company">Paid to Company (receivable)</SelectItem>
                  <SelectItem value="insurance_company">
                    Paid directly to Insurance Company
                  </SelectItem>
                </SelectContent>
              </Select>
              <Input
                placeholder="TID / Ref"
                value={trRef}
                onChange={(e) => setTrRef(e.target.value)}
              />
              <Input
                placeholder="Amount (PKR)"
                value={trAmount}
                onChange={(e) => setTrAmount(sanitizeMoneyInput(e.target.value))}
              />
              <div className="flex gap-1">
                <Input
                  placeholder="Remarks"
                  value={trRemarks}
                  onChange={(e) => setTrRemarks(e.target.value)}
                />
                <Button
                  size="icon"
                  aria-label="Add travel transfer"
                  disabled={isPending}
                  onClick={() =>
                    startTransition(async () => {
                      const res = await addTravelTransferAction({
                        dealId,
                        transferDate: trDate,
                        transferMode: trMode,
                        transferRef: trRef.trim() || null,
                        amount: trAmount.trim() || "0",
                        remarks: trRemarks.trim() || null,
                        paymentDestination: trDestination,
                      });
                      if (res.error) {
                        toast.error(res.error);
                        return;
                      }
                      toast.success("Transfer added");
                      setTrRef("");
                      setTrAmount("");
                      setTrRemarks("");
                      router.refresh();
                    })
                  }
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>
            {travelTransfers.length > 0 && (
              <div className="border rounded-md overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="text-left p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Date</th>
                      <th className="text-left p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Mode / Bank</th>
                      <th className="text-left p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">TID / Ref</th>
                      <th className="text-left p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Paid To</th>
                      <th className="text-right p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Amount</th>
                      <th className="text-left p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Remarks</th>
                      <th className="p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground" />
                    </tr>
                  </thead>
                  <tbody>
                    {travelTransfers.map((t) => (
                      <tr key={t.id} className="border-t">
                        <td className="p-2">{t.transferDate}</td>
                        <td className="p-2">{t.transferMode}</td>
                        <td className="p-2">{t.transferRef ?? "-"}</td>
                        <td className="p-2">{travelDestinationLabel(t.paymentDestination)}</td>
                        <td className="p-2 text-right tabular-nums">{fmtPKR(Number(t.amount))}</td>
                        <td className="p-2">{t.remarks ?? "—"}</td>
                        <td className="p-2 text-right">
                          <Button
                            size="icon"
                            aria-label="Delete travel transfer"
                            variant="ghost"
                            className="h-6 w-6"
                            disabled={isPending}
                            onClick={() =>
                              startTransition(async () => {
                                await deleteTravelTransferAction({
                                  transferId: t.id,
                                  dealId,
                                });
                                router.refresh();
                              })
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {showBulkPolicies && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Bulk Cover Note &amp; Policy Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <Input
                placeholder="Cover Note #"
                value={coverNoteNumber}
                onChange={(e) => setCoverNoteNumber(e.target.value)}
              />
              <Input
                placeholder="Policy #"
                value={bulkPolicyNumber}
                onChange={(e) => setBulkPolicyNumber(e.target.value)}
              />
              <Input
                placeholder="Remarks"
                value={bulkRemarks}
                onChange={(e) => setBulkRemarks(e.target.value)}
              />
              <Input
                placeholder="Gross Premium"
                value={bulkGross}
                onChange={(e) => setBulkGross(sanitizeMoneyInput(e.target.value))}
              />
              <div className="flex gap-1">
                <Input
                  placeholder="Net Premium"
                  value={bulkNet}
                  onChange={(e) => setBulkNet(sanitizeMoneyInput(e.target.value))}
                />
                <Button
                  size="icon"
                  aria-label="Add policy"
                  disabled={isPending}
                  onClick={handleAddPolicy}
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {policies.length > 0 && (
              <div className="border rounded-md overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="text-left p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cover Note #</th>
                      <th className="text-left p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Policy #</th>
                      <th className="text-left p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Remarks</th>
                      <th className="text-right p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Gross</th>
                      <th className="text-right p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Net</th>
                      <th className="p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground" />
                    </tr>
                  </thead>
                  <tbody>
                    {policies.map((p) => (
                      <tr key={p.id} className="border-t">
                        <td className="p-2">{p.coverNoteNumber ?? "—"}</td>
                        <td className="p-2">{p.policyNumber ?? "—"}</td>
                        <td className="p-2">{p.remarks ?? "—"}</td>
                        <td className="p-2 text-right">{fmtPKR(Number(p.grossPremium))}</td>
                        <td className="p-2 text-right">{fmtPKR(Number(p.netPremium))}</td>
                        <td className="p-2 text-right">
                          <Button
                            size="icon"
                            aria-label="Delete policy"
                            variant="ghost"
                            className="h-6 w-6"
                            disabled={isPending}
                            onClick={() =>
                              startTransition(async () => {
                                await deleteDealPolicyAction({
                                  policyId: p.id,
                                  dealId,
                                });
                                router.refresh();
                              })
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
