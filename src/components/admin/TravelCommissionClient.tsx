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
import {
  deleteTravelCommissionSettingAction,
  upsertTravelCommissionSettingAction,
} from "@/actions/travel-commission.actions";
import { sanitizeMoneyInput } from "@/lib/format";

export interface TravelCommissionRow {
  id: string;
  companyId: string;
  companyName: string;
  payableCommissionPct: string;
  notes: string | null;
}

export function TravelCommissionClient({
  rows,
  companyOptions,
  isAdmin,
}: {
  rows: TravelCommissionRow[];
  companyOptions: SearchableOption[];
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [companyId, setCompanyId] = useState("");
  const [pct, setPct] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyId || !pct || busy) return;
    setBusy(true);
    const res = await upsertTravelCommissionSettingAction({
      companyId,
      payableCommissionPct: pct,
      notes: notes.trim() || null,
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Travel commission rate saved.");
    setCompanyId("");
    setPct("");
    setNotes("");
    router.refresh();
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    const res = await deleteTravelCommissionSettingAction(id);
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Travel commission setting deleted.");
    router.refresh();
  };

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Travel Commission (Payable to Commission Company)
        </h1>
        <p className="text-sm text-muted-foreground">
          Configure travel commission payable percentage per insurance company.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Add / Update Company Travel Commission</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Insurance Company *</Label>
              <SearchableSelect
                options={companyOptions}
                value={companyId}
                onValueChange={setCompanyId}
                placeholder="Select insurance company..."
                searchPlaceholder="Search company..."
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tc-pct">Payable Commission % *</Label>
              <Input
                id="tc-pct"
                type="text"
                inputMode="decimal"
                value={pct}
                onChange={(e) => setPct(sanitizeMoneyInput(e.target.value))}
                placeholder="e.g. 40"
                className="text-right tabular-nums"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tc-notes">Notes</Label>
              <Input
                id="tc-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional..."
              />
            </div>
            <div className="sm:col-span-4 flex justify-end">
              <Button type="submit" size="sm" disabled={busy || !companyId || !pct}>
                <Plus className="mr-1.5 h-4 w-4" />
                {busy ? "Saving..." : "Save Rate"}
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
                <th className="p-3 text-left">Insurance Company</th>
                <th className="p-3 text-right">Payable Commission %</th>
                <th className="p-3 text-left">Notes</th>
                {isAdmin && <th className="p-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-muted/30">
                  <td className="p-3 font-medium">{r.companyName}</td>
                  <td className="p-3 text-right tabular-nums font-semibold">
                    {Number(r.payableCommissionPct).toFixed(2)}%
                  </td>
                  <td className="p-3 text-muted-foreground">{r.notes || "—"}</td>
                  {isAdmin && (
                    <td className="p-3 text-right">
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => handleDelete(r.id)}
                        aria-label="Delete travel commission setting"
                      >
                        <Trash2 className="h-4 w-4 text-rose-500" />
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={isAdmin ? 4 : 3} className="p-8 text-center text-muted-foreground">
                    No travel commission settings configured yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
