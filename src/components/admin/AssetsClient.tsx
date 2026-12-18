"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { toast } from "sonner";
import { Plus, RotateCcw, Trash2, UserCheck } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import { StatusBadge } from "@/components/shared/StatusBadge";
import {
  assignAssetAction,
  createAssetAction,
  deleteAssetAction,
  returnAssetAction,
} from "@/actions/assets.actions";
import { fmtDate, fmtPKR } from "@/lib/format";

import { todayInKarachi } from "@/lib/notifications";
export interface AssetItem {
  id: string;
  name: string;
  category: string;
  serialNumber: string;
  assetCode?: string;
  imeiNumber?: string;
  chassisNumber?: string;
  registrationNumber?: string;
  purchaseDate: string;
  purchaseCost: string;
  salvageValue: string;
  usefulLifeYears: string;
  assignedToId: string;
  location: string;
  status: string;
  notes: string;
}

export interface AssetAssignmentRow {
  id: string;
  assetId: string;
  assetName: string;
  profileId: string;
  employeeName: string;
  assignedAt: string;
  returnedAt: string | null;
  returnCondition: string | null;
  notes: string | null;
}

const CATEGORIES: SearchableOption[] = [
  { value: "IT Equipment", label: "IT Equipment" },
  { value: "Furniture & Fixtures", label: "Furniture & Fixtures" },
  { value: "Vehicle", label: "Vehicle" },
  { value: "Office Equipment", label: "Office Equipment" },
  { value: "Building", label: "Building" },
  { value: "Software", label: "Software" },
  { value: "Other", label: "Other" },
];

const STATUSES: SearchableOption[] = [
  { value: "active", label: "Active" },
  { value: "in_maintenance", label: "In Maintenance" },
  { value: "disposed", label: "Disposed" },
];

function computeDepreciation(a: AssetItem) {
  const cost = new Decimal(a.purchaseCost || 0);
  const salvage = new Decimal(a.salvageValue || 0);
  const life = new Decimal(a.usefulLifeYears || 1);
  const depreciable = Decimal.max(0, cost.minus(salvage));
  const yearly = life.gt(0) ? depreciable.div(life) : new Decimal(0);
  const monthly = yearly.div(12);

  let monthsElapsed = 0;
  if (a.purchaseDate) {
    const start = new Date(a.purchaseDate);
    const now = new Date();
    monthsElapsed = Math.max(
      0,
      (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth()),
    );
  }
  const maxMonths = life.times(12).toNumber();
  const effectiveMonths = Math.min(monthsElapsed, maxMonths);
  const accumulated = Decimal.min(depreciable, monthly.times(effectiveMonths));
  const bookValue = Decimal.max(salvage, cost.minus(accumulated));

  return {
    cost: cost.toNumber(),
    salvage: salvage.toNumber(),
    yearly: yearly.toNumber(),
    monthly: monthly.toNumber(),
    accumulated: accumulated.toNumber(),
    bookValue: bookValue.toNumber(),
  };
}

