"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { Download, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  addDealPolicyAction,
  addTravelPostingRowAction,
  approveTravelCommissionAction,
  deleteDealPolicyAction,
  deleteTravelPostingRowAction,
} from "@/actions/travel-posting.actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { fmtPKR } from "@/lib/format";

export interface TravelRowItem {
  id: string;
  passengerName: string;
  passportNumber: string | null;
  destination: string | null;
  policyNumber: string | null;
  grossAmount: string;
  netAmount: string;
  commissionPercentage: string;
  commissionApproval: boolean;
  transferStatus: string;
}

export interface DealPolicyItem {
  id: string;
  coverNoteNumber: string | null;
  policyNumber: string | null;
  insuredName: string | null;
  grossPremium: string;
  netPremium: string;
}

export function DealTravelAndBulkPoliciesCard({
  dealId,
  dealNetPremium,
  isTravel,
  canManage,
  approvalRequired,
  travelRows,
  policies,
}: {
  dealId: string;
  dealNetPremium: string;
  isTravel: boolean;
  canManage: boolean;
  approvalRequired: boolean;
  travelRows: TravelRowItem[];
  policies: DealPolicyItem[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [passengerName, setPassengerName] = useState("");
  const [passportNumber, setPassportNumber] = useState("");
  const [destination, setDestination] = useState("");
  const [policyNumber, setPolicyNumber] = useState("");
  const [grossAmount, setGrossAmount] = useState("");
  const [netAmount, setNetAmount] = useState("");
  const [commPct, setCommPct] = useState("");

  const [coverNoteNumber, setCoverNoteNumber] = useState("");
  const [bulkPolicyNumber, setBulkPolicyNumber] = useState("");
  const [insuredName, setInsuredName] = useState("");
  const [bulkGross, setBulkGross] = useState("");
  const [bulkNet, setBulkNet] = useState("");

  const postedNet = travelRows.reduce(
    (acc, r) => acc.plus(new Decimal(r.netAmount || 0)),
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
    if (!passengerName.trim()) {
      toast.error("Passenger name is required");
      return;
    }
    startTransition(async () => {
      const res = await addTravelPostingRowAction({
        dealId,
        passengerName: passengerName.trim(),
        passportNumber: passportNumber.trim() || null,
        destination: destination.trim() || null,
        policyNumber: policyNumber.trim() || null,
        grossAmount: grossAmount.trim() || "0",
        netAmount: netAmount.trim() || "0",
        commissionPercentage: commPct.trim() || "0",
      });
      if (res.error) {
        toast.error(res.error ?? "Failed to add travel row");
        return;
      }
      toast.success("Travel row added");
      setPassengerName("");
      setPassportNumber("");
      setDestination("");
      setPolicyNumber("");
      setGrossAmount("");
      setNetAmount("");
      setCommPct("");
      router.refresh();
    });
  };

  const handleExportCsv = () => {
    const header = [
      "Passenger",
      "Passport",
      "Destination",
      "Policy #",
      "Gross",
      "Net",
      "Commission %",
      "Approval Flag",
    ];
    const lines = [
      header.join(","),
      ...travelRows.map((r) =>
        [
          `"${r.passengerName.replace(/"/g, '""')}"`,
          `"${r.passportNumber ?? ""}"`,
          `"${r.destination ?? ""}"`,
          `"${r.policyNumber ?? ""}"`,
          r.grossAmount,
          r.netAmount,
          r.commissionPercentage,
          r.commissionApproval ? "YES (>45%)" : "NO",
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
        insuredName: insuredName.trim() || null,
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
      setInsuredName("");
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
                <span>Posted Net: {fmtPKR(Number(postedNet.toFixed(2)))}</span>
                <Badge variant={diff.isZero() ? "secondary" : "destructive"}>
                  {balanceLabel}
                </Badge>
                {approvalRequired && (
                  <Badge variant="destructive">
                    Commission &gt;45% Approval Required
                  </Badge>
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
              <Button size="sm" variant="outline" onClick={handleExportCsv}>
                <Download className="h-3.5 w-3.5 mr-1" />
                Export CSV
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              <Input
                placeholder="Passenger *"
                value={passengerName}
                onChange={(e) => setPassengerName(e.target.value)}
              />
              <Input
                placeholder="Passport #"
                value={passportNumber}
                onChange={(e) => setPassportNumber(e.target.value)}
              />
              <Input
                placeholder="Destination"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
              />
              <Input
                placeholder="Policy #"
                value={policyNumber}
                onChange={(e) => setPolicyNumber(e.target.value)}
              />
              <Input
                placeholder="Gross"
                value={grossAmount}
                onChange={(e) => setGrossAmount(e.target.value)}
              />
              <Input
                placeholder="Net"
                value={netAmount}
                onChange={(e) => setNetAmount(e.target.value)}
              />
              <div className="flex gap-1">
                <Input
                  placeholder="Comm %"
                  value={commPct}
                  onChange={(e) => setCommPct(e.target.value)}
                />
                <Button size="icon" disabled={isPending} onClick={handleAddTravelRow}>
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {travelRows.length > 0 && (
              <div className="border rounded-md overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="text-left p-2">Passenger</th>
                      <th className="text-left p-2">Passport</th>
                      <th className="text-left p-2">Destination</th>
                      <th className="text-left p-2">Policy #</th>
                      <th className="text-right p-2">Gross</th>
                      <th className="text-right p-2">Net</th>
                      <th className="text-right p-2">Comm %</th>
                      <th className="p-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {travelRows.map((r) => (
                      <tr key={r.id} className="border-t">
                        <td className="p-2 font-medium">{r.passengerName}</td>
                        <td className="p-2">{r.passportNumber ?? "—"}</td>
                        <td className="p-2">{r.destination ?? "—"}</td>
                        <td className="p-2">{r.policyNumber ?? "—"}</td>
                        <td className="p-2 text-right">{fmtPKR(Number(r.grossAmount))}</td>
                        <td className="p-2 text-right">{fmtPKR(Number(r.netAmount))}</td>
                        <td className="p-2 text-right">
                          {r.commissionPercentage}%
                          {r.commissionApproval && (
                            <Badge variant="destructive" className="ml-1 text-[10px]">
                              &gt;45%
                            </Badge>
                          )}
                        </td>
                        <td className="p-2 text-right">
                          <Button
                            size="icon"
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
              placeholder="Insured Name"
              value={insuredName}
              onChange={(e) => setInsuredName(e.target.value)}
            />
            <Input
              placeholder="Gross Premium"
              value={bulkGross}
              onChange={(e) => setBulkGross(e.target.value)}
            />
            <div className="flex gap-1">
              <Input
                placeholder="Net Premium"
                value={bulkNet}
                onChange={(e) => setBulkNet(e.target.value)}
              />
              <Button size="icon" disabled={isPending} onClick={handleAddPolicy}>
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {policies.length > 0 && (
            <div className="border rounded-md overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="text-left p-2">Cover Note #</th>
                    <th className="text-left p-2">Policy #</th>
                    <th className="text-left p-2">Insured Name</th>
                    <th className="text-right p-2">Gross</th>
                    <th className="text-right p-2">Net</th>
                    <th className="p-2" />
                  </tr>
                </thead>
                <tbody>
                  {policies.map((p) => (
                    <tr key={p.id} className="border-t">
                      <td className="p-2">{p.coverNoteNumber ?? "—"}</td>
                      <td className="p-2">{p.policyNumber ?? "—"}</td>
                      <td className="p-2">{p.insuredName ?? "—"}</td>
                      <td className="p-2 text-right">{fmtPKR(Number(p.grossPremium))}</td>
                      <td className="p-2 text-right">{fmtPKR(Number(p.netPremium))}</td>
                      <td className="p-2 text-right">
                        <Button
                          size="icon"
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
    </div>
  );
}
