"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BarChart3, LayoutGrid, MessageSquarePlus, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { addDealStageRemarkAction, updateDealStageAction } from "@/actions/deals.actions";
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { MultiSearchSelect } from "@/components/shared/MultiSearchSelect";
import { TableExportButton } from "@/components/shared/TableExportButton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { fmtDate, fmtPKR } from "@/lib/format";
import { planCollectedRatio } from "@/lib/installments";

import { todayInKarachi } from "@/lib/notifications";
export interface PipelineStage {
  id: string;
  name: string;
  sortOrder: number;
  isWon?: boolean;
  isLost?: boolean;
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
  netPremium?: number;
  commissionPercentage?: number;
  marketingBudgetPercentage?: number;
  loading?: number;
  b2bCommission?: number;
  b2bTakerName?: string | null;
  paymentDestination?: string | null;
}

export interface PipelineInstallment {
  dealId: string;
  amount?: string | number | null;
  grossPremium?: string | number | null;
  netPremium?: string | number | null;
  paidAmount?: string | number | null;
  paymentStatus?: string | null;
  paidDate?: string | null;
}

const STAGE_COLORS: Record<string, string> = {
  created: "#c8d34a",
  "not answered": "#b0b7c3",
  "contact established": "#7bc4e8",
  "follow-up for meeting": "#c76ac9",
  "follow-up for data": "#a78bfa",
  "data received": "#38bdf8",
  "quote sent": "#f2c6de",
  "quotation sent": "#f2c6de",
  "tentative quote": "#f9a8d4",
  "new lead": "#94a3b8",
  negotiation: "#e8a33d",
  "verbal approval": "#8a7f78",
  "written approval": "#6b7280",
  "invoice issued": "#60a5fa",
  "cover note issued": "#34d399",
  "policy issued": "#2dbf9a",
  won: "#2dbf9a",
  junk: "#9aa0a6",
  "on hold": "#9aa0a6",
  "lost with reason": "#ef4444",
  lost: "#ef4444",
};

const stageColor = (stage: PipelineStage) => {
  if (stage.isWon) return "#2dbf9a";
  if (stage.isLost) return "#ef4444";
  return STAGE_COLORS[stage.name.trim().toLowerCase()] ?? "var(--muted-foreground)";
};

interface PipelineClientProps {
  stages: PipelineStage[];
  deals: PipelineDeal[];
  clients: PipelineClientInfo[];
  users?: { id: string; name: string }[];
  installments?: PipelineInstallment[];
  remarks: PipelineRemark[];
  canSeeFinancials: boolean;
}