export function AssetsClient({
  initialAssets,
  initialAssignments,
  staffOptions,
  canDelete,
}: {
  initialAssets: AssetItem[];
  initialAssignments: AssetAssignmentRow[];
  staffOptions: SearchableOption[];
  canDelete: boolean;
}) {
  const router = useRouter();
  const [assets, setAssets] = useState<AssetItem[]>(initialAssets);
  const [assignments] = useState<AssetAssignmentRow[]>(initialAssignments);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState("");
  const [category, setCategory] = useState("IT Equipment");
  const [serialNumber, setSerialNumber] = useState("");
  const [assetCode, setAssetCode] = useState("");
  const [imeiNumber, setImeiNumber] = useState("");
  const [chassisNumber, setChassisNumber] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(todayInKarachi());
  const [purchaseCost, setPurchaseCost] = useState("");
  const [salvageValue, setSalvageValue] = useState("0");
  const [usefulLifeYears, setUsefulLifeYears] = useState("5");
  const [assignedToId, setAssignedToId] = useState("");
  const [location, setLocation] = useState("");
  const [status, setStatus] = useState("active");
  const [notes, setNotes] = useState("");

  const [assignTarget, setAssignTarget] = useState<AssetItem | null>(null);
  const [assignProfileId, setAssignProfileId] = useState("");
  const [assignNotes, setAssignNotes] = useState("");
  const [returnTarget, setReturnTarget] = useState<AssetItem | null>(null);
  const [returnCondition, setReturnCondition] = useState("good");

  useEffect(() => {
    setAssets(initialAssets);
  }, [initialAssets]);

  const staffName = (id: string) => staffOptions.find((s) => s.value === id)?.label ?? "Unassigned";

  const enriched = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets
      .filter(
        (a) =>
          !q ||
          a.name.toLowerCase().includes(q) ||
          a.serialNumber.toLowerCase().includes(q) ||
          a.category.toLowerCase().includes(q),
      )
      .map((a) => ({ ...a, dep: computeDepreciation(a) }));
  }, [assets, search]);

  const totals = useMemo(() => {
    let cost = new Decimal(0);
    let acc = new Decimal(0);
    let book = new Decimal(0);
    for (const a of assets) {
      const d = computeDepreciation(a);
      cost = cost.plus(d.cost);
      acc = acc.plus(d.accumulated);
      book = book.plus(d.bookValue);
    }
    return {
      cost: cost.toNumber(),
      acc: acc.toNumber(),
      book: book.toNumber(),
    };
  }, [assets]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    const res = await createAssetAction({
      name: name.trim(),
      category,
      assetCode: assetCode.trim() || undefined,
      serialNumber: serialNumber.trim() || undefined,
      imeiNumber: imeiNumber.trim() || undefined,
      chassisNumber: chassisNumber.trim() || undefined,
      registrationNumber: registrationNumber.trim() || undefined,
      purchaseDate,
      purchaseCost: purchaseCost || "0",
      salvageValue: salvageValue || "0",
      usefulLifeYears: Number(usefulLifeYears || 5),
      assignedTo: assignedToId || undefined,
      location: location.trim() || undefined,
      status: status as "active" | "in_maintenance" | "disposed",
      notes: notes.trim() || undefined,
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Asset saved.");
    setName("");
    setSerialNumber("");
    setAssetCode("");
    setImeiNumber("");
    setChassisNumber("");
    setRegistrationNumber("");
    setPurchaseCost("");
    setSalvageValue("0");
    setNotes("");
    setAssignedToId("");
    setOpen(false);
    router.refresh();
  };

  const handleAssign = async () => {
    if (!assignTarget || !assignProfileId || busy) return;
    setBusy(true);
    const res = await assignAssetAction({
      assetId: assignTarget.id,
      profileId: assignProfileId,
      notes: assignNotes.trim() || undefined,
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Asset assigned.");
    setAssignTarget(null);
    setAssignProfileId("");
    setAssignNotes("");
    router.refresh();
  };

  const handleReturn = async () => {
    if (!returnTarget || busy) return;
    setBusy(true);
    const res = await returnAssetAction({
      assetId: returnTarget.id,
      returnCondition,
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Asset returned to store.");
    setReturnTarget(null);
    router.refresh();
  };

  const handleDelete = async (assetId: string) => {
    setBusy(true);
    const res = await deleteAssetAction({ assetId });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    setAssets((prev) => prev.filter((x) => x.id !== assetId));
    toast.success("Asset removed.");
    router.refresh();
  };

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Assets</h1>
          <p className="text-sm text-muted-foreground">
            Company asset register with purchase cost, depreciation, allotment history and current
            book value.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="mr-1.5 h-4 w-4" />
          New Asset
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Assets</p>
            <p className="text-2xl font-semibold mt-1 tabular-nums">{assets.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Total Purchase Value</p>
            <p className="text-2xl font-semibold mt-1 tabular-nums">{fmtPKR(totals.cost)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Accumulated Depreciation</p>
            <p className="text-2xl font-semibold mt-1 tabular-nums">{fmtPKR(totals.acc)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Current Book Value</p>
            <p className="text-2xl font-semibold mt-1 tabular-nums">{fmtPKR(totals.book)}</p>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="register" className="space-y-4">
        <TabsList>
          <TabsTrigger value="register">Asset Register</TabsTrigger>
          <TabsTrigger value="depreciation">Depreciation Schedule</TabsTrigger>
          <TabsTrigger value="assignments">Allotment History</TabsTrigger>
        </TabsList>

        <TabsContent value="register">
          <Card>
            <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <CardTitle className="text-base">Asset Register</CardTitle>
              <Input
                placeholder="Search assets..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full sm:w-64"
              />
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Asset</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Category</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Serial / Tag</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Assigned To</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Purchase Date</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Purchase Value</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Book Value</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Status</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {enriched.map((a) => (
                    <tr key={a.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-medium">{a.name}</td>
                      <td className="px-4 py-3 text-muted-foreground">{a.category}</td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {[
                          a.assetCode,
                          a.serialNumber,
                          a.imeiNumber ? `IMEI: ${a.imeiNumber}` : "",
                          a.chassisNumber ? `Chassis: ${a.chassisNumber}` : "",
                          a.registrationNumber ? `Reg: ${a.registrationNumber}` : "",
                        ]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </td>
                      <td className="px-4 py-3">
                        {a.assignedToId ? staffName(a.assignedToId) : "Unassigned"}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                        {a.purchaseDate ? fmtDate(a.purchaseDate) : "—"}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{fmtPKR(a.dep.cost)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {fmtPKR(a.dep.bookValue)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={a.status} />
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {a.status !== "disposed" && (
                          <Button
                            size="icon"
                            variant="ghost"
                            title={a.assignedToId ? "Reassign asset" : "Assign asset"}
                            disabled={busy}
                            onClick={() => {
                              setAssignTarget(a);
                              setAssignProfileId(a.assignedToId);
                            }}
                          >
                            <UserCheck className="h-4 w-4" />
                          </Button>
                        )}
                        {a.assignedToId && (
                          <Button
                            size="icon"
                            variant="ghost"
                            title="Return asset to store"
                            disabled={busy}
                            onClick={() => {
                              setReturnTarget(a);
                              setReturnCondition("good");
                            }}
                          >
                            <RotateCcw className="h-4 w-4" />
                          </Button>
                        )}
                        {canDelete && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="text-rose-600"
                            title="Delete asset"
                            disabled={busy}
                            onClick={() => handleDelete(a.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {enriched.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">
                        No assets recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="depreciation">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-4 pb-3">
              <CardTitle className="text-base">Depreciation Schedule</CardTitle>
              <Input
                placeholder="Search assets..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-64"
              />
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Asset</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Purchase Date</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cost</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Salvage</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Life (yrs)</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Yearly</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Monthly</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Accumulated</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Book Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {enriched.map((a) => (
                    <tr key={a.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-medium">{a.name}</td>
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                        {a.purchaseDate ? fmtDate(a.purchaseDate) : "—"}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{fmtPKR(a.dep.cost)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{fmtPKR(a.dep.salvage)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{a.usefulLifeYears}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{fmtPKR(a.dep.yearly)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{fmtPKR(a.dep.monthly)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {fmtPKR(a.dep.accumulated)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold">
                        {fmtPKR(a.dep.bookValue)}
                      </td>
                    </tr>
                  ))}
                  {enriched.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">
                        No assets recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="assignments">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Allotment &amp; Return History</CardTitle>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Asset</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Employee</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Assigned</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Returned</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Condition</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {assignments.map((row) => (
                    <tr key={row.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-medium">{row.assetName}</td>
                      <td className="px-4 py-3">{row.employeeName}</td>
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                        {fmtDate(row.assignedAt)}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                        {row.returnedAt ? fmtDate(row.returnedAt) : "In use"}
                      </td>
                      <td className="px-4 py-3 capitalize">{row.returnCondition ?? "—"}</td>
                    </tr>
                  ))}
                  {assignments.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                        No allotment records yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[580px]">
          <DialogHeader>
            <DialogTitle>New Asset</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="a-name">Asset Name *</Label>
              <Input
                id="a-name"
                placeholder="Dell Latitude 5540"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Category</Label>
                <SearchableSelect
                  options={CATEGORIES}
                  value={category}
                  onValueChange={setCategory}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="a-serial">Serial / Tag No.</Label>
                <Input
                  id="a-serial"
                  value={serialNumber}
                  onChange={(e) => setSerialNumber(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="a-code">Asset Code</Label>
                <Input
                  id="a-code"
                  value={assetCode}
                  onChange={(e) => setAssetCode(e.target.value)}
                  placeholder="AST-001"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="a-imei">IMEI (Phone)</Label>
                <Input
                  id="a-imei"
                  value={imeiNumber}
                  onChange={(e) => setImeiNumber(e.target.value)}
                  placeholder="IMEI number..."
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="a-chassis">Chassis No. (Car/Bike)</Label>
                <Input
                  id="a-chassis"
                  value={chassisNumber}
                  onChange={(e) => setChassisNumber(e.target.value)}
                  placeholder="Chassis number..."
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="a-reg">Reg / Plate No. (Car/Bike)</Label>
                <Input
                  id="a-reg"
                  value={registrationNumber}
                  onChange={(e) => setRegistrationNumber(e.target.value)}
                  placeholder="e.g. LEA-1234"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="a-date">Purchase Date</Label>
                <Input
                  id="a-date"
                  type="date"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="a-cost">Purchase Cost (PKR)</Label>
                <Input
                  id="a-cost"
                  type="number"
                  value={purchaseCost}
                  onChange={(e) => setPurchaseCost(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="a-salvage">Salvage Value (PKR)</Label>
                <Input
                  id="a-salvage"
                  type="number"
                  value={salvageValue}
                  onChange={(e) => setSalvageValue(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="a-life">Useful Life (years)</Label>
                <Input
                  id="a-life"
                  type="number"
                  value={usefulLifeYears}
                  onChange={(e) => setUsefulLifeYears(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Assigned To</Label>
                <SearchableSelect
                  options={[{ value: "", label: "Unassigned" }, ...staffOptions]}
                  value={assignedToId}
                  onValueChange={setAssignedToId}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="a-loc">Location</Label>
                <Input
                  id="a-loc"
                  placeholder="Head Office — Karachi"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Status</Label>
                <SearchableSelect options={STATUSES} value={status} onValueChange={setStatus} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="a-notes">Notes</Label>
              <Input id="a-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving..." : "Save Asset"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(assignTarget)} onOpenChange={(o) => !o && setAssignTarget(null)}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Assign Asset</DialogTitle>
            <DialogDescription>
              Allot {assignTarget?.name} to an employee. Any previous open assignment is closed
              automatically.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Employee</Label>
              <SearchableSelect
                options={staffOptions}
                value={assignProfileId}
                onValueChange={setAssignProfileId}
                placeholder="Select employee"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="assign-notes">Notes</Label>
              <Input
                id="assign-notes"
                value={assignNotes}
                onChange={(e) => setAssignNotes(e.target.value)}
                placeholder="Handover notes (optional)"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setAssignTarget(null)}>
                Cancel
              </Button>
              <Button disabled={busy || !assignProfileId} onClick={handleAssign}>
                {busy ? "Assigning..." : "Assign"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(returnTarget)} onOpenChange={(o) => !o && setReturnTarget(null)}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Return Asset</DialogTitle>
            <DialogDescription>
              Record the return of {returnTarget?.name} to the company asset store.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Condition</Label>
              <SearchableSelect
                options={[
                  { value: "good", label: "Good" },
                  { value: "fair", label: "Fair" },
                  { value: "damaged", label: "Damaged" },
                  { value: "lost", label: "Lost" },
                ]}
                value={returnCondition}
                onValueChange={setReturnCondition}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setReturnTarget(null)}>
                Cancel
              </Button>
              <Button disabled={busy} onClick={handleReturn}>
                {busy ? "Saving..." : "Confirm Return"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
