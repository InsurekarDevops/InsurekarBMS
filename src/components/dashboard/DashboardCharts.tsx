"use client";

import { useState } from "react";
import { Maximize2 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fmtPKR, formatCompactAmount, formatCompactAxis } from "@/lib/format";

export interface MonthlyChartPoint {
  month: string;
  premium: number;
  income: number;
}

export interface InsurerChartPoint {
  name: string;
  value: number;
  pct: number;
}

const INSURER_COLORS = [
  "#0267d4",
  "#059669",
  "#d97706",
  "#7c3aed",
  "#e11d48",
  "#0891b2",
  "#ea580c",
  "#4f46e5",
  "#16a34a",
  "#db2777",
];

const fmtCompact = (val: number) => formatCompactAmount(val, true);

const fmtAxis = (val: number) => formatCompactAxis(val);

const TOOLTIP_STYLE = {
  borderRadius: "8px",
  border: "1px solid var(--border)",
  background: "var(--popover)",
  color: "var(--popover-foreground)",
  fontSize: "12px",
} as const;

/**
 * Shared bar chart body. The inner canvas keeps a minimum width per month so
 * value labels never collide or clip; on narrow cards it scrolls horizontally
 * instead of hiding the numbers. Fullscreen gets more room per month.
 */
function MonthlyChart({
  data,
  showIncome,
  fullscreen = false,
}: {
  data: MonthlyChartPoint[];
  showIncome: boolean;
  fullscreen?: boolean;
}) {
  const minWidth = Math.max(fullscreen ? 520 : 320, data.length * (fullscreen ? 112 : 104));

  return (
    <div className="overflow-x-auto">
      <div
        className={fullscreen ? "h-[58vh] min-h-[320px]" : "h-[280px]"}
        style={{ minWidth: `${minWidth}px` }}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 26, right: 24, left: 4, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis
              dataKey="month"
              interval={0}
              tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
              axisLine={{ stroke: "var(--border)" }}
            />
            <YAxis
              tickFormatter={fmtAxis}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              axisLine={{ stroke: "var(--border)" }}
              width={56}
            />
            <Tooltip
              formatter={(value: number, name: string) => [fmtPKR(value), name]}
              contentStyle={TOOLTIP_STYLE}
            />
            <Legend wrapperStyle={{ fontSize: "12px", color: "var(--muted-foreground)" }} />
            <Bar dataKey="premium" name="Gross Premium" fill="#0267d4" radius={[4, 4, 0, 0]}>
              <LabelList
                dataKey="premium"
                position="top"
                formatter={fmtCompact}
                style={{
                  fontSize: fullscreen ? 12 : 10,
                  fill: "var(--foreground)",
                  fontWeight: 600,
                }}
              />
            </Bar>
            {showIncome && (
              <Bar dataKey="income" name="Total Income" fill="#059669" radius={[4, 4, 0, 0]}>
                <LabelList
                  dataKey="income"
                  position="top"
                  formatter={fmtCompact}
                  style={{
                    fontSize: fullscreen ? 12 : 10,
                    fill: "var(--foreground)",
                    fontWeight: 600,
                  }}
                />
              </Bar>
            )}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/**
 * Shared pie + legend body. Percentages live in the complete legend rather
 * than outside the pie, where small slices clipped or overlapped on narrow
 * cards. The legend is never height-capped, so every company value is visible.
 */
function InsurerChart({
  data,
  fullscreen = false,
}: {
  data: InsurerChartPoint[];
  fullscreen?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className={fullscreen ? "h-[55vh] min-h-[320px] w-full" : "h-[210px] w-full"}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius="52%"
              outerRadius="84%"
              paddingAngle={2}
            >
              {data.map((_, idx) => (
                <Cell key={idx} fill={INSURER_COLORS[idx % INSURER_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value: number) => fmtPKR(value)}
              contentStyle={TOOLTIP_STYLE}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div
        className={
          fullscreen
            ? "grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2"
            : "space-y-1.5 text-xs"
        }
      >
        {data.map((item, idx) => (
          <div key={item.name} className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2">
              <span
                className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
                style={{
                  backgroundColor: INSURER_COLORS[idx % INSURER_COLORS.length],
                }}
              />
              <span className="break-words font-medium text-foreground">{item.name}</span>
            </div>
            <span className="shrink-0 whitespace-nowrap tabular-nums text-muted-foreground">
              {fmtPKR(item.value)} ({item.pct.toFixed(1)}%)
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardCharts({
  monthlyData,
  insurerData,
  showIncome = true,
}: {
  monthlyData: MonthlyChartPoint[];
  insurerData: InsurerChartPoint[];
  showIncome?: boolean;
}) {
  const [expandedChart, setExpandedChart] = useState<"monthly" | "insurer" | null>(null);

  return (
    <>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Monthly Premium & Income */}
        <Card className="lg:col-span-7">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base font-semibold">Monthly Premium &amp; Income</CardTitle>
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Excludes lost deals</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground hover:text-foreground"
                  onClick={() => setExpandedChart("monthly")}
                  aria-label="Enlarge Monthly Premium and Income chart"
                  title="Enlarge chart"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {monthlyData.length === 0 ? (
              <div className="flex h-[280px] items-center justify-center text-sm text-muted-foreground">
                No monthly data for the selected filters.
              </div>
            ) : (
              <MonthlyChart data={monthlyData} showIncome={showIncome} />
            )}
          </CardContent>
        </Card>

        {/* Premium by Insurance Company */}
        <Card className="lg:col-span-5">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base font-semibold">Premium by Insurance Company</CardTitle>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
                onClick={() => setExpandedChart("insurer")}
                aria-label="Enlarge Premium by Insurance Company chart"
                title="Enlarge chart"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {insurerData.length === 0 ? (
              <div className="flex h-[280px] items-center justify-center text-sm text-muted-foreground">
                No insurer data for the selected filters.
              </div>
            ) : (
              <InsurerChart data={insurerData} />
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={expandedChart !== null} onOpenChange={(open) => !open && setExpandedChart(null)}>
        <DialogContent className="max-h-[92vh] w-[95vw] max-w-[1600px] overflow-y-auto p-5 sm:max-w-[1600px] sm:p-6">
          <DialogHeader className="pr-8 text-left">
            <DialogTitle className="text-base font-semibold sm:text-lg">
              {expandedChart === "insurer"
                ? "Premium by Insurance Company"
                : "Monthly Premium & Income"}
            </DialogTitle>
            {expandedChart === "monthly" ? (
              <p className="text-xs text-muted-foreground">Excludes lost deals</p>
            ) : null}
          </DialogHeader>
          {expandedChart === "monthly" && monthlyData.length > 0 ? (
            <MonthlyChart data={monthlyData} showIncome={showIncome} fullscreen />
          ) : null}
          {expandedChart === "insurer" && insurerData.length > 0 ? (
            <InsurerChart data={insurerData} fullscreen />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
