"use client";

import { useMemo, useRef, useState } from "react";
import Decimal from "decimal.js";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import { fmtDate, fmtPKR } from "@/lib/format";

export interface OpsReportDeal {
  id: string;
  dealNumber: string;
  createdAt: string;
  dealDate: string | null;
  policyStartDate: string | null;
  paymentReceiveDate: string | null;
  notes: string | null;
  assignedDoId: string | null;
  doName: string;
  teamId: string | null;
  teamName: string;
  clientName: string;
  productName: string;
  insurerName: string;
  insurerType: string;
  sourceName: string;
  isWon: boolean;
  isLost: boolean;
  netPremium: string;
  grossPremium: string;
  taggedPremium: string;
  amountReceived: string;
  paymentDestination: string;
  commissionPercentage: string;
  commissionBeforeTax: string;
  commissionTax: string;
  commissionAfterTax: string;
  loading: string;
  marketingBeforeTax: string;
  marketingTax: string;
  marketingAfterTax: string;
  b2bCommission: string;
}

export interface OpsReportEmployee {
  id: string;
  employeeCode: string | null;
  fullName: string;
  teamId: string | null;
  teamName: string;
  yearlyTarget: string | null;
  yearlyTargetYear: number | null;
}

export interface OpsReportTarget {
  userId: string;
  periodMonth: string; // YYYY-MM-01
  targetAmount: string;
}

export interface OpsReportPayroll {
  profileId: string;
  month: number; // 1..12
  year: number;
  netSalary: string;
}

export interface OpsReportReimbursement {
  requestCode?: string;
  employeeName?: string;
  profileId: string;
  date: string; // YYYY-MM-DD
  amount: string;
  status?: string;
}

export interface OpsReportExpense {
  expenseCode: string;
  date: string;
  category: string;
  vendor: string;
  amount: string;
  taxAmount: string;
}

export interface OpsReportExcessPayment {
  id: string;
  dealNumber: string;
  clientName?: string;
  doName: string;
  excessAmount: string;
  disposition: string;
  status?: string;
  notes: string;
  date: string;
}

