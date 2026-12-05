"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessageSquarePlus } from "lucide-react";
import { toast } from "sonner";
import { addDealStageRemarkAction } from "@/actions/deals.actions";
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  stageId: string | null;
  clientId: string | null;
  city: string | null;
  grossPremium: number;
  taggedPremium: number;
}

interface PipelineClientProps {
  stages: PipelineStage[];
  deals: PipelineDeal[];
  clients: PipelineClientInfo[];
  remarks: PipelineRemark[];
  canSeeFinancials: boolean;
}

export function PipelineClient({
  stages,
  deals,
  clients,
  remarks,
  canSeeFinancials,
}: PipelineClientProps) {
  const router = useRouter();
  const [selectedStageId, setSelectedStageId] = useState<string>("all");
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

  const stageOptions = useMemo(
    () => [
      { value: "all", label: "All Stages" },
      ...stages.map((s) => ({ value: s.id, label: s.name })),
    ],
    [stages],
  );

  const visibleStages = useMemo(
    () =>
      selectedStageId === "all"
        ? stages
        : stages.filter((s) => s.id === selectedStageId),
    [stages, selectedStageId],
  );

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

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Pipeline</h1>
          <p className="text-sm text-muted-foreground">
            Stage-by-stage breakdown across {deals.length} visible deals.
          </p>
        </div>
        <div className="w-full sm:w-64">
          <SearchableSelect
            value={selectedStageId}
            onValueChange={setSelectedStageId}
            options={stageOptions}
            placeholder="Filter by Lead Stage"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {visibleStages.map((stage) => {
          const stageDeals = deals.filter((d) => d.stageId === stage.id);
          const totalGross = stageDeals.reduce(
            (acc, d) => acc + (canSeeFinancials ? d.grossPremium : d.taggedPremium),
            0,
          );
          return (
            <Card key={stage.id} className="flex flex-col">
              <CardHeader className="pb-3 border-b">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-semibold">
                    {stage.name}
                  </CardTitle>
                  <Badge variant="secondary">{stageDeals.length}</Badge>
                </div>
                <div className="text-xs text-muted-foreground">
                  {fmtPKR(totalGross)}
                </div>
              </CardHeader>
              <CardContent className="p-3 space-y-2 max-h-[480px] overflow-y-auto">
                {stageDeals.slice(0, 30).map((d) => {
                  const client = d.clientId ? clientMap.get(d.clientId) : undefined;
                  const dealRemarks = remarksByDeal.get(d.id) ?? [];
                  const city = d.city || client?.city || "—";
                  return (
                    <div
                      key={d.id}
                      className="rounded-md border p-2.5 hover:bg-muted/40 transition-colors space-y-1.5"
                    >
                      <Link href={`/deals/${d.id}`} className="block space-y-1">
                        <div className="flex items-center justify-between text-xs font-medium">
                          <span className="text-primary">{d.dealNumber}</span>
                          <span>
                            {fmtPKR(canSeeFinancials ? d.grossPremium : d.taggedPremium)}
                          </span>
                        </div>
                        <div className="text-xs font-medium truncate">
                          {client?.fullName || "—"}
                        </div>
                        {client?.companyName && (
                          <div className="text-[11px] text-muted-foreground truncate">
                            {client.companyName}
                          </div>
                        )}
                        <div className="text-[11px] text-muted-foreground flex flex-wrap gap-x-2 gap-y-0.5">
                          <span>{client?.phone || "No contact"}</span>
                          {client?.designation && <span>· {client.designation}</span>}
                          <span>· {city}</span>
                        </div>
                      </Link>
                      <div className="pt-1 border-t flex items-center justify-between">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-[11px]"
                          onClick={() => {
                            setActiveDeal(d);
                            setRemarkText("");
                          }}
                        >
                          <MessageSquarePlus className="h-3 w-3 mr-1" />
                          Remarks ({dealRemarks.length})
                        </Button>
                      </div>
                    </div>
                  );
                })}
                {stageDeals.length === 0 && (
                  <div className="text-xs text-muted-foreground text-center py-6">
                    No deals in this stage
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Dialog
        open={Boolean(activeDeal)}
        onOpenChange={(open) => !open && setActiveDeal(null)}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Stage Remarks — {activeDeal?.dealNumber}
            </DialogTitle>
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
    </div>
  );
}
