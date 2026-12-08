"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BarChart3, LayoutGrid, MessageSquarePlus, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import {
  addDealStageRemarkAction,
  updateDealStageAction,
} from "@/actions/deals.actions";
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { fmtDate, fmtPKR } from "@/lib/format";

export interface PipelineStage {
  id: string;
  name: string;
  sortOrder: number;
}

export interface PipelineClientInfo {
  id: string;
  fullName: string | null;
  companyName: string | null;
  phone: string | null;
  designation: string | null;
  city: string | null;
}

export interface PipelineRemark {
  id: string;
  dealId: string;
  stageId: string | null;
  stageName: string | null;
  remark: string;
  createdByName: string | null;
  createdAt: string;
}

export interface PipelineDeal {
  id: string;
  dealNumber: string;
  dealType?: string;
  stageId: string | null;
  clientId: string | null;
  assignedDoId?: string | null;
  assignedDoName?: string | null;
  city: string | null;
  grossPremium: number;
  taggedPremium: number;
}

interface PipelineClientProps {
  stages: PipelineStage[];
  deals: PipelineDeal[];
  clients: PipelineClientInfo[];
  users?: { id: string; name: string }[];
  remarks: PipelineRemark[];
  canSeeFinancials: boolean;
}

export function PipelineClient({
  stages,
  deals,
  clients,
  users = [],
  remarks,
  canSeeFinancials,
}: PipelineClientProps) {
  const router = useRouter();
  const [view, setView] = useState<"kanban" | "funnel">("kanban");
  const [selectedUserId, setSelectedUserId] = useState<string>("all");
  const [selectedCity, setSelectedCity] = useState<string>("all");
  const [selectedStageId, setSelectedStageId] = useState<string>("all");
  const [showEmptyStages, setShowEmptyStages] = useState<boolean>(true);
  const [dragDeal, setDragDeal] = useState<PipelineDeal | null>(null);
  const [dropTargetStageId, setDropTargetStageId] = useState<string | null>(null);
  const [wonPrompt, setWonPrompt] = useState<{
    deal: PipelineDeal;
    stage: PipelineStage;
  } | null>(null);
  const [wonDate, setWonDate] = useState<string>(
    new Date().toISOString().slice(0, 10),
  );
  const [wonPayMode, setWonPayMode] = useState<string>("Bank Transfer");
  const [wonRef, setWonRef] = useState<string>("");
  const [wonRemarks, setWonRemarks] = useState<string>("");
  const [lostPrompt, setLostPrompt] = useState<{
    deal: PipelineDeal;
    stage: PipelineStage;
  } | null>(null);
  const [lostReasonText, setLostReasonText] = useState<string>("");

  const handleStageDrop = (deal: PipelineDeal, targetStage: PipelineStage) => {
    setDropTargetStageId(null);
    setDragDeal(null);
    if (deal.stageId === targetStage.id) return;

    if (/^(won|policy issued)$/i.test(targetStage.name.trim())) {
      setWonDate(new Date().toISOString().slice(0, 10));
      setWonPayMode("Bank Transfer");
      setWonRef("");
      setWonRemarks("");
      setWonPrompt({ deal, stage: targetStage });
      return;
    }

    if (/lost/i.test(targetStage.name)) {
      setLostReasonText("");
      setLostPrompt({ deal, stage: targetStage });
      return;
    }

    startTransition(async () => {
      const res = await updateDealStageAction({
        dealId: deal.id,
        stageId: targetStage.id,
      });
      if (res.error) {
        toast.error(res.error);
      } else {
        toast.success(`${deal.dealNumber} moved to ${targetStage.name}.`);
        router.refresh();
      }
    });
  };
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState<boolean>(false);
  const [mobileStageId, setMobileStageId] = useState<string>(stages[0]?.id ?? "");
  const [mobileFunnelMode, setMobileFunnelMode] = useState<"total" | "fresh" | "renewal">("total");

  const [activeDeal, setActiveDeal] = useState<PipelineDeal | null>(null);
  const [remarkText, setRemarkText] = useState("");
  const [isPending, startTransition] = useTransition();

  const clientMap = useMemo(
    () => new Map(clients.map((c) => [c.id, c])),
    [clients],
  );

  const remarksByDeal = useMemo(() => {
    const map = new Map<string, PipelineRemark[]>();
    for (const r of remarks) {
      const list = map.get(r.dealId) ?? [];
      list.push(r);
      map.set(r.dealId, list);
    }
    return map;
  }, [remarks]);

  const userOptions = useMemo(
    () => [
      { value: "all", label: "All users" },
      ...users.map((u) => ({ value: u.id, label: u.name })),
    ],
    [users],
  );

  const cityOptions = useMemo(() => {
    const set = new Set<string>();
    for (const d of deals) {
      const c = d.city || (d.clientId ? clientMap.get(d.clientId)?.city : null);
      if (c && c.trim()) set.add(c.trim());
    }
    return [
      { value: "all", label: "All cities" },
      ...Array.from(set)
        .sort()
        .map((c) => ({ value: c, label: c })),
    ];
  }, [deals, clientMap]);

  const stageOptions = useMemo(
    () => [
      { value: "all", label: "All stages" },
      ...stages.map((s) => ({ value: s.id, label: s.name })),
    ],
    [stages],
  );

  const filteredDeals = useMemo(() => {
    return deals.filter((d) => {
      if (selectedUserId !== "all" && d.assignedDoId !== selectedUserId) {
        return false;
      }
      if (selectedCity !== "all") {
        const c = (
          d.city ||
          (d.clientId ? clientMap.get(d.clientId)?.city : null) ||
          ""
        ).trim();
        if (c.toLowerCase() !== selectedCity.toLowerCase()) return false;
      }
      if (selectedStageId !== "all" && d.stageId !== selectedStageId) {
        return false;
      }
      return true;
    });
  }, [deals, selectedUserId, selectedCity, selectedStageId, clientMap]);

  const visibleStages = useMemo(() => {
    const base =
      selectedStageId === "all"
        ? stages
        : stages.filter((s) => s.id === selectedStageId);
    if (showEmptyStages || selectedStageId !== "all") return base;
    const nonEmpty = base.filter((s) =>
      filteredDeals.some((d) => d.stageId === s.id),
    );
    return nonEmpty.length > 0 ? nonEmpty : base;
  }, [stages, selectedStageId, showEmptyStages, filteredDeals]);

  const handleAddRemark = () => {
    if (!activeDeal || !remarkText.trim()) return;
    startTransition(async () => {
      const res = await addDealStageRemarkAction({
        dealId: activeDeal.id,
        stageId: activeDeal.stageId,
        remark: remarkText.trim(),
      });
      if (res.error) {
        toast.error(res.error ?? "Failed to add remark");
        return;
      }
      toast.success("Remark added");
      setRemarkText("");
      router.refresh();
    });
  };

  const activeDealRemarks = activeDeal
    ? (remarksByDeal.get(activeDeal.id) ?? [])
    : [];

  const getAmt = (d: PipelineDeal) =>
    canSeeFinancials ? d.grossPremium : d.taggedPremium;

  const renderDealCard = (d: PipelineDeal) => {
    const client = d.clientId ? clientMap.get(d.clientId) : undefined;
    const dealRemarks = remarksByDeal.get(d.id) ?? [];
    const city = d.city || client?.city || "—";
    const isRenewal = d.dealType === "renewal";
    return (
      <div
        key={d.id}
        draggable
        onDragStart={() => setDragDeal(d)}
        onDragEnd={() => {
          setDragDeal(null);
          setDropTargetStageId(null);
        }}
        className="rounded-lg border border-border bg-card p-3 shadow-xs hover:border-primary/40 transition-colors space-y-2 cursor-grab active:cursor-grabbing"
      >
        <Link href={`/deals/${d.id}`} className="block space-y-1.5">
          {/* Line 1: Deal # + Fresh/Renewal pill */}
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] text-muted-foreground">
              {d.dealNumber}
            </span>
            <Badge
              variant="secondary"
              className={`text-[10px] px-1.5 py-0 ${
                isRenewal
                  ? "bg-amber-50 text-amber-700 border-amber-200"
                  : "bg-sky-50 text-sky-700 border-sky-200"
              }`}
            >
              {isRenewal ? "Renewal" : "Fresh"}
            </Badge>
          </div>

          {/* Line 2: Primary Client/Company + DO · City */}
          <div>
            <div className="text-sm font-medium text-foreground truncate">
              {client?.companyName || client?.fullName || "—"}
            </div>
            <div className="text-[11px] text-muted-foreground truncate">
              {d.assignedDoName || "Unassigned"} · {city}
              {client?.phone ? ` · ${client.phone}` : ""}
            </div>
          </div>

          {/* Line 3: Amount */}
          <div className="text-sm font-semibold tabular-nums text-foreground">
            {fmtPKR(getAmt(d))}
          </div>
        </Link>

        <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground"
            onClick={() => {
              setActiveDeal(d);
              setRemarkText("");
            }}
          >
            <MessageSquarePlus className="h-3 w-3 mr-1" />
            Remarks ({dealRemarks.length})
          </Button>
          {client?.designation && (
            <span className="text-[10px] text-muted-foreground truncate max-w-[110px]">
              {client.designation}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-5">
      {/* Header + Kanban/Funnel toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Pipeline</h1>
          <p className="text-sm text-muted-foreground">
            Fresh, Renewal and Pipeline funnels · {filteredDeals.length} visible deals
          </p>
        </div>
        <div className="inline-flex rounded-lg border bg-white p-1 self-start sm:self-auto">
          <Button
            type="button"
            size="sm"
            variant={view === "kanban" ? "default" : "ghost"}
            className="h-8 px-3 text-xs"
            onClick={() => setView("kanban")}
          >
            <LayoutGrid className="h-3.5 w-3.5 mr-1.5" />
            Kanban
          </Button>
          <Button
            type="button"
            size="sm"
            variant={view === "funnel" ? "default" : "ghost"}
            className="h-8 px-3 text-xs"
            onClick={() => setView("funnel")}
          >
            <BarChart3 className="h-3.5 w-3.5 mr-1.5" />
            Funnel
          </Button>
        </div>
      </div>

      {/* Unified Filter Bar */}
      <Card>
        <CardContent className="p-3 space-y-2.5">
          <div className="flex md:hidden items-center justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setMobileFiltersOpen((v) => !v)}
            >
              Filters
              {(() => {
                const active = [
                  selectedUserId !== "all",
                  selectedCity !== "all",
                  selectedStageId !== "all",
                ].filter(Boolean).length;
                return active > 0 ? ` · ${active}` : "";
              })()}
            </Button>
          </div>
          <div
            className={`${mobileFiltersOpen ? "grid" : "hidden"} md:grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-center`}
          >
            <SearchableSelect
              value={selectedUserId}
              onValueChange={setSelectedUserId}
              options={userOptions}
              placeholder="All users"
            />
            <SearchableSelect
              value={selectedCity}
              onValueChange={setSelectedCity}
              options={cityOptions}
              placeholder="All cities"
            />
            <SearchableSelect
              value={selectedStageId}
              onValueChange={setSelectedStageId}
              options={stageOptions}
              placeholder="All stages"
            />
            <Button
              type="button"
              variant={showEmptyStages ? "secondary" : "outline"}
              size="sm"
              className="h-9 text-xs"
              onClick={() => setShowEmptyStages((v) => !v)}
            >
              {showEmptyStages ? "Showing all stages" : "Show empty stages"}
            </Button>
            <div className="flex items-center justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9"
                onClick={() => {
                  setSelectedUserId("all");
                  setSelectedCity("all");
                  setSelectedStageId("all");
                  setShowEmptyStages(false);
                }}
              >
                <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                Reset
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {view === "kanban" ? (
        <>
          {/* Mobile Stage Pill Tabs (< md) */}
          <div className="md:hidden space-y-3">
            <div className="flex gap-2 overflow-x-auto pb-1">
              {visibleStages.map((s) => {
                const cnt = filteredDeals.filter((d) => d.stageId === s.id).length;
                const active = (mobileStageId || visibleStages[0]?.id) === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setMobileStageId(s.id)}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium border transition-colors ${
                      active
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-white text-foreground border-slate-200"
                    }`}
                  >
                    {s.name} · {cnt}
                  </button>
                );
              })}
            </div>
            <div className="space-y-2.5">
              {filteredDeals
                .filter((d) => d.stageId === (mobileStageId || visibleStages[0]?.id))
                .map(renderDealCard)}
            </div>
          </div>

          {/* Desktop Kanban Tracks (>= md) */}
          <div className="hidden md:grid md:grid-cols-2 lg:grid-cols-4 gap-4">
            {visibleStages.map((stage) => {
              const stageDeals = filteredDeals.filter((d) => d.stageId === stage.id);
              const totalAmt = stageDeals.reduce((acc, d) => acc + getAmt(d), 0);
              return (
                <div
                  key={stage.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dropTargetStageId !== stage.id) {
                      setDropTargetStageId(stage.id);
                    }
                  }}
                  onDragLeave={() => {
                    if (dropTargetStageId === stage.id) {
                      setDropTargetStageId(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragDeal) handleStageDrop(dragDeal, stage);
                  }}
                  className={`flex flex-col rounded-xl border max-h-[560px] transition-colors ${
                    dropTargetStageId === stage.id
                      ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                      : "border-border bg-muted/40"
                  }`}
                >
                  <div className="sticky top-0 z-10 rounded-t-xl border-b border-border bg-muted/80 backdrop-blur px-3.5 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground truncate">
                        {stage.name}
                      </span>
                      <Badge variant="secondary" className="bg-card">
                        {stageDeals.length}
                      </Badge>
                    </div>
                    <div className="text-xs font-medium tabular-nums text-muted-foreground mt-0.5">
                      {fmtPKR(totalAmt)}
                    </div>
                  </div>
                  <div className="p-2.5 space-y-2.5 overflow-y-auto">
                    {stageDeals.slice(0, 30).map(renderDealCard)}
                    {stageDeals.length === 0 && (
                      <div className="text-xs text-muted-foreground text-center py-8">
                        No deals in this stage
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        /* Unified Vertical Funnel Matrix (Zero Horizontal Scrollbars) */
        <Card>
          <CardContent className="p-4 space-y-4">
            {/* Mobile Funnel Segmented Toggle */}
            <div className="flex md:hidden items-center gap-1 rounded-lg border p-1 bg-slate-50">
              {(["total", "fresh", "renewal"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMobileFunnelMode(m)}
                  className={`flex-1 rounded-md py-1.5 text-xs font-medium capitalize ${
                    mobileFunnelMode === m
                      ? "bg-white shadow-xs text-foreground"
                      : "text-muted-foreground"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            {/* Desktop Unified Matrix */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-xs uppercase text-muted-foreground">
                    <th className="text-left py-2.5 px-3 font-medium">Stage</th>
                    <th className="text-right py-2.5 px-3 font-medium">Fresh</th>
                    <th className="text-right py-2.5 px-3 font-medium">Renewal</th>
                    <th className="text-right py-2.5 px-3 font-medium">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {stages.map((s) => {
                    const stDeals = filteredDeals.filter((d) => d.stageId === s.id);
                    const fresh = stDeals.filter((d) => d.dealType !== "renewal");
                    const renewal = stDeals.filter((d) => d.dealType === "renewal");
                    const freshAmt = fresh.reduce((a, d) => a + getAmt(d), 0);
                    const renAmt = renewal.reduce((a, d) => a + getAmt(d), 0);
                    const totAmt = freshAmt + renAmt;
                    return (
                      <tr key={s.id} className="border-b last:border-0 hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-medium">{s.name}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          <div className="font-semibold">{fmtPKR(freshAmt)}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {fresh.length} deals
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          <div className="font-semibold">{fmtPKR(renAmt)}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {renewal.length} deals
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          <div className="font-semibold text-primary">
                            {fmtPKR(totAmt)}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {stDeals.length} deals
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Stage Rows */}
            <div className="md:hidden space-y-2">
              {stages.map((s) => {
                const stDeals = filteredDeals.filter((d) => {
                  if (d.stageId !== s.id) return false;
                  if (mobileFunnelMode === "fresh") return d.dealType !== "renewal";
                  if (mobileFunnelMode === "renewal") return d.dealType === "renewal";
                  return true;
                });
                const amt = stDeals.reduce((a, d) => a + getAmt(d), 0);
                return (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded-lg border p-3 bg-white"
                  >
                    <span className="text-sm font-medium">{s.name}</span>
                    <div className="text-right tabular-nums">
                      <div className="text-sm font-semibold">{fmtPKR(amt)}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {stDeals.length} deals
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      <Dialog
        open={Boolean(activeDeal)}
        onOpenChange={(open) => !open && setActiveDeal(null)}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Stage Remarks — {activeDeal?.dealNumber}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
              {activeDealRemarks.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No remarks recorded yet for this deal.
                </p>
              ) : (
                activeDealRemarks.map((r) => (
                  <div key={r.id} className="rounded-md border p-2.5 text-xs space-y-1">
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span className="font-medium text-foreground">
                        {r.stageName || "Stage"}
                      </span>
                      <span>
                        {r.createdByName || "User"} · {fmtDate(r.createdAt)}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap">{r.remark}</p>
                  </div>
                ))
              )}
            </div>
            <div className="space-y-2">
              <Textarea
                rows={3}
                placeholder="Add a remark for the current stage..."
                value={remarkText}
                onChange={(e) => setRemarkText(e.target.value)}
              />
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  disabled={isPending || !remarkText.trim()}
                  onClick={handleAddRemark}
                >
                  {isPending ? "Saving..." : "Add Remark"}
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Won Stage Transition Popup */}
      <Dialog
        open={Boolean(wonPrompt)}
        onOpenChange={(o) => !o && setWonPrompt(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Mark {wonPrompt?.deal.dealNumber} as {wonPrompt?.stage.name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label>Won / Payment Receive Date</Label>
              <Input
                type="date"
                value={wonDate}
                onChange={(e) => setWonDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Payment Mode</Label>
              <SearchableSelect
                options={[
                  { value: "Bank Transfer", label: "Bank Transfer" },
                  { value: "Cheque", label: "Cheque" },
                  { value: "Cash", label: "Cash" },
                  { value: "Online / IBFT", label: "Online / IBFT" },
                ]}
                value={wonPayMode}
                onValueChange={setWonPayMode}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Transaction / Cheque Reference</Label>
              <Input
                value={wonRef}
                onChange={(e) => setWonRef(e.target.value)}
                placeholder="TID / Cheque number..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>Payment Remarks (Optional)</Label>
              <Input
                value={wonRemarks}
                onChange={(e) => setWonRemarks(e.target.value)}
                placeholder="Optional collection notes..."
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="outline" onClick={() => setWonPrompt(null)}>
                Cancel
              </Button>
              <Button
                disabled={isPending || !wonRef.trim()}
                onClick={() => {
                  if (!wonPrompt) return;
                  startTransition(async () => {
                    const res = await updateDealStageAction({
                      dealId: wonPrompt.deal.id,
                      stageId: wonPrompt.stage.id,
                      wonDate,
                      paymentMode: wonPayMode,
                      transactionReference: wonRef.trim(),
                      paymentRemarks: wonRemarks.trim() || null,
                    });
                    if (res.error) {
                      toast.error(res.error);
                    } else {
                      toast.success(
                        `${wonPrompt.deal.dealNumber} marked as ${wonPrompt.stage.name}.`,
                      );
                      setWonPrompt(null);
                      router.refresh();
                    }
                  });
                }}
              >
                {isPending ? "Saving..." : "Confirm & Mark Won"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Lost with Reason Popup */}
      <Dialog
        open={Boolean(lostPrompt)}
        onOpenChange={(o) => !o && setLostPrompt(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Mark {lostPrompt?.deal.dealNumber} as {lostPrompt?.stage.name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label>Lost Reason</Label>
              <Textarea
                rows={3}
                value={lostReasonText}
                onChange={(e) => setLostReasonText(e.target.value)}
                placeholder="Enter reason why this deal was lost..."
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="outline" onClick={() => setLostPrompt(null)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={isPending || !lostReasonText.trim()}
                onClick={() => {
                  if (!lostPrompt) return;
                  startTransition(async () => {
                    const reason = lostReasonText.trim();
                    const res = await updateDealStageAction({
                      dealId: lostPrompt.deal.id,
                      stageId: lostPrompt.stage.id,
                      lostReason: reason,
                    });
                    if (res.error) {
                      toast.error(res.error);
                    } else {
                      await addDealStageRemarkAction({
                        dealId: lostPrompt.deal.id,
                        stageId: lostPrompt.stage.id,
                        remark: `Lost Reason: ${reason}`,
                      });
                      toast.success(
                        `${lostPrompt.deal.dealNumber} marked as Lost.`,
                      );
                      setLostPrompt(null);
                      router.refresh();
                    }
                  });
                }}
              >
                {isPending ? "Saving..." : "Confirm Lost"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
