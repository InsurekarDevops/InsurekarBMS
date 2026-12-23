"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fmtPKR } from "@/lib/format";

interface AccountsDashboardChartsProps {
  totalReceivable: number;
  outstandingReceivable: number;
  totalCollections: number;
  totalPayables: number;
  outstandingPayables: number;
  totalTax: number;
  paidInstallments: number;
  pendingInstallments: number;
  totalExpenses: number;
}

function compactPKR(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(0)}k`;
  return String(Math.round(v));
}

export function AccountsDashboardCharts({
  totalReceivable,
  outstandingReceivable,
  totalCollections,
  totalPayables,
  outstandingPayables,
  totalTax,
  paidInstallments,
  pendingInstallments,
  totalExpenses,
}: AccountsDashboardChartsProps) {
  const receivableData = [
    { name: "Collected", value: Math.max(0, totalCollections), color: "#059669" },
    { name: "Outstanding", value: Math.max(0, outstandingReceivable), color: "#e11d48" },
  ];
  const recvTotal = Math.max(0, totalCollections) + Math.max(0, outstandingReceivable);
  const recvCollectedPct = recvTotal > 0 ? (Math.max(0, totalCollections) / recvTotal) * 100 : 0;

  const installmentData = [
    { name: "Collected", value: Math.max(0, paidInstallments), color: "#0284c7" },
    { name: "Pending", value: Math.max(0, pendingInstallments), color: "#f59e0b" },
  ];
  const instTotal = Math.max(0, paidInstallments) + Math.max(0, pendingInstallments);
  const instCollectedPct = instTotal > 0 ? (Math.max(0, paidInstallments) / instTotal) * 100 : 0;

  const overviewData = [
    { label: "Receivable", value: totalReceivable, color: "#0267d4" },
    { label: "Collections", value: totalCollections, color: "#059669" },
    { label: "Payables", value: totalPayables, color: "#7c3aed" },
    { label: "Out. Payables", value: outstandingPayables, color: "#e11d48" },
    { label: "Tax Records", value: totalTax, color: "#0891b2" },
    { label: "Expenses", value: totalExpenses, color: "#f59e0b" },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Receivables Donut */}
      <Card className="lg:col-span-4">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">Receivables Status</CardTitle>
          <p className="text-xs text-muted-foreground tabular-nums">
            {recvCollectedPct.toFixed(1)}% collected of {fmtPKR(recvTotal)}
          </p>
        </CardHeader>
        <CardContent>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={receivableData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={82}
                  paddingAngle={2}
                >
                  {receivableData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value) => fmtPKR(Number(Array.isArray(value) ? value[0] : (value ?? 0)))}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex items-center justify-center gap-4 text-xs tabular-nums">
            {receivableData.map((item) => (
              <div key={item.name} className="flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                <span className="text-muted-foreground">{item.name}:</span>
                <span className="font-medium text-foreground">{fmtPKR(item.value)}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Installments Donut */}
      <Card className="lg:col-span-4">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">Installments Progress</CardTitle>
          <p className="text-xs text-muted-foreground tabular-nums">
            {instCollectedPct.toFixed(1)}% collected of {fmtPKR(instTotal)}
          </p>
        </CardHeader>
        <CardContent>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={installmentData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={82}
                  paddingAngle={2}
                >
                  {installmentData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value) => fmtPKR(Number(Array.isArray(value) ? value[0] : (value ?? 0)))}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex items-center justify-center gap-4 text-xs tabular-nums">
            {installmentData.map((item) => (
              <div key={item.name} className="flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                <span className="text-muted-foreground">{item.name}:</span>
                <span className="font-medium text-foreground">{fmtPKR(item.value)}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Obligations & Cash Comparison Bar Chart */}
      <Card className="lg:col-span-4">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">Accounts Summary Comparison</CardTitle>
          <p className="text-xs text-muted-foreground">
            Receivables, collections, payables, tax &amp; expenses
          </p>
        </CardHeader>
        <CardContent>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={overviewData}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} opacity={0.3} />
                <XAxis
                  type="number"
                  tickFormatter={compactPKR}
                  tick={{ fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={84}
                  tick={{ fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value) => fmtPKR(Number(Array.isArray(value) ? value[0] : (value ?? 0)))}
                />
                <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                  {overviewData.map((entry) => (
                    <Cell key={entry.label} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
