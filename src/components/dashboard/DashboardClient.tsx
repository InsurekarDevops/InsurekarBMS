"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { fmtDate, fmtPKR } from "@/lib/format";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import {
  matchesProductionScope,
  type ProductionScope,
} from "@/lib/services/production-attribution.service";
import {
  computeUnifiedFinancialMetrics,
  type FinancialDealInput,
  type FinancialInstallmentInput,
} from "@/lib/services/financial-metrics.service";
import {
  installmentCollected,
  installmentOutstanding,
  planCollectedRatio,
  projectPaidInstallmentSlices,
} from "@/lib/installments";
import {
  DashboardCharts,
  type InsurerChartPoint,
  type MonthlyChartPoint,
} from "@/components/dashboard/DashboardCharts";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TableExportButton } from "@/components/shared/TableExportButton";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import {
  Briefcase,
  CheckCircle2,
  XCircle,
  Activity,
  BadgePercent,
  Coins,
  Wallet,
  Bell,
  RotateCcw,
  RefreshCw,
  SlidersHorizontal,
  AlertTriangle,
  X,
} from "lucide-react";

export interface DashboardDealRow extends FinancialDealInput {
  dealNumber: string;
  dealType: "fresh" | "renewal";
  stageId: string | null;
  clientName: string;
  insuranceCompanyName: string;
  insuranceTypeName: string;
  policyStartDate: string | null;
  policyEndDate: string | null;
  renewalDate?: string | null;
  assignedDoId: string | null;
  assignedDoName: string;
  teamLeadId: string | null;
  teamLeadName: string;
  teamId: string | null;
  paymentReceiveDate?: string | null;
  taggedMonth?: number | null;
  taggedYear?: number | null;
  createdAt: string;
}

export interface RenewalReminderRow {
  id: string;
  kind: "Client" | "Deal";
  label: string;
  renewalDate: string;
  href: string;
  assignedDoId?: string | null;
}

export interface DashboardStageRow {
  id: string;
  name: string;
  isWon: boolean;
  isLost: boolean;
}

export interface DashboardTargetAlert {
  monthLabel: string;
  monthlyTarget: string;
  monthlyAchieved: string;
  monthlyPending: string;
  monthlyPercent: number;
  yearlyTarget: string | null;
  yearlyTargetYear: number | null;
  yearlyAchieved: string | null;
  yearlyPending: string | null;
  yearlyPercent: number | null;
}

interface DashboardClientProps {
  role: "admin" | "management" | "team_lead" | "do" | "operation" | "accounts";
  currentUserId: string;
  currentTeamId: string | null;
  deals: DashboardDealRow[];
  stages: DashboardStageRow[];
  installments: FinancialInstallmentInput[];
  staffOptions: SearchableOption[];
  defaultBasePercentage: string;
  renewalReminders?: RenewalReminderRow[];
  /** Open tickets past their SLA due time; Management-only alert. */
  slaDelayedCount?: number;
  targetAlert?: DashboardTargetAlert | null;
  userTargets?: Array<{ userId: string; periodMonth: string; targetAmount: string }>;
}

type FilterMode = "all" | "my_personal" | "team_do_rollup" | "specific_do";

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function computeDealOutstanding(
  deal: DashboardDealRow,
  insts: FinancialInstallmentInput[],
): Decimal {
  if (deal.isLost) return new Decimal(0);
  if (insts.length > 0) {
    let sum = new Decimal(0);
    for (const inst of insts) {
      sum = sum.plus(installmentOutstanding(inst));
    }
    return sum;
  }
  return new Decimal(0);
}

function computeDealPaid(
  deal: DashboardDealRow,
  insts: FinancialInstallmentInput[],
): Decimal {
  if (deal.isLost) return new Decimal(0);
  if (insts.length > 0) {
    let sum = new Decimal(0);
    for (const inst of insts) {
      sum = sum.plus(installmentCollected(inst));
    }
    return sum;
  }
  return deal.isWon ? new Decimal(deal.grossPremium ?? 0) : new Decimal(0);
}

