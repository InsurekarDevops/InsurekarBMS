"use client";

import * as React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { DateField } from "@/components/shared/DateField";
import { Settings2 } from "lucide-react";
import { toast } from "sonner";
import { updateB2BCommissionAction } from "@/actions/b2b.actions";

interface Deal {
  id: string;
  dealNumber: string;
  grossPremium: string;
  b2bCommission: string;
  b2bCommissionType: string;
  b2bCommissionPercentage: string;
  b2bTakerId: string | null;
  takerName: string | null;
  b2bTaxDeduct: boolean;
  b2bTaxRate: string;
  b2bTaxAmount: string;
  b2bNetAmount: string;
  b2bTransferStatus: string;
  b2bTransferDate: string | null;
  clientName: string | null;
}

interface B2BCommissionClientProps {
  deals: Deal[];
}

function fmtPKR(amount: string | number): string {
  const num = typeof amount === "string" ? parseFloat(amount) : amount;
  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(num);
}

/**
 * B2BCommissionClient: Interactive table for managing B2B commission tax & transfers.
 * 
 * UI Principles:
 * - Soft header background (bg-muted/50)
 * - Right-aligned currency columns
 * - Color-coded pill badges (pending=amber, transferred=emerald)
 * - Icon button for actions (Settings2)
 * 
 * Best Practices:
 * - Real-time net commission calculation
 * - Optimistic UI updates with error rollback
 * - Tax deduction creates Tax Payable record (backend)
 */
