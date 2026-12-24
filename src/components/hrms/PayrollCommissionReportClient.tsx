"use client";

import { useMemo, useState } from "react";
import Decimal from "decimal.js";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import { TableExportButton } from "@/components/shared/TableExportButton";
import { fmtPKR } from "@/lib/format";

export interface PayrollCommissionDeal {
  assignedDoId: string | null;
  doName: string;
  productName: string;
  taggedAmount: number;
  commissionAmount: number;
  year: number;
  month: number; // 1..12
}

export interface PayrollSummaryRow {
  profileId: string;
  employeeName: string;
  year: number;
  month: number;
  netSalary: number;
}

export interface KpiSummaryRow {
  profileId: string;
  score: number | null;
  okrProgress?: number | null;
  okrCount?: number;
}

interface Props {
  defaultYear: number;
  defaultMonth: number;
  employees: SearchableOption[];
  deals: PayrollCommissionDeal[];
  payrolls: PayrollSummaryRow[];
  kpis: KpiSummaryRow[];
}

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export function PayrollCommissionReportClient({
  defaultYear,
  defaultMonth,
  employees,
  deals,
  payrolls,
  kpis,
}: Props) {
  const [period, setPeriod] = useState<"monthly" | "quarterly" | "half_yearly" | "yearly">("yearly");
  const [year, setYear] = useState(String(defaultYear));
  const [month, setMonth] = useState(String(defaultMonth));
  const [quarter, setQuarter] = useState(String(Math.ceil(defaultMonth / 3)));
  const [half, setHalf] = useState(defaultMonth <= 6 ? "1" : "2");
  const [employeeId, setEmployeeId] = useState("all");
  const [activeTab, setActiveTab] = useState<"product" | "monthly" | "unified">("product");

  const yearNum = Number(year);

  const matchesPeriod = (y: number, m: number) => {
    if (y !== yearNum) return false;
    if (period === "monthly") return m === Number(month);
    if (period === "quarterly") return Math.ceil(m / 3) === Number(quarter);
    if (period === "half_yearly") return (m <= 6 ? 1 : 2) === Number(half);
    return true;
  };

  const filteredDeals = useMemo(
    () =>
      deals.filter((d) => {
        if (employeeId !== "all" && d.assignedDoId !== employeeId) return false;
        return matchesPeriod(d.year, d.month);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deals, employeeId, period, yearNum, month, quarter, half],
  );

  // Tab 1: Product-Wise Commission Disbursement (Against Tagged Amount)
  const productRows = useMemo(() => {
    const map = new Map<
      string,
      { employee: string; product: string; taggedAmount: Decimal; commission: Decimal; count: number }
    >();
    for (const d of filteredDeals) {
      const key = `${d.assignedDoId ?? "none"}::${d.productName}`;
      const cur = map.get(key) ?? {
        employee: d.doName,
        product: d.productName,
        taggedAmount: new Decimal(0),
        commission: new Decimal(0),
        count: 0,
      };
      cur.taggedAmount = cur.taggedAmount.plus(d.taggedAmount);
      cur.commission = cur.commission.plus(d.commissionAmount);
      cur.count += 1;
      map.set(key, cur);
    }
    return Array.from(map.values())
      .map((r) => ({
        employee: r.employee,
        product: r.product,
        deals: r.count,
        taggedAmount: Number(r.taggedAmount.toFixed(2)),
        commission: Number(r.commission.toFixed(2)),
      }))
      .sort((a, b) => b.commission - a.commission);
  }, [filteredDeals]);

  // Tab 2: Month-Wise Commission Register (for selected year)
  const monthlyRegister = useMemo(() => {
    const map = new Map<string, { employee: string; months: number[]; total: number }>();
    for (const d of deals) {
      if (d.year !== yearNum) continue;
      if (employeeId !== "all" && d.assignedDoId !== employeeId) continue;
      const key = d.assignedDoId ?? "none";
      const cur = map.get(key) ?? {
        employee: d.doName,
        months: Array(12).fill(0),
        total: 0,
      };
      const idx = Math.min(Math.max(d.month - 1, 0), 11);
      cur.months[idx] += d.commissionAmount;
      cur.total += d.commissionAmount;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [deals, yearNum, employeeId]);

  // Tab 3: Unified Payroll + Commission + KPI/OKR Report
  const kpiMap = useMemo(() => new Map(kpis.map((k) => [k.profileId, k])), [kpis]);
  const unifiedRows = useMemo(() => {
    const map = new Map<
      string,
      {
        employee: string;
        salary: Decimal;
        tagged: Decimal;
        commission: Decimal;
        kpiScore: number | null;
        okrProgress: number | null;
        okrCount: number;
      }
    >();
    const ensure = (id: string, name: string) => {
      let cur = map.get(id);
      if (!cur) {
        const k = kpiMap.get(id);
        cur = {
          employee: name,
          salary: new Decimal(0),
          tagged: new Decimal(0),
          commission: new Decimal(0),
          kpiScore: k?.score ?? null,
          okrProgress: k?.okrProgress ?? null,
          okrCount: k?.okrCount ?? 0,
        };
        map.set(id, cur);
      }
      return cur;
    };

    for (const p of payrolls) {
      if (employeeId !== "all" && p.profileId !== employeeId) continue;
      if (!matchesPeriod(p.year, p.month)) continue;
      const cur = ensure(p.profileId, p.employeeName);
      cur.salary = cur.salary.plus(p.netSalary);
    }
    for (const d of filteredDeals) {
      if (!d.assignedDoId) continue;
      const cur = ensure(d.assignedDoId, d.doName);
      cur.tagged = cur.tagged.plus(d.taggedAmount);
      cur.commission = cur.commission.plus(d.commissionAmount);
    }
    return Array.from(map.values())
      .map((r) => ({
        employee: r.employee,
        salary: Number(r.salary.toFixed(2)),
        taggedBusiness: Number(r.tagged.toFixed(2)),
        commission: Number(r.commission.toFixed(2)),
        totalComp: Number(r.salary.plus(r.commission).toFixed(2)),
        kpiScore: r.kpiScore != null ? `${r.kpiScore.toFixed(1)}%` : "—",
        okrScore:
          r.okrProgress != null
            ? `${r.okrProgress.toFixed(1)}% (${r.okrCount})`
            : r.okrCount > 0
              ? `${r.okrCount} OKRs`
              : "—",
      }))
      .sort((a, b) => b.totalComp - a.totalComp);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payrolls, filteredDeals, employeeId, kpiMap, period, yearNum, month, quarter, half]);

  const exportConfig = useMemo(() => {
    if (activeTab === "product") {
      return {
        title: `Product-Wise Commission Disbursement (${year})`,
        filename: `commission-product-wise-${year}-${period}`,
        columns: [
          { header: "Employee", key: "employee", width: 22 },
          { header: "Product", key: "product", width: 20 },
          { header: "Won Deals", key: "deals", width: 12 },
          { header: "Tagged Amount (PKR)", key: "taggedAmount", width: 20 },
          { header: "Commission (PKR)", key: "commission", width: 18 },
        ],
        rows: productRows,
      };
    }
    if (activeTab === "monthly") {
      return {
        title: `Month-Wise Commission Register (${year})`,
        filename: `commission-register-${year}`,
        columns: [
          { header: "Employee", key: "employee", width: 22 },
          ...MONTHS.map((m, i) => ({ header: m, key: `m${i + 1}`, width: 12 })),
          { header: "Total (PKR)", key: "total", width: 16 },
        ],
        rows: monthlyRegister.map((r) => {
          const obj: Record<string, string | number> = {
            employee: r.employee,
            total: Number(r.total.toFixed(2)),
          };
          r.months.forEach((v, i) => {
            obj[`m${i + 1}`] = Number(v.toFixed(2));
          });
          return obj;
        }),
      };
    }
    return {
      title: `Payroll, Commission & KPI Report (${year})`,
      filename: `payroll-commission-kpi-${year}-${period}`,
      columns: [
        { header: "Employee", key: "employee", width: 22 },
        { header: "Salary Paid (PKR)", key: "salary", width: 18 },
        { header: "Tagged Business (PKR)", key: "taggedBusiness", width: 20 },
        { header: "Commission (PKR)", key: "commission", width: 18 },
        { header: "Total Compensation (PKR)", key: "totalComp", width: 22 },
        { header: "KPI Score", key: "kpiScore", width: 14 },
        { header: "OKR Progress", key: "okrScore", width: 16 },
      ],
      rows: unifiedRows,
    };
  }, [activeTab, productRows, monthlyRegister, unifiedRows, year, period]);

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Payroll, Commission &amp; KPI Reports
          </h1>
          <p className="text-sm text-muted-foreground">
            Product-wise commission against tagged amount, month-wise register, and unified compensation &amp; KPI reports.
          </p>
        </div>
        <TableExportButton
          title={exportConfig.title}
          filename={exportConfig.filename}
          columns={exportConfig.columns}
          rows={exportConfig.rows as unknown as Record<string, string | number | null | undefined>[]}
        />
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-3.5 flex flex-wrap items-center gap-2.5">
          <Select
            value={period}
            onValueChange={(v) =>
              setPeriod(v as "monthly" | "quarterly" | "half_yearly" | "yearly")
            }
          >
            <SelectTrigger className="h-9 w-[150px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="monthly">Monthly</SelectItem>
              <SelectItem value="quarterly">Quarterly</SelectItem>
              <SelectItem value="half_yearly">Half-Yearly</SelectItem>
              <SelectItem value="yearly">Yearly</SelectItem>
            </SelectContent>
          </Select>

          <Select value={year} onValueChange={setYear}>
            <SelectTrigger className="h-9 w-[100px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[defaultYear - 1, defaultYear, defaultYear + 1].map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {period === "monthly" && (
            <Select value={month} onValueChange={setMonth}>
              <SelectTrigger className="h-9 w-[120px] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTHS.map((m, i) => (
                  <SelectItem key={m} value={String(i + 1)}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {period === "quarterly" && (
            <Select value={quarter} onValueChange={setQuarter}>
              <SelectTrigger className="h-9 w-[120px] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1">Q1 (Jan–Mar)</SelectItem>
                <SelectItem value="2">Q2 (Apr–Jun)</SelectItem>
                <SelectItem value="3">Q3 (Jul–Sep)</SelectItem>
                <SelectItem value="4">Q4 (Oct–Dec)</SelectItem>
              </SelectContent>
            </Select>
          )}

          {period === "half_yearly" && (
            <Select value={half} onValueChange={setHalf}>
              <SelectTrigger className="h-9 w-[140px] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1">1st Half (Jan–Jun)</SelectItem>
                <SelectItem value="2">2nd Half (Jul–Dec)</SelectItem>
              </SelectContent>
            </Select>
          )}

          <div className="w-[220px]">
            <SearchableSelect
              options={[{ value: "all", label: "All Employees" }, ...employees]}
              value={employeeId}
              onValueChange={setEmployeeId}
              placeholder="All Employees"
              searchPlaceholder="Search employee..."
            />
          </div>
        </CardContent>
      </Card>

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "product" | "monthly" | "unified")}
        className="space-y-4"
      >
        <TabsList>
          <TabsTrigger value="product">
            Product-Wise Commission ({productRows.length})
          </TabsTrigger>
          <TabsTrigger value="monthly">
            Month-Wise Commission Register ({monthlyRegister.length})
          </TabsTrigger>
          <TabsTrigger value="unified">
            Unified Payroll, Commission &amp; KPI ({unifiedRows.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="product">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Commission Disbursement — Product Wise (Against Tagged Amount)
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 border-b text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="p-3 text-left">Employee</th>
                    <th className="p-3 text-left">Product</th>
                    <th className="p-3 text-right">Won Deals</th>
                    <th className="p-3 text-right">Tagged Amount</th>
                    <th className="p-3 text-right">Commission</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {productRows.map((r, i) => (
                    <tr key={`${r.employee}-${r.product}-${i}`} className="hover:bg-muted/30">
                      <td className="p-3 font-medium">{r.employee}</td>
                      <td className="p-3">{r.product}</td>
                      <td className="p-3 text-right tabular-nums">{r.deals}</td>
                      <td className="p-3 text-right tabular-nums">{fmtPKR(r.taggedAmount)}</td>
                      <td className="p-3 text-right tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                        {fmtPKR(r.commission)}
                      </td>
                    </tr>
                  ))}
                  {productRows.length === 0 && (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-muted-foreground">
                        No commission records for the selected period.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="monthly">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Month-Wise Commission Register ({year})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-xs min-w-[1100px]">
                <thead className="bg-muted/50 border-b uppercase text-muted-foreground">
                  <tr>
                    <th className="p-2.5 text-left">Employee</th>
                    {MONTHS.map((m) => (
                      <th key={m} className="p-2.5 text-right">{m}</th>
                    ))}
                    <th className="p-2.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {monthlyRegister.map((r) => (
                    <tr key={r.employee} className="hover:bg-muted/30">
                      <td className="p-2.5 font-medium whitespace-nowrap">{r.employee}</td>
                      {r.months.map((v, idx) => (
                        <td key={idx} className="p-2.5 text-right tabular-nums">
                          {v > 0 ? fmtPKR(v) : "—"}
                        </td>
                      ))}
                      <td className="p-2.5 text-right tabular-nums font-semibold">
                        {fmtPKR(r.total)}
                      </td>
                    </tr>
                  ))}
                  {monthlyRegister.length === 0 && (
                    <tr>
                      <td colSpan={14} className="p-8 text-center text-muted-foreground">
                        No commission entries recorded for {year}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="unified">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Unified Payroll, Commission &amp; KPI / OKR Report
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 border-b text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="p-3 text-left">Employee</th>
                    <th className="p-3 text-right">Salary Paid</th>
                    <th className="p-3 text-right">Tagged Business</th>
                    <th className="p-3 text-right">Commission</th>
                    <th className="p-3 text-right">Total Comp.</th>
                    <th className="p-3 text-right">KPI Score</th>
                    <th className="p-3 text-right">OKR Progress</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {unifiedRows.map((r) => (
                    <tr key={r.employee} className="hover:bg-muted/30">
                      <td className="p-3 font-medium">{r.employee}</td>
                      <td className="p-3 text-right tabular-nums">{fmtPKR(r.salary)}</td>
                      <td className="p-3 text-right tabular-nums">{fmtPKR(r.taggedBusiness)}</td>
                      <td className="p-3 text-right tabular-nums">{fmtPKR(r.commission)}</td>
                      <td className="p-3 text-right tabular-nums font-semibold">
                        {fmtPKR(r.totalComp)}
                      </td>
                      <td className="p-3 text-right tabular-nums">{r.kpiScore}</td>
                      <td className="p-3 text-right tabular-nums">{r.okrScore}</td>
                    </tr>
                  ))}
                  {unifiedRows.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-muted-foreground">
                        No payroll or commission data for the selected period.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
