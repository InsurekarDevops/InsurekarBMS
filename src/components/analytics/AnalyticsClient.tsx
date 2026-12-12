"use client";

import { useMemo } from "react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fmtPKR } from "@/lib/format";

export interface AnalyticsBarPoint {
  name: string;
  value: number;
}

export interface AnalyticsPiePoint {
  name: string;
  value: number;
  pct: number;
}

interface AnalyticsClientProps {
  totalDeals: number;
  salesByDo: AnalyticsBarPoint[];
  dealsPerStage: AnalyticsPiePoint[];
  revenueByCompany: AnalyticsBarPoint[];
  teamCommission: AnalyticsBarPoint[];
  companyIncomeShare: AnalyticsPiePoint[];
  renewalStatus: AnalyticsPiePoint[];
}

const CHART_COLORS = [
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
  if (val === 0) return "0";
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(0)}K`;
  return String(Math.round(val));
}

function HorizontalBarSection({
  title,
  data,
  emptyText,
}: {
  title: string;
  data: AnalyticsBarPoint[];
  emptyText: string;
}) {
  const chartHeight = Math.max(280, data.length * 36 + 40);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base font-semibold">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <div className="flex h-[240px] items-center justify-center text-sm text-muted-foreground">
            {emptyText}
          </div>
        ) : (
          <div style={{ height: `${chartHeight}px` }} className="w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data}
                layout="vertical"
                margin={{ top: 8, right: 64, left: 16, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis
                  type="number"
                  tickFormatter={fmtCompact}
                  tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  axisLine={{ stroke: "var(--border)" }}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={150}
                  tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  axisLine={{ stroke: "var(--border)" }}
                />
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
                <Bar dataKey="value" fill="#0267d4" radius={[0, 4, 4, 0]}>
                  <LabelList
                    dataKey="value"
                    position="right"
                    formatter={(v: number) => fmtCompact(v)}
                    style={{ fontSize: 11, fill: "var(--foreground)", fontWeight: 600 }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function PieSection({
  title,
  data,
  valueFormatter,
  emptyText,
}: {
  title: string;
  data: AnalyticsPiePoint[];
  valueFormatter: (v: number) => string;
  emptyText: string;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base font-semibold">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <div className="flex h-[260px] items-center justify-center text-sm text-muted-foreground">
            {emptyText}
          </div>
        ) : (
          <div className="grid grid-cols-1 items-center gap-4 md:grid-cols-2">
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={96}
                    paddingAngle={2}
                    label={({ value, pct }) =>
                      pct >= 4 ? `${valueFormatter(value)}` : ""
                    }
                  >
                    {data.map((_, idx) => (
                      <Cell
                        key={idx}
                        fill={CHART_COLORS[idx % CHART_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: number) => valueFormatter(value)}
                    contentStyle={{
                      borderRadius: "8px",
                      border: "1px solid var(--border)",
                      background: "var(--popover)",
                      color: "var(--popover-foreground)",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px", color: "var(--muted-foreground)" }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-2 text-sm">
              {data.map((item, idx) => (
                <div
                  key={item.name}
                  className="flex items-center justify-between gap-2 rounded-md border px-3 py-2"
                >
                  <div className="flex items-center gap-2 truncate">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{
                        backgroundColor:
                          CHART_COLORS[idx % CHART_COLORS.length],
                      }}
                    />
                    <span className="truncate font-medium">{item.name}</span>
                  </div>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {valueFormatter(item.value)} ({item.pct.toFixed(1)}%)
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function AnalyticsClient({
  totalDeals,
  salesByDo,
  dealsPerStage,
  revenueByCompany,
  teamCommission,
  companyIncomeShare,
  renewalStatus,
}: AnalyticsClientProps) {
  const countFmt = useMemo(() => (v: number) => String(v), []);
  const pkrFmt = useMemo(() => (v: number) => fmtPKR(v), []);

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
        <p className="text-sm text-muted-foreground">
          Sales, revenue, team, company and renewal analytics across{" "}
          {totalDeals} authorized deals.
        </p>
      </div>

      <Tabs defaultValue="sales" className="space-y-4">
        <TabsList>
          <TabsTrigger value="sales">Sales</TabsTrigger>
          <TabsTrigger value="revenue">Revenue</TabsTrigger>
          <TabsTrigger value="team">Team Performance</TabsTrigger>
          <TabsTrigger value="company">Company Performance</TabsTrigger>
          <TabsTrigger value="renewals">Renewals</TabsTrigger>
        </TabsList>

        <TabsContent value="sales" className="space-y-4">
          <HorizontalBarSection
            title="Sales by DO (Gross Premium)"
            data={salesByDo}
            emptyText="No DO sales data available."
          />
          <PieSection
            title="Deals per Stage"
            data={dealsPerStage}
            valueFormatter={countFmt}
            emptyText="No stage data available."
          />
        </TabsContent>

        <TabsContent value="revenue">
          <HorizontalBarSection
            title="Revenue by Insurance Company (Gross Premium)"
            data={revenueByCompany}
            emptyText="No insurance company revenue data available."
          />
        </TabsContent>

        <TabsContent value="team">
          <HorizontalBarSection
            title="Team Commission Earned"
            data={teamCommission}
            emptyText="No team commission data available."
          />
        </TabsContent>

        <TabsContent value="company">
          <PieSection
            title="Company Income Share"
            data={companyIncomeShare}
            valueFormatter={pkrFmt}
            emptyText="No company income data available."
          />
        </TabsContent>

        <TabsContent value="renewals">
          <PieSection
            title="Renewal Status"
            data={renewalStatus}
            valueFormatter={countFmt}
            emptyText="No renewal policy data available."
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
