"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import { TableExportButton } from "@/components/shared/TableExportButton";
import { addExGratiaAction, deleteExGratiaAction } from "@/actions/ex-gratia.actions";
import { fmtDate, fmtPKR, sanitizeMoneyInput } from "@/lib/format";
import { todayInKarachi } from "@/lib/notifications";

export interface ExGratiaRow {
  id: string;
  employeeName: string;
  dealNumber: string | null;
  amount: string;
  paymentDate: string;
  reason: string | null;
}

export function ExGratiaClient({
  rows,
  employeeOptions,
  dealOptions,
}: {
  rows: ExGratiaRow[];
  employeeOptions: SearchableOption[];
  dealOptions: SearchableOption[];
}) {
  const router = useRouter();
  const [employeeId, setEmployeeId] = useState("");
  const [dealId, setDealId] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(() => todayInKarachi());
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const totalAmount = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeId || !amount || busy) return;
    setBusy(true);
    const res = await addExGratiaAction({
      employeeId,
      dealId: dealId || null,
      amount,
      paymentDate,
      reason: reason.trim() || null,
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Ex Gratia payment added (deducted from employee income).");
    setAmount("");
    setReason("");
    setDealId("");
    router.refresh();
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    const res = await deleteExGratiaAction(id);
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Ex Gratia payment removed.");
    router.refresh();
  };

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Ex Gratia Payments</h1>
          <p className="text-sm text-muted-foreground">
            Add or remove Ex Gratia payment heads. Amounts are subtracted from the employee&apos;s
            net income.
          </p>
        </div>
        <TableExportButton
          title="Ex Gratia Payments"
          filename="ex-gratia-payments"
          columns={[
            { header: "Date", key: "paymentDate", width: 14 },
            { header: "Employee", key: "employeeName", width: 22 },
            { header: "Deal #", key: "dealNumber", width: 16 },
            { header: "Amount (PKR)", key: "amount", width: 16 },
            { header: "Reason", key: "reason", width: 30 },
          ]}
          rows={rows as unknown as Record<string, string | number | null | undefined>[]}
        />
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Add Ex Gratia Payment</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <div className="space-y-1.5 lg:col-span-2">
              <Label>Employee *</Label>
              <SearchableSelect
                options={employeeOptions}
                value={employeeId}
                onValueChange={setEmployeeId}
                placeholder="Select employee..."
                searchPlaceholder="Search employee..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>Deal (Optional)</Label>
              <SearchableSelect
                options={[{ value: "", label: "None" }, ...dealOptions]}
                value={dealId}
                onValueChange={setDealId}
                placeholder="Optional deal..."
                searchPlaceholder="Search deal #..."
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="eg-amt">Amount (PKR) *</Label>
              <Input
                id="eg-amt"
                type="text"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(sanitizeMoneyInput(e.target.value))}
                placeholder="0"
                className="text-right tabular-nums"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="eg-date">Payment Date *</Label>
              <Input
                id="eg-date"
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="eg-reason">Reason</Label>
              <Input
                id="eg-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Remarks..."
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-6 flex justify-end">
              <Button type="submit" size="sm" disabled={busy || !employeeId || !amount}>
                <Plus className="mr-1.5 h-4 w-4" />
                {busy ? "Saving..." : "Add Ex Gratia"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 border-b text-xs uppercase text-muted-foreground">
              <tr>
                <th className="p-3 text-left">Date</th>
                <th className="p-3 text-left">Employee</th>
                <th className="p-3 text-left">Deal #</th>
                <th className="p-3 text-left">Reason</th>
                <th className="p-3 text-right">Amount (Deducted)</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-muted/30">
                  <td className="p-3 whitespace-nowrap">{fmtDate(r.paymentDate)}</td>
                  <td className="p-3 font-medium">{r.employeeName}</td>
                  <td className="p-3 font-mono text-muted-foreground">{r.dealNumber || "—"}</td>
                  <td className="p-3 text-muted-foreground">{r.reason || "—"}</td>
                  <td className="p-3 text-right tabular-nums font-semibold text-rose-600 dark:text-rose-400">
                    -{fmtPKR(Number(r.amount))}
                  </td>
                  <td className="p-3 text-right">
                    <Button
                      size="icon"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => handleDelete(r.id)}
                      aria-label="Remove Ex Gratia payment"
                    >
                      <Trash2 className="h-4 w-4 text-rose-500" />
                    </Button>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-muted-foreground">
                    No Ex Gratia payments recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot className="bg-muted/50 border-t font-semibold">
                <tr>
                  <td colSpan={4} className="p-3 text-right">
                    Total Ex Gratia Deducted:
                  </td>
                  <td className="p-3 text-right tabular-nums text-rose-600 dark:text-rose-400">
                    -{fmtPKR(totalAmount)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
