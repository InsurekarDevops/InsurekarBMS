"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateQuerySlaSettingsAction } from "@/actions/hrms.actions";
import {
  QUERY_DEPARTMENT_LABELS,
  QUERY_PRIORITIES,
  QUERY_PRIORITY_LABELS,
  type QueryDepartment,
} from "@/lib/query-sla";

export interface QuerySlaSettingScope {
  /** `null` = the global default that every department inherits. */
  department: QueryDepartment | null;
  hours: Record<string, number>;
}

export function QuerySlaSettings({
  settings,
  canEdit,
}: {
  settings: QuerySlaSettingScope[];
  canEdit: boolean;
}) {
  const scopes = settings.length > 0 ? settings : [{ department: null, hours: {} }];
  const [active, setActive] = useState<string>(scopes[0].department ?? "global");
  const [hours, setHours] = useState<Record<string, Record<string, string>>>(() =>
    Object.fromEntries(
      scopes.map((scope) => [
        scope.department ?? "global",
        Object.fromEntries(
          QUERY_PRIORITIES.map((priority) => [priority, String(scope.hours[priority] ?? "")]),
        ),
      ]),
    ),
  );
  const [busy, setBusy] = useState(false);

  const current = hours[active] ?? {};
  const activeScope = scopes.find((scope) => (scope.department ?? "global") === active);
  const activeLabel =
    activeScope?.department === null || !activeScope
      ? "All departments (default)"
      : (QUERY_DEPARTMENT_LABELS[activeScope.department] ?? activeScope.department);

  const save = async () => {
    setBusy(true);
    const res = await updateQuerySlaSettingsAction({
      department: activeScope?.department ?? null,
      urgent: Number(current.urgent || 4),
      high: Number(current.high || 24),
      medium: Number(current.medium || 72),
      low: Number(current.low || 120),
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    const recalculated = res.data?.recalculated ?? 0;
    toast.success(
      recalculated > 0
        ? `Query SLA targets updated. ${recalculated} open quer${recalculated === 1 ? "y" : "ies"} re-dated.`
        : "Query SLA targets updated.",
    );
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4 pb-3">
        <div>
          <CardTitle className="text-base">Employee Query SLA Targets</CardTitle>
          <p className="text-xs text-muted-foreground">
            Turnaround targets for employee queries. Separate from ticket SLAs — saving here never
            changes a ticket due date. Re-dates open queries whose target you change.
          </p>
        </div>
        {canEdit && (
          <Button size="sm" onClick={save} disabled={busy}>
            {busy ? "Saving..." : "Save Targets"}
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {scopes.map((scope) => {
            const key = scope.department ?? "global";
            const isActive = key === active;
            return (
              <Button
                key={key}
                type="button"
                size="sm"
                variant={isActive ? "secondary" : "outline"}
                className="h-7 px-3 text-xs"
                onClick={() => setActive(key)}
              >
                {scope.department === null
                  ? "All departments"
                  : (QUERY_DEPARTMENT_LABELS[scope.department] ?? scope.department)}
              </Button>
            );
          })}
        </div>

        <p className="text-xs text-muted-foreground">
          Editing <span className="font-medium text-foreground">{activeLabel}</span>
          {activeScope?.department == null
            ? " — inherited by every department without its own override."
            : " — overrides the default for queries routed to this department."}
        </p>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {QUERY_PRIORITIES.map((priority) => (
            <div key={priority} className="space-y-1.5">
              <Label>{QUERY_PRIORITY_LABELS[priority]}</Label>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={0.5}
                  step={0.5}
                  value={current[priority] ?? ""}
                  disabled={!canEdit}
                  onChange={(e) =>
                    setHours((prev) => ({
                      ...prev,
                      [active]: { ...(prev[active] ?? {}), [priority]: e.target.value },
                    }))
                  }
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
