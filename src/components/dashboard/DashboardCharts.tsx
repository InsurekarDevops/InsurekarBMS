"use client";

import { useState } from "react";
import { Maximize2 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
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

const BAR_PREMIUM_COLOR = "#0267d4";
const BAR_INCOME_COLOR = "#059669";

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
            <CartesianGrid
              vertical={false}
              strokeDasharray="3 3"
              stroke="var(--border)"
              strokeOpacity={0.55}
            />
            <XAxis
              dataKey="month"
              interval={0}
              tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tickFormatter={fmtAxis}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              axisLine={false}
              tickLine={false}
              width={52}
            />
            <Tooltip
              formatter={(value: number, name: string) => [fmtPKR(value), name]}
              contentStyle={TOOLTIP_STYLE}
              cursor={{ fill: "var(--muted)", opacity: 0.35 }}
            />
            <Bar
              dataKey="premium"
              name="Gross Premium"
              fill={BAR_PREMIUM_COLOR}
              radius={[4, 4, 0, 0]}
            >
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
              <Bar
                dataKey="income"
                name="Total Income"
                fill={BAR_INCOME_COLOR}
                radius={[4, 4, 0, 0]}
              >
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
 * Sorted horizontal bar breakdown for Premium by Insurance Company.
 * Replaces a multi-slice donut + separate color legend with direct inline
 * length comparison and exact PKR + share labels (higher data-ink ratio).
 */
function InsurerChart({
  data,
  fullscreen = false,
}: {
  data: InsurerChartPoint[];
  fullscreen?: boolean;
}) {
  const sorted = [...data].sort((a, b) => b.value - a.value);
  const maxVal = sorted[0]?.value || 1;

  return (
    <div className={fullscreen ? "space-y-3.5" : "space-y-2.5"}>
      {sorted.map((item) => {
        const widthPct = maxVal > 0 ? Math.max(1.5, (item.value / maxVal) * 100) : 0;
        return (
          <div key={item.name} className="space-y-1">
            <div className="flex items-baseline justify-between gap-3">
              <span
                className={
                  fullscreen
                    ? "truncate text-sm font-medium text-foreground"
                    : "truncate text-xs font-medium text-foreground"
                }
                title={item.name}
              >
                {item.name}
              </span>
              <span
                className={
                  fullscreen
                    ? "shrink-0 whitespace-nowrap text-sm tabular-nums text-muted-foreground"
                    : "shrink-0 whitespace-nowrap text-xs tabular-nums text-muted-foreground"
                }
              >
                <span className="font-semibold text-foreground">{fmtPKR(item.value)}</span>{" "}
                <span>({item.pct.toFixed(1)}%)</span>
              </span>
            </div>
            <div
              className={
                fullscreen
                  ? "h-2.5 w-full overflow-hidden rounded-full bg-muted/60"
                  : "h-2 w-full overflow-hidden rounded-full bg-muted/60"
              }
            >
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${widthPct}%`,
                  backgroundColor: BAR_PREMIUM_COLOR,
                }}
              />
            </div>
          </div>
        );
      })}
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <CardTitle className="text-base font-semibold">Monthly Premium &amp; Income</CardTitle>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 rounded-sm"
                      style={{ backgroundColor: BAR_PREMIUM_COLOR }}
                    />
                    Gross Premium
                  </span>
                  {showIncome && (
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 rounded-sm"
                        style={{ backgroundColor: BAR_INCOME_COLOR }}
                      />
                      Total Income
                    </span>
                  )}
                </div>
              </div>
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
