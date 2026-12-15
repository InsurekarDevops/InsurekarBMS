"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateSlaSettingsAction } from "@/actions/tickets.actions";

export interface SlaSettingRow {
  priority: string;
  hours: number;
}

const LABELS: Record<string, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
};

export function SlaSettings({
  settings,
  canEdit,
}: {
  settings: SlaSettingRow[];
  canEdit: boolean;
}) {
  const [hours, setHours] = useState<Record<string, string>>(() =>
    Object.fromEntries(settings.map((s) => [s.priority, String(s.hours)])),
  );
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    const res = await updateSlaSettingsAction({
      critical: Number(hours.critical || 2),
      high: Number(hours.high || 4),
      medium: Number(hours.medium || 8),
      low: Number(hours.low || 24),
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    const recalculated = res.data?.recalculated ?? 0;
    toast.success(
      recalculated > 0
        ? `SLA targets updated. ${recalculated} open ticket${recalculated === 1 ? "" : "s"} re-dated.`
        : "SLA targets updated.",
    );
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4 pb-3">
        <div>
          <CardTitle className="text-base">SLA Targets by Priority</CardTitle>
          <p className="text-xs text-muted-foreground">
            Used to set the first-response / resolution due time on new tickets. Saving also
            re-dates open tickets of the priorities you change.
          </p>
        </div>
        {canEdit && (
          <Button size="sm" onClick={save} disabled={busy}>
            {busy ? "Saving..." : "Save Targets"}
          </Button>
        )}
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {["critical", "high", "medium", "low"].map((priority) => (
            <div key={priority} className="space-y-1.5">
              <Label>{LABELS[priority]}</Label>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={0.5}
                  step={0.5}
                  value={hours[priority] ?? ""}
                  disabled={!canEdit}
                  onChange={(e) => setHours((prev) => ({ ...prev, [priority]: e.target.value }))}
                />
                <span className="text-xs text-muted-foreground">hours</span>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
