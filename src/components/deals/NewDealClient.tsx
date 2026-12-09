"use client";

import { useMemo, useState } from "react";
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
import { Label } from "@/components/ui/label";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import { createDealAction } from "@/actions/deals.actions";
import { PaymentScheduleBuilder } from "@/components/deals/PaymentScheduleBuilder";
import {
  TravelBulkPolicies,
  emptyTravelRow,
  emptyTransferRow,
  type TravelPolicyRow,
  type TravelTransferRow,
} from "@/components/deals/TravelBulkPolicies";
import { uploadDocumentToR2 } from "@/lib/r2-client";
import { fmtPKR } from "@/lib/format";
import { toast } from "sonner";
import { ArrowLeft, Save } from "lucide-react";

interface NewDealClientProps {
  role: "admin" | "management" | "team_lead" | "do";
  currentUserId: string;
  defaultBasePercentage: string;
  commissionMatrix?: Record<string, Record<string, string>>;
  clientOptions: SearchableOption[];
  companyOptions: SearchableOption[];
  typeOptions: SearchableOption[];
  stageOptions: SearchableOption[];
  sourceOptions: SearchableOption[];
  doOptions: SearchableOption[];
}

export function NewDealClient({
  role,
  currentUserId,
  defaultBasePercentage,
  commissionMatrix = {},
  clientOptions,
  companyOptions,
  typeOptions,
  stageOptions,
  sourceOptions,
  doOptions,
}: NewDealClientProps) {
  const router = useRouter();
  const [submissionKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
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

  const [dealType, setDealType] = useState<"fresh" | "renewal">("fresh");
  const [clientId, setClientId] = useState("");
  const [stageId, setStageId] = useState(stageOptions[0]?.value ?? "");
  const [companyId, setCompanyId] = useState("");
  const [typeId, setTypeId] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [assignedDoId, setAssignedDoId] = useState(role === "do" ? currentUserId : "");
  const [grossPremium, setGrossPremium] = useState("0");
  const [netPremium, setNetPremium] = useState("0");
  const [commissionPct, setCommissionPct] = useState("0");
  const [marketingPct, setMarketingPct] = useState("0");
  const [policyNumber, setPolicyNumber] = useState("");
  const [coverNoteNumber, setCoverNoteNumber] = useState("");
  const [policyType, setPolicyType] = useState<"single" | "bulk">("single");
  const [travelPolicies, setTravelPolicies] = useState<TravelPolicyRow[]>([emptyTravelRow()]);
  const [travelTransfers, setTravelTransfers] = useState<TravelTransferRow[]>([emptyTransferRow()]);
  const [bulkRows, setBulkRows] = useState<
    Array<{
      coverNote: string;
      policyNumber: string;
      grossPremium: string;
      netPremium: string;
      remarks: string;
    }>
  >([{ coverNote: "", policyNumber: "", grossPremium: "", netPremium: "", remarks: "" }]);
  const [policyStartDate, setPolicyStartDate] = useState("");
  const [policyEndDate, setPolicyEndDate] = useState("");
  const [renewalDate, setRenewalDate] = useState("");
  const [paymentSchedule, setPaymentSchedule] = useState("Annually");
  const [loadingAmount, setLoadingAmount] = useState("0");
  const [paymentDestination, setPaymentDestination] = useState<"company" | "insurance_company">(
    "company",
  );
  const [paymentMethod, setPaymentMethod] = useState("");
  const [paymentReceiveDate, setPaymentReceiveDate] = useState("");
  const [transactionRef, setTransactionRef] = useState("");
  const [paymentRemarks, setPaymentRemarks] = useState("");
  const [b2bTakerName, setB2bTakerName] = useState("");
  const [b2bCommissionType, setB2bCommissionType] = useState<"fixed" | "percentage">("fixed");
  const [b2bCommission, setB2bCommission] = useState("0");
  const [notes, setNotes] = useState("");
  const [lostReason, setLostReason] = useState("");
  const isLostStage = useMemo(
    () => /lost/i.test(stageOptions.find((s) => s.value === stageId)?.label ?? ""),
    [stageOptions, stageId],
  );
  const [city, setCity] = useState("");
  const [customInstallments, setCustomInstallments] = useState<
    Array<{ dueDate: string; amount: string }>
  >([]);
  const [receiptFiles, setReceiptFiles] = useState<File[]>([]);

  const canSeeFullCalculations = role === "admin" || role === "management";
  const selectedTypeLabel = typeOptions.find((t) => t.value === typeId)?.label ?? "";
  const isTravel = /travel/i.test(selectedTypeLabel);

  const isTravelProduct = useMemo(
    () =>
      (typeOptions.find((t) => t.value === typeId)?.label ?? "").toLowerCase().includes("travel"),
    [typeOptions, typeId],
  );

  const lockedCommissionRate = useMemo(() => {
    if (!companyId || !typeId) return null;
    const rate = commissionMatrix[companyId]?.[typeId];
    return rate && rate.trim() !== "" ? rate : null;
  }, [companyId, typeId, commissionMatrix]);

  const effectiveCommissionPct = lockedCommissionRate ?? commissionPct;

  const liveCalc = useMemo(() => {
    try {
      const gross = new Decimal(grossPremium || 0);
      const net = new Decimal(netPremium || 0);
      const commPct = new Decimal(effectiveCommissionPct || 0).div(100);
      const mktgPct = new Decimal(marketingPct || 0).div(100);
      const basePct = new Decimal(defaultBasePercentage || 13);

      const commBeforeTax = net.times(commPct);
      const commTax = commBeforeTax.times(0.17);
      const commAfterTax = commBeforeTax.minus(commTax);

      const mktgBeforeTax = net.times(mktgPct);
      const mktgTax = mktgBeforeTax.times(0.09);
      const mktgAfterTax = mktgBeforeTax.minus(mktgTax);

      const loading = new Decimal(loadingAmount || 0);
      const b2bVal =
        b2bCommissionType === "percentage"
          ? net.times(new Decimal(b2bCommission || 0).div(100))
          : new Decimal(b2bCommission || 0);

      const totalIncome = commAfterTax.plus(mktgAfterTax).plus(loading).minus(b2bVal);
      const incomePct = net.gt(0) ? totalIncome.div(net).times(100) : new Decimal(0);
      const tagged = net.times(basePct.div(100));

      return {
        gross: gross.toNumber(),
        net: net.toNumber(),
        commBeforeTax: commBeforeTax.toNumber(),
        commTax: commTax.toNumber(),
        commAfterTax: commAfterTax.toNumber(),
        mktgBeforeTax: mktgBeforeTax.toNumber(),
        mktgTax: mktgTax.toNumber(),
        mktgAfterTax: mktgAfterTax.toNumber(),
        totalIncome: totalIncome.toNumber(),
        incomePct: incomePct.toFixed(2),
        basePct: basePct.toFixed(2),
        tagged: tagged.toNumber(),
      };
    } catch {
      return {
        gross: 0,
        net: 0,
        commBeforeTax: 0,
        commTax: 0,
        commAfterTax: 0,
        mktgBeforeTax: 0,
        mktgTax: 0,
        mktgAfterTax: 0,
        totalIncome: 0,
        incomePct: "0.00",
        basePct: String(defaultBasePercentage || "13"),
        tagged: 0,
      };
    }
  }, [
    grossPremium,
    netPremium,
    effectiveCommissionPct,
    marketingPct,
    loadingAmount,
    b2bCommission,
    b2bCommissionType,
    defaultBasePercentage,
  ]);

  const taggedPreview = liveCalc.tagged.toFixed(2);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setSubmitError(null);
    if (!clientId || !stageId) {
      const msg = "Please select both a Client and a Deal Stage.";
      setSubmitError(msg);
      toast.error(msg, { duration: Infinity });
      return;
    }

    if (isLostStage && !lostReason.trim()) {
      const msg = "Lost Reason is required when selecting a Lost stage.";
      setSubmitError(msg);
      toast.error(msg, { duration: Infinity });
      return;
    }
    setBusy(true);
    const res = await createDealAction({
      submissionKey,
      dealType,
      clientId,
      stageId,
      insuranceCompanyId: companyId || null,
      insuranceTypeId: typeId || null,
      sourceId: sourceId || null,
      assignedDoId: assignedDoId || null,
      city: city.trim() || null,
      grossPremium,
      netPremium,
      commissionPercentage: effectiveCommissionPct,
      marketingBudgetPercentage: marketingPct,
      policyNumber: policyNumber || null,
      coverNoteNumber: coverNoteNumber || null,
      policyType,
      policyStartDate: policyStartDate || null,
      policyEndDate: policyEndDate || null,
      renewalDate: renewalDate || null,
      paymentSchedule: paymentSchedule as
        "Monthly" | "Quarterly" | "Bi-Annually" | "Annually" | "Custom",
      customInstallments:
        paymentSchedule === "Custom" && customInstallments.length > 0
          ? customInstallments
          : undefined,
      travelPolicies:
        isTravelProduct && policyType === "bulk"
          ? travelPolicies
              .filter((p) => p.policyNumber.trim() !== "")
              .map((p, idx) => ({
                serialNumber: p.serialNumber || String(idx + 1),
                travelAgentName: p.travelAgentName || "",
                policyIssueDate: p.policyIssueDate || "",
                policyNumber: p.policyNumber.trim(),
                premium: p.premium || "0",
                commissionPercentage: p.commissionPercentage || "0",
              }))
          : undefined,
      loading: loadingAmount || "0",
      paymentDestination,
      paymentMode: paymentMethod || null,
      paymentReceiveDate: paymentReceiveDate || null,
      transactionReference: transactionRef || null,
      paymentRemarks: paymentRemarks || null,
      b2bCommissionType,
      b2bCommission: b2bCommission || "0",
      notes:
        isLostStage && lostReason.trim()
          ? `${notes ? `${notes}\n` : ""}Lost Reason: ${lostReason.trim()}`
          : notes || null,
    });
    if (res.error) {
      setBusy(false);
      setSubmitError(res.error);
      toast.error(res.error, { duration: Infinity });
      return;
    }

    const createdDealId = res.data?.dealId;
    if (createdDealId && receiptFiles.length > 0) {
      let failed = 0;
      for (const file of receiptFiles) {
        const up = await uploadDocumentToR2({
          file,
          folder: "deals",
          entityId: createdDealId,
          docType: "Payment Receipt",
        });
        if (up.error) failed++;
      }
      if (failed > 0) {
        toast.warning(
          `Deal created, but ${failed} receipt upload(s) failed. You can retry on the deal page.`,
        );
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
        grossPremium,
        netPremium,
      });
    } else {
      router.push("/deals");
    }
  };

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div>
        <Link
          href="/deals"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground mb-2"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Deals
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">New Deal</h1>
        <p className="text-sm text-muted-foreground">
          Create a new policy deal with idempotent submission protection and immutable base
          percentage snapshotting.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleSubmit} className="lg:col-span-8 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Policy &amp; Attribution Details</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Deal Type</Label>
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
                <Label>Insurance Company</Label>
                <SearchableSelect
                  options={companyOptions}
                  value={companyId}
                  onValueChange={setCompanyId}
                  placeholder="Select insurer..."
                  searchPlaceholder="Search insurer..."
                />
              </div>

              <div className="space-y-1.5">
                <Label>Insurance Type</Label>
                <SearchableSelect
                  options={typeOptions}
                  value={typeId}
                  onValueChange={setTypeId}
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
                <Label>Lead Source</Label>
                <SearchableSelect
                  options={sourceOptions}
                  value={sourceId}
                  onValueChange={setSourceId}
                  placeholder="Select lead source..."
                  searchPlaceholder="Search source..."
                />
              </div>

              {role !== "do" && (
                <div className="space-y-1.5">
                  <Label>Assigned DO (Producer)</Label>
                  <SearchableSelect
                    options={doOptions}
                    value={assignedDoId}
                    onValueChange={setAssignedDoId}
                    placeholder="Select DO..."
                    searchPlaceholder="Search DO by name or email..."
                  />
                </div>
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
                <Label>Policy Type *</Label>
                <SearchableSelect
                  options={[
                    { value: "single", label: "Single Policy" },
                    { value: "bulk", label: "Bulk Policy" },
                  ]}
                  value={policyType}
                  onValueChange={(v) => setPolicyType(v as "single" | "bulk")}
                />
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
                    if (val) {
                      const d = new Date(val);
                      d.setFullYear(d.getFullYear() + 1);
                      d.setDate(d.getDate() - 1);
                      setPolicyEndDate(d.toISOString().slice(0, 10));
                    }
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="policyEndDate">Policy End (auto +1 solar year)</Label>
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

          {isTravelProduct && policyType === "single" && (
            <Card className="border-amber-500/30 bg-amber-500/5">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Travel Product Detected</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground leading-relaxed">
                Choose Policy Type &ldquo;Bulk Policy&rdquo; to enter travel policies in the travel
                sheet format (Travel Agent, Date of Issued, Policy No., Premium, Commission 0–45%,
                auto Payable to Insurance Company, Agent, Remarks) plus the amount transfer details.
                Posting From/To and Balanced/Excess/Deficit reconciliation remain on the Deal detail
                page; the deal cannot be moved to Won until posting is Balanced.
              </CardContent>
            </Card>
          )}

          {isTravelProduct && policyType === "bulk" && (
            <TravelBulkPolicies
              policies={travelPolicies}
              onPoliciesChange={(next) => {
                setTravelPolicies(next);
                const total = next.reduce((s, r) => s + (Number(r.premium) || 0), 0);
                setGrossPremium(String(total));
                setNetPremium(String(total));
              }}
              transfers={travelTransfers}
              onTransfersChange={setTravelTransfers}
              duplicateErrors={{}}
              onCheckDuplicate={async () => {}}
              disabled={busy}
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
                      <th className="text-left p-2">Cover Note</th>
                      <th className="text-left p-2">Policy No.</th>
                      <th className="text-right p-2">Gross (PKR)</th>
                      <th className="text-right p-2">Net (PKR)</th>
                      <th className="text-left p-2">Remarks</th>
                      <th className="p-2" />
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
                              const val = e.target.value.replace(/[^0-9.]/g, "");
                              const next = [...bulkRows];
                              next[idx] = { ...row, grossPremium: val };
                              setBulkRows(next);
                              const sumG = next.reduce(
                                (s, r) => s + (Number(r.grossPremium) || 0),
                                0,
                              );
                              setGrossPremium(String(sumG));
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
                              const val = e.target.value.replace(/[^0-9.]/g, "");
                              const next = [...bulkRows];
                              next[idx] = { ...row, netPremium: val };
                              setBulkRows(next);
                              const sumN = next.reduce(
                                (s, r) => s + (Number(r.netPremium) || 0),
                                0,
                              );
                              setNetPremium(String(sumN));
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
                                  String(
                                    next.reduce((s, r) => s + (Number(r.grossPremium) || 0), 0),
                                  ),
                                );
                                setNetPremium(
                                  String(next.reduce((s, r) => s + (Number(r.netPremium) || 0), 0)),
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

          {!(isTravelProduct && policyType === "bulk") && (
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
                    onChange={(e) => setGrossPremium(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="net">Net Premium (PKR) *</Label>
                  <Input
                    id="net"
                    type="text"
                    inputMode="decimal"
                    required
                    value={netPremium}
                    onChange={(e) => setNetPremium(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="commPct">
                    Commission %{" "}
                    {lockedCommissionRate !== null && (
                      <span className="text-[11px] font-normal text-blue-600">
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
                        setCommissionPct(e.target.value);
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
                    onChange={(e) => setMarketingPct(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="loadingAmount">Loading (PKR)</Label>
                  <Input
                    id="loadingAmount"
                    type="text"
                    inputMode="decimal"
                    value={loadingAmount}
                    onChange={(e) => setLoadingAmount(e.target.value)}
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
                  <span className="font-semibold">{fmtPKR(Number(taggedPreview))}</span>
                </div>

                <div className="md:col-span-2 space-y-1.5">
                  <Label htmlFor="notes">Notes</Label>
                  <Input
                    id="notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional deal remarks..."
                  />
                </div>
              </CardContent>
            </Card>
          )}

          {paymentSchedule === "Custom" && (
            <Card>
              <CardContent className="pt-6">
                <PaymentScheduleBuilder
                  scheduleType={
                    paymentSchedule as
                      "Monthly" | "Quarterly" | "Bi-Annually" | "Annually" | "Custom"
                  }
                  onScheduleTypeChange={(t) => setPaymentSchedule(t)}
                  totalAmount={grossPremium}
                  policyStartDate={policyStartDate || new Date().toISOString().slice(0, 10)}
                  customInstallments={customInstallments}
                  onCustomInstallmentsChange={setCustomInstallments}
                />
              </CardContent>
            </Card>
          )}

          {paymentDestination === "company" && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Payment to Company — Collection Details</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label>Payment Method</Label>
                  <SearchableSelect
                    options={[
                      { value: "bank_transfer", label: "Bank Transfer" },
                      { value: "cheque", label: "Cheque" },
                      { value: "cash", label: "Cash" },
                      { value: "online", label: "Online / Card" },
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
                    onChange={(e) => setPaymentReceiveDate(e.target.value)}
                  />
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
                  <Label htmlFor="paymentReceipts">Payment Receipts (attach one or more)</Label>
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
                  onChange={(e) => setB2bCommission(e.target.value)}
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
              {busy ? "Saving Deal..." : "Create Deal"}
            </Button>
          </div>
        </form>

        {!isTravel && (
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
                    <span className="font-medium tabular-nums">{fmtPKR(liveCalc.gross)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Net Premium (manual)</span>
                    <span className="font-medium tabular-nums">{fmtPKR(liveCalc.net)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Commission Before Tax</span>
                    <span className="font-medium tabular-nums">
                      {fmtPKR(liveCalc.commBeforeTax)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Commission Tax (17%)</span>
                    <span className="font-medium tabular-nums">{fmtPKR(liveCalc.commTax)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Commission After Tax</span>
                    <span className="font-medium tabular-nums">
                      {fmtPKR(liveCalc.commAfterTax)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Marketing Before Tax</span>
                    <span className="font-medium tabular-nums">
                      {fmtPKR(liveCalc.mktgBeforeTax)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Marketing Tax (9%)</span>
                    <span className="font-medium tabular-nums">{fmtPKR(liveCalc.mktgTax)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Marketing After Tax</span>
                    <span className="font-medium tabular-nums">
                      {fmtPKR(liveCalc.mktgAfterTax)}
                    </span>
                  </div>
                  <div className="border-t pt-2.5 flex justify-between font-semibold">
                    <span>Total Income</span>
                    <span className="tabular-nums">{fmtPKR(liveCalc.totalIncome)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Income %</span>
                    <span className="font-medium tabular-nums">{liveCalc.incomePct}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">
                      Tagged Premium % (base {defaultBasePercentage}%)
                    </span>
                    <span className="font-medium tabular-nums">{liveCalc.basePct}%</span>
                  </div>
                </>
              )}
              <div className="flex justify-between font-semibold">
                <span>Tagged Premium</span>
                <span className="tabular-nums">{fmtPKR(liveCalc.tagged)}</span>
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
