"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Decimal from "decimal.js";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  SearchableSelect,
  type SearchableOption,
} from "@/components/shared/SearchableSelect";
import { createDealAction } from "@/actions/deals.actions";
import { fmtPKR } from "@/lib/format";
import { toast } from "sonner";
import { ArrowLeft, Save } from "lucide-react";

interface NewDealClientProps {
  role: "admin" | "management" | "team_lead" | "do";
  currentUserId: string;
  defaultBasePercentage: string;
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

  const [dealType, setDealType] = useState<"fresh" | "renewal">("fresh");
  const [clientId, setClientId] = useState("");
  const [stageId, setStageId] = useState(stageOptions[0]?.value ?? "");
  const [companyId, setCompanyId] = useState("");
  const [typeId, setTypeId] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [assignedDoId, setAssignedDoId] = useState(
    role === "do" ? currentUserId : "",
  );
  const [grossPremium, setGrossPremium] = useState("0");
  const [netPremium, setNetPremium] = useState("0");
  const [commissionPct, setCommissionPct] = useState("0");
  const [marketingPct, setMarketingPct] = useState("0");
  const [policyNumber, setPolicyNumber] = useState("");
  const [notes, setNotes] = useState("");

  const liveCalc = useMemo(() => {
    try {
      const gross = new Decimal(grossPremium || 0);
      const net = new Decimal(netPremium || 0);
      const commPct = new Decimal(commissionPct || 0).div(100);
      const mktgPct = new Decimal(marketingPct || 0).div(100);
      const basePct = new Decimal(defaultBasePercentage || 13);

      const commBeforeTax = net.times(commPct);
      const commTax = commBeforeTax.times(0.17);
      const commAfterTax = commBeforeTax.minus(commTax);

      const mktgBeforeTax = net.times(mktgPct);
      const mktgTax = mktgBeforeTax.times(0.09);
      const mktgAfterTax = mktgBeforeTax.minus(mktgTax);

      const totalIncome = commAfterTax.plus(mktgAfterTax);
      const incomePct = net.gt(0)
        ? totalIncome.div(net).times(100)
        : new Decimal(0);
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
  }, [grossPremium, netPremium, commissionPct, marketingPct, defaultBasePercentage]);

  const taggedPreview = liveCalc.tagged.toFixed(2);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!clientId || !stageId) {
      toast.error("Please select both a Client and a Deal Stage.");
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
      grossPremium,
      netPremium,
      commissionPercentage: commissionPct,
      marketingBudgetPercentage: marketingPct,
      policyNumber: policyNumber || null,
      notes: notes || null,
    });
    setBusy(false);

    if (res.error) {
      toast.error(res.error);
      return;
    }

    toast.success(`Deal ${res.data?.dealNumber ?? ""} created successfully.`);
    router.push("/deals");
  };

  return (
    <div className="p-6 max-w-[1320px] mx-auto space-y-6">
      <div>
        <Link
          href="/deals"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground mb-2"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Deals
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">New Deal</h1>
        <p className="text-sm text-muted-foreground">
          Create a new policy deal with idempotent submission protection and
          immutable base percentage snapshotting.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form onSubmit={handleSubmit} className="lg:col-span-8 space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Policy &amp; Attribution Details
            </CardTitle>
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
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Premium &amp; Commission Figures
            </CardTitle>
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
              <Label htmlFor="commPct">Commission %</Label>
              <Input
                id="commPct"
                type="text"
                inputMode="decimal"
                value={commissionPct}
                onChange={(e) => setCommissionPct(e.target.value)}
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

            <div className="md:col-span-2 rounded-md bg-muted/40 border p-3 flex items-center justify-between text-sm">
              <span className="text-muted-foreground">
                Tagged Premium ({defaultBasePercentage}% snapshot)
              </span>
              <span className="font-semibold">
                {fmtPKR(Number(taggedPreview))}
              </span>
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

      <Card className="lg:col-span-4 lg:sticky lg:top-6">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">
            Live Calculations
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5 text-sm">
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
            <span className="font-medium tabular-nums">{fmtPKR(liveCalc.commBeforeTax)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Commission Tax (17%)</span>
            <span className="font-medium tabular-nums">{fmtPKR(liveCalc.commTax)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Commission After Tax</span>
            <span className="font-medium tabular-nums">{fmtPKR(liveCalc.commAfterTax)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Marketing Before Tax</span>
            <span className="font-medium tabular-nums">{fmtPKR(liveCalc.mktgBeforeTax)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Marketing Tax (9%)</span>
            <span className="font-medium tabular-nums">{fmtPKR(liveCalc.mktgTax)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Marketing After Tax</span>
            <span className="font-medium tabular-nums">{fmtPKR(liveCalc.mktgAfterTax)}</span>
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
          <div className="flex justify-between font-semibold">
            <span>Tagged Premium</span>
            <span className="tabular-nums">{fmtPKR(liveCalc.tagged)}</span>
          </div>
        </CardContent>
      </Card>
      </div>
    </div>
  );
}