export function DashboardClient({
  role,
  currentUserId,
  currentTeamId,
  deals,
  stages,
  installments,
  staffOptions,
  defaultBasePercentage,
  renewalReminders = [],
  slaDelayedCount = 0,
  targetAlert = null,
  userTargets = [],
}: DashboardClientProps) {
  const router = useRouter();
  const [slaAlertDismissed, setSlaAlertDismissed] = useState(false);
  const [targetAlertDismissed, setTargetAlertDismissed] = useState(false);
  const [filterMode, setFilterMode] = useState<FilterMode>(role === "do" ? "my_personal" : "all");
  const [selectedDoId, setSelectedDoId] = useState<string>("");
  const [periodMode, setPeriodMode] = useState<"month" | "quarter" | "year">("year");
  const [selectedYear, setSelectedYear] = useState<string>("all");
  const [showAllReminders, setShowAllReminders] = useState(false);
  const [isRefreshing, startRefresh] = useTransition();
  const [selectedMonth, setSelectedMonth] = useState<string>("all");
  const [selectedQuarter, setSelectedQuarter] = useState<string>("all");
  const [selectedUserId, setSelectedUserId] = useState<string>("all");
  const [selectedStageId, setSelectedStageId] = useState<string>("all");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [drillDown, setDrillDown] = useState<{
    rowKey: string;
    rowTitle: string;
    stageId: string;
    stageName: string;
  } | null>(null);

  const installmentsMap = useMemo(() => {
    const map = new Map<string, FinancialInstallmentInput[]>();
    for (const inst of installments) {
      const list = map.get(inst.dealId) ?? [];
      list.push(inst);
      map.set(inst.dealId, list);
    }
    return map;
  }, [installments]);

  const yearOptions = useMemo<SearchableOption[]>(() => {
    const years = new Set<string>();
    for (const d of deals) {
      years.add(String(new Date(d.createdAt).getFullYear()));
    }
    return [
      { value: "all", label: "All Years" },
      ...Array.from(years)
        .sort((a, b) => Number(b) - Number(a))
        .map((y) => ({ value: y, label: y })),
    ];
  }, [deals]);

  const stageOptions = useMemo<SearchableOption[]>(() => {
    return [
      { value: "all", label: "All stages" },
      ...stages.map((s) => ({ value: s.id, label: s.name })),
    ];
  }, [stages]);

  const monthOptions = useMemo<SearchableOption[]>(() => {
    return [
      { value: "all", label: "All 12 months" },
      ...MONTH_NAMES.map((m, idx) => ({
        value: String(idx),
        label: m,
      })),
    ];
  }, []);

  const stageNameMap = useMemo(() => {
    return new Map(stages.map((s) => [s.id, s.name]));
  }, [stages]);

  const periodLabel = useMemo(() => {
    const yearPart = selectedYear === "all" ? "All years" : selectedYear;
    if (periodMode === "quarter") {
      return selectedQuarter === "all"
        ? `${yearPart} · All quarters`
        : `${yearPart} · ${selectedQuarter}`;
    }
    if (selectedMonth !== "all") {
      return `${yearPart} · ${MONTH_NAMES[Number(selectedMonth)]}`;
    }
    return yearPart;
  }, [periodMode, selectedYear, selectedMonth, selectedQuarter]);

  const productionScope = useMemo<ProductionScope>(() => {
    if (role === "do") {
      return { type: "do_personal", doId: currentUserId };
    }
    if (selectedUserId !== "all") {
      return { type: "do_personal", doId: selectedUserId };
    }
    return { type: "all" };
  }, [role, selectedUserId, currentUserId]);

  const matchesSelectedPeriod = useMemo(() => {
    const isAllDates =
      selectedYear === "all" &&
      (periodMode === "quarter" ? selectedQuarter === "all" : selectedMonth === "all");

    return (
      taggedYear: number | null | undefined,
      taggedMonth: number | null | undefined,
      fallbackDateStr: string | null | undefined,
    ): boolean => {
      if (isAllDates) return true;
      let y: number | null = taggedYear ?? null;
      let m: number | null = taggedMonth ?? null; // 1..12
      if (!y || !m) {
        if (!fallbackDateStr) return false;
        const iso = fallbackDateStr.slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
          y = y ?? Number(iso.slice(0, 4));
          m = m ?? Number(iso.slice(5, 7));
        } else {
          const dt = new Date(fallbackDateStr);
          if (Number.isNaN(dt.getTime())) return false;
          y = y ?? dt.getFullYear();
          m = m ?? dt.getMonth() + 1;
        }
      }
      if (selectedYear !== "all" && String(y) !== selectedYear) {
        return false;
      }
      if (periodMode === "quarter" && selectedQuarter !== "all") {
        const q = Math.ceil(m / 3);
        if (`Q${q}` !== selectedQuarter) return false;
      } else if (periodMode !== "quarter" && selectedMonth !== "all") {
        // selectedMonth is 0-indexed ("0" = Jan .. "11" = Dec)
        if (String(m - 1) !== selectedMonth) return false;
      }
      return true;
    };
  }, [selectedYear, selectedMonth, periodMode, selectedQuarter]);

  const filteredDeals = useMemo(() => {
    const instMap = new Map<string, FinancialInstallmentInput[]>();
    for (const inst of installments) {
      const list = instMap.get(inst.dealId) ?? [];
      list.push(inst);
      instMap.set(inst.dealId, list);
    }

    return deals.filter((d) => {
      if (!matchesProductionScope(d, productionScope)) return false;
      if (selectedStageId !== "all" && d.stageId !== selectedStageId) {
        return false;
      }
      if (
        selectedYear === "all" &&
        (periodMode === "quarter" ? selectedQuarter === "all" : selectedMonth === "all")
      ) {
        return true;
      }
      const dealInsts = instMap.get(d.id) ?? [];
      // For installment deals, only paid/partial installments count, and each
      // installment is matched to its own tagged month/year (falling back to paidDate).
      if (dealInsts.length > 0) {
        const paidInsts = dealInsts.filter((i) => installmentCollected(i).gt(0));
        if (paidInsts.length > 0) {
          return paidInsts.some((i) =>
            matchesSelectedPeriod(i.taggedYear, i.taggedMonth, i.paidDate),
          );
        }
        // Unpaid installment deal: only show in createdAt period (tagged = 0)
        return matchesSelectedPeriod(null, null, d.createdAt);
      }
      return matchesSelectedPeriod(
        d.taggedYear,
        d.taggedMonth,
        d.paymentReceiveDate || d.createdAt,
      );
    });
  }, [
    deals,
    installments,
    productionScope,
    selectedYear,
    selectedMonth,
    periodMode,
    selectedQuarter,
    selectedStageId,
    matchesSelectedPeriod,
  ]);

  // When a year/month/quarter filter is active, attribute each paid instalment
  // ONLY to the period matching its `taggedYear`/`taggedMonth` (or `paidDate`).
  // Denominator rows remain so the plan ratio is exact (only paid share is tagged).
  const periodInstallmentsMap = useMemo(() => {
    const isAllDates =
      selectedYear === "all" &&
      (periodMode === "quarter" ? selectedQuarter === "all" : selectedMonth === "all");
    if (isAllDates) return installmentsMap;

    const scoped = new Map<string, FinancialInstallmentInput[]>();
    for (const [dealId, rows] of installmentsMap.entries()) {
      scoped.set(
        dealId,
        rows.map((inst) =>
          installmentCollected(inst).gt(0) &&
          matchesSelectedPeriod(inst.taggedYear, inst.taggedMonth, inst.paidDate)
            ? inst
            : { ...inst, paidAmount: "0", paymentStatus: "due" },
        ),
      );
    }
    return scoped;
  }, [installmentsMap, selectedYear, selectedMonth, periodMode, selectedQuarter, matchesSelectedPeriod]);

  const metrics = useMemo(
    () =>
      computeUnifiedFinancialMetrics(filteredDeals, periodInstallmentsMap, defaultBasePercentage),
    [filteredDeals, periodInstallmentsMap, defaultBasePercentage],
  );

  // Renewal pipeline (next 45 days)
  const upcomingRenewalsCount = useMemo(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const in45Days = new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000);
    return deals.filter((d) => {
      if (!matchesProductionScope(d, productionScope)) return false;
      const renewalDate = d.renewalDate ?? d.policyEndDate;
      if (d.isLost || !renewalDate) return false;
      const end = new Date(`${renewalDate.slice(0, 10)}T00:00:00`);
      return end >= now && end <= in45Days;
    }).length;
  }, [deals, productionScope]);

  // Fresh / Renewal / Total stage breakdown with Decimal.js precision
  const pipelineRows = useMemo(() => {
    const buildRow = (
      key: "fresh" | "renewal" | "total",
      title: string,
      subtitle: string,
      dotColor: string,
      subset: DashboardDealRow[],
    ) => {
      const stageStats = stages.map((st) => {
        const matching = subset.filter((d) => d.stageId === st.id);
        let sum = new Decimal(0);
        for (const d of matching) {
          sum = sum.plus(
            st.isWon
              ? new Decimal(d.taggedPremium ?? 0).times(
                  planCollectedRatio(periodInstallmentsMap.get(d.id) ?? []),
                )
              : new Decimal(d.grossPremium ?? 0),
          );
        }
        return {
          ...st,
          count: matching.length,
          amount: sum.toNumber(),
        };
      });

      let inProgressAmount = new Decimal(0);
      let inProgressCount = 0;
      let outstandingAmount = new Decimal(0);
      let outstandingCount = 0;
      let totalAmount = new Decimal(0);

      for (const d of subset) {
        if (!d.isLost) {
          totalAmount = totalAmount.plus(new Decimal(d.grossPremium ?? 0));
        }
        if (!d.isWon && !d.isLost) {
          inProgressCount += 1;
          inProgressAmount = inProgressAmount.plus(new Decimal(d.grossPremium ?? 0));
        }
        const out = computeDealOutstanding(d, installmentsMap.get(d.id) ?? []);
        if (out.gt(0)) {
          outstandingCount += 1;
          outstandingAmount = outstandingAmount.plus(out);
        }
      }

      return {
        key,
        title,
        subtitle,
        dotColor,
        totalCount: subset.length,
        totalAmount: totalAmount.toNumber(),
        inProgressCount,
        inProgressAmount: inProgressAmount.toNumber(),
        outstandingCount,
        outstandingAmount: outstandingAmount.toNumber(),
        stageStats,
      };
    };

    const freshDeals = filteredDeals.filter((d) => d.dealType === "fresh");
    const renewalDeals = filteredDeals.filter((d) => d.dealType === "renewal");

    return [
      buildRow(
        "fresh",
        "Fresh",
        "New business currently moving through the pipeline",
        "bg-blue-600",
        freshDeals,
      ),
      buildRow(
        "renewal",
        "Renewal",
        "Renewal business currently moving through the pipeline",
        "bg-amber-500",
        renewalDeals,
      ),
      buildRow(
        "total",
        "Total",
        "Combined fresh and renewal business",
        "bg-emerald-600",
        filteredDeals,
      ),
    ];
  }, [filteredDeals, stages, installmentsMap]);

  // Monthly Premium & Income chart data (excludes lost deals)
  const monthlyChartData = useMemo<MonthlyChartPoint[]>(() => {
    const buckets = new Map<
      string,
      { label: string; sortKey: number; deals: DashboardDealRow[] }
    >();

    for (const d of filteredDeals) {
      if (d.isLost) continue;
      const dt = new Date(d.createdAt);
      const y = dt.getFullYear();
      const m = dt.getMonth();
      const key = `${y}-${String(m).padStart(2, "0")}`;
      const label =
        selectedYear === "all" ? `${MONTH_NAMES[m]} ${String(y).slice(-2)}` : MONTH_NAMES[m];
      const existing = buckets.get(key);
      if (existing) {
        existing.deals.push(d);
      } else {
        buckets.set(key, { label, sortKey: y * 100 + m, deals: [d] });
      }
    }

    return Array.from(buckets.values())
      .sort((a, b) => a.sortKey - b.sortKey)
      .map((b) => {
        const mMetrics = computeUnifiedFinancialMetrics(
          b.deals,
          installmentsMap,
          defaultBasePercentage,
        );
        return {
          month: b.label,
          // Chart covers every non-lost deal (same scope as income below), so
          // premium uses the all-active total rather than Won-only gross.
          premium: Number(mMetrics.activeGrossPremium),
          // Same engine as the KPI card: stored total_income (commission and
          // marketing after tax, plus loading and b2b) — not net × comm%.
          income: Number(mMetrics.totalIncome),
        };
      });
  }, [filteredDeals, installmentsMap, defaultBasePercentage, selectedYear]);

  // Premium by Insurance Company chart data (excludes lost deals)
  const insurerChartData = useMemo<InsurerChartPoint[]>(() => {
    const map = new Map<string, Decimal>();
    let grandTotal = new Decimal(0);

    for (const d of filteredDeals) {
      if (d.isLost) continue;
      const gp = new Decimal(d.grossPremium ?? 0);
      if (gp.lte(0)) continue;
      grandTotal = grandTotal.plus(gp);
      const prev = map.get(d.insuranceCompanyName) ?? new Decimal(0);
      map.set(d.insuranceCompanyName, prev.plus(gp));
    }

    if (grandTotal.lte(0)) return [];

    return Array.from(map.entries())
      .map(([name, val]) => ({
        name,
        value: val.toNumber(),
        pct: val.div(grandTotal).times(100).toNumber(),
      }))
      .sort((a, b) => b.value - a.value);
  }, [filteredDeals]);

  const modeOptions: SearchableOption[] = useMemo(() => {
    const base: SearchableOption[] = [
      { value: "all", label: "All Authorized Business" },
      { value: "my_personal", label: "My Personal Production (Direct Sales)" },
    ];
    if (role === "team_lead" || role === "admin" || role === "management" || role === "accounts" || role === "operation") {
      base.push({
        value: "team_do_rollup",
        label: "Team DO Production (Excludes Team Lead Direct)",
      });
    }
    if (role === "admin" || role === "management" || role === "accounts" || role === "operation" || role === "team_lead") {
      base.push({
        value: "specific_do",
        label: "Specific DO / Staff Member",
      });
    }
    return base;
  }, [role]);

  const totalIncome = useMemo(() => Number(metrics.totalIncome), [metrics]);

  // Visibility: DOs see activity only; Team Leads also see premium and tagged
  // premium; income (commission/marketing math) stays with Admin & Management —
  // the same gate the deals and pipeline screens use.
  const canSeeFinancials = role !== "do";
  const canSeeIncome = role === "admin" || role === "management" || role === "accounts" || role === "operation";

  const kpiCards = [
    {
      label: "Gross Premium",
      value: fmtPKR(Number(metrics.wonGrossPremium)),
      icon: Wallet,
      color: "text-blue-600 bg-blue-50 dark:text-blue-400 dark:bg-blue-950/40",
    },
    {
      label: "Net Premium",
      value: fmtPKR(Number(metrics.wonNetPremium)),
      icon: Coins,
      color: "text-sky-600 bg-sky-50 dark:text-sky-400 dark:bg-sky-950/40",
    },
    {
      label: "Tagged Premium",
      value: fmtPKR(Number(metrics.wonTaggedPremium)),
      icon: BadgePercent,
      color: "text-amber-600 bg-amber-50 dark:text-amber-400 dark:bg-amber-950/40",
    },
    {
      label: "Total Income",
      value: fmtPKR(totalIncome),
      icon: Activity,
      color: "text-emerald-600 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-950/40",
    },
    {
      label: "Total Deals",
      value: String(filteredDeals.length),
      icon: Briefcase,
      color: "text-muted-foreground bg-muted",
    },
    {
      label: "Won",
      value: String(metrics.wonCount),
      icon: CheckCircle2,
      color: "text-emerald-600 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-950/40",
    },
    {
      label: "Lost",
      value: String(metrics.lostCount),
      icon: XCircle,
      color: "text-rose-600 bg-rose-50 dark:text-rose-400 dark:bg-rose-950/40",
    },
  ].filter((kpi) => {
    if (kpi.label === "Total Income") return canSeeIncome;
    if (["Gross Premium", "Net Premium", "Tagged Premium"].includes(kpi.label)) {
      return canSeeFinancials;
    }
    return true;
  });

  const totalRow = pipelineRows[2];

  const topTargetSummary = useMemo(() => {
    const isGlobalRole = role === "admin" || role === "management" || role === "accounts" || role === "operation";
    const targetUserId = isGlobalRole
      ? selectedUserId !== "all"
        ? selectedUserId
        : null
      : currentUserId;

    // Group targets by user+year so users with a single annual row in
    // `user_targets` are divided evenly by 12 (month) or 4 (quarter), while
    // users with explicit monthly rows sum only the selected month/quarter.
    const byUserYear = new Map<string, Array<{ mo: number; amt: number }>>();
    for (const t of userTargets) {
      if (targetUserId && t.userId !== targetUserId) continue;
      const yr = t.periodMonth.slice(0, 4);
      const mo = Number(t.periodMonth.slice(5, 7));
      if (selectedYear !== "all" && yr !== selectedYear) continue;
      const key = `${t.userId}:${yr}`;
      const list = byUserYear.get(key) ?? [];
      list.push({ mo, amt: Number(t.targetAmount) || 0 });
      byUserYear.set(key, list);
    }

    let totalTarget = 0;
    const isSpecificMonth = periodMode !== "quarter" && selectedMonth !== "all";
    const isSpecificQuarter = periodMode === "quarter" && selectedQuarter !== "all";

    for (const rows of byUserYear.values()) {
      const yearSum = rows.reduce((s, r) => s + r.amt, 0);
      if (isSpecificMonth) {
        if (rows.length > 1) {
          totalTarget += rows
            .filter((r) => r.mo === Number(selectedMonth))
            .reduce((s, r) => s + r.amt, 0);
        } else {
          totalTarget += yearSum / 12;
        }
      } else if (isSpecificQuarter) {
        if (rows.length > 1) {
          totalTarget += rows
            .filter((r) => Math.floor((r.mo - 1) / 3) + 1 === Number(selectedQuarter))
            .reduce((s, r) => s + r.amt, 0);
        } else {
          totalTarget += yearSum / 4;
        }
      } else {
        totalTarget += yearSum;
      }
    }

    const hasTarget = totalTarget > 0;
    const totalAchieved = hasTarget ? Number(metrics.wonTaggedPremium) || 0 : 0;
    const achievedPct = hasTarget ? (totalAchieved / totalTarget) * 100 : 0;
    const deficit = hasTarget ? Math.max(0, totalTarget - totalAchieved) : 0;
    const deficitPct = hasTarget ? Math.max(0, 100 - achievedPct) : 0;
    return { hasTarget, totalTarget, totalAchieved, achievedPct, deficit, deficitPct };
  }, [
    role,
    selectedUserId,
    currentUserId,
    userTargets,
    selectedYear,
    periodMode,
    selectedMonth,
    selectedQuarter,
    metrics.wonTaggedPremium,
  ]);

  return (
    <div className="w-full min-w-0 space-y-5 px-5 py-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Business overview across fresh business, renewals, and combined performance
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <NotificationBell />
          <TableExportButton
            title="Dashboard Deals"
            filename="dashboard-deals"
            dateKey="createdAt"
            columns={[
              { header: "Deal #", key: "dealNumber", width: 16 },
              { header: "Month", key: "dealMonth", width: 16 },
              { header: "Deal Type", key: "dealType", width: 12 },
              { header: "Insurance Company", key: "insuranceCompanyName", width: 24 },
              { header: "Stage", key: "stageName", width: 18 },
              { header: "Assigned DO", key: "doName", width: 22 },
              { header: "Gross Premium (PKR)", key: "grossPremium", width: 18 },
              { header: "Net Premium (PKR)", key: "netPremium", width: 18 },
              { header: "Tagged Premium (PKR)", key: "taggedPremium", width: 20 },
              { header: "Total Income (PKR)", key: "totalIncome", width: 18 },
              { header: "Policy End Date", key: "policyEndDate", width: 16 },
              { header: "Renewal Date", key: "renewalDate", width: 16 },
              { header: "Created At", key: "createdAt", width: 14 },
            ]}
            rows={filteredDeals.flatMap((d) => {
              const monthSrc = String(d.paymentReceiveDate || d.createdAt || "").slice(0, 10);
              const monthMatch = monthSrc.match(/^(\d{4})-(\d{2})/);
              const dealMonth = monthMatch
                ? new Date(Number(monthMatch[1]), Number(monthMatch[2]) - 1, 1).toLocaleString(
                    "en-US",
                    { month: "long", year: "numeric" },
                  )
                : "—";
              const baseRow = {
                dealNumber: d.dealNumber,
                dealMonth,
                dealType: d.dealType === "renewal" ? "Renewal" : "Fresh",
                insuranceCompanyName: d.insuranceCompanyName || "—",
                stageName: stages.find((s) => s.id === d.stageId)?.name ?? "—",
                doName: staffOptions.find((u) => u.value === d.assignedDoId)?.label ?? "—",
                grossPremium: Number(d.grossPremium || 0),
                netPremium: Number(d.netPremium || 0),
                taggedPremium: Number(d.taggedPremium || 0),
                totalIncome: Number(d.totalIncome || 0),
                policyEndDate: d.policyEndDate ? String(d.policyEndDate).slice(0, 10) : "—",
                renewalDate: d.renewalDate ? String(d.renewalDate).slice(0, 10) : "—",
                createdAt: String(d.createdAt).slice(0, 10),
              };
              const periodInsts = periodInstallmentsMap.get(d.id) ?? [];
              if (periodInsts.length === 0) return [baseRow];
              const slices = projectPaidInstallmentSlices(periodInsts);
              if (slices.length === 0) {
                return [{ ...baseRow, taggedPremium: 0, totalIncome: 0 }];
              }
              return slices.map((slice) => {
                const r = slice.ratio.toNumber();
                return {
                  ...baseRow,
                  dealNumber: `${d.dealNumber} (${slice.label})`,
                  grossPremium: Number((Number(d.grossPremium || 0) * r).toFixed(2)),
                  netPremium: Number((Number(d.netPremium || 0) * r).toFixed(2)),
                  taggedPremium: Number((Number(d.taggedPremium || 0) * r).toFixed(2)),
                  totalIncome: Number((Number(d.totalIncome || 0) * r).toFixed(2)),
                  createdAt: slice.effectiveDateIso ?? baseRow.createdAt,
                };
              });
            })}
          />
          <Button
            variant="outline"
            size="sm"
            disabled={isRefreshing}
            onClick={() => startRefresh(() => router.refresh())}
          >
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          {role === "admin" && (
            <Button size="sm" asChild>
              <Link href="/master?tab=stages">
                <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" />
                Setup pipelines
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* SLA delay alert (Management) */}
      {role === "management" && slaDelayedCount > 0 && !slaAlertDismissed && (
        <div className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-900 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span className="flex-1">
            <strong>SLA delay alert:</strong>{" "}
            <Link
              href="/tickets/sla"
              className="underline hover:text-rose-700 dark:hover:text-rose-200"
            >
              {slaDelayedCount} open {slaDelayedCount === 1 ? "ticket is" : "tickets are"} past
              their response/resolution SLA
            </Link>
            . Review the queue before it escalates further.
          </span>
          <button
            type="button"
            aria-label="Dismiss SLA alert"
            className="rounded p-0.5 hover:bg-rose-100 dark:hover:bg-rose-900/40"
            onClick={() => setSlaAlertDismissed(true)}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Target Summary Strip (Top of Dashboard) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        <div className="min-w-0 overflow-hidden rounded-xl border bg-card px-3 py-3 shadow-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground truncate">
            Total Target
          </div>
          <div className="mt-1.5 text-[clamp(0.9rem,1.25vw,1.2rem)] font-bold tracking-tight tabular-nums whitespace-nowrap text-foreground">
            {topTargetSummary.hasTarget ? fmtPKR(topTargetSummary.totalTarget) : "—"}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">Assigned goal</div>
        </div>

        <div className="min-w-0 overflow-hidden rounded-xl border border-emerald-200/80 bg-emerald-50/40 dark:border-emerald-900/60 dark:bg-emerald-950/20 px-3 py-3 shadow-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400 truncate">
            Total Achieved
          </div>
          <div className="mt-1.5 text-[clamp(0.9rem,1.25vw,1.2rem)] font-bold tracking-tight tabular-nums whitespace-nowrap text-emerald-700 dark:text-emerald-400">
            {topTargetSummary.hasTarget ? fmtPKR(topTargetSummary.totalAchieved) : "—"}
          </div>
          <div className="mt-1 text-[11px] text-emerald-700/75 dark:text-emerald-400/75">
            Tagged business
          </div>
        </div>

        <div className="min-w-0 overflow-hidden rounded-xl border bg-card px-3 py-3 shadow-xs">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground truncate">
              Achieved %
            </span>
            {topTargetSummary.hasTarget && (
              <span className="text-[11px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
                {topTargetSummary.achievedPct.toFixed(1)}%
              </span>
            )}
          </div>
          <div className="mt-1.5 text-[clamp(0.9rem,1.25vw,1.2rem)] font-bold tracking-tight tabular-nums text-foreground">
            {topTargetSummary.hasTarget ? `${topTargetSummary.achievedPct.toFixed(1)}%` : "—"}
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all"
              style={{
                width: `${topTargetSummary.hasTarget ? Math.min(100, Math.max(0, topTargetSummary.achievedPct)) : 0}%`,
              }}
            />
          </div>
        </div>

        <div className="min-w-0 overflow-hidden rounded-xl border border-rose-200/80 bg-rose-50/40 dark:border-rose-900/60 dark:bg-rose-950/20 px-3 py-3 shadow-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-rose-700 dark:text-rose-400 truncate">
            Deficit Amount
          </div>
          <div className="mt-1.5 text-[clamp(0.9rem,1.25vw,1.2rem)] font-bold tracking-tight tabular-nums whitespace-nowrap text-rose-700 dark:text-rose-400">
            {topTargetSummary.hasTarget ? fmtPKR(topTargetSummary.deficit) : "—"}
          </div>
          <div className="mt-1 text-[11px] text-rose-700/75 dark:text-rose-400/75">
            Remaining to goal
          </div>
        </div>

        <div className="min-w-0 overflow-hidden rounded-xl border border-rose-200/80 bg-rose-50/40 dark:border-rose-900/60 dark:bg-rose-950/20 px-3 py-3 shadow-xs col-span-2 sm:col-span-1">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-rose-700 dark:text-rose-400 truncate">
            Deficit %
          </div>
          <div className="mt-1.5 text-[clamp(0.9rem,1.25vw,1.2rem)] font-bold tracking-tight tabular-nums text-rose-700 dark:text-rose-400">
            {topTargetSummary.hasTarget ? `${topTargetSummary.deficitPct.toFixed(1)}%` : "—"}
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-rose-200/70 dark:bg-rose-950">
            <div
              className="h-full rounded-full bg-rose-600 dark:bg-rose-500 transition-all"
              style={{
                width: `${topTargetSummary.hasTarget ? Math.min(100, Math.max(0, topTargetSummary.deficitPct)) : 0}%`,
              }}
            />
          </div>
        </div>
      </div>

      {/* Renewal reminders (next 45 days) */}
      {(() => {
        const visibleReminders =
          selectedUserId !== "all"
            ? renewalReminders.filter((r) => r.assignedDoId === selectedUserId)
            : renewalReminders;
        return (
          <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-sm text-sky-900 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-300">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                <span>
                  <strong>Renewal reminders (next 45 days):</strong>{" "}
                  <Link
                    href="/renewals"
                    className="underline hover:text-sky-700 dark:hover:text-sky-200"
                  >
                    {visibleReminders.length}{" "}
                    {visibleReminders.length === 1 ? "policy" : "policies"}
                  </Link>{" "}
                  · Lost deals are excluded from all financial totals below
                </span>
              </div>
              {visibleReminders.length > 2 && (
                <button
                  type="button"
                  onClick={() => setShowAllReminders((v) => !v)}
                  className="shrink-0 text-xs font-medium underline hover:text-sky-700 dark:hover:text-sky-200"
                >
                  {showAllReminders
                    ? "Show less"
                    : `Show ${visibleReminders.length - 2} more`}
                </button>
              )}
            </div>
            {visibleReminders.length > 0 && (
              <ul className="mt-2 space-y-1 border-t border-sky-200 pt-2 dark:border-sky-800/60 text-xs">
                {(showAllReminders ? visibleReminders : visibleReminders.slice(0, 2)).map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="rounded bg-sky-100 px-1.5 py-0.5 text-xs font-medium text-sky-700 dark:bg-sky-900/50 dark:text-sky-300">
                        {r.kind}
                      </span>
                      <Link href={r.href} className="truncate hover:underline">
                        {r.label}
                      </Link>
                    </span>
                    <span className="shrink-0 tabular-nums text-sky-700 dark:text-sky-300">
                      {fmtDate(r.renewalDate)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })()}

      {/* Filter Bar */}
      <Card>
        <CardContent className="pt-4 space-y-3">
          <div className="flex md:hidden items-center justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setMobileFiltersOpen((v) => !v)}
            >
              Filters
              {(() => {
                const active = [
                  selectedYear !== "all",
                  periodMode === "quarter" ? selectedQuarter !== "all" : selectedMonth !== "all",
                  selectedUserId !== "all",
                  selectedStageId !== "all",
                ].filter(Boolean).length;
                return active > 0 ? ` · ${active}` : "";
              })()}
            </Button>
          </div>
          <div
            className={`${mobileFiltersOpen ? "grid" : "hidden"} md:grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-3`}
          >
            <SearchableSelect
              options={[
                { value: "month", label: "Month Wise" },
                { value: "quarter", label: "Quarter Wise" },
                { value: "year", label: "Year Wise" },
              ]}
              value={periodMode}
              onValueChange={(v) => setPeriodMode(v as "month" | "quarter" | "year")}
              placeholder="Year Wise"
            />
            <SearchableSelect
              options={yearOptions}
              value={selectedYear}
              onValueChange={setSelectedYear}
              placeholder="Select year..."
            />
            {periodMode === "quarter" ? (
              <SearchableSelect
                options={[
                  { value: "all", label: "All quarters" },
                  { value: "Q1", label: "Q1 (Jan–Mar)" },
                  { value: "Q2", label: "Q2 (Apr–Jun)" },
                  { value: "Q3", label: "Q3 (Jul–Sep)" },
                  { value: "Q4", label: "Q4 (Oct–Dec)" },
                ]}
                value={selectedQuarter}
                onValueChange={setSelectedQuarter}
                placeholder="All quarters"
              />
            ) : (
              <SearchableSelect
                options={monthOptions}
                value={selectedMonth}
                onValueChange={setSelectedMonth}
                placeholder="All 12 months"
              />
            )}
            {role !== "do" && (
              <SearchableSelect
                options={[{ value: "all", label: "All users" }, ...staffOptions]}
                value={selectedUserId}
                onValueChange={setSelectedUserId}
                placeholder="All users"
              />
            )}
            <SearchableSelect
              options={stageOptions}
              value={selectedStageId}
              onValueChange={setSelectedStageId}
              placeholder="All stages"
            />
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setPeriodMode("year");
                  setSelectedYear("all");
                  setSelectedMonth("all");
                  setSelectedQuarter("all");
                  setSelectedUserId("all");
                  setSelectedStageId("all");
                }}
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                Reset
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Fresh / Renewal / Total Pipeline Breakdown */}
      <div className="space-y-3">
        {pipelineRows.map((row) => (
          <Card key={row.key}>
            <CardContent className="p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm">
                  <span className={`h-2.5 w-2.5 rounded-full ${row.dotColor}`} />
                  <span className="font-semibold text-foreground">{row.title}</span>
                  <span className="text-muted-foreground">
                    {fmtPKR(row.inProgressAmount)} in progress · {row.totalCount} deals
                  </span>
                </div>
                {row.key === "total" && (
                  <span className="text-xs font-medium text-muted-foreground">
                    {fmtPKR(row.totalAmount)} · {row.totalCount} total deals
                  </span>
                )}
              </div>

              <div className="grid grid-cols-[repeat(auto-fill,minmax(145px,1fr))] gap-2.5">
                {row.stageStats
                  .filter((st) => selectedStageId === "all" || st.id === selectedStageId)
                  .map((st) => {
                    const bgClass = st.isWon
                      ? "bg-emerald-50/80 border-emerald-100 dark:bg-emerald-950/40 dark:border-emerald-800/60"
                      : st.isLost
                        ? "bg-rose-50/80 border-rose-100 dark:bg-rose-950/40 dark:border-rose-800/60"
                        : "bg-muted/70 border-border dark:bg-muted/60 dark:border-border";
                    const textClass = st.isWon
                      ? "text-emerald-700 dark:text-emerald-400"
                      : st.isLost
                        ? "text-rose-700 dark:text-rose-400"
                        : "text-foreground";
                    return (
                      <button
                        type="button"
                        key={st.id}
                        onClick={() =>
                          setDrillDown({
                            rowKey: row.key,
                            rowTitle: row.title,
                            stageId: st.id,
                            stageName: st.name,
                          })
                        }
                        className={`min-w-0 overflow-hidden text-left rounded-md border p-2.5 cursor-pointer hover:ring-1 hover:ring-primary/40 transition-shadow ${bgClass}`}
                      >
                        <p className="text-xs font-medium text-muted-foreground leading-tight break-words">
                          {st.name}
                        </p>
                        <p className={`mt-1 text-sm font-semibold tabular-nums break-words ${textClass}`}>
                          {fmtPKR(st.amount)}
                        </p>
                        <p className="text-xs text-muted-foreground">{st.count} deals</p>
                      </button>
                    );
                  })}
                {selectedStageId === "all" && (
                  <button
                    type="button"
                    onClick={() =>
                      setDrillDown({
                        rowKey: row.key,
                        rowTitle: row.title,
                        stageId: "__outstanding__",
                        stageName: "Outstanding Premium",
                      })
                    }
                    className="min-w-0 overflow-hidden text-left rounded-md border border-amber-100 bg-amber-50/80 dark:border-amber-800/60 dark:bg-amber-950/40 p-2.5 cursor-pointer hover:ring-1 hover:ring-amber-400 transition-shadow"
                  >
                    <p className="text-xs font-medium text-muted-foreground leading-tight break-words">
                      Outstanding Premium
                    </p>
                    <p className="mt-1 text-sm font-semibold tabular-nums break-words text-amber-700 dark:text-amber-400">
                      {fmtPKR(row.outstandingAmount)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {row.outstandingCount} deals due
                    </p>
                  </button>
                )}
              </div>

              <p className="mt-2 text-xs text-muted-foreground">{row.subtitle}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* 7 KPI Cards */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
        {kpiCards.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label} className="min-w-0 overflow-hidden">
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground truncate">
                    {kpi.label}
                  </p>
                  <div className={`shrink-0 rounded-lg p-2 ${kpi.color}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                </div>
                <p className="mt-2 text-lg font-semibold tabular-nums break-words">{kpi.value}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Recharts Graphs with Data Labels */}
      <DashboardCharts
        monthlyData={monthlyChartData}
        insurerData={insurerChartData}
        showIncome={canSeeIncome}
      />

      {/* Pipeline by Stage */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base font-semibold">Pipeline by Stage</CardTitle>
            <Link
              href="/deals"
              className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              View all deals →
            </Link>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
            {totalRow.stageStats
              .filter((st) => selectedStageId === "all" || st.id === selectedStageId)
              .map((st) => (
                <div key={st.id} className="min-w-0 overflow-hidden rounded-lg border bg-card p-3 shadow-xs">
                  <p className="truncate text-xs text-muted-foreground" title={st.name}>{st.name}</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">{st.count}</p>
                  <p className="text-xs tabular-nums break-words text-muted-foreground">{fmtPKR(st.amount)}</p>
                </div>
              ))}
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(targetAlert) && !targetAlertDismissed}
        onOpenChange={(open) => {
          if (!open) setTargetAlertDismissed(true);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Pending Target</DialogTitle>
          </DialogHeader>
          {targetAlert && (
            <div className="space-y-4 text-sm">
              <div className="space-y-2">
                <p className="font-medium">{targetAlert.monthLabel} Target</p>
                <div className="grid grid-cols-2 gap-y-1.5">
                  <span className="text-muted-foreground">Target</span>
                  <span className="text-right tabular-nums">
                    {fmtPKR(Number(targetAlert.monthlyTarget))}
                  </span>
                  <span className="text-muted-foreground">Achieved</span>
                  <span className="text-right tabular-nums">
                    {fmtPKR(Number(targetAlert.monthlyAchieved))}
                  </span>
                  <span className="text-muted-foreground">Pending</span>
                  <span className="text-right font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                    {fmtPKR(Number(targetAlert.monthlyPending))}
                  </span>
                  <span className="text-muted-foreground">Achievement</span>
                  <span className="text-right tabular-nums">{targetAlert.monthlyPercent}%</span>
                </div>
              </div>
              {targetAlert.yearlyTarget && (
                <div className="space-y-2 border-t pt-3">
                  <p className="font-medium">
                    Yearly Target{targetAlert.yearlyTargetYear ? ` (${targetAlert.yearlyTargetYear})` : ""}
                  </p>
                  <div className="grid grid-cols-2 gap-y-1.5">
                    <span className="text-muted-foreground">Target</span>
                    <span className="text-right tabular-nums">
                      {fmtPKR(Number(targetAlert.yearlyTarget))}
                    </span>
                    <span className="text-muted-foreground">Achieved</span>
                    <span className="text-right tabular-nums">
                      {fmtPKR(Number(targetAlert.yearlyAchieved ?? 0))}
                    </span>
                    <span className="text-muted-foreground">Pending</span>
                    <span className="text-right font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                      {fmtPKR(Number(targetAlert.yearlyPending ?? 0))}
                    </span>
                    <span className="text-muted-foreground">Achievement</span>
                    <span className="text-right tabular-nums">
                      {targetAlert.yearlyPercent ?? 0}%
                    </span>
                  </div>
                </div>
              )}
              <div className="flex justify-end">
                <Button size="sm" onClick={() => setTargetAlertDismissed(true)}>
                  Close
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(drillDown)} onOpenChange={(open) => !open && setDrillDown(null)}>
        <DialogContent className="max-w-[95vw] sm:max-w-[1200px] max-h-[85vh] overflow-hidden">
          {(() => {
            if (!drillDown) return null;
            const list = filteredDeals.filter((d) => {
              if (drillDown.rowKey === "fresh" && d.dealType !== "fresh") return false;
              if (drillDown.rowKey === "renewal" && d.dealType !== "renewal") return false;
              if (drillDown.stageId === "__outstanding__") {
                const insts = installmentsMap.get(d.id) ?? [];
                return insts.some((i) => installmentOutstanding(i).gt(0));
              }
              return d.stageId === drillDown.stageId;
            });
            const drillTotal = list.reduce((sum, d) => {
              if (drillDown.stageId === "__outstanding__") {
                return sum.plus(computeDealOutstanding(d, installmentsMap.get(d.id) ?? []));
              }
              if (d.isWon) {
                return sum.plus(
                  new Decimal(d.taggedPremium ?? 0).times(
                    planCollectedRatio(periodInstallmentsMap.get(d.id) ?? []),
                  ),
                );
              }
              return sum.plus(new Decimal(d.grossPremium ?? 0));
            }, new Decimal(0));
            return (
              <>
                <DialogHeader>
                  <DialogTitle>
                    {drillDown.rowTitle} · {drillDown.stageName}
                  </DialogTitle>
                  <DialogDescription>
                    {periodLabel} · {fmtPKR(drillTotal.toNumber())} · {list.length}{" "}
                    {list.length === 1 ? "deal" : "deals"}
                  </DialogDescription>
                </DialogHeader>
                {list.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    No deals in this metric for the selected filters.
                  </p>
                ) : (
                  <div className="max-h-[65vh] overflow-auto rounded-md border">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 bg-muted/60">
                        <tr className="text-left">
                          <th className="whitespace-nowrap px-2 py-2 font-medium text-muted-foreground">
                            Deal
                          </th>
                          <th className="whitespace-nowrap px-2 py-2 font-medium text-muted-foreground">
                            Client
                          </th>
                          <th className="whitespace-nowrap px-2 py-2 font-medium text-muted-foreground">
                            Type
                          </th>
                          <th className="whitespace-nowrap px-2 py-2 font-medium text-muted-foreground">
                            Assigned
                          </th>
                          <th className="whitespace-nowrap px-2 py-2 font-medium text-muted-foreground">
                            Team Lead
                          </th>
                          <th className="whitespace-nowrap px-2 py-2 font-medium text-muted-foreground">
                            Insurer
                          </th>
                          <th className="whitespace-nowrap px-2 py-2 font-medium text-muted-foreground">
                            Product
                          </th>
                          <th className="whitespace-nowrap px-2 py-2 font-medium text-muted-foreground">
                            Stage
                          </th>
                          <th className="whitespace-nowrap px-2 py-2 text-right font-medium text-muted-foreground">
                            Gross
                          </th>
                          <th className="whitespace-nowrap px-2 py-2 text-right font-medium text-muted-foreground">
                            Net
                          </th>
                          <th className="whitespace-nowrap px-2 py-2 text-right font-medium text-muted-foreground">
                            Tagged
                          </th>
                          <th className="whitespace-nowrap px-2 py-2 text-right font-medium text-muted-foreground">
                            Paid
                          </th>
                          <th className="whitespace-nowrap px-2 py-2 text-right font-medium text-muted-foreground">
                            Outstanding
                          </th>
                          <th className="whitespace-nowrap px-2 py-2 font-medium text-muted-foreground">
                            Deal Date
                          </th>
                          <th className="whitespace-nowrap px-2 py-2 font-medium text-muted-foreground">
                            Policy Date
                          </th>
                          <th className="whitespace-nowrap px-2 py-2 font-medium text-muted-foreground">
                            Payment Date
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {list.map((d) => {
                          const insts = installmentsMap.get(d.id) ?? [];
                          return (
                            <tr key={d.id} className="border-t hover:bg-muted/30">
                              <td className="whitespace-nowrap px-2 py-1.5 font-medium">
                                <Link
                                  href={`/deals/${d.id}`}
                                  className="text-primary hover:underline"
                                >
                                  {d.dealNumber}
                                </Link>
                              </td>
                              <td className="whitespace-nowrap px-2 py-1.5">{d.clientName}</td>
                              <td className="whitespace-nowrap px-2 py-1.5 capitalize">
                                {d.dealType}
                              </td>
                              <td className="whitespace-nowrap px-2 py-1.5">
                                {d.assignedDoName}
                              </td>
                              <td className="whitespace-nowrap px-2 py-1.5">{d.teamLeadName}</td>
                              <td className="whitespace-nowrap px-2 py-1.5">
                                {d.insuranceCompanyName}
                              </td>
                              <td className="whitespace-nowrap px-2 py-1.5">
                                {d.insuranceTypeName}
                              </td>
                              <td className="whitespace-nowrap px-2 py-1.5">
                                {d.stageId ? (stageNameMap.get(d.stageId) ?? "—") : "—"}
                              </td>
                              <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">
                                {fmtPKR(Number(d.grossPremium || 0))}
                              </td>
                              <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">
                                {fmtPKR(Number(d.netPremium || 0))}
                              </td>
                              <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">
                                {fmtPKR(
                                  d.isWon
                                    ? Number(d.taggedPremium || 0) *
                                        planCollectedRatio(insts).toNumber()
                                    : 0,
                                )}
                              </td>
                              <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">
                                {fmtPKR(computeDealPaid(d, insts).toNumber())}
                              </td>
                              <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-amber-700 dark:text-amber-400">
                                {fmtPKR(computeDealOutstanding(d, insts).toNumber())}
                              </td>
                              <td className="whitespace-nowrap px-2 py-1.5">
                                {fmtDate(d.createdAt)}
                              </td>
                              <td className="whitespace-nowrap px-2 py-1.5">
                                {fmtDate(d.policyStartDate)}
                              </td>
                              <td className="whitespace-nowrap px-2 py-1.5">
                                {fmtDate(d.paymentReceiveDate)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {(role === "admin" || role === "management" || role === "accounts" || role === "operation") && staffOptions.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">
              Won vs. Tagged Business (Per User)
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="text-left p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    User
                  </th>
                  <th className="text-right p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Won Deals
                  </th>
                  <th className="text-right p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Won Gross
                  </th>
                  <th className="text-right p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Won Net
                  </th>
                  <th className="text-right p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Tagged Business
                  </th>
                  <th className="text-right p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Target
                  </th>
                  <th className="text-right p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Target %
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(() => {
                  const instByDeal = installments.reduce((m, i) => {
                    const arr = m.get(i.dealId) ?? [];
                    arr.push(i);
                    m.set(i.dealId, arr);
                    return m;
                  }, new Map<string, typeof installments>());

                  const targetByUser = new Map<string, number>();
                  for (const t of userTargets) {
                    const yr = t.periodMonth.slice(0, 4);
                    const mo = Number(t.periodMonth.slice(5, 7));
                    if (selectedYear !== "all" && yr !== selectedYear) continue;
                    if (periodMode === "month" && selectedMonth !== "all" && mo !== Number(selectedMonth)) {
                      continue;
                    }
                    if (periodMode === "quarter" && selectedQuarter !== "all") {
                      const q = Math.floor((mo - 1) / 3) + 1;
                      if (String(q) !== selectedQuarter) continue;
                    }
                    targetByUser.set(
                      t.userId,
                      (targetByUser.get(t.userId) ?? 0) + (Number(t.targetAmount) || 0),
                    );
                  }

                  return staffOptions
                    .map((u) => {
                      const userDeals = filteredDeals.filter((d) => d.assignedDoId === u.value);
                      const um = computeUnifiedFinancialMetrics(
                        userDeals,
                        instByDeal,
                        defaultBasePercentage,
                      );
                      const target = targetByUser.get(u.value) ?? 0;
                      const tagged = Number(um.wonTaggedPremium);
                      const achievementPct = target > 0 ? (tagged / target) * 100 : null;
                      return { u, um, target, achievementPct };
                    })
                    .filter(({ um, target }) => um.wonCount > 0 || Number(um.wonGrossPremium) > 0 || target > 0)
                    .sort((a, b) => {
                      // Rank by target completion % (highest to lowest); users with a target
                      // rank ahead of users with no target set, then tie-break by Tagged Business.
                      if (a.achievementPct !== null && b.achievementPct !== null) {
                        const pctDiff = b.achievementPct - a.achievementPct;
                        if (pctDiff !== 0) return pctDiff;
                      } else if (a.achievementPct !== null) {
                        return -1;
                      } else if (b.achievementPct !== null) {
                        return 1;
                      }
                      const taggedDiff =
                        Number(b.um.wonTaggedPremium) - Number(a.um.wonTaggedPremium);
                      if (taggedDiff !== 0) return taggedDiff;
                      return Number(b.um.wonGrossPremium) - Number(a.um.wonGrossPremium);
                    })
                    .map(({ u, um, target, achievementPct }) => (
                      <tr key={u.value} className="hover:bg-muted/30">
                        <td className="p-3 font-medium">{u.label}</td>
                        <td className="p-3 text-right tabular-nums">{um.wonCount}</td>
                        <td className="p-3 text-right tabular-nums">
                          {fmtPKR(Number(um.wonGrossPremium))}
                        </td>
                        <td className="p-3 text-right tabular-nums">
                          {fmtPKR(Number(um.wonNetPremium))}
                        </td>
                        <td className="p-3 text-right font-semibold tabular-nums">
                          {fmtPKR(Number(um.wonTaggedPremium))}
                        </td>
                        <td className="p-3 text-right tabular-nums text-muted-foreground">
                          {target > 0 ? fmtPKR(target) : "—"}
                        </td>
                        <td className="p-3 text-right tabular-nums">
                          {achievementPct !== null ? (
                            <Badge
                              variant={
                                achievementPct >= 100
                                  ? "success"
                                  : achievementPct >= 50
                                    ? "warning"
                                    : "danger"
                              }
                            >
                              {achievementPct.toFixed(1)}%
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                      </tr>
                    ));
                })()}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