interface OpsReportsClientProps {
  defaultYear: number;
  defaultMonth: number; // 1..12
  deals: OpsReportDeal[];
  employees: OpsReportEmployee[];
  teams: SearchableOption[];
  targets: OpsReportTarget[];
  payrolls: OpsReportPayroll[];
  reimbursements: OpsReportReimbursement[];
  expenses?: OpsReportExpense[];
  excessPayments?: OpsReportExcessPayment[];
  canViewPayrollCost?: boolean;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function d(v: string | number | null | undefined): Decimal {
  try {
    const x = new Decimal(v ?? 0);
    return x.isFinite() ? x : new Decimal(0);
  } catch {
    return new Decimal(0);
  }
}

function dealEffectiveDate(deal: OpsReportDeal): string {
  return (deal.dealDate || deal.createdAt || "").slice(0, 10);
}

/** Target formula: Net Commission + Net Marketing Budget + Loading + B2B DO Commission */
function sheetIncome(deal: OpsReportDeal): Decimal {
  return d(deal.commissionAfterTax)
    .plus(d(deal.marketingAfterTax))
    .plus(d(deal.loading))
    .plus(d(deal.b2bCommission));
}

export function OpsReportsClient({
  defaultYear,
  defaultMonth,
  deals,
  employees,
  teams,
  targets,
  payrolls,
  reimbursements,
  expenses = [],
  excessPayments = [],
  canViewPayrollCost = true,
}: OpsReportsClientProps) {
  const [activeTab, setActiveTab] = useState<
    "business" | "performance" | "cost" | "excess" | "pnl" | "expenses"
  >("business");
  const [periodMode, setPeriodMode] = useState<"monthly" | "yearly" | "range">("monthly");
  const [year, setYear] = useState<string>(String(defaultYear));
  const [month, setMonth] = useState<string>(String(defaultMonth));
  const [fromDate, setFromDate] = useState<string>(
    `${defaultYear}-${String(defaultMonth).padStart(2, "0")}-01`,
  );
  const [toDate, setToDate] = useState<string>(
    `${defaultYear}-${String(defaultMonth).padStart(2, "0")}-31`,
  );
  const [selectedUserId, setSelectedUserId] = useState<string>("all");
  const [selectedTeamId, setSelectedTeamId] = useState<string>("all");
  const [selectedCompany, setSelectedCompany] = useState<string>("all");
  const [policyModeFilter, setPolicyModeFilter] = useState<"all" | "conventional" | "takaful">("all");
  const [stageFilter, setStageFilter] = useState<"all" | "won" | "open">("all");
  const [businessPage, setBusinessPage] = useState<number>(1);
  const [businessPageSize, setBusinessPageSize] = useState<number>(50);
  const businessScrollRef = useRef<HTMLDivElement>(null);
  const performanceScrollRef = useRef<HTMLDivElement>(null);

  const scrollTable = (ref: React.RefObject<HTMLDivElement | null>, delta: number) => {
    ref.current?.scrollBy({ left: delta, behavior: "smooth" });
  };

  const yearOptions = useMemo<SearchableOption[]>(() => {
    const yrs = new Set<number>([defaultYear - 1, defaultYear, defaultYear + 1]);
    for (const dl of deals) {
      const y = Number(dealEffectiveDate(dl).slice(0, 4));
      if (y > 2000) yrs.add(y);
    }
    return Array.from(yrs)
      .sort((a, b) => b - a)
      .map((y) => ({ value: String(y), label: String(y) }));
  }, [deals, defaultYear]);

  const userOptions = useMemo<SearchableOption[]>(
    () => [
      { value: "all", label: "All Users (Full Report)" },
      ...employees.map((e) => ({
        value: e.id,
        label: e.employeeCode ? `${e.fullName} (${e.employeeCode})` : e.fullName,
      })),
    ],
    [employees],
  );

  const teamOptions = useMemo<SearchableOption[]>(
    () => [{ value: "all", label: "All Teams / Branches" }, ...teams],
    [teams],
  );

  const companyOptions = useMemo<SearchableOption[]>(() => {
    const names = Array.from(
      new Set(deals.map((dl) => dl.insurerName).filter((n) => n && n !== "—")),
    ).sort();
    return [
      { value: "all", label: "All Insurance Companies" },
      ...names.map((n) => ({ value: n, label: n })),
    ];
  }, [deals]);

  const yearNum = Number(year);
  const monthNum = Number(month);

  const inSelectedPeriod = (isoDate: string): boolean => {
    if (!isoDate) return false;
    if (periodMode === "range") {
      if (fromDate && isoDate < fromDate) return false;
      if (toDate && isoDate > toDate) return false;
      return true;
    }
    const y = Number(isoDate.slice(0, 4));
    const m = Number(isoDate.slice(5, 7));
    if (y !== yearNum) return false;
    if (periodMode === "monthly" && m !== monthNum) return false;
    return true;
  };

  // Non-lost deals matching period, user, and team filters (for bifurcation summary)
  const periodScopedDeals = useMemo(() => {
    return deals.filter((dl) => {
      if (dl.isLost) return false;
      if (selectedUserId !== "all" && dl.assignedDoId !== selectedUserId) return false;
      if (selectedTeamId !== "all" && dl.teamId !== selectedTeamId) return false;
      if (selectedCompany !== "all" && dl.insurerName !== selectedCompany) return false;
      if (stageFilter === "won" && !dl.isWon) return false;
      if (stageFilter === "open" && dl.isWon) return false;
      return inSelectedPeriod(dealEffectiveDate(dl));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deals, selectedUserId, selectedTeamId, selectedCompany, stageFilter, periodMode, yearNum, monthNum, fromDate, toDate]);

  // Conventional vs Takaful bifurcation summary across the selected period/user/team
  const modeBifurcation = useMemo(() => {
    const empty = () => ({
      count: 0,
      gross: new Decimal(0),
      net: new Decimal(0),
      income: new Decimal(0),
    });
    const conv = empty();
    const takaful = empty();
    for (const dl of periodScopedDeals) {
      const bucket = dl.insurerType.toLowerCase() === "takaful" ? takaful : conv;
      bucket.count += 1;
      bucket.gross = bucket.gross.plus(d(dl.grossPremium));
      bucket.net = bucket.net.plus(d(dl.netPremium));
      bucket.income = bucket.income.plus(sheetIncome(dl));
    }
    const totalGross = conv.gross.plus(takaful.gross);
    const convPct = totalGross.gt(0) ? conv.gross.div(totalGross).times(100).toNumber() : 0;
    const takafulPct = totalGross.gt(0) ? takaful.gross.div(totalGross).times(100).toNumber() : 0;
    return { conv, takaful, convPct, takafulPct };
  }, [periodScopedDeals]);

  // Non-lost deals matching all filters including Conventional / Takaful
  const filteredDeals = useMemo(() => {
    if (policyModeFilter === "all") return periodScopedDeals;
    return periodScopedDeals.filter((dl) => dl.insurerType.toLowerCase() === policyModeFilter);
  }, [periodScopedDeals, policyModeFilter]);

  // Tab 1: Monthly Business Summary rows
  const businessRows = useMemo(() => {
    return filteredDeals.map((dl, idx) => {
      const net = d(dl.netPremium);
      const gross = d(dl.grossPremium);
      const tagged = d(dl.taggedPremium);
      const rec = d(dl.amountReceived);
      const diff = net.minus(rec);
      const inc = sheetIncome(dl);
      const effIso = dealEffectiveDate(dl);
      const effM = effIso.match(/^(\d{4})-(\d{2})/);
      const dealMonth = effM
        ? `${MONTH_NAMES[Number(effM[2]) - 1] ?? effM[2]} ${effM[1]}`
        : "—";
      return {
        srNo: idx + 1,
        dealMonth,
        stage: dl.isWon ? "Won" : "In Progress",
        creationDate: fmtDate(dl.createdAt),
        description: dl.notes || "—",
        dealId: dl.dealNumber,
        salesAgent: dl.doName,
        team: dl.teamName,
        clientName: dl.clientName,
        product: dl.productName,
        policyStartDate: dl.policyStartDate ? fmtDate(dl.policyStartDate) : "—",
        netPremium: net.toNumber(),
        grossPremium: gross.toNumber(),
        taggedPremium: tagged.toNumber(),
        paymentDate: dl.paymentReceiveDate ? fmtDate(dl.paymentReceiveDate) : "—",
        insurer: dl.insurerName,
        type: dl.insurerType,
        source: dl.sourceName,
        amountReceived: rec.toNumber(),
        difference: diff.toNumber(),
        receivedIn:
          dl.paymentDestination === "insurance_company" ? "Insurance Company" : "Own Account",
        commissionPct: d(dl.commissionPercentage).toNumber(),
        commission: d(dl.commissionBeforeTax).toNumber(),
        taxOnComm: d(dl.commissionTax).toNumber(),
        netCommission: d(dl.commissionAfterTax).toNumber(),
        loading: d(dl.loading).toNumber(),
        marketingBudget: d(dl.marketingBeforeTax).toNumber(),
        taxOnMb: d(dl.marketingTax).toNumber(),
        netMb: d(dl.marketingAfterTax).toNumber(),
        b2bCommission: d(dl.b2bCommission).toNumber(),
        income: inc.toNumber(),
      };
    });
  }, [filteredDeals]);

  // Tab 2: Employee Performance & Targets Summary rows
  const performanceRows = useMemo(() => {
    const scopedEmployees = employees.filter((e) => {
      if (selectedUserId !== "all" && e.id !== selectedUserId) return false;
      if (selectedTeamId !== "all" && e.teamId !== selectedTeamId) return false;
      return true;
    });

    const upToMonth = periodMode === "monthly" ? monthNum : 12;

    return scopedEmployees.map((emp) => {
      const empPeriodDeals = filteredDeals.filter((dl) => dl.assignedDoId === emp.id);
      const empYearDeals = deals.filter(
        (dl) =>
          !dl.isLost &&
          dl.assignedDoId === emp.id &&
          Number(dealEffectiveDate(dl).slice(0, 4)) === yearNum,
      );
      const empYtdDeals = empYearDeals.filter(
        (dl) => Number(dealEffectiveDate(dl).slice(5, 7)) <= upToMonth,
      );

      let net = new Decimal(0);
      let gross = new Decimal(0);
      let tagged = new Decimal(0);
      let comm = new Decimal(0);
      let commTax = new Decimal(0);
      let netComm = new Decimal(0);
      let loading = new Decimal(0);
      let mb = new Decimal(0);
      let mbTax = new Decimal(0);
      let netMb = new Decimal(0);
      let b2b = new Decimal(0);
      let income = new Decimal(0);

      for (const dl of empPeriodDeals) {
        net = net.plus(d(dl.netPremium));
        gross = gross.plus(d(dl.grossPremium));
        tagged = tagged.plus(d(dl.taggedPremium));
        comm = comm.plus(d(dl.commissionBeforeTax));
        commTax = commTax.plus(d(dl.commissionTax));
        netComm = netComm.plus(d(dl.commissionAfterTax));
        loading = loading.plus(d(dl.loading));
        mb = mb.plus(d(dl.marketingBeforeTax));
        mbTax = mbTax.plus(d(dl.marketingTax));
        netMb = netMb.plus(d(dl.marketingAfterTax));
        b2b = b2b.plus(d(dl.b2bCommission));
        income = income.plus(sheetIncome(dl));
      }

      const empYearTargets = targets.filter(
        (t) => t.userId === emp.id && Number(t.periodMonth.slice(0, 4)) === yearNum,
      );
      const sumYearMonthlyTargets = empYearTargets.reduce(
        (s, t) => s.plus(d(t.targetAmount)),
        new Decimal(0),
      );
      const annualTarget =
        emp.yearlyTarget && Number(emp.yearlyTarget) > 0 && emp.yearlyTargetYear === yearNum
          ? d(emp.yearlyTarget)
          : sumYearMonthlyTargets;

      const explicitCurrentMonthTarget = empYearTargets.find(
        (t) => Number(t.periodMonth.slice(5, 7)) === monthNum,
      );
      const monthlyTarget = explicitCurrentMonthTarget
        ? d(explicitCurrentMonthTarget.targetAmount)
        : annualTarget.gt(0)
          ? annualTarget.div(12)
          : new Decimal(0);

      const ytdTarget =
        empYearTargets.length > 0
          ? empYearTargets
              .filter((t) => Number(t.periodMonth.slice(5, 7)) <= upToMonth)
              .reduce((s, t) => s.plus(d(t.targetAmount)), new Decimal(0))
          : monthlyTarget.times(upToMonth);

      const ytdAchieved = empYtdDeals.reduce((s, dl) => s.plus(d(dl.taggedPremium)), new Decimal(0));
      const ytdDeficit = ytdTarget.minus(ytdAchieved);

      const annualAchieved = empYearDeals.reduce(
        (s, dl) => s.plus(d(dl.taggedPremium)),
        new Decimal(0),
      );
      const annualDeficit = annualTarget.minus(annualAchieved);

      const periodTarget = periodMode === "yearly" ? annualTarget : monthlyTarget;
      const achievedPct = periodTarget.gt(0) ? tagged.div(periodTarget).times(100) : new Decimal(0);
      const niPctGp = gross.gt(0) ? income.div(gross).times(100) : new Decimal(0);
      const niPctTp = tagged.gt(0) ? income.div(tagged).times(100) : new Decimal(0);
      const pendingTarget = periodTarget.minus(tagged);

      return {
        empCode: emp.employeeCode || "—",
        employeeName: emp.fullName,
        team: emp.teamName,
        monthlyTarget: periodTarget.toNumber(),
        achievedPct: achievedPct.toNumber(),
        netPremium: net.toNumber(),
        grossPremium: gross.toNumber(),
        taggedPremium: tagged.toNumber(),
        commission: comm.toNumber(),
        taxOnComm: commTax.toNumber(),
        netCommission: netComm.toNumber(),
        loading: loading.toNumber(),
        marketingBudget: mb.toNumber(),
        taxOnMb: mbTax.toNumber(),
        netMb: netMb.toNumber(),
        b2bCommission: b2b.toNumber(),
        income: income.toNumber(),
        niPctGp: niPctGp.toNumber(),
        niPctTp: niPctTp.toNumber(),
        pendingTarget: pendingTarget.toNumber(),
        ytdTarget: ytdTarget.toNumber(),
        ytdAchieved: ytdAchieved.toNumber(),
        ytdDeficit: ytdDeficit.toNumber(),
        annualTarget: annualTarget.toNumber(),
        annualAchieved: annualAchieved.toNumber(),
        annualDeficit: annualDeficit.toNumber(),
      };
    }).sort((a, b) => {
      const rank = (r: {
        monthlyTarget: number;
        annualTarget: number;
        grossPremium: number;
        taggedPremium: number;
        annualAchieved: number;
      }) => {
        if (r.monthlyTarget > 0 || r.annualTarget > 0) return 0; // Tier 1: Assigned targets
        if (r.grossPremium > 0 || r.taggedPremium > 0 || r.annualAchieved > 0) return 1; // Tier 2: Has deals
        return 2; // Tier 3: No deals or targets
      };
      const rankDiff = rank(a) - rank(b);
      if (rankDiff !== 0) return rankDiff;
      if (rank(a) === 0) {
        if (b.achievedPct !== a.achievedPct) return b.achievedPct - a.achievedPct;
        if (b.taggedPremium !== a.taggedPremium) return b.taggedPremium - a.taggedPremium;
        if (b.annualTarget !== a.annualTarget) return b.annualTarget - a.annualTarget;
      } else if (rank(a) === 1) {
        if (b.taggedPremium !== a.taggedPremium) return b.taggedPremium - a.taggedPremium;
        if (b.grossPremium !== a.grossPremium) return b.grossPremium - a.grossPremium;
      }
      return a.employeeName.localeCompare(b.employeeName);
    });
  }, [employees, filteredDeals, deals, targets, selectedUserId, selectedTeamId, yearNum, monthNum, periodMode]);

  // Tab 3: Monthly Cost Breakdown (Jan-Dec) + Employee Target Till Date + Paid Cost %
  const costData = useMemo(() => {
    const allowedEmpIds = new Set(
      employees
        .filter((e) => {
          if (selectedUserId !== "all" && e.id !== selectedUserId) return false;
          if (selectedTeamId !== "all" && e.teamId !== selectedTeamId) return false;
          return true;
        })
        .map((e) => e.id),
    );

    const monthlyRows = MONTH_NAMES.map((name, idx) => {
      const m = idx + 1;
      const salary = payrolls
        .filter((p) => p.year === yearNum && p.month === m && allowedEmpIds.has(p.profileId))
        .reduce((s, p) => s.plus(d(p.netSalary)), new Decimal(0));

      const commission = deals
        .filter(
          (dl) =>
            !dl.isLost &&
            dl.assignedDoId &&
            allowedEmpIds.has(dl.assignedDoId) &&
            Number(dealEffectiveDate(dl).slice(0, 4)) === yearNum &&
            Number(dealEffectiveDate(dl).slice(5, 7)) === m,
        )
        .reduce((s, dl) => s.plus(d(dl.b2bCommission)), new Decimal(0));

      const reimbursement = reimbursements
        .filter(
          (r) =>
            allowedEmpIds.has(r.profileId) &&
            Number(r.date.slice(0, 4)) === yearNum &&
            Number(r.date.slice(5, 7)) === m,
        )
        .reduce((s, r) => s.plus(d(r.amount)), new Decimal(0));

      const total = salary.plus(commission).plus(reimbursement);
      return {
        month: name,
        salary: salary.toNumber(),
        commission: commission.toNumber(),
        reimbursement: reimbursement.toNumber(),
        total: total.toNumber(),
      };
    });

    const totalSalary = monthlyRows.reduce((s, r) => s + r.salary, 0);
    const totalCommission = monthlyRows.reduce((s, r) => s + r.commission, 0);
    const totalReimbursement = monthlyRows.reduce((s, r) => s + r.reimbursement, 0);
    const grandTotalCost = totalSalary + totalCommission + totalReimbursement;

    const totalTaggedTillDate = performanceRows.reduce((s, r) => s + r.ytdAchieved, 0);
    const paidCostPct =
      totalTaggedTillDate > 0 ? (grandTotalCost / totalTaggedTillDate) * 100 : 0;

    return {
      monthlyRows,
      totalSalary,
      totalCommission,
      totalReimbursement,
      grandTotalCost,
      totalTaggedTillDate,
      paidCostPct,
    };
  }, [employees, payrolls, deals, reimbursements, performanceRows, selectedUserId, selectedTeamId, yearNum]);

  const allowedEmpIds = useMemo(
    () =>
      new Set(
        employees
          .filter((e) => {
            if (selectedUserId !== "all" && e.id !== selectedUserId) return false;
            if (selectedTeamId !== "all" && e.teamId !== selectedTeamId) return false;
            return true;
          })
          .map((e) => e.id),
      ),
    [employees, selectedUserId, selectedTeamId],
  );

  const allowedEmpNames = useMemo(
    () =>
      new Set(
        employees
          .filter((e) => allowedEmpIds.has(e.id))
          .map((e) => e.fullName.trim().toLowerCase()),
      ),
    [employees, allowedEmpIds],
  );

  const filteredExpenses = useMemo(
    () => expenses.filter((e) => inSelectedPeriod(e.date)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [expenses, periodMode, yearNum, monthNum, fromDate, toDate],
  );

  const filteredReimbursements = useMemo(
    () =>
      reimbursements.filter(
        (r) => allowedEmpIds.has(r.profileId) && inSelectedPeriod(r.date),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reimbursements, allowedEmpIds, periodMode, yearNum, monthNum, fromDate, toDate],
  );

  const filteredExcessPayments = useMemo(
    () =>
      excessPayments.filter((x) => {
        if (!inSelectedPeriod(x.date)) return false;
        if (selectedUserId === "all" && selectedTeamId === "all") return true;
        return allowedEmpNames.has((x.doName || "").trim().toLowerCase());
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [excessPayments, selectedUserId, selectedTeamId, allowedEmpNames, periodMode, yearNum, monthNum, fromDate, toDate],
  );

  const pnlSummary = useMemo(() => {
    const totalRevenue = filteredDeals.reduce(
      (acc, dl) => acc.plus(dl.isWon ? sheetIncome(dl) : 0),
      new Decimal(0),
    );
    const totalExpenses = filteredExpenses.reduce(
      (acc, e) => acc.plus(d(e.amount)).plus(d(e.taxAmount)),
      new Decimal(0),
    );
    const netProfit = totalRevenue.minus(totalExpenses);
    const byEmp = new Map<
      string,
      { employee: string; wonDeals: number; revenue: Decimal; gross: Decimal }
    >();
    for (const dl of filteredDeals) {
      if (!dl.isWon) continue;
      const key = dl.assignedDoId ?? "unassigned";
      const prev = byEmp.get(key) ?? {
        employee: dl.doName || "Unassigned",
        wonDeals: 0,
        revenue: new Decimal(0),
        gross: new Decimal(0),
      };
      prev.wonDeals += 1;
      prev.revenue = prev.revenue.plus(sheetIncome(dl));
      prev.gross = prev.gross.plus(d(dl.grossPremium));
      byEmp.set(key, prev);
    }
    const empRows = Array.from(byEmp.values())
      .sort((a, b) => b.revenue.comparedTo(a.revenue))
      .map((r) => ({
        employee: r.employee,
        wonDeals: r.wonDeals,
        revenue: r.revenue.toNumber(),
        gross: r.gross.toNumber(),
      }));
    return { totalRevenue, totalExpenses, netProfit, empRows };
  }, [filteredDeals, filteredExpenses]);

  const totalBusinessPages = Math.max(1, Math.ceil(businessRows.length / businessPageSize));
  const safeBusinessPage = Math.min(businessPage, totalBusinessPages);
  const pagedBusinessRows = useMemo(() => {
    const start = (safeBusinessPage - 1) * businessPageSize;
    return businessRows.slice(start, start + businessPageSize);
  }, [businessRows, safeBusinessPage, businessPageSize]);

  const exportConfig = useMemo(() => {
    if (activeTab === "business") {
      return {
        title: "Monthly Business Summary (Deal-wise)",
        filename: `ops-business-summary-${year}-${month}`,
        columns: [
          { header: "Sr. No.", key: "srNo", width: 8 },
          { header: "Month", key: "dealMonth", width: 16 },
          { header: "Stage", key: "stage", width: 14 },
          { header: "Deal Creation Date", key: "creationDate", width: 15 },
          { header: "Description / Remarks", key: "description", width: 22 },
          { header: "Deal ID", key: "dealId", width: 14 },
          { header: "Sales Agent / DO", key: "salesAgent", width: 18 },
          { header: "Team / Branch", key: "team", width: 16 },
          { header: "Client Name", key: "clientName", width: 20 },
          { header: "Insurance Product", key: "product", width: 16 },
          { header: "Policy Start Date", key: "policyStartDate", width: 14 },
          { header: "Net Premium", key: "netPremium", width: 14 },
          { header: "Gross Premium", key: "grossPremium", width: 14 },
          { header: "Tagged Premium", key: "taggedPremium", width: 14 },
          { header: "Payment Date", key: "paymentDate", width: 14 },
          { header: "Insurance Company", key: "insurer", width: 18 },
          { header: "Type", key: "type", width: 14 },
          { header: "Source", key: "source", width: 14 },
          { header: "Amount Received", key: "amountReceived", width: 15 },
          { header: "Difference", key: "difference", width: 14 },
          { header: "Payment Received In", key: "receivedIn", width: 18 },
          { header: "Commission %", key: "commissionPct", width: 13 },
          { header: "Commission", key: "commission", width: 14 },
          { header: "Tax on Commission", key: "taxOnComm", width: 15 },
          { header: "Net Commission", key: "netCommission", width: 14 },
          { header: "Loading", key: "loading", width: 12 },
          { header: "Marketing Budget", key: "marketingBudget", width: 15 },
          { header: "Tax on MB", key: "taxOnMb", width: 12 },
          { header: "Net MB", key: "netMb", width: 12 },
          { header: "B2B DO Commission", key: "b2bCommission", width: 16 },
          { header: "Income", key: "income", width: 14 },
        ],
        rows: businessRows,
      };
    }
    if (activeTab === "performance") {
      return {
        title: "Employee Performance & Targets Summary",
        filename: `ops-employee-performance-${year}-${month}`,
        columns: [
          { header: "Emp. Code", key: "empCode", width: 12 },
          { header: "Employee Name", key: "employeeName", width: 20 },
          { header: "Team / Branch", key: "team", width: 16 },
          { header: "Monthly Target", key: "monthlyTarget", width: 15 },
          { header: "Achieved %", key: "achievedPct", width: 12 },
          { header: "Net Premium", key: "netPremium", width: 14 },
          { header: "Gross Premium", key: "grossPremium", width: 14 },
          { header: "Tagged Premium", key: "taggedPremium", width: 14 },
          { header: "Commission", key: "commission", width: 13 },
          { header: "Tax on Commission", key: "taxOnComm", width: 15 },
          { header: "Net Commission", key: "netCommission", width: 14 },
          { header: "Loading", key: "loading", width: 12 },
          { header: "Marketing Budget", key: "marketingBudget", width: 15 },
          { header: "Tax on MB", key: "taxOnMb", width: 12 },
          { header: "Net MB", key: "netMb", width: 12 },
          { header: "B2B DO Commission", key: "b2bCommission", width: 15 },
          { header: "Income", key: "income", width: 14 },
          { header: "NI % of GP", key: "niPctGp", width: 12 },
          { header: "NI % of TP", key: "niPctTp", width: 12 },
          { header: "Pending Target", key: "pendingTarget", width: 15 },
          { header: "YTD Target", key: "ytdTarget", width: 14 },
          { header: "YTD Achieved", key: "ytdAchieved", width: 14 },
          { header: "YTD Deficit", key: "ytdDeficit", width: 14 },
          { header: "Annual Target", key: "annualTarget", width: 14 },
          { header: "Annual Achieved", key: "annualAchieved", width: 14 },
          { header: "Annual Deficit", key: "annualDeficit", width: 14 },
        ],
        rows: performanceRows,
      };
    }
    if (activeTab === "pnl") {
      return {
        title: "P&L & Revenue by Employee",
        filename: `ops-pnl-revenue-${year}-${month}`,
        columns: [
          { header: "Employee", key: "employee", width: 22 },
          { header: "Won Deals", key: "wonDeals", width: 12 },
          { header: "Revenue (PKR)", key: "revenue", width: 16 },
          { header: "Gross Premium (PKR)", key: "gross", width: 18 },
        ],
        rows: pnlSummary.empRows,
      };
    }
    if (activeTab === "expenses") {
      return {
        title: "Expenses & Reimbursements Report",
        filename: `ops-expenses-reimbursements-${year}-${month}`,
        columns: [
          { header: "Type", key: "type", width: 16 },
          { header: "Code", key: "code", width: 16 },
          { header: "Date", key: "date", width: 14 },
          { header: "Category / Employee", key: "label", width: 22 },
          { header: "Vendor / Status", key: "detail", width: 20 },
          { header: "Amount (PKR)", key: "amount", width: 15 },
          { header: "Tax (PKR)", key: "tax", width: 13 },
        ],
        rows: [
          ...filteredExpenses.map((e) => ({
            type: "Expense",
            code: e.expenseCode,
            date: e.date,
            label: e.category,
            detail: e.vendor,
            amount: Number(e.amount),
            tax: Number(e.taxAmount),
          })),
          ...filteredReimbursements.map((r) => ({
            type: "Reimbursement",
            code: r.requestCode || "—",
            date: r.date,
            label: r.employeeName || "—",
            detail: r.status || "—",
            amount: Number(r.amount),
            tax: 0,
          })),
        ],
      };
    }
    if (activeTab === "excess") {
      return {
        title: "Travel Excess Payments Report",
        filename: `ops-travel-excess-${year}`,
        columns: [
          { header: "Date", key: "date", width: 14 },
          { header: "Deal #", key: "dealNumber", width: 16 },
          { header: "Client", key: "clientName", width: 24 },
          { header: "Sales Agent / DO", key: "doName", width: 20 },
          { header: "Excess Amount (PKR)", key: "excessAmount", width: 18 },
          { header: "Handling", key: "disposition", width: 26 },
          { header: "Status", key: "status", width: 16 },
          { header: "Notes", key: "notes", width: 28 },
        ],
        rows: filteredExcessPayments,
      };
    }
    return {
      title: `Employee Cost & Paid Cost Summary (${year})`,
      filename: `ops-cost-summary-${year}`,
      columns: [
        { header: "Month", key: "month", width: 16 },
        { header: "Salary", key: "salary", width: 16 },
        { header: "Commission", key: "commission", width: 16 },
        { header: "Reimbursement", key: "reimbursement", width: 16 },
        { header: "Total", key: "total", width: 16 },
      ],
      rows: costData.monthlyRows,
    };
  }, [
    activeTab,
    businessRows,
    performanceRows,
    costData.monthlyRows,
    pnlSummary.empRows,
    filteredExpenses,
    filteredReimbursements,
    filteredExcessPayments,
    year,
    month,
  ]);

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Operations Reports</h1>
          <p className="text-sm text-muted-foreground">
            Monthly business summary, employee performance &amp; targets, and cost summary reports.
          </p>
        </div>
        <TableExportButton
          title={exportConfig.title}
          filename={exportConfig.filename}
          columns={exportConfig.columns}
          rows={exportConfig.rows as unknown as Record<string, string | number | null | undefined>[]}
        />
      </div>

      {/* Shared Filters */}
      <Card>
        <CardContent className="p-3.5 flex flex-wrap items-center gap-2.5">
          <Select
            value={periodMode}
            onValueChange={(v) => setPeriodMode(v as "monthly" | "yearly" | "range")}
          >
            <SelectTrigger className="h-9 w-[150px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="monthly">Monthly</SelectItem>
              <SelectItem value="yearly">Full Year</SelectItem>
              <SelectItem value="range">Date to Date</SelectItem>
            </SelectContent>
          </Select>

          {periodMode !== "range" && (
            <div className="w-[110px]">
              <SearchableSelect options={yearOptions} value={year} onValueChange={setYear} />
            </div>
          )}

          {periodMode === "monthly" && (
            <Select value={month} onValueChange={setMonth}>
              <SelectTrigger className="h-9 w-[140px] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTH_NAMES.map((m, idx) => (
                  <SelectItem key={m} value={String(idx + 1)}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {periodMode === "range" && (
            <>
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-9 w-[150px] text-xs"
              />
              <span className="text-xs text-muted-foreground">to</span>
              <Input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-9 w-[150px] text-xs"
              />
            </>
          )}

          <div className="w-[220px]">
            <SearchableSelect
              options={userOptions}
              value={selectedUserId}
              onValueChange={setSelectedUserId}
              placeholder="All Users"
              searchPlaceholder="Search employee..."
            />
          </div>

          <div className="w-[190px]">
            <SearchableSelect
              options={teamOptions}
              value={selectedTeamId}
              onValueChange={setSelectedTeamId}
              placeholder="All Teams"
              searchPlaceholder="Search team..."
            />
          </div>

          <div className="w-[210px]">
            <SearchableSelect
              options={companyOptions}
              value={selectedCompany}
              onValueChange={setSelectedCompany}
              placeholder="All Insurance Companies"
              searchPlaceholder="Search company..."
            />
          </div>

          <Select
            value={policyModeFilter}
            onValueChange={(v) => setPolicyModeFilter(v as "all" | "conventional" | "takaful")}
          >
            <SelectTrigger className="h-9 w-[170px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All (Conv. &amp; Takaful)</SelectItem>
              <SelectItem value="conventional">Conventional Only</SelectItem>
              <SelectItem value="takaful">Takaful Only</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={stageFilter}
            onValueChange={(v) => setStageFilter(v as "all" | "won" | "open")}
          >
            <SelectTrigger className="h-9 w-[145px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Stages</SelectItem>
              <SelectItem value="won">Won Only</SelectItem>
              <SelectItem value="open">Open / In Progress</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* Conventional vs Takaful Bifurcation Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Card className={policyModeFilter === "conventional" ? "border-primary" : ""}>
          <CardContent className="p-3.5 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Conventional ({modeBifurcation.conv.count} deals · {modeBifurcation.convPct.toFixed(1)}%)
              </p>
              <p className="text-lg font-semibold tabular-nums mt-0.5">
                {fmtPKR(modeBifurcation.conv.gross.toNumber())}
                <span className="text-xs font-normal text-muted-foreground ml-1.5">Gross</span>
              </p>
            </div>
            <div className="text-right text-xs tabular-nums space-y-0.5">
              <p className="text-muted-foreground">
                Net: <span className="font-medium text-foreground">{fmtPKR(modeBifurcation.conv.net.toNumber())}</span>
              </p>
              <p className="text-muted-foreground">
                Income: <span className="font-medium text-emerald-600 dark:text-emerald-400">{fmtPKR(modeBifurcation.conv.income.toNumber())}</span>
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className={policyModeFilter === "takaful" ? "border-primary" : ""}>
          <CardContent className="p-3.5 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Takaful ({modeBifurcation.takaful.count} deals · {modeBifurcation.takafulPct.toFixed(1)}%)
              </p>
              <p className="text-lg font-semibold tabular-nums mt-0.5">
                {fmtPKR(modeBifurcation.takaful.gross.toNumber())}
                <span className="text-xs font-normal text-muted-foreground ml-1.5">Gross</span>
              </p>
            </div>
            <div className="text-right text-xs tabular-nums space-y-0.5">
              <p className="text-muted-foreground">
                Net: <span className="font-medium text-foreground">{fmtPKR(modeBifurcation.takaful.net.toNumber())}</span>
              </p>
              <p className="text-muted-foreground">
                Income: <span className="font-medium text-emerald-600 dark:text-emerald-400">{fmtPKR(modeBifurcation.takaful.income.toNumber())}</span>
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(v) =>
          setActiveTab(v as "business" | "performance" | "cost" | "excess" | "pnl" | "expenses")
        }
        className="space-y-4"
      >
        <TabsList className="flex flex-wrap h-auto gap-1 w-full justify-start">
          <TabsTrigger value="business">Monthly Business Summary ({businessRows.length})</TabsTrigger>
          <TabsTrigger value="performance">
            Employee Performance &amp; Targets ({performanceRows.length})
          </TabsTrigger>
          {canViewPayrollCost && (
            <TabsTrigger value="cost">Cost &amp; Paid Cost Summary</TabsTrigger>
          )}
          <TabsTrigger value="pnl">P&amp;L &amp; Revenue by Employee</TabsTrigger>
          <TabsTrigger value="expenses">
            Expenses &amp; Reimbursements ({filteredExpenses.length + filteredReimbursements.length})
          </TabsTrigger>
          <TabsTrigger value="excess">
            Travel Excess Payments ({filteredExcessPayments.length})
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Monthly Business Summary */}
        <TabsContent value="business">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b bg-muted/20 text-xs">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => scrollTable(businessScrollRef, -480)}
                >
                  <ChevronLeft className="h-3.5 w-3.5 mr-1" />
                  Scroll Left
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => scrollTable(businessScrollRef, 480)}
                >
                  Scroll Right
                  <ChevronRight className="h-3.5 w-3.5 ml-1" />
                </Button>
                <span className="text-muted-foreground hidden sm:inline">
                  Tip: Hold Shift + Scroll to pan columns
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground">
                  Showing {businessRows.length === 0 ? 0 : (safeBusinessPage - 1) * businessPageSize + 1}–
                  {Math.min(safeBusinessPage * businessPageSize, businessRows.length)} of {businessRows.length}
                </span>
                <Select
                  value={String(businessPageSize)}
                  onValueChange={(v) => {
                    setBusinessPageSize(Number(v));
                    setBusinessPage(1);
                  }}
                >
                  <SelectTrigger className="h-7 w-[95px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="25">25 / page</SelectItem>
                    <SelectItem value="50">50 / page</SelectItem>
                    <SelectItem value="100">100 / page</SelectItem>
                    <SelectItem value="10000">All rows</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  disabled={safeBusinessPage <= 1}
                  onClick={() => setBusinessPage((p) => Math.max(1, p - 1))}
                >
                  Prev
                </Button>
                <span className="tabular-nums">
                  {safeBusinessPage}/{totalBusinessPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  disabled={safeBusinessPage >= totalBusinessPages}
                  onClick={() => setBusinessPage((p) => Math.min(totalBusinessPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
            <CardContent ref={businessScrollRef} className="p-0 max-h-[65vh] overflow-auto">
              <table className="w-full text-xs min-w-[2100px]">
                <thead className="sticky top-0 z-20 bg-muted border-b text-muted-foreground">
                  <tr>
                    <th className="p-2.5 text-left sticky left-0 z-30 bg-muted">Sr.</th>
                    <th className="p-2.5 text-left">Month</th>
                    <th className="p-2.5 text-left">Creation Date</th>
                    <th className="p-2.5 text-left">Description / Remarks</th>
                    <th className="p-2.5 text-left">Deal ID</th>
                    <th className="p-2.5 text-left">Sales Agent / DO</th>
                    <th className="p-2.5 text-left">Team / Branch</th>
                    <th className="p-2.5 text-left">Client Name</th>
                    <th className="p-2.5 text-left">Product</th>
                    <th className="p-2.5 text-left">Policy Start</th>
                    <th className="p-2.5 text-right">Net Premium</th>
                    <th className="p-2.5 text-right">Gross Premium</th>
                    <th className="p-2.5 text-right">Tagged Premium</th>
                    <th className="p-2.5 text-left">Payment Date</th>
                    <th className="p-2.5 text-left">Insurance Co.</th>
                    <th className="p-2.5 text-left">Type</th>
                    <th className="p-2.5 text-left">Source</th>
                    <th className="p-2.5 text-right">Amt Received</th>
                    <th className="p-2.5 text-right">Difference</th>
                    <th className="p-2.5 text-left">Received In</th>
                    <th className="p-2.5 text-right">Comm %</th>
                    <th className="p-2.5 text-right">Commission</th>
                    <th className="p-2.5 text-right">Tax on Comm</th>
                    <th className="p-2.5 text-right">Net Comm</th>
                    <th className="p-2.5 text-right">Loading</th>
                    <th className="p-2.5 text-right">Mkt Budget</th>
                    <th className="p-2.5 text-right">Tax on MB</th>
                    <th className="p-2.5 text-right">Net MB</th>
                    <th className="p-2.5 text-right">B2B Comm</th>
                    <th className="p-2.5 text-right font-semibold">Income</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {pagedBusinessRows.map((r) => (
                    <tr key={r.dealId} className="hover:bg-muted/30">
                      <td className="p-2.5 tabular-nums sticky left-0 z-10 bg-card">{r.srNo}</td>
                      <td className="p-2.5 whitespace-nowrap">{r.dealMonth}</td>
                      <td className="p-2.5 whitespace-nowrap">{r.creationDate}</td>
                      <td className="p-2.5 max-w-[180px] truncate">{r.description}</td>
                      <td className="p-2.5 font-mono font-medium">{r.dealId}</td>
                      <td className="p-2.5 whitespace-nowrap">{r.salesAgent}</td>
                      <td className="p-2.5 whitespace-nowrap">{r.team}</td>
                      <td className="p-2.5 whitespace-nowrap">{r.clientName}</td>
                      <td className="p-2.5 whitespace-nowrap">{r.product}</td>
                      <td className="p-2.5 whitespace-nowrap">{r.policyStartDate}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.netPremium)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.grossPremium)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.taggedPremium)}</td>
                      <td className="p-2.5 whitespace-nowrap">{r.paymentDate}</td>
                      <td className="p-2.5 whitespace-nowrap">{r.insurer}</td>
                      <td className="p-2.5 whitespace-nowrap">{r.type}</td>
                      <td className="p-2.5 whitespace-nowrap">{r.source}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.amountReceived)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.difference)}</td>
                      <td className="p-2.5 whitespace-nowrap">{r.receivedIn}</td>
                      <td className="p-2.5 text-right tabular-nums">{r.commissionPct.toFixed(2)}%</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.commission)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.taxOnComm)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.netCommission)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.loading)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.marketingBudget)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.taxOnMb)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.netMb)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.b2bCommission)}</td>
                      <td className="p-2.5 text-right tabular-nums font-semibold">{fmtPKR(r.income)}</td>
                    </tr>
                  ))}
                  {businessRows.length === 0 && (
                    <tr>
                      <td colSpan={29} className="p-8 text-center text-muted-foreground">
                        No deals found for the selected filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Employee Performance & Targets */}
        <TabsContent value="performance">
          <Card>
            <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b bg-muted/20 text-xs">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => scrollTable(performanceScrollRef, -480)}
                >
                  <ChevronLeft className="h-3.5 w-3.5 mr-1" />
                  Scroll Left
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => scrollTable(performanceScrollRef, 480)}
                >
                  Scroll Right
                  <ChevronRight className="h-3.5 w-3.5 ml-1" />
                </Button>
              </div>
              <span className="text-muted-foreground">{performanceRows.length} employees</span>
            </div>
            <CardContent ref={performanceScrollRef} className="p-0 max-h-[65vh] overflow-auto">
              <table className="w-full text-xs min-w-[2000px]">
                <thead className="sticky top-0 z-20 bg-muted border-b text-muted-foreground">
                  <tr>
                    <th className="p-2.5 text-left sticky left-0 z-30 bg-muted">Emp. Code</th>
                    <th className="p-2.5 text-left">Employee Name</th>
                    <th className="p-2.5 text-left">Team / Branch</th>
                    <th className="p-2.5 text-right">Target</th>
                    <th className="p-2.5 text-right">Achieved %</th>
                    <th className="p-2.5 text-right">Net Premium</th>
                    <th className="p-2.5 text-right">Gross Premium</th>
                    <th className="p-2.5 text-right">Tagged Premium</th>
                    <th className="p-2.5 text-right">Commission</th>
                    <th className="p-2.5 text-right">Tax on Comm</th>
                    <th className="p-2.5 text-right">Net Comm</th>
                    <th className="p-2.5 text-right">Loading</th>
                    <th className="p-2.5 text-right">Mkt Budget</th>
                    <th className="p-2.5 text-right">Tax on MB</th>
                    <th className="p-2.5 text-right">Net MB</th>
                    <th className="p-2.5 text-right">B2B Comm</th>
                    <th className="p-2.5 text-right">Income</th>
                    <th className="p-2.5 text-right">NI % of GP</th>
                    <th className="p-2.5 text-right">NI % of TP</th>
                    <th className="p-2.5 text-right">Pending Target</th>
                    <th className="p-2.5 text-right">YTD Target</th>
                    <th className="p-2.5 text-right">YTD Achieved</th>
                    <th className="p-2.5 text-right">YTD Deficit</th>
                    <th className="p-2.5 text-right">Annual Target</th>
                    <th className="p-2.5 text-right">Annual Achieved</th>
                    <th className="p-2.5 text-right">Annual Deficit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {performanceRows.map((r) => (
                    <tr key={r.employeeName} className="hover:bg-muted/30">
                      <td className="p-2.5 font-mono sticky left-0 z-10 bg-card">{r.empCode}</td>
                      <td className="p-2.5 font-medium whitespace-nowrap">{r.employeeName}</td>
                      <td className="p-2.5 whitespace-nowrap">{r.team}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.monthlyTarget)}</td>
                      <td className="p-2.5 text-right tabular-nums font-semibold">
                        {r.monthlyTarget > 0 ? `${r.achievedPct.toFixed(1)}%` : "—"}
                      </td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.netPremium)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.grossPremium)}</td>
                      <td className="p-2.5 text-right tabular-nums font-medium">{fmtPKR(r.taggedPremium)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.commission)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.taxOnComm)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.netCommission)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.loading)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.marketingBudget)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.taxOnMb)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.netMb)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.b2bCommission)}</td>
                      <td className="p-2.5 text-right tabular-nums font-semibold">{fmtPKR(r.income)}</td>
                      <td className="p-2.5 text-right tabular-nums">{r.niPctGp.toFixed(2)}%</td>
                      <td className="p-2.5 text-right tabular-nums">{r.niPctTp.toFixed(2)}%</td>
                      <td className="p-2.5 text-right tabular-nums text-rose-600 dark:text-rose-400">
                        {fmtPKR(Math.max(0, r.pendingTarget))}
                      </td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.ytdTarget)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.ytdAchieved)}</td>
                      <td className="p-2.5 text-right tabular-nums text-rose-600 dark:text-rose-400">
                        {fmtPKR(Math.max(0, r.ytdDeficit))}
                      </td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.annualTarget)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtPKR(r.annualAchieved)}</td>
                      <td className="p-2.5 text-right tabular-nums text-rose-600 dark:text-rose-400">
                        {fmtPKR(Math.max(0, r.annualDeficit))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 3: Cost & Paid Cost Summary - payroll figures are Admin/Management only */}
        {canViewPayrollCost && (
        <TabsContent value="cost" className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Card>
              <CardContent className="p-4">
                <div className="text-xs uppercase text-muted-foreground font-semibold">
                  Total Cost ({year})
                </div>
                <div className="text-xl font-semibold tabular-nums mt-1">
                  {fmtPKR(costData.grandTotalCost)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs uppercase text-muted-foreground font-semibold">
                  Tagged Amount Till Date
                </div>
                <div className="text-xl font-semibold tabular-nums mt-1">
                  {fmtPKR(costData.totalTaggedTillDate)}
                </div>
              </CardContent>
            </Card>
            <Card className="sm:col-span-2">
              <CardContent className="p-4">
                <div className="text-xs uppercase text-muted-foreground font-semibold">
                  Paid Cost % (Total Salary + Commission + Reimbursement / Tagged Amount Till Date)
                </div>
                <div className="text-xl font-semibold tabular-nums mt-1 text-primary">
                  {costData.paidCostPct.toFixed(2)}%
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Monthly Cost Summary ({year})</CardTitle>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 border-b text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="p-3 text-left">Month</th>
                    <th className="p-3 text-right">Salary</th>
                    <th className="p-3 text-right">Commission</th>
                    <th className="p-3 text-right">Reimbursement</th>
                    <th className="p-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {costData.monthlyRows.map((r) => (
                    <tr key={r.month} className="hover:bg-muted/30">
                      <td className="p-3 font-medium">{r.month}</td>
                      <td className="p-3 text-right tabular-nums">{fmtPKR(r.salary)}</td>
                      <td className="p-3 text-right tabular-nums">{fmtPKR(r.commission)}</td>
                      <td className="p-3 text-right tabular-nums">{fmtPKR(r.reimbursement)}</td>
                      <td className="p-3 text-right tabular-nums font-semibold">
                        {fmtPKR(r.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-muted/50 border-t font-semibold">
                  <tr>
                    <td className="p-3">Total</td>
                    <td className="p-3 text-right tabular-nums">{fmtPKR(costData.totalSalary)}</td>
                    <td className="p-3 text-right tabular-nums">
                      {fmtPKR(costData.totalCommission)}
                    </td>
                    <td className="p-3 text-right tabular-nums">
                      {fmtPKR(costData.totalReimbursement)}
                    </td>
                    <td className="p-3 text-right tabular-nums">
                      {fmtPKR(costData.grandTotalCost)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Employee Target Till Date Summary</CardTitle>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 border-b uppercase text-muted-foreground">
                  <tr>
                    <th className="p-3 text-left">Employee Name</th>
                    <th className="p-3 text-left">Team / Branch</th>
                    <th className="p-3 text-right">Target Till Date</th>
                    <th className="p-3 text-right">Achieved %</th>
                    <th className="p-3 text-right">Tagged Amount Till Date</th>
                    <th className="p-3 text-right">Pending Target Till Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {performanceRows.map((r) => {
                    const pct = r.ytdTarget > 0 ? (r.ytdAchieved / r.ytdTarget) * 100 : 0;
                    return (
                      <tr key={r.employeeName} className="hover:bg-muted/30">
                        <td className="p-3 font-medium">{r.employeeName}</td>
                        <td className="p-3">{r.team}</td>
                        <td className="p-3 text-right tabular-nums">{fmtPKR(r.ytdTarget)}</td>
                        <td className="p-3 text-right tabular-nums font-semibold">
                          {r.ytdTarget > 0 ? `${pct.toFixed(1)}%` : "—"}
                        </td>
                        <td className="p-3 text-right tabular-nums">{fmtPKR(r.ytdAchieved)}</td>
                        <td className="p-3 text-right tabular-nums text-rose-600 dark:text-rose-400">
                          {fmtPKR(Math.max(0, r.ytdDeficit))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>
        )}

        {/* Tab 4: Travel Excess Payments Report */}
        <TabsContent value="excess">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">
                Travel Excess Payments ({excessPayments.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0 max-h-[65vh] overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-20 bg-muted border-b text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="p-3 text-left">Date</th>
                    <th className="p-3 text-left">Deal #</th>
                    <th className="p-3 text-left">Client</th>
                    <th className="p-3 text-left">Sales Agent / DO</th>
                    <th className="p-3 text-right">Excess Amount</th>
                    <th className="p-3 text-left">Handling</th>
                    <th className="p-3 text-left">Status</th>
                    <th className="p-3 text-left">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredExcessPayments.map((x) => (
                    <tr key={x.id} className="hover:bg-muted/30">
                      <td className="p-3 whitespace-nowrap">{fmtDate(x.date)}</td>
                      <td className="p-3 font-mono font-medium">{x.dealNumber}</td>
                      <td className="p-3 font-medium">{x.clientName || "—"}</td>
                      <td className="p-3">{x.doName}</td>
                      <td className="p-3 text-right tabular-nums font-semibold">
                        {fmtPKR(Number(x.excessAmount))}
                      </td>
                      <td className="p-3">{x.disposition}</td>
                      <td className="p-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                            x.status === "Available"
                              ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                              : x.status === "Adjusted"
                                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                                : "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300"
                          }`}
                        >
                          {x.status || "—"}
                        </span>
                      </td>
                      <td className="p-3 text-muted-foreground">{x.notes}</td>
                    </tr>
                  ))}
                  {filteredExcessPayments.length === 0 && (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-muted-foreground">
                        No travel excess payments match the selected filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 5: P&L Summary & Revenue by Employee */}
        <TabsContent value="pnl" className="space-y-4">
          {(() => {
            const { totalRevenue, totalExpenses, netProfit, empRows } = pnlSummary;
            return (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Card>
                    <CardContent className="p-4">
                      <p className="text-xs uppercase text-muted-foreground">Total Revenue (Won)</p>
                      <p className="text-xl font-semibold tabular-nums mt-1">
                        {fmtPKR(totalRevenue.toNumber())}
                      </p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="p-4">
                      <p className="text-xs uppercase text-muted-foreground">Operational Expenses</p>
                      <p className="text-xl font-semibold tabular-nums mt-1">
                        {fmtPKR(totalExpenses.toNumber())}
                      </p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="p-4">
                      <p className="text-xs uppercase text-muted-foreground">Net Profit</p>
                      <p
                        className={`text-xl font-semibold tabular-nums mt-1 ${
                          netProfit.lt(0)
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-emerald-600 dark:text-emerald-400"
                        }`}
                      >
                        {fmtPKR(netProfit.toNumber())}
                      </p>
                    </CardContent>
                  </Card>
                </div>
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Revenue by Employee</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0 max-h-[65vh] overflow-auto">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 z-20 bg-muted border-b text-xs uppercase text-muted-foreground">
                        <tr>
                          <th className="p-3 text-left">Employee</th>
                          <th className="p-3 text-right">Won Deals</th>
                          <th className="p-3 text-right">Revenue</th>
                          <th className="p-3 text-right">Gross Premium</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {empRows.map((r) => (
                          <tr key={r.employee} className="hover:bg-muted/30">
                            <td className="p-3 font-medium">{r.employee}</td>
                            <td className="p-3 text-right tabular-nums">{r.wonDeals}</td>
                            <td className="p-3 text-right tabular-nums font-semibold">
                              {fmtPKR(r.revenue)}
                            </td>
                            <td className="p-3 text-right tabular-nums">
                              {fmtPKR(r.gross)}
                            </td>
                          </tr>
                        ))}
                        {empRows.length === 0 && (
                          <tr>
                            <td colSpan={4} className="p-8 text-center text-muted-foreground">
                              No won deals in the selected period.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>
              </>
            );
          })()}
        </TabsContent>

        {/* Tab 6: Expenses by Category, Expense Ledger & Reimbursements */}
        <TabsContent value="expenses" className="space-y-4">
          {(() => {
            const catTotals = new Map<string, Decimal>();
            for (const e of filteredExpenses) {
              const total = d(e.amount).plus(d(e.taxAmount));
              catTotals.set(e.category, (catTotals.get(e.category) ?? new Decimal(0)).plus(total));
            }
            return (
              <>
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Expenses by Category</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/50 border-b text-xs uppercase text-muted-foreground">
                        <tr>
                          <th className="p-3 text-left">Category</th>
                          <th className="p-3 text-right">Total (incl. Tax)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {Array.from(catTotals.entries()).map(([cat, total]) => (
                          <tr key={cat} className="hover:bg-muted/30">
                            <td className="p-3 font-medium">{cat}</td>
                            <td className="p-3 text-right tabular-nums font-semibold">
                              {fmtPKR(total.toNumber())}
                            </td>
                          </tr>
                        ))}
                        {catTotals.size === 0 && (
                          <tr>
                            <td colSpan={2} className="p-6 text-center text-muted-foreground">
                              No expenses recorded.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Expense Ledger ({filteredExpenses.length})</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0 max-h-[65vh] overflow-auto">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 z-20 bg-muted border-b text-xs uppercase text-muted-foreground">
                        <tr>
                          <th className="p-3 text-left">Code</th>
                          <th className="p-3 text-left">Date</th>
                          <th className="p-3 text-left">Category</th>
                          <th className="p-3 text-left">Vendor</th>
                          <th className="p-3 text-right">Amount</th>
                          <th className="p-3 text-right">Tax</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {filteredExpenses.map((e, i) => (
                          <tr key={`${e.expenseCode}-${i}`} className="hover:bg-muted/30">
                            <td className="p-3 font-mono">{e.expenseCode}</td>
                            <td className="p-3 whitespace-nowrap">{fmtDate(e.date)}</td>
                            <td className="p-3">{e.category}</td>
                            <td className="p-3 text-muted-foreground">{e.vendor}</td>
                            <td className="p-3 text-right tabular-nums">
                              {fmtPKR(Number(e.amount))}
                            </td>
                            <td className="p-3 text-right tabular-nums">
                              {fmtPKR(Number(e.taxAmount))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      Reimbursements ({filteredReimbursements.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0 max-h-[65vh] overflow-auto">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 z-20 bg-muted border-b text-xs uppercase text-muted-foreground">
                        <tr>
                          <th className="p-3 text-left">Code</th>
                          <th className="p-3 text-left">Employee</th>
                          <th className="p-3 text-left">Date</th>
                          <th className="p-3 text-right">Amount</th>
                          <th className="p-3 text-left">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {filteredReimbursements.map((r, i) => (
                          <tr key={`${r.requestCode ?? r.profileId}-${i}`} className="hover:bg-muted/30">
                            <td className="p-3 font-mono">{r.requestCode || "—"}</td>
                            <td className="p-3">{r.employeeName || "—"}</td>
                            <td className="p-3 whitespace-nowrap">{fmtDate(r.date)}</td>
                            <td className="p-3 text-right tabular-nums font-semibold">
                              {fmtPKR(Number(r.amount))}
                            </td>
                            <td className="p-3 capitalize">{r.status || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>
              </>
            );
          })()}
        </TabsContent>
      </Tabs>
    </div>
  );
}
