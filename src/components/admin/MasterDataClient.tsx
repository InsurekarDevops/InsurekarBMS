"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  createMasterItemAction,
  deleteMasterItemAction,
  updateCommissionMatrixAction,
  updateMasterItemAction,
  updateTaggedBaseAction,
} from "@/actions/master-data.actions";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";

type MasterEntity = "insurance_companies" | "insurance_types" | "deal_stages" | "lead_sources";

interface MasterItem {
  id: string;
  name: string;
}

interface MasterStageItem extends MasterItem {
  sortOrder: number;
  isWon: boolean;
  isLost: boolean;
}

interface MasterDataClientProps {
  companies: MasterItem[];
  types: MasterItem[];
  stages: MasterStageItem[];
  sources: MasterItem[];
  taggedBasePercentage: string;
  commissionMatrix: Record<string, Record<string, string>>;
  initialTab?: string;
  /** Management gets a preview; every write control is hidden and re-blocked server-side. */
  readOnly?: boolean;
}

export function MasterDataClient({
  companies,
  types,
  stages,
  sources,
  taggedBasePercentage,
  commissionMatrix,
  initialTab = "companies",
  readOnly = false,
}: MasterDataClientProps) {
  const router = useRouter();
  const [newName, setNewName] = useState("");
  const [basePct, setBasePct] = useState(taggedBasePercentage);
  const [matrix, setMatrix] = useState<Record<string, Record<string, string>>>(commissionMatrix);
  const [busy, setBusy] = useState(false);
  const [editingStage, setEditingStage] = useState<MasterStageItem | null>(null);
  const [stageName, setStageName] = useState("");
  const [stageSort, setStageSort] = useState("0");
  const [stageWon, setStageWon] = useState(false);
  const [stageLost, setStageLost] = useState(false);

  const openStageEditor = (stage: MasterStageItem) => {
    setEditingStage(stage);
    setStageName(stage.name);
    setStageSort(String(stage.sortOrder));
    setStageWon(stage.isWon);
    setStageLost(stage.isLost);
  };

  const saveStage = async () => {
    if (!editingStage) return;
    setBusy(true);
    const res = await updateMasterItemAction({
      entity: "deal_stages",
      id: editingStage.id,
      name: stageName.trim(),
      sortOrder: Number(stageSort) || 0,
      isWon: stageWon,
      isLost: stageLost,
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Pipeline stage updated.");
    setEditingStage(null);
    router.refresh();
  };

  const handleCreate = async (entity: MasterEntity) => {
    if (!newName.trim()) return;
    setBusy(true);
    const res = await createMasterItemAction({ entity, name: newName.trim() });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    setNewName("");
    toast.success("Master record created.");
    router.refresh();
  };

  const handleDelete = async (entity: MasterEntity, id: string) => {
    setBusy(true);
    const res = await deleteMasterItemAction({ entity, id });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Master record deleted.");
    router.refresh();
  };

  const renderSection = (entity: MasterEntity, title: string, items: MasterItem[]) => (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <CardTitle className="text-base">{title}</CardTitle>
        {!readOnly && (
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={`Add ${title.toLowerCase()}...`}
              className="h-9 w-full sm:w-64"
            />
            <Button
              size="sm"
              disabled={busy || !newName.trim()}
              onClick={() => handleCreate(entity)}
            >
              <Plus className="w-4 h-4 mr-1" /> Add
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent className="p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <tbody className="divide-y divide-border">
            {items.map((item) => (
              <tr key={item.id} className="hover:bg-muted/30">
                <td className="px-4 py-2.5 font-medium">{item.name}</td>
                {!readOnly && (
                  <td className="px-4 py-2.5 text-right">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      disabled={busy}
                      onClick={() => handleDelete(entity, item.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );

  const renderStagesSection = () => (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div>
          <CardTitle className="text-base">Pipeline Stages</CardTitle>
          <p className="text-xs text-muted-foreground mt-1">
            Order controls every Kanban column and stage dropdown. Won and Lost flags drive
            reporting and the Won receipt.
          </p>
        </div>
        {!readOnly && (
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Add pipeline stage..."
              className="h-9 w-full sm:w-64"
            />
            <Button
              size="sm"
              disabled={busy || !newName.trim()}
              onClick={() => handleCreate("deal_stages")}
            >
              <Plus className="w-4 h-4 mr-1" /> Add
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent className="p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/50 text-xs uppercase text-muted-foreground">
              <th className="px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Stage</th>
              <th className="px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Order</th>
              <th className="px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Reporting</th>
              {!readOnly && <th className="px-4 py-2 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {stages.map((item) => (
              <tr key={item.id} className="hover:bg-muted/30">
                <td className="px-4 py-2.5 font-medium">{item.name}</td>
                <td className="px-4 py-2.5 text-muted-foreground tabular-nums">{item.sortOrder}</td>
                <td className="px-4 py-2.5">
                  {item.isWon ? (
                    <Badge
                      variant="secondary"
                      className="bg-success/10 text-success border-success/20"
                    >
                      Won
                    </Badge>
                  ) : item.isLost ? (
                    <Badge
                      variant="secondary"
                      className="bg-destructive/10 text-destructive border-destructive/20"
                    >
                      Lost
                    </Badge>
                  ) : (
                    <span className="text-xs text-muted-foreground">Active</span>
                  )}
                </td>
                {!readOnly && (
                  <td className="px-4 py-2.5 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 px-2"
                        disabled={busy}
                        onClick={() => openStageEditor(item)}
                      >
                        <Pencil className="w-4 h-4" />
                        <span className="sr-only">Edit {item.name}</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        disabled={busy}
                        onClick={() => handleDelete("deal_stages", item.id)}
                      >
                        <Trash2 className="w-4 h-4" />
                        <span className="sr-only">Delete {item.name}</span>
                      </Button>
                    </div>
                  </td>
                )}
              </tr>
            ))}
            {stages.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-sm text-muted-foreground">
                  No pipeline stages configured.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Master Data</h1>
        <p className="text-sm text-muted-foreground">
          Super Admin only: manage insurance companies, product types, deal stages, and lead
          sources.
        </p>
      </div>

      <Tabs key={initialTab} defaultValue={initialTab} onValueChange={() => setNewName("")}>
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="companies">Insurance Companies</TabsTrigger>
          <TabsTrigger value="commission">Commission Settings</TabsTrigger>
          <TabsTrigger value="types">Products</TabsTrigger>
          <TabsTrigger value="stages">Pipeline Stages</TabsTrigger>
          <TabsTrigger value="sources">Lead Sources</TabsTrigger>
          <TabsTrigger value="tagged">Tagged Premium</TabsTrigger>
        </TabsList>
        <TabsContent value="companies" className="mt-4">
          {renderSection("insurance_companies", "Insurance Companies", companies)}
        </TabsContent>
        <TabsContent value="commission" className="mt-4">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
              <div>
                <CardTitle className="text-base">Commission Settings</CardTitle>
                <p className="text-xs text-muted-foreground mt-1">
                  Percentage per line of business, per insurance company. Applied automatically and
                  locked across deals.
                </p>
              </div>
              {!readOnly && (
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    const res = await updateCommissionMatrixAction({ matrix });
                    setBusy(false);
                    if (res.error) toast.error(res.error);
                    else {
                      toast.success("Commission settings saved.");
                      router.refresh();
                    }
                  }}
                >
                  Save Matrix
                </Button>
              )}
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {companies.length === 0 || types.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">
                  Add Insurance Companies and Products first to configure commission rates.
                </p>
              ) : (
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="text-left py-2.5 px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Company
                      </th>
                      {types.map((t) => (
                        <th
                          key={t.id}
                          className="text-center py-2.5 px-2 whitespace-nowrap text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                        >
                          {t.name} %
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {companies.map((c) => (
                      <tr key={c.id} className="border-b last:border-b-0">
                        <td className="py-2 px-3 font-medium whitespace-nowrap">{c.name}</td>
                        {types.map((t) => (
                          <td key={t.id} className="py-1.5 px-2 text-center">
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              max="100"
                              className="h-8 w-20 mx-auto text-center tabular-nums"
                              value={matrix[c.id]?.[t.id] ?? ""}
                              disabled={readOnly}
                              onChange={(e) => {
                                const val = e.target.value;
                                setMatrix((prev) => ({
                                  ...prev,
                                  [c.id]: {
                                    ...(prev[c.id] ?? {}),
                                    [t.id]: val,
                                  },
                                }));
                              }}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="types" className="mt-4">
          {renderSection("insurance_types", "Products", types)}
        </TabsContent>
        <TabsContent value="stages" className="mt-4">
          {renderStagesSection()}
        </TabsContent>
        <TabsContent value="sources" className="mt-4">
          {renderSection("lead_sources", "Lead Sources", sources)}
        </TabsContent>
        <TabsContent value="tagged" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Tagged Premium Base</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Global base percentage used across all deals to compute tagged premium.
              </p>
              <div className="flex flex-wrap items-end gap-3 max-w-sm">
                <div className="space-y-1.5 flex-1">
                  <Label htmlFor="tagged-base-pct">Base Percentage (%)</Label>
                  <Input
                    id="tagged-base-pct"
                    type="number"
                    step="0.01"
                    value={basePct}
                    disabled={readOnly}
                    onChange={(e) => setBasePct(e.target.value)}
                  />
                </div>
                {!readOnly && (
                  <Button
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      const res = await updateTaggedBaseAction({
                        basePercentage: basePct,
                      });
                      setBusy(false);
                      if (res.error) toast.error(res.error);
                      else {
                        toast.success("Tagged premium base percentage updated.");
                        router.refresh();
                      }
                    }}
                  >
                    Save
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Tagged Premium = Net Premium × (Base % / 100). Default: 13%.
              </p>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(editingStage)} onOpenChange={(open) => !open && setEditingStage(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit pipeline stage</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="stage-name">Stage name</Label>
              <Input
                id="stage-name"
                value={stageName}
                onChange={(e) => setStageName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="stage-sort">Sort order</Label>
              <Input
                id="stage-sort"
                type="number"
                min="0"
                value={stageSort}
                onChange={(e) => setStageSort(e.target.value)}
              />
            </div>
            <div className="space-y-2 rounded-md border p-3">
              <p className="text-xs font-medium text-muted-foreground">Reporting flags</p>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={stageWon}
                  onChange={(e) => {
                    setStageWon(e.target.checked);
                    if (e.target.checked) setStageLost(false);
                  }}
                />
                Won stage (counts as Won, opens the Won receipt)
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={stageLost}
                  onChange={(e) => {
                    setStageLost(e.target.checked);
                    if (e.target.checked) setStageWon(false);
                  }}
                />
                Lost stage (requires a loss reason)
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingStage(null)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={saveStage} disabled={busy || !stageName.trim()}>
              {busy ? "Saving..." : "Save stage"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
