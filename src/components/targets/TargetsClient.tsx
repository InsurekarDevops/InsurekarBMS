"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { MoneyInput } from "@/components/shared/MoneyInput";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import { fmtPKR, achievementPercent } from "@/lib/format";
import { deleteTargetAction, upsertTargetAction } from "@/actions/targets.actions";

export interface TargetRowData {
  userId: string;
  fullName: string;
  roleLabel: "Team Lead" | "DO";
  targetId: string | null;
  targetAmount: string;
  achieved: string;
  yearlyTarget: string | null;
  yearlyTargetYear: number | null;
}

function pctClass(pct: number): string {
  if (pct >= 100) return "text-emerald-600 dark:text-emerald-400";
  if (pct >= 50) return "text-foreground";
  return "text-destructive";
}

function TargetRow({ row, periodMonth }: { row: TargetRowData; periodMonth: string }) {
  const router = useRouter();
  const [amount, setAmount] = useState(row.targetAmount);
  const [saving, setSaving] = useState(false);

  const numericAmount = Number(amount);
  const pct = achievementPercent(row.achieved, numericAmount);

  const save = async () => {
    if (!Number.isFinite(numericAmount) || numericAmount < 0) {
      toast.error("Enter a valid target amount.");
      return;
    }
    setSaving(true);
    const res = await upsertTargetAction({
      userId: row.userId,
      periodMonth,
      targetAmount: numericAmount,
    });
    setSaving(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Target saved.");
    router.refresh();
  };

  const remove = async () => {
    if (!row.targetId) return;
    const res = await deleteTargetAction(row.targetId);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Target removed.");
    router.refresh();
  };

  return (
    <tr className="border-t hover:bg-muted/30">
      <td className="px-4 py-2.5 font-medium">
        <div>{row.fullName}</div>
        {row.yearlyTarget && Number(row.yearlyTarget) > 0 && (
          <div className="text-xs font-normal text-muted-foreground">
            Yearly target{row.yearlyTargetYear ? ` (${row.yearlyTargetYear})` : ""}:{" "}
            {fmtPKR(Number(row.yearlyTarget))}
          </div>
        )}
      </td>
      <td className="px-4 py-2.5 text-muted-foreground">{row.roleLabel}</td>
      <td className="px-4 py-2.5 text-right">
        <div className="w-40 ml-auto">
          <MoneyInput
            value={amount}
            showInWords={false}
            onChange={(e) => setAmount(e.target.value)}
            aria-label={`Target for ${row.fullName}`}
          />
        </div>
      </td>
      <td className="px-4 py-2.5 text-right tabular-nums">{fmtPKR(Number(row.achieved))}</td>
      <td
        className={`px-4 py-2.5 text-right tabular-nums ${pctClass(pct)}`}
        title={Number(amount) > 0 ? `${pct}% of target` : "No target set"}
      >
        {Number(amount) > 0 ? `${pct}%` : "—"}
      </td>
      <td className="px-4 py-2.5">
        <div className="flex items-center gap-1">
          <Button size="sm" disabled={saving} onClick={save}>
            Save
          </Button>
          {row.targetId && (
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-rose-600"
              aria-label={`Remove target for ${row.fullName}`}
              onClick={remove}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </td>
    </tr>
  );
}

const SHORT_MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export function TargetsClient({
  rows,
  months,
  selectedMonth,
  yearTargets = [],
}: {
  rows: TargetRowData[];
  months: SearchableOption[];
  selectedMonth: string;
  yearTargets?: Array<{ userId: string; periodMonth: string; targetAmount: string }>;
}) {
  const router = useRouter();
  const [selectedUserId, setSelectedUserId] = useState<string>("all");

  const userOptions: SearchableOption[] = [
    { value: "all", label: "All users" },
    ...rows.map((r) => ({
      value: r.userId,
      label: `${r.fullName} (${r.roleLabel})`,
    })),
  ];

  const visibleRows =
    selectedUserId === "all"
      ? rows
      : rows.filter((r) => r.userId === selectedUserId);

  const filteredTotalTarget = visibleRows.reduce((s, r) => s + (Number(r.targetAmount) || 0), 0);
  const filteredTotalAchieved = visibleRows.reduce((s, r) => s + (Number(r.achieved) || 0), 0);
  const filteredPct =
    filteredTotalTarget > 0 ? (filteredTotalAchieved / filteredTotalTarget) * 100 : 0;
  const filteredDeficit = Math.max(0, filteredTotalTarget - filteredTotalAchieved);

  const currentYear = selectedMonth.slice(0, 4) || "2026";
  const currentMonthPart = selectedMonth.slice(5, 7) || "01";
  const yearOptions: SearchableOption[] = ["2025", "2026", "2027", "2028"].map((y) => ({
    value: y,
    label: y,
  }));

  // Compute 12-month target breakdown for the filtered user(s) in currentYear.
  // Uses explicit monthly rows from user_targets, falling back to yearlyTarget / 12
  // when a user has a yearly target for this year without a monthly row.
  const yearTargetByUserMonth = new Map<string, number>();
  for (const t of yearTargets) {
    yearTargetByUserMonth.set(`${t.userId}:${t.periodMonth.slice(0, 7)}`, Number(t.targetAmount) || 0);
  }
  const monthlyBreakdown = SHORT_MONTHS.map((label, idx) => {
    const mm = String(idx + 1).padStart(2, "0");
    const periodKey = `${currentYear}-${mm}`;
    const periodMonth = `${periodKey}-01`;
    let total = 0;
    for (const r of visibleRows) {
      const explicit = yearTargetByUserMonth.get(`${r.userId}:${periodKey}`);
      if (explicit !== undefined) {
        total += explicit;
      } else if (
        r.yearlyTarget &&
        Number(r.yearlyTarget) > 0 &&
        (!r.yearlyTargetYear || String(r.yearlyTargetYear) === currentYear)
      ) {
        total += Number(r.yearlyTarget) / 12;
      }
    }
    return {
      label,
      periodMonth,
      total,
      isCurrent: periodMonth === selectedMonth,
    };
  });
  const annualFilteredTotal = monthlyBreakdown.reduce((s, m) => s + m.total, 0);
  const monthlyAvgSplit = annualFilteredTotal / 12;

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4 flex flex-wrap items-center gap-3">
          <span className="text-sm text-muted-foreground">Target Year:</span>
          <div className="w-[120px]">
            <SearchableSelect
              options={yearOptions}
              value={currentYear}
              onValueChange={(yr) =>
                router.push(`/targets?month=${encodeURIComponent(`${yr}-${currentMonthPart}-01`)}`)
              }
              placeholder="Year"
            />
          </div>
          <span className="text-sm text-muted-foreground ml-1">Month:</span>
          <div className="w-[220px]">
            <SearchableSelect
              options={months}
              value={selectedMonth}
              onValueChange={(value) => router.push(`/targets?month=${encodeURIComponent(value)}`)}
              placeholder="Select month"
              searchPlaceholder="Search month..."
            />
          </div>
          <span className="text-sm text-muted-foreground ml-2">User:</span>
          <div className="w-[260px]">
            <SearchableSelect
              options={userOptions}
              value={selectedUserId}
              onValueChange={setSelectedUserId}
              placeholder="All users"
              searchPlaceholder="Search user..."
            />
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-3.5">
            <p className="text-xs uppercase text-muted-foreground">Filtered Target</p>
            <p className="text-lg font-semibold tabular-nums mt-0.5">
              {fmtPKR(filteredTotalTarget)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <p className="text-xs uppercase text-muted-foreground">Filtered Achieved</p>
            <p className="text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
              {fmtPKR(filteredTotalAchieved)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <p className="text-xs uppercase text-muted-foreground">Achievement %</p>
            <p className="text-lg font-semibold tabular-nums mt-0.5">
              {filteredPct.toFixed(1)}%
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <p className="text-xs uppercase text-rose-600 dark:text-rose-400">Deficit</p>
            <p className="text-lg font-semibold tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">
              {fmtPKR(filteredDeficit)}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold">
                {currentYear} Month-Wise Target Breakdown
              </p>
              <p className="text-xs text-muted-foreground">
                Filtered total divided across all 12 months (click any month to view/edit).
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <div>
                <span className="text-muted-foreground">Annual Total: </span>
                <span className="font-semibold tabular-nums">{fmtPKR(annualFilteredTotal)}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Monthly Avg (÷12): </span>
                <span className="font-semibold tabular-nums">{fmtPKR(monthlyAvgSplit)}</span>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-12 gap-2">
            {monthlyBreakdown.map((m) => (
              <button
                key={m.periodMonth}
                type="button"
                onClick={() => router.push(`/targets?month=${encodeURIComponent(m.periodMonth)}`)}
                className={`rounded-md border px-2 py-2 text-left transition-colors ${
                  m.isCurrent
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-muted/20 hover:bg-muted/50 text-foreground"
                }`}
              >
                <div className="text-[11px] font-medium text-muted-foreground">{m.label}</div>
                <div className="text-xs font-semibold tabular-nums mt-0.5 truncate" title={fmtPKR(m.total)}>
                  {m.total > 0 ? fmtPKR(m.total) : "—"}
                </div>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="text-left px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">User</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Role</th>
                <th className="text-right px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Target (PKR)</th>
                <th className="text-right px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Achieved this month</th>
                <th className="text-right px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Achievement %</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Save</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => (
                <TargetRow
                  key={`${selectedMonth}-${row.userId}`}
                  row={row}
                  periodMonth={selectedMonth}
                />
              ))}
              {visibleRows.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center py-12 text-muted-foreground">
                    No Team Leads or DOs found.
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
