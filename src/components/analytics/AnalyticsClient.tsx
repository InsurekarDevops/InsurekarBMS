"use client";

import { useMemo } from "react";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fmtPKR, formatCompactAmount } from "@/lib/format";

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

const BAR_PRIMARY_COLOR = "#0267d4";

function fmtCompact(val: number): string {
  return formatCompactAmount(val);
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
                <CartesianGrid
                  horizontal={false}
                  strokeDasharray="3 3"
                  stroke="var(--border)"
                  strokeOpacity={0.55}
                />
                <XAxis
                  type="number"
                  tickFormatter={(v: number) => formatCompactAmount(v)}
                  tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={150}
                  tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  axisLine={false}
                  tickLine={false}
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
                  cursor={{ fill: "var(--muted)", opacity: 0.35 }}
                />
                <Bar dataKey="value" fill={BAR_PRIMARY_COLOR} radius={[0, 4, 4, 0]}>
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
  const sorted = [...data].sort((a, b) => b.value - a.value);
  const maxVal = sorted[0]?.value || 1;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base font-semibold">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {sorted.length === 0 ? (
          <div className="flex h-[220px] items-center justify-center text-sm text-muted-foreground">
            {emptyText}
          </div>
        ) : (
          <div className="space-y-3">
            {sorted.map((item) => {
              const widthPct = maxVal > 0 ? Math.max(1.5, (item.value / maxVal) * 100) : 0;
              return (
                <div key={item.name} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate font-medium text-foreground" title={item.name}>
                      {item.name}
                    </span>
                    <span className="shrink-0 whitespace-nowrap tabular-nums text-muted-foreground">
                      <span className="font-semibold text-foreground">
                        {valueFormatter(item.value)}
                      </span>{" "}
                      <span>({item.pct.toFixed(1)}%)</span>
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted/60">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${widthPct}%`,
                        backgroundColor: BAR_PRIMARY_COLOR,
                      }}
                    />
                  </div>
                </div>
              );
            })}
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
    <div className="w-full min-w-0 space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
        <p className="text-sm text-muted-foreground">
          Sales, revenue, team, company and renewal analytics across {totalDeals} authorized deals.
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