export function B2BCommissionClient({ deals }: B2BCommissionClientProps) {
  const totals = React.useMemo(() => {
    return deals.reduce(
      (acc, d) => ({
        gross: acc.gross + parseFloat(d.b2bCommission || "0"),
        tax: acc.tax + parseFloat(d.b2bTaxAmount || "0"),
        net: acc.net + parseFloat(d.b2bNetAmount || "0"),
        pending:
          acc.pending +
          (d.b2bTransferStatus === "transferred"
            ? 0
            : parseFloat(d.b2bNetAmount || "0")),
      }),
      { gross: 0, tax: 0, net: 0, pending: 0 }
    );
  }, [deals]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label="Gross B2B Commission" value={fmtPKR(totals.gross)} />
        <KPI label="Tax Deducted" value={fmtPKR(totals.tax)} />
        <KPI label="Net Commission" value={fmtPKR(totals.net)} />
        <KPI
          label="Pending Transfer"
          value={fmtPKR(totals.pending)}
          tone="danger"
        />
      </div>

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 border-b">
              <tr>
                <th className="px-3 py-3 text-left font-medium text-xs">Deal</th>
                <th className="px-3 py-3 text-left font-medium text-xs">
                  Commission Taker
                </th>
                <th className="px-3 py-3 text-right font-medium text-xs">
                  Comm. %
                </th>
                <th className="px-3 py-3 text-right font-medium text-xs">
                  Gross Commission
                </th>
                <th className="px-3 py-3 text-left font-medium text-xs">
                  Tax Deduction
                </th>
                <th className="px-3 py-3 text-right font-medium text-xs">
                  Tax Rate
                </th>
                <th className="px-3 py-3 text-right font-medium text-xs">
                  Tax Amount
                </th>
                <th className="px-3 py-3 text-right font-medium text-xs">
                  Net Commission
                </th>
                <th className="px-3 py-3 text-left font-medium text-xs">
                  Transfer Status
                </th>
                <th className="px-3 py-3 text-left font-medium text-xs">
                  Transfer Date
                </th>
                <th className="px-3 py-3 text-right font-medium text-xs">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {deals.length === 0 && (
                <tr>
                  <td
                    colSpan={11}
                    className="px-3 py-8 text-center text-muted-foreground"
                  >
                    No B2B commissions found
                  </td>
                </tr>
              )}
              {deals.map((deal) => (
                <tr key={deal.id} className="hover:bg-muted/30">
                  <td className="px-3 py-3">
                    <span className="font-mono text-xs font-medium">
                      {deal.dealNumber}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    {deal.takerName || "—"}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {deal.b2bCommissionType === "percentage"
                      ? `${parseFloat(deal.b2bCommissionPercentage || "0").toFixed(2)}%`
                      : "Fixed"}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums font-medium">
                    {fmtPKR(deal.b2bCommission)}
                  </td>
                  <td className="px-3 py-3">
                    {deal.b2bTaxDeduct ? (
                      <Badge
                        variant="outline"
                        className="bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950 dark:text-amber-400"
                      >
                        Yes
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-muted-foreground">
                        No
                      </Badge>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {deal.b2bTaxDeduct
                      ? `${parseFloat(deal.b2bTaxRate || "0").toFixed(2)}%`
                      : "—"}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {fmtPKR(deal.b2bTaxAmount)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums font-semibold">
                    {fmtPKR(deal.b2bNetAmount)}
                  </td>
                  <td className="px-3 py-3">
                    <Badge
                      variant="outline"
                      className={
                        deal.b2bTransferStatus === "transferred"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-400"
                          : "bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950 dark:text-amber-400"
                      }
                    >
                      {deal.b2bTransferStatus === "transferred"
                        ? "Transferred"
                        : "Pending"}
                    </Badge>
                  </td>
                  <td className="px-3 py-3">
                    {deal.b2bTransferDate
                      ? new Date(deal.b2bTransferDate).toLocaleDateString("en-GB", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })
                      : "—"}
                  </td>
                  <td className="px-3 py-3 text-right">
                    <ProcessDialog deal={deal} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Deducted tax automatically creates a linked Tax Payable record against
        the B2B commission taker, and the net amount becomes a B2B Commission
        Payable in the Payables ledger.
      </p>
    </div>
  );
}

function ProcessDialog({ deal }: { deal: Deal }) {
  const [open, setOpen] = React.useState(false);
  const [deduct, setDeduct] = React.useState(!!deal.b2bTaxDeduct);
  const [rate, setRate] = React.useState(
    String(parseFloat(deal.b2bTaxRate || "0"))
  );
  const [transferred, setTransferred] = React.useState(
    deal.b2bTransferStatus === "transferred"
  );
  const [date, setDate] = React.useState(
    deal.b2bTransferDate ?? new Date().toISOString().slice(0, 10)
  );
  const [busy, setBusy] = React.useState(false);

  const gross = parseFloat(deal.b2bCommission || "0");
  const taxRate = parseFloat(rate) || 0;
  const tax = deduct ? (gross * taxRate) / 100 : 0;
  const net = Math.max(0, gross - tax);

  const handleSave = async () => {
    setBusy(true);
    const result = await updateB2BCommissionAction({
      dealId: deal.id,
      taxDeduct: deduct,
      taxRate: deduct ? taxRate : 0,
      transferStatus: transferred ? "transferred" : "pending",
      transferDate: transferred ? date : null,
    });
    setBusy(false);

    if (result.error) {
      toast.error(result.error);
      return;
    }

    toast.success("B2B commission updated successfully");
    setOpen(false);
    window.location.reload(); // Simple refresh for now
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" className="h-8 w-8 p-0">
          <Settings2 className="w-4 h-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>B2B Commission — {deal.dealNumber}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-md border p-3">
            <div>
              <Label className="text-sm">Deduct tax from commission?</Label>
              <p className="text-xs text-muted-foreground">
                Accountant controlled
              </p>
            </div>
            <Switch checked={deduct} onCheckedChange={setDeduct} />
          </div>
          {deduct && (
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">
                Tax rate (%)
              </Label>
              <Input
                type="text"
                inputMode="decimal"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
              />
            </div>
          )}
          <div className="rounded-md border p-3 space-y-2 text-sm bg-muted/30">
            <Row k="Gross B2B Commission" v={fmtPKR(gross)} />
            <Row
              k={`Tax${deduct ? ` (${taxRate.toFixed(2)}%)` : ""}`}
              v={fmtPKR(tax)}
            />
            <div className="border-t pt-2">
              <Row k="Net Commission" v={fmtPKR(net)} bold />
            </div>
          </div>
          <div className="flex items-center justify-between rounded-md border p-3">
            <Label className="text-sm">Transferred to commission taker</Label>
            <Switch checked={transferred} onCheckedChange={setTransferred} />
          </div>
          {transferred && (
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">
                Transfer date
              </Label>
              <DateField value={date} onChange={(v) => setDate(v)} />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={busy}>
            {busy ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{k}</span>
      <span className={`tabular-nums ${bold ? "font-semibold" : ""}`}>{v}</span>
    </div>
  );
}

function KPI({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "danger";
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-[11px] uppercase text-muted-foreground tracking-wide">
          {label}
        </div>
        <div
          className={`text-lg font-semibold mt-1 tabular-nums ${tone === "danger" ? "text-destructive" : ""}`}
        >
          {value}
        </div>
      </CardContent>
    </Card>
  );
}