export function PipelineClient({
  stages,
  deals,
  clients,
  users = [],
  installments = [],
  remarks,
  canSeeFinancials,
}: PipelineClientProps) {
  const router = useRouter();
  const [view, setView] = useState<"kanban" | "funnel">("kanban");
  const [selectedUserId, setSelectedUserId] = useState<string>("all");
  const [selectedCity, setSelectedCity] = useState<string>("all");
  // Empty array = no stage filter (all stages), matching the old "all" value.
  const [selectedStageIds, setSelectedStageIds] = useState<string[]>([]);
  const [showEmptyStages, setShowEmptyStages] = useState<boolean>(true);
  const [dragDeal, setDragDeal] = useState<PipelineDeal | null>(null);
  const [dropTargetStageId, setDropTargetStageId] = useState<string | null>(null);
  const [wonPrompt, setWonPrompt] = useState<{
    deal: PipelineDeal;
    stage: PipelineStage;
  } | null>(null);
  const [wonDate, setWonDate] = useState<string>(todayInKarachi());
  const [wonPayMode, setWonPayMode] = useState<string>("Bank Transfer");
  const [wonPayDestination, setWonPayDestination] = useState<"company" | "insurance_company">(
    "company",
  );
  const [wonRef, setWonRef] = useState<string>("");
  const [wonRemarks, setWonRemarks] = useState<string>("");
  const [wonGross, setWonGross] = useState<string>("");
  const [wonNet, setWonNet] = useState<string>("");
  const [wonCommPct, setWonCommPct] = useState<string>("");
  const [wonMktPct, setWonMktPct] = useState<string>("");
  const [wonLoading, setWonLoading] = useState<string>("");
  const [wonB2b, setWonB2b] = useState<string>("");
  const [wonB2bTaker, setWonB2bTaker] = useState<string>("");
  const [lostPrompt, setLostPrompt] = useState<{
    deal: PipelineDeal;
    stage: PipelineStage;
  } | null>(null);
  const [lostReasonText, setLostReasonText] = useState<string>("");

  const handleStageDrop = (deal: PipelineDeal, targetStage: PipelineStage) => {
    setDropTargetStageId(null);
    setDragDeal(null);
    if (deal.stageId === targetStage.id) return;

    // Trust the stage flags from master data; only fall back to the legacy
    // name match when a caller does not pass them.
    const looksWon =
      targetStage.isWon ?? /^(won|policy issued|closed won)$/i.test(targetStage.name.trim());
    const looksLost = targetStage.isLost ?? /lost|declined/i.test(targetStage.name);

    if (looksWon) {
      setWonDate(todayInKarachi());
      setWonPayMode("Bank Transfer");
      setWonPayDestination(
        deal.paymentDestination === "insurance_company" ? "insurance_company" : "company",
      );
      setWonRef("");
      setWonRemarks("");
      setWonGross(deal.grossPremium ? String(deal.grossPremium) : "");
      setWonNet(deal.netPremium ? String(deal.netPremium) : "");
      setWonCommPct(deal.commissionPercentage ? String(deal.commissionPercentage) : "");
      setWonMktPct(deal.marketingBudgetPercentage ? String(deal.marketingBudgetPercentage) : "");
      setWonLoading(deal.loading ? String(deal.loading) : "");
      setWonB2b(deal.b2bCommission ? String(deal.b2bCommission) : "");
      setWonB2bTaker(deal.b2bTakerName ?? "");
      setWonPrompt({ deal, stage: targetStage });
      return;
    }

    if (looksLost) {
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

  const clientMap = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);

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

  const stageOptions = useMemo(() => stages.map((s) => ({ value: s.id, label: s.name })), [stages]);

  const filteredDeals = useMemo(() => {
    return deals.filter((d) => {
      if (selectedUserId !== "all" && d.assignedDoId !== selectedUserId) {
        return false;
      }
      if (selectedCity !== "all") {
        const c = (d.city || (d.clientId ? clientMap.get(d.clientId)?.city : null) || "").trim();
        if (c.toLowerCase() !== selectedCity.toLowerCase()) return false;
      }
      if (selectedStageIds.length > 0 && (!d.stageId || !selectedStageIds.includes(d.stageId))) {
        return false;
      }
      return true;
    });
  }, [deals, selectedUserId, selectedCity, selectedStageIds, clientMap]);

  const visibleStages = useMemo(() => {
    const hasStageFilter = selectedStageIds.length > 0;
    const base = hasStageFilter ? stages.filter((s) => selectedStageIds.includes(s.id)) : stages;
    if (showEmptyStages || hasStageFilter) return base;
    const nonEmpty = base.filter((s) => filteredDeals.some((d) => d.stageId === s.id));
    return nonEmpty.length > 0 ? nonEmpty : base;
  }, [stages, selectedStageIds, showEmptyStages, filteredDeals]);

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

  const activeDealRemarks = activeDeal ? (remarksByDeal.get(activeDeal.id) ?? []) : [];

  // Won stages show tagged premium (recognised only up to the collected
  // instalment share, matching the dashboard); other stages keep gross premium.
  const wonStageIds = useMemo(
    () => new Set(stages.filter((s) => s.isWon).map((s) => s.id)),
    [stages],
  );
  const installmentsByDeal = useMemo(() => {
    const map = new Map<string, PipelineInstallment[]>();
    for (const inst of installments) {
      const list = map.get(inst.dealId) ?? [];
      list.push(inst);
      map.set(inst.dealId, list);
    }
    return map;
  }, [installments]);
  const getAmt = (d: PipelineDeal) => {
    if (!d.stageId || !wonStageIds.has(d.stageId)) return d.grossPremium;
    return planCollectedRatio(installmentsByDeal.get(d.id) ?? [])
      .times(d.taggedPremium || 0)
      .toNumber();
  };

  // Exports exactly the rows the filters (and the server-side scope) allow the
  // viewer to see, with the stage included so it reads stage-wise.
  const stageNameMap = useMemo(() => new Map(stages.map((s) => [s.id, s.name])), [stages]);
  const exportRows = useMemo(
    () =>
      filteredDeals.map((d) => {
        const client = d.clientId ? clientMap.get(d.clientId) : undefined;
        const dealRemarks = remarksByDeal.get(d.id) ?? [];
        const latestRemark = dealRemarks[0]?.remark ?? "—";
        return {
          dealNumber: d.dealNumber,
          dealType: d.dealType === "renewal" ? "Renewal" : "Fresh",
          stage: (d.stageId ? stageNameMap.get(d.stageId) : null) ?? "—",
          client: client?.companyName || client?.fullName || "—",
          clientPhone: client?.phone || "—",
          assignedDo: d.assignedDoName || "—",
          city: d.city || client?.city || "—",
          premium: Number(d.grossPremium || 0),
          taggedPremium: Number(d.taggedPremium || 0),
          paymentDestination:
            d.paymentDestination === "insurance_company" ? "Insurance Company" : "Own Account",
          remarksCount: dealRemarks.length,
          latestRemark,
        };
      }),
    [filteredDeals, stageNameMap, clientMap, remarksByDeal],
  );

  const renderDealCard = (d: PipelineDeal) => {
    const client = d.clientId ? clientMap.get(d.clientId) : undefined;
    const dealRemarks = remarksByDeal.get(d.id) ?? [];
    const city = d.city || client?.city || "—";
    const isRenewal = d.dealType === "renewal";
    const isWonDeal = Boolean(d.stageId && wonStageIds.has(d.stageId));
    const paymentDestinationLabel =
      d.paymentDestination === "insurance_company" ? "Insurance Company" : "Own Account";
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
            <span className="font-mono text-xs text-muted-foreground">{d.dealNumber}</span>
            <Badge
              variant="secondary"
              className={`text-xs px-1.5 py-0 ${
                isRenewal
                  ? "bg-amber-50 text-amber-700 border-amber-200 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-400"
                  : "bg-sky-50 text-sky-700 border-sky-200 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-400"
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
            <div className="text-xs text-muted-foreground truncate">
              {d.assignedDoName || "Unassigned"} · {city}
              {client?.phone ? ` · ${client.phone}` : ""}
            </div>
          </div>

          {/* Line 3: Amount (Won shows recognised Tagged Premium) + payment destination */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-semibold tabular-nums text-foreground">
                {fmtPKR(getAmt(d))}
              </div>
              {isWonDeal && (
                <div className="text-[10px] leading-tight text-muted-foreground">
                  Tagged Premium
                </div>
              )}
            </div>
            <Badge
              variant="outline"
              className="shrink-0 text-[10px] px-1.5 py-0 font-normal text-muted-foreground"
            >
              {paymentDestinationLabel}
            </Badge>
          </div>
        </Link>

        <div className="pt-1.5 border-t border-border flex items-center justify-between">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={() => {
              setActiveDeal(d);
              setRemarkText("");
            }}
          >
            <MessageSquarePlus className="h-3 w-3 mr-1" />
            Remarks ({dealRemarks.length})
          </Button>
          {client?.designation && (
            <span className="text-xs text-muted-foreground truncate max-w-[110px]">
              {client.designation}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-5">
      {/* Header + Kanban/Funnel toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Pipeline</h1>
          <p className="text-sm text-muted-foreground">
            Fresh, Renewal and Pipeline funnels · {filteredDeals.length} visible deals
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <TableExportButton
            title="Pipeline Report"
            filename="pipeline"
            columns={[
              { key: "dealNumber", header: "Deal #", width: 16 },
              { key: "dealType", header: "Deal Type", width: 14 },
              { key: "stage", header: "Stage", width: 18 },
              { key: "client", header: "Client", width: 24 },
              { key: "clientPhone", header: "Client Phone", width: 18 },
              { key: "assignedDo", header: "Assigned DO", width: 20 },
              { key: "city", header: "City", width: 16 },
              { key: "premium", header: "Gross Premium (PKR)", width: 18 },
              { key: "taggedPremium", header: "Tagged Premium (PKR)", width: 18 },
              { key: "paymentDestination", header: "Payment Destination", width: 20 },
              { key: "remarksCount", header: "Remarks Count", width: 14 },
              { key: "latestRemark", header: "Latest Remark", width: 30 },
            ]}
            rows={exportRows}
          />
          <div className="inline-flex rounded-lg border bg-card p-1">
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
                  selectedStageIds.length > 0,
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
            <MultiSearchSelect
              values={selectedStageIds}
              onChange={setSelectedStageIds}
              options={stageOptions}
              placeholder="All stages"
              countLabel={(count) => `${count} stages`}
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
                  setSelectedStageIds([]);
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
                        : "bg-card text-foreground border-border"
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
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: stageColor(stage) }}
                          aria-hidden="true"
                        />
                        <span className="truncate text-sm font-semibold text-foreground">
                          {stage.name}
                        </span>
                      </div>
                      <Badge variant="secondary" className="bg-card">
                        {stageDeals.length}
                      </Badge>
                    </div>
                    <div className="text-xs font-medium tabular-nums text-muted-foreground mt-0.5">
                      {fmtPKR(totalAmt)}
                    </div>
                  </div>
                  <div className="p-2.5 space-y-2.5 overflow-y-auto">
                    {stageDeals.map(renderDealCard)}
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
            <div className="flex md:hidden items-center gap-1 rounded-lg border p-1 bg-muted">
              {(["total", "fresh", "renewal"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMobileFunnelMode(m)}
                  className={`flex-1 rounded-md py-1.5 text-xs font-medium capitalize ${
                    mobileFunnelMode === m
                      ? "bg-card shadow-xs text-foreground"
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
                  <tr className="border-b bg-muted/50 text-xs uppercase text-muted-foreground">
                    <th className="text-left py-2.5 px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Stage</th>
                    <th className="text-right py-2.5 px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Fresh</th>
                    <th className="text-right py-2.5 px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Renewal</th>
                    <th className="text-right py-2.5 px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Total</th>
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
                      <tr key={s.id} className="border-b last:border-0 hover:bg-muted/70">
                        <td className="py-2.5 px-3 font-medium">{s.name}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          <div className="font-semibold">{fmtPKR(freshAmt)}</div>
                          <div className="text-xs text-muted-foreground">
                            {fresh.length} deals
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          <div className="font-semibold">{fmtPKR(renAmt)}</div>
                          <div className="text-xs text-muted-foreground">
                            {renewal.length} deals
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          <div className="font-semibold text-primary">{fmtPKR(totAmt)}</div>
                          <div className="text-xs text-muted-foreground">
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
                    className="flex items-center justify-between rounded-lg border p-3 bg-card"
                  >
                    <span className="text-sm font-medium">{s.name}</span>
                    <div className="text-right tabular-nums">
                      <div className="text-sm font-semibold">{fmtPKR(amt)}</div>
                      <div className="text-xs text-muted-foreground">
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

      <Dialog open={Boolean(activeDeal)} onOpenChange={(open) => !open && setActiveDeal(null)}>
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
                      <span className="font-medium text-foreground">{r.stageName || "Stage"}</span>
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
      <Dialog open={Boolean(wonPrompt)} onOpenChange={(o) => !o && setWonPrompt(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Mark {wonPrompt?.deal.dealNumber} as {wonPrompt?.stage.name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label>Won / Payment Receive Date</Label>
              <Input type="date" value={wonDate} onChange={(e) => setWonDate(e.target.value)} />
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
              <Label>Payment Destination</Label>
              <SearchableSelect
                options={[
                  { value: "company", label: "Own Account" },
                  { value: "insurance_company", label: "Insurance Company" },
                ]}
                value={wonPayDestination}
                onValueChange={(v) =>
                  setWonPayDestination(v as "company" | "insurance_company")
                }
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
            {canSeeFinancials && (
              <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
                <p className="text-xs font-medium text-muted-foreground">
                  Premium &amp; Commission
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Gross Premium (PKR) *</Label>
                    <Input
                      type="number"
                      value={wonGross}
                      onChange={(e) => setWonGross(e.target.value)}
                      placeholder="0"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Net Premium (PKR)</Label>
                    <Input
                      type="number"
                      value={wonNet}
                      onChange={(e) => setWonNet(e.target.value)}
                      placeholder="0"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Commission %</Label>
                    <Input
                      type="number"
                      step="0.001"
                      value={wonCommPct}
                      onChange={(e) => setWonCommPct(e.target.value)}
                      placeholder="0"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Marketing Budget %</Label>
                    <Input
                      type="number"
                      step="0.001"
                      value={wonMktPct}
                      onChange={(e) => setWonMktPct(e.target.value)}
                      placeholder="0"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Loading (PKR)</Label>
                    <Input
                      type="number"
                      value={wonLoading}
                      onChange={(e) => setWonLoading(e.target.value)}
                      placeholder="0"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>B2B Commission (PKR)</Label>
                    <Input
                      type="number"
                      value={wonB2b}
                      onChange={(e) => setWonB2b(e.target.value)}
                      placeholder="0"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label>B2B Commission Taker</Label>
                  <Input
                    value={wonB2bTaker}
                    onChange={(e) => setWonB2bTaker(e.target.value)}
                    placeholder="Name of B2B partner (optional)"
                  />
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="outline" onClick={() => setWonPrompt(null)}>
                Cancel
              </Button>
              <Button
                disabled={
                  isPending || !wonRef.trim() || (canSeeFinancials && !(Number(wonGross) > 0))
                }
                onClick={() => {
                  if (!wonPrompt) return;
                  startTransition(async () => {
                    const res = await updateDealStageAction({
                      dealId: wonPrompt.deal.id,
                      stageId: wonPrompt.stage.id,
                      wonDate,
                      paymentMode: wonPayMode,
                      paymentDestination: wonPayDestination,
                      transactionReference: wonRef.trim(),
                      paymentRemarks: wonRemarks.trim() || null,
                      grossPremium: wonGross || undefined,
                      netPremium: wonNet || undefined,
                      commissionPercentage: wonCommPct || undefined,
                      marketingBudgetPercentage: wonMktPct || undefined,
                      loading: wonLoading || undefined,
                      b2bCommission: wonB2b || undefined,
                      b2bTakerName: wonB2bTaker.trim() || undefined,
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
      <Dialog open={Boolean(lostPrompt)} onOpenChange={(o) => !o && setLostPrompt(null)}>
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
                      toast.success(`${lostPrompt.deal.dealNumber} marked as Lost.`);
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
