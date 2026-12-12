"use client";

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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fmtPKR } from "@/lib/format";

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

function fmtCompact(val: number): string {
  if (val === 0) return "";
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(0)}K`;
  return String(Math.round(val));
}

function fmtAxis(val: number): string {
  if (val === 0) return "0";
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(0)}K`;
  return String(val);
}

export function DashboardCharts({
  monthlyData,
  insurerData,
}: {
  monthlyData: MonthlyChartPoint[];
  insurerData: InsurerChartPoint[];
}) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Monthly Premium & Income */}
      <Card className="lg:col-span-7">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base font-semibold">
              Monthly Premium &amp; Income
            </CardTitle>
            <span className="text-xs text-muted-foreground">
              Excludes lost deals
            </span>
          </div>
        </CardHeader>
        <CardContent>
          {monthlyData.length === 0 ? (
            <div className="flex h-[280px] items-center justify-center text-sm text-muted-foreground">
              No monthly data for the selected filters.
            </div>
          ) : (
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={monthlyData}
                  margin={{ top: 22, right: 12, left: 4, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                    axisLine={{ stroke: "var(--border)" }}
                  />
                  <YAxis
                    tickFormatter={fmtAxis}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    axisLine={{ stroke: "var(--border)" }}
                    width={52}
                  />
                  <Tooltip
                    formatter={(value: number, name: string) => [
                      fmtPKR(value),
                      name,
                    ]}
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
                    dataKey="premium"
                    name="Gross Premium"
                    fill="#0267d4"
                    radius={[4, 4, 0, 0]}
                  >
                    <LabelList
                      dataKey="premium"
                      position="top"
                      formatter={fmtCompact}
                      style={{ fontSize: 10, fill: "var(--foreground)", fontWeight: 600 }}
                    />
                  </Bar>
                  <Bar
                    dataKey="income"
                    name="Total Income"
                    fill="#059669"
                    radius={[4, 4, 0, 0]}
                  >
                    <LabelList
                      dataKey="income"
                      position="top"
                      formatter={fmtCompact}
                      style={{ fontSize: 10, fill: "var(--foreground)", fontWeight: 600 }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Premium by Insurance Company */}
      <Card className="lg:col-span-5">
        <CardHeader className="pb-2">
          <CardTitle className="text-base font-semibold">
            Premium by Insurance Company
          </CardTitle>
        </CardHeader>
        <CardContent>
          {insurerData.length === 0 ? (
            <div className="flex h-[280px] items-center justify-center text-sm text-muted-foreground">
              No insurer data for the selected filters.
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="h-[190px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={insurerData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={78}
                      paddingAngle={2}
                      label={({ pct }) =>
                        pct >= 5 ? `${pct.toFixed(1)}%` : ""
                      }
                      labelLine={false}
                    >
                      {insurerData.map((_, idx) => (
                        <Cell
                          key={idx}
                          fill={INSURER_COLORS[idx % INSURER_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: number) => fmtPKR(value)}
                      contentStyle={{
                        borderRadius: "8px",
                        border: "1px solid var(--border)",
                      background: "var(--popover)",
                      color: "var(--popover-foreground)",
                        fontSize: "12px",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="max-h-[90px] space-y-1 overflow-y-auto pr-1 text-xs">
                {insurerData.map((item, idx) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{
                          backgroundColor:
                            INSURER_COLORS[idx % INSURER_COLORS.length],
                        }}
                      />
                      <span className="truncate font-medium text-foreground">
                        {item.name}
                      </span>
                    </div>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {fmtPKR(item.value)} ({item.pct.toFixed(1)}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
