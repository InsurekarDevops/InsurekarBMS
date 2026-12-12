"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import { fmtPKR } from "@/lib/format";

export interface ReviewDealRow {
  id: string;
  grossPremium: string;
  stageId: string | null;
  insuranceTypeId: string | null;
  createdAt: Date | string;
}

export interface ReviewStage {
  id: string;
  name: string;
  isWon: boolean;
  isLost: boolean;
}

export interface ReviewType {
  id: string;
  name: string;
}

const CHART_COLORS = {
  total: "#0267d4",
  won: "#059669",
  lost: "#e11d48",
};

function fmtAxis(value: number): string {
  if (value === 0) return "0";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(0)}K`;
  return String(value);
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function KPI({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-[11px] uppercase text-muted-foreground tracking-wide">{label}</div>
        <div className="text-lg font-semibold mt-1 tabular-nums">{value}</div>
        <div className="text-[11px] text-muted-foreground mt-0.5">{sub}</div>
      </CardContent>
    </Card>
  );
}

function sumGross(rows: ReviewDealRow[]): Decimal {
  return rows.reduce((acc, d) => acc.plus(new Decimal(d.grossPremium || 0)), new Decimal(0));
}

export function ReviewClient({
  users,
  selectedUserId,
  deals,
  stages,
  types,
  monthOptions,
  scopeKind,
}: {
  users: SearchableOption[];
  selectedUserId: string;
  deals: ReviewDealRow[];
  stages: ReviewStage[];
  types: ReviewType[];
  monthOptions: SearchableOption[];
  scopeKind: "all" | "team";
}) {
  const router = useRouter();
  const [monthFilter, setMonthFilter] = useState("all");
  const [stageFilter, setStageFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");

  const { wonStageIds, lostStageIds } = useMemo(() => {
    return {
      wonStageIds: new Set(stages.filter((s) => s.isWon).map((s) => s.id)),
      lostStageIds: new Set(stages.filter((s) => s.isLost).map((s) => s.id)),
    };
  }, [stages]);

  const filteredDeals = useMemo(() => {
    return deals.filter((d) => {
      if (stageFilter !== "all" && d.stageId !== stageFilter) return false;
      if (categoryFilter !== "all" && d.insuranceTypeId !== categoryFilter) return false;
      if (monthFilter !== "all" && monthKey(new Date(d.createdAt)) !== monthFilter) return false;
      return true;
    });
  }, [deals, stageFilter, categoryFilter, monthFilter]);

  const { pipeline, won, lost, nonLost } = useMemo(() => {
    const pipelineRows: ReviewDealRow[] = [];
    const wonRows: ReviewDealRow[] = [];
    const lostRows: ReviewDealRow[] = [];
    const nonLostRows: ReviewDealRow[] = [];

    for (const d of filteredDeals) {
      const isLost = d.stageId ? lostStageIds.has(d.stageId) : false;
      if (isLost) {
        lostRows.push(d);
        continue;
      }
      nonLostRows.push(d);
      if (d.stageId && wonStageIds.has(d.stageId)) wonRows.push(d);
      else pipelineRows.push(d);
    }
    return {
      pipeline: pipelineRows,
      won: wonRows,
      lost: lostRows,
      nonLost: nonLostRows,
    };
  }, [filteredDeals, wonStageIds, lostStageIds]);

  const productChart = useMemo(() => {
    const typeNameById = new Map(types.map((t) => [t.id, t.name]));
    const totals = new Map<string, Decimal>();
    for (const d of nonLost) {
      const name = d.insuranceTypeId ? (typeNameById.get(d.insuranceTypeId) ?? "—") : "—";
      totals.set(name, (totals.get(name) ?? new Decimal(0)).plus(d.grossPremium || 0));
    }
    return Array.from(totals.entries())
      .map(([name, value]) => ({ name, value: value.toDecimalPlaces(2).toNumber() }))
      .filter((p) => p.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [nonLost, types]);

  const monthlyChart = useMemo(() => {
    const now = new Date();
    const buckets: {
      key: string;
      label: string;
      total: Decimal;
      won: Decimal;
      lost: Decimal;
    }[] = [];

    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      buckets.push({
        key: monthKey(d),
        label: d.toLocaleString("en-US", { month: "short" }),
        total: new Decimal(0),
        won: new Decimal(0),
        lost: new Decimal(0),
      });
    }

    const byKey = new Map(buckets.map((b) => [b.key, b]));
    for (const d of filteredDeals) {
      const bucket = byKey.get(monthKey(new Date(d.createdAt)));
      if (!bucket) continue;
      const gross = new Decimal(d.grossPremium || 0);
      const isLost = d.stageId ? lostStageIds.has(d.stageId) : false;
      if (isLost) {
        bucket.lost = bucket.lost.plus(gross);
      } else {
        bucket.total = bucket.total.plus(gross);
        if (d.stageId && wonStageIds.has(d.stageId)) {
          bucket.won = bucket.won.plus(gross);
        }
      }
    }

    return buckets.map((b) => ({
      label: b.label,
      total: b.total.toDecimalPlaces(2).toNumber(),
      won: b.won.toDecimalPlaces(2).toNumber(),
      lost: b.lost.toDecimalPlaces(2).toNumber(),
    }));
  }, [filteredDeals, wonStageIds, lostStageIds]);

  const rangeLabel =
    scopeKind === "all"
      ? "Direct DO production plus the Team Lead's full branch, per attribution rules."
      : "Your own and your team members' pipeline, business, product mix and month-wise trend.";

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="p-4 flex flex-wrap items-center gap-3">
          <span className="text-sm text-muted-foreground">User:</span>
          <div className="w-[260px]">
            <SearchableSelect
              options={users}
              value={selectedUserId}
              onValueChange={(value) =>
                router.push(value ? `/review?userId=${encodeURIComponent(value)}` : "/review")
              }
              placeholder="Select user"
              searchPlaceholder="Search staff..."
            />
          </div>
          <div className="w-[190px]">
            <SearchableSelect
              options={[{ value: "all", label: "All Months" }, ...monthOptions]}
              value={monthFilter}
              onValueChange={setMonthFilter}
              placeholder="Month"
              searchPlaceholder="Search month..."
            />
          </div>
          <div className="w-[190px]">
            <SearchableSelect
              options={[
                { value: "all", label: "All Stages" },
                ...stages.map((s) => ({ value: s.id, label: s.name })),
              ]}
              value={stageFilter}
              onValueChange={setStageFilter}
              placeholder="Stage"
              searchPlaceholder="Search stage..."
            />
          </div>
          <div className="w-[190px]">
            <SearchableSelect
              options={[
                { value: "all", label: "All Categories" },
                ...types.map((t) => ({ value: t.id, label: t.name })),
              ]}
              value={categoryFilter}
              onValueChange={setCategoryFilter}
              placeholder="Category"
              searchPlaceholder="Search category..."
            />
          </div>
        </CardContent>
      </Card>

      {!selectedUserId ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Pick a user to see their metrics.
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <KPI
              label="Pipeline"
              value={fmtPKR(sumGross(pipeline).toNumber())}
              sub={`${pipeline.length} deals`}
            />
            <KPI
              label="Total Business"
              value={fmtPKR(sumGross(nonLost).toNumber())}
              sub={`${nonLost.length} deals (excl. Lost)`}
            />
            <KPI label="Won" value={fmtPKR(sumGross(won).toNumber())} sub={`${won.length} deals`} />
            <KPI
              label="Lost"
              value={fmtPKR(sumGross(lost).toNumber())}
              sub={`${lost.length} deals`}
            />
          </div>

          <div className="grid lg:grid-cols-2 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Business — Product wise (excl. Lost)</CardTitle>
              </CardHeader>
              <CardContent>
                {productChart.length === 0 ? (
                  <div className="flex h-[288px] items-center justify-center text-sm text-muted-foreground">
                    No product business for the selected filters.
                  </div>
                ) : (
                  <div className="h-[288px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={productChart}
                        layout="vertical"
                        margin={{ top: 8, right: 16, left: 8, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis
                          type="number"
                          tickFormatter={fmtAxis}
                          tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                          axisLine={{ stroke: "var(--border)" }}
                        />
                        <YAxis
                          dataKey="name"
                          type="category"
                          width={130}
                          tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                          axisLine={{ stroke: "var(--border)" }}
                        />
                        <Tooltip
                          formatter={(value: number) => [fmtPKR(value), "Gross Premium"]}
                          contentStyle={{
                            borderRadius: "8px",
                            border: "1px solid var(--border)",
                      background: "var(--popover)",
                      color: "var(--popover-foreground)",
                            fontSize: "12px",
                          }}
                        />
                        <Bar dataKey="value" fill={CHART_COLORS.total} radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Month-wise Business</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-[288px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={monthlyChart}
                      margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                        axisLine={{ stroke: "var(--border)" }}
                      />
                      <YAxis
                        tickFormatter={fmtAxis}
                        tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                        axisLine={{ stroke: "var(--border)" }}
                        width={52}
                      />
                      <Tooltip
                        formatter={(value: number, name: string) => [fmtPKR(value), name]}
                        contentStyle={{
                          borderRadius: "8px",
                          border: "1px solid var(--border)",
                      background: "var(--popover)",
                      color: "var(--popover-foreground)",
                          fontSize: "12px",
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: "12px", color: "var(--muted-foreground)" }} />
                      <Bar
                        dataKey="total"
                        name="Non-Lost Business"
                        fill={CHART_COLORS.total}
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar dataKey="won" name="Won" fill={CHART_COLORS.won} radius={[4, 4, 0, 0]} />
                      <Bar
                        dataKey="lost"
                        name="Lost"
                        fill={CHART_COLORS.lost}
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>{rangeLabel}</span>
            <Link href="/deals" className="text-primary hover:underline">
              → Open Deals list to filter this user&apos;s deals
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
