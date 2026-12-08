"use client";

import { useState } from "react";
import { toast } from "sonner";
import { addDealStageRemarkAction } from "@/actions/deals.actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { fmtDate } from "@/lib/format";

export interface DealStageRemarkItem {
  id: string;
  stageName: string;
  remark: string;
  createdByName: string;
  createdAt: string;
}

export function DealStageRemarksCard({
  dealId,
  stageId,
  remarks,
  onAdded,
}: {
  dealId: string;
  stageId: string | null;
  remarks: DealStageRemarkItem[];
  onAdded: () => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const handleAdd = async () => {
    if (!text.trim()) return;
    setBusy(true);
    const res = await addDealStageRemarkAction({
      dealId,
      stageId,
      remark: text.trim(),
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Stage remark added.");
    setText("");
    onAdded();
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">
          Stage Remarks ({remarks.length})
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {remarks.length === 0 ? (
          <p className="text-xs text-muted-foreground">No stage remarks yet.</p>
        ) : (
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {remarks.map((r) => (
              <div
                key={r.id}
                className="rounded-md border p-2.5 text-xs space-y-1"
              >
                <div className="flex justify-between text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {r.stageName}
                  </span>
                  <span>
                    {r.createdByName} · {fmtDate(r.createdAt)}
                  </span>
                </div>
                <p className="whitespace-pre-wrap">{r.remark}</p>
              </div>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          <Input
            placeholder="Add a remark for the current stage..."
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <Button
            type="button"
            size="sm"
            disabled={busy || !text.trim()}
            onClick={handleAdd}
          >
            {busy ? "Saving..." : "Add Remark"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
