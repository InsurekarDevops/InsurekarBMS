"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import { Breadcrumbs } from "@/components/shared/Breadcrumbs";
import { EmptyState } from "@/components/shared/EmptyState";
import {
  addLoanOrPerkAction,
  advanceExpenseStatusAction,
  createQueryLogAction,
  markAttendanceAction,
  resolveQueryLogAction,
  savePerformanceReviewAction,
  submitAssetRequestAction,
  submitExpenseAction,
  updateAssetRequestStatusAction,
  upsertEmployeeProfileAction,
} from "@/actions/hrms.actions";
import { fmtDate, fmtDateTime, fmtPKR } from "@/lib/format";
import { toast } from "sonner";
import {
  AlertTriangle,
  Award,
  Boxes,
  CalendarClock,
  Download,
  FileText,
  HandCoins,
  LifeBuoy,
  Pencil,
  Plus,
  Receipt,
  Search,
  Users,
} from "lucide-react";

export type HrmsSection =
  | "employees"
  | "expenses"
  | "attendance"
  | "payroll"
  | "asset-requests"
  | "performance"
  | "queries";

export interface HrmsEmployeeRow {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  designation: string | null;
  employeeCode: string | null;
  department: string | null;
  cnicNumber: string | null;
  cnicExpiryDate: string | null;
  baseSalary: string;
  docCount: number;
}

export interface HrmsClientProps {
  section: HrmsSection;
  role: "admin" | "management" | "team_lead" | "do";
  currentUserId: string;
  employees: HrmsEmployeeRow[];
  dependents: {
    id: string;
    profileId: string;
    employeeName: string;
    fullName: string;
    relationship: string;
    isNominee: boolean;
    nomineeSharePct: string | null;
    phone: string | null;
  }[];
  expenses: {
    id: string;
    profileId: string;
    employeeName: string;
    expenseType: string;
    projectTag: string;
    amount: string;
    description: string | null;
    status: string;
    createdAt: string;
  }[];
  attendance: {
    id: string;
    profileId: string;
    employeeName: string;
    attendanceDate: string;
    checkInTime: string | null;
    status: string;
    notes: string | null;
    markedByName: string | null;
    createdAt: string;
  }[];
  loansPerks: {
    id: string;
    profileId: string;
    employeeName: string;
    entryType: string;
    title: string;
    amount: string;
    monthlyDeduction: string;
    remainingBalance: string;
    notes: string | null;
  }[];
  assetRequests: {
    id: string;
    profileId: string;
    employeeName: string;
    assetCategory: string;
    assetCode: string | null;
    serialNumber: string | null;
    imeiNumber: string | null;
    chassisNumber: string | null;
    registrationNumber: string | null;
    justification: string;
    urgency: string;
    status: string;
    createdAt: string;
  }[];
  reviews: {
    id: string;
    profileId: string;
    employeeName: string;
    quarter: string;
    reviewYear: number;
    kpis: unknown;
    okrs: unknown;
    overallScore: string;
    reviewerNotes: string | null;
  }[];
  queries: {
    id: string;
    employeeName: string;
    subject: string;
    category: string;
    priority: string;
    status: string;
    createdAt: string;
    resolvedAt: string | null;
  }[];
}

const SECTION_META: Record<HrmsSection, { title: string; subtitle: string; cta?: string }> = {
  employees: {
    title: "Employees",
    subtitle: "Manage employee records, documents, CNIC expiry dates, and dependents.",
  },
  expenses: {
    title: "Expense Management",
    subtitle:
      "Track employee advances and reimbursements from project submission to Accounts settlement.",
    cta: "Submit Expense",
  },
  attendance: {
    title: "Attendance",
    subtitle: "Daily attendance records across present, leave, and half-day statuses.",
    cta: "Mark Attendance",
  },
  payroll: {
    title: "Loans & Perks",
    subtitle: "Employee loans, recurring perks, and salary adjustment notes.",
    cta: "Add Loan or Perk",
  },
  "asset-requests": {
    title: "Asset Requests",
    subtitle: "Submit and approve employee equipment and vehicle requests.",
    cta: "Request Asset",
  },
  performance: {
    title: "Performance Matrix",
    subtitle: "Quarterly KPIs, OKRs, and evaluation scores by employee.",
    cta: "Log Evaluation",
  },
  queries: {
    title: "Query Tracking",
    subtitle: "Internal employee queries and resolution turnaround times.",
    cta: "Log Query",
  },
};

function formatAssetIdentifiers(r: {
  assetCode: string | null;
  serialNumber: string | null;
  imeiNumber: string | null;
  chassisNumber: string | null;
  registrationNumber: string | null;
}) {
  return (
    [
      r.assetCode,
      r.serialNumber ? `Serial: ${r.serialNumber}` : "",
      r.imeiNumber ? `IMEI: ${r.imeiNumber}` : "",
      r.chassisNumber ? `Chassis: ${r.chassisNumber}` : "",
      r.registrationNumber ? `Reg: ${r.registrationNumber}` : "",
    ]
      .filter(Boolean)
      .join(" · ") || "—"
  );
}

function formatResolutionTime(createdAt: string, resolvedAt: string | null) {
  if (!resolvedAt) return "Open";
  const diffMin = Math.max(
    1,
    Math.round((new Date(resolvedAt).getTime() - new Date(createdAt).getTime()) / 60000),
  );
  if (diffMin < 60) return `${diffMin}m`;
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return `${hrs}h ${mins}m`;
}

function StatusChip({ value }: { value: string }) {
  const clean = value.replace(/_/g, " ");
  const isPositive =
    value === "present" ||
    value === "approved" ||
    value === "accounts_settled" ||
    value === "resolved" ||
    value === "fulfilled";
  const isNegative = value === "absent" || value === "rejected";
  const isWarning =
    value === "pending" ||
    value === "submitted" ||
    value === "open" ||
    value === "half_day" ||
    value === "leave";

  const tone = isPositive
    ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-400"
    : isNegative
      ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-400"
      : isWarning
        ? "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-400"
        : "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300";

  return (
    <Badge variant="outline" className={`text-[11px] font-medium capitalize ${tone}`}>
      {clean}
    </Badge>
  );
}

export function HrmsClient({
  section,
  role,
  currentUserId,
  employees,
  dependents,
  expenses,
  attendance,
  loansPerks,
  assetRequests,
  reviews,
  queries,
}: HrmsClientProps) {
  const router = useRouter();
  const isManagerOrAdmin = role === "admin" || role === "management";
  const isTlOrAbove = isManagerOrAdmin || role === "team_lead";

  const [search, setSearch] = React.useState("");
  const [modalOpen, setModalOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  // Edit Employee Modal State
  const [editingEmp, setEditingEmp] = React.useState<HrmsEmployeeRow | null>(null);
  const [empName, setEmpName] = React.useState("");
  const [empPhone, setEmpPhone] = React.useState("");
  const [empDesig, setEmpDesig] = React.useState("");
  const [empCode, setEmpCode] = React.useState("");
  const [empDept, setEmpDept] = React.useState("");
  const [empCnic, setEmpCnic] = React.useState("");
  const [empCnicExpiry, setEmpCnicExpiry] = React.useState("");
  const [empSalary, setEmpSalary] = React.useState("0");

  // Modal States for Other Sections
  const [expEmpId, setExpEmpId] = React.useState(employees[0]?.id ?? currentUserId);
  const [expType, setExpType] = React.useState<"advance" | "reimbursement">("reimbursement");
  const [expProject, setExpProject] = React.useState("");
  const [expAmount, setExpAmount] = React.useState("");
  const [expDesc, setExpDesc] = React.useState("");
  const [settleTarget, setSettleTarget] = React.useState<{
    id: string;
    employeeName: string;
    amount: string;
    projectTag: string;
  } | null>(null);
  const [settleAdjAmount, setSettleAdjAmount] = React.useState("");
  const [settleNotes, setSettleNotes] = React.useState("");

  const [attEmpId, setAttEmpId] = React.useState(currentUserId || employees[0]?.id || "");
  const [attDate, setAttDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [attTime, setAttTime] = React.useState(new Date().toTimeString().slice(0, 5));
  const [attStatus, setAttStatus] = React.useState<"present" | "absent" | "leave" | "half_day">(
    "present",
  );
  const [attNotes, setAttNotes] = React.useState("");
  const [attMonth, setAttMonth] = React.useState(String(new Date().getMonth()));
  const [attYear, setAttYear] = React.useState(String(new Date().getFullYear()));
  const [attUserFilter, setAttUserFilter] = React.useState("all");
  const [attView, setAttView] = React.useState<"month" | "list">("month");
  const [attExporting, setAttExporting] = React.useState<"csv" | "pdf" | null>(null);

  const [lpEmpId, setLpEmpId] = React.useState(employees[0]?.id ?? "");
  const [lpType, setLpType] = React.useState<"loan" | "perk">("perk");
  const [lpTitle, setLpTitle] = React.useState("");
  const [lpAmount, setLpAmount] = React.useState("");
  const [lpNotes, setLpNotes] = React.useState("");

  const [arCat, setArCat] = React.useState<"phone" | "laptop" | "car" | "bike" | "other">("laptop");
  const [arJust, setArJust] = React.useState("");
  const [arCode, setArCode] = React.useState("");
  const [arSerial, setArSerial] = React.useState("");
  const [arImei, setArImei] = React.useState("");
  const [arChassis, setArChassis] = React.useState("");
  const [arReg, setArReg] = React.useState("");

  const [prEmpId, setPrEmpId] = React.useState(employees[0]?.id ?? "");
  const [prQuarter, setPrQuarter] = React.useState<"Q1" | "Q2" | "Q3" | "Q4">("Q1");
  const [prKpi, setPrKpi] = React.useState("");
  const [prOkr, setPrOkr] = React.useState("");
  const [prScore, setPrScore] = React.useState("85");

  const [qSubject, setQSubject] = React.useState("");
  const [qPriority, setQPriority] = React.useState<"low" | "medium" | "high" | "urgent">("medium");

  const empOptions: SearchableOption[] = React.useMemo(
    () =>
      employees.map((e) => ({
        value: e.id,
        label: e.fullName,
        sublabel: e.designation ?? undefined,
      })),
    [employees],
  );

  // CNIC Expiry Alerts (within 30 days)
  const cnicAlerts = React.useMemo(() => {
    const now = Date.now();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    return employees.filter((e) => {
      if (!e.cnicExpiryDate) return false;
      const exp = new Date(e.cnicExpiryDate).getTime();
      return exp - now <= thirtyDaysMs;
    });
  }, [employees]);

  const openEditEmployee = (e: HrmsEmployeeRow) => {
    setEditingEmp(e);
    setEmpName(e.fullName);
    setEmpPhone(e.phone ?? "");
    setEmpDesig(e.designation ?? "");
    setEmpCode(e.employeeCode ?? "");
    setEmpDept(e.department ?? "");
    setEmpCnic(e.cnicNumber ?? "");
    setEmpCnicExpiry(e.cnicExpiryDate ?? "");
    setEmpSalary(e.baseSalary || "0");
  };

  const runAction = async (
    fn: () => Promise<{ error?: string }>,
    msg: string,
    closeModals = true,
  ) => {
    setBusy(true);
    const res = await fn();
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return false;
    }
    toast.success(msg);
    if (closeModals) {
      setModalOpen(false);
      setEditingEmp(null);
    }
    router.refresh();
    return true;
  };

  const meta = SECTION_META[section];
  const q = search.trim().toLowerCase();

  const attEditingRecord =
    attendance.find(
      (a) =>
        a.profileId === (isTlOrAbove ? attEmpId : currentUserId) && a.attendanceDate === attDate,
    ) ?? null;

  const attLockedForCaller = Boolean(attEditingRecord) && !isManagerOrAdmin;

  const canTriggerCta =
    section === "expenses" ||
    section === "asset-requests" ||
    section === "queries" ||
    section === "attendance" ||
    (section === "performance" && isTlOrAbove) ||
    (section === "payroll" && isManagerOrAdmin);

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: "HRMS", href: "/hrms/employees" }, { label: meta.title }]} />

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">{meta.title}</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{meta.subtitle}</p>
        </div>
        {meta.cta && canTriggerCta && (
          <Button
            onClick={() => {
              if (section === "attendance") {
                const now = new Date();
                const today = now.toISOString().slice(0, 10);
                if (
                  !isManagerOrAdmin &&
                  attendance.some(
                    (a) => a.profileId === currentUserId && a.attendanceDate === today,
                  )
                ) {
                  toast.error(
                    "Your attendance is already marked for today. Only Management or Admin can change it.",
                  );
                  return;
                }
                setAttEmpId(currentUserId || employees[0]?.id || "");
                setAttDate(today);
                setAttTime(now.toTimeString().slice(0, 5));
                setAttNotes("");
                setAttStatus("present");
              }
              setModalOpen(true);
            }}
            className="shrink-0"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            {meta.cta}
          </Button>
        )}
      </div>

      {/* 30-Day CNIC Expiry Alert Banner */}
      {section === "employees" && cnicAlerts.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/80 dark:border-amber-800/60 dark:bg-amber-950/40 p-4 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <p className="font-semibold text-amber-800 dark:text-amber-300">
              CNIC Expiry Alert (Within 30 Days)
            </p>
            <p className="text-amber-700 dark:text-amber-200/80">
              {cnicAlerts.map((e) => `${e.fullName} (${fmtDate(e.cnicExpiryDate!)})`).join(" · ")}
            </p>
          </div>
        </div>
      )}

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`Search ${meta.title.toLowerCase()}...`}
          className="pl-9 h-10 rounded-lg"
        />
      </div>

      {/* SECTION 1: EMPLOYEES */}
      {section === "employees" &&
        (() => {
          const rows = employees.filter(
            (e) =>
              !q ||
              e.fullName.toLowerCase().includes(q) ||
              e.email.toLowerCase().includes(q) ||
              (e.department ?? "").toLowerCase().includes(q) ||
              (e.employeeCode ?? "").toLowerCase().includes(q),
          );
          return (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs font-medium text-muted-foreground">Employees in Scope</p>
                    <p className="text-2xl font-semibold tracking-tight tabular-nums mt-1">
                      {employees.length}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs font-medium text-muted-foreground">Uploaded Documents</p>
                    <p className="text-2xl font-semibold tracking-tight tabular-nums mt-1">
                      {employees.reduce((s, e) => s + e.docCount, 0)}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs font-medium text-muted-foreground">
                      CNIC Expiring (&le; 30 Days)
                    </p>
                    <p className="text-2xl font-semibold tracking-tight tabular-nums mt-1 text-amber-600 dark:text-amber-400">
                      {cnicAlerts.length}
                    </p>
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardContent className="p-0 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 text-muted-foreground border-b">
                      <tr>
                        <th className="text-left py-3 px-4 font-medium">Employee</th>
                        <th className="text-left py-3 px-4 font-medium">Code &amp; Department</th>
                        <th className="text-left py-3 px-4 font-medium">CNIC &amp; Expiry</th>
                        <th className="text-left py-3 px-4 font-medium">Dependents</th>
                        <th className="text-right py-3 px-4 font-medium">Documents</th>
                        {isManagerOrAdmin && (
                          <th className="text-right py-3 px-4 font-medium">Base Salary</th>
                        )}
                        <th className="text-right py-3 px-4 font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {rows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-4">
                            <EmptyState
                              icon={Users}
                              title="No employees match your search"
                              description="Try searching by employee name, email, code, or department."
                              actionLabel={q ? "Clear search" : undefined}
                              onAction={() => setSearch("")}
                            />
                          </td>
                        </tr>
                      ) : (
                        rows.map((e) => {
                          const empDeps = dependents.filter((d) => d.profileId === e.id);
                          const canOpenDocs = isManagerOrAdmin || e.id === currentUserId;
                          return (
                            <tr key={e.id} className="hover:bg-muted/30 transition-colors">
                              <td className="py-3.5 px-4">
                                <div className="font-semibold text-foreground">{e.fullName}</div>
                                <div className="text-[11px] text-muted-foreground mt-0.5">
                                  {e.designation || e.email}
                                  {e.phone ? ` · ${e.phone}` : ""}
                                </div>
                              </td>
                              <td className="py-3.5 px-4 text-muted-foreground">
                                <span className="font-medium text-foreground">
                                  {e.employeeCode || "—"}
                                </span>
                                {e.department ? ` · ${e.department}` : ""}
                              </td>
                              <td className="py-3.5 px-4 tabular-nums">
                                <div>{e.cnicNumber || "—"}</div>
                                {e.cnicExpiryDate && (
                                  <div className="text-[11px] text-muted-foreground mt-0.5">
                                    Exp: {fmtDate(e.cnicExpiryDate)}
                                  </div>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-muted-foreground">
                                {empDeps.length === 0
                                  ? "—"
                                  : empDeps
                                      .map(
                                        (d) =>
                                          `${d.fullName} (${d.relationship}${d.isNominee ? " · Nominee" : ""})`,
                                      )
                                      .join(", ")}
                              </td>
                              <td className="py-3.5 px-4 text-right tabular-nums">
                                <Badge variant="outline" className="text-[11px]">
                                  {e.docCount} files
                                </Badge>
                              </td>
                              {isManagerOrAdmin && (
                                <td className="py-3.5 px-4 text-right font-medium tabular-nums">
                                  {fmtPKR(Number(e.baseSalary || 0))}
                                </td>
                              )}
                              <td className="py-3.5 px-4 text-right">
                                <div className="inline-flex items-center gap-1">
                                  {isManagerOrAdmin && (
                                    <Button
                                      size="icon"
                                      variant="ghost"
                                      title="Edit employee details"
                                      onClick={() => openEditEmployee(e)}
                                    >
                                      <Pencil className="h-4 w-4 text-muted-foreground" />
                                    </Button>
                                  )}
                                  {canOpenDocs && (
                                    <Button
                                      asChild
                                      size="sm"
                                      variant="outline"
                                      className="h-8 text-xs gap-1.5"
                                    >
                                      <Link href={`/hrms/employees/${e.id}`}>
                                        <FileText className="h-3.5 w-3.5" />
                                        Profile &amp; Docs
                                      </Link>
                                    </Button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            </>
          );
        })()}

      {/* SECTION 2: EXPENSES */}
      {section === "expenses" &&
        (() => {
          const rows = expenses.filter(
            (ex) =>
              !q ||
              ex.employeeName.toLowerCase().includes(q) ||
              ex.projectTag.toLowerCase().includes(q) ||
              ex.expenseType.toLowerCase().includes(q),
          );
          const totalAll = rows.reduce((s, r) => s + Number(r.amount || 0), 0);
          const totalAdvance = rows
            .filter((r) => r.expenseType === "advance")
            .reduce((s, r) => s + Number(r.amount || 0), 0);
          const totalReimb = rows
            .filter((r) => r.expenseType === "reimbursement")
            .reduce((s, r) => s + Number(r.amount || 0), 0);
          const totalSettled = rows
            .filter((r) => r.status === "accounts_settled")
            .reduce((s, r) => s + Number(r.amount || 0), 0);

          const exportSummaryCsv = () => {
            const headers = [
              "Employee",
              "Expense Type",
              "Project / Account Tag",
              "Date",
              "Amount (PKR)",
              "Approval Status",
              "Description",
            ];
            const csvRows = [
              headers.join(","),
              ...rows.map((r) =>
                [
                  `"${r.employeeName.replace(/"/g, '""')}"`,
                  r.expenseType,
                  `"${r.projectTag.replace(/"/g, '""')}"`,
                  fmtDate(r.createdAt),
                  r.amount,
                  r.status,
                  `"${(r.description ?? "").replace(/"/g, '""')}"`,
                ].join(","),
              ),
            ].join("\n");
            const blob = new Blob([csvRows], { type: "text/csv;charset=utf-8;" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `expense-summary-report-${new Date().toISOString().slice(0, 10)}.csv`;
            a.click();
            URL.revokeObjectURL(url);
          };

          return (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs font-medium text-muted-foreground">Total Expenses</p>
                    <p className="text-2xl font-semibold tracking-tight tabular-nums mt-1">
                      {fmtPKR(totalAll)}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs font-medium text-muted-foreground">Advances</p>
                    <p className="text-2xl font-semibold tracking-tight tabular-nums mt-1">
                      {fmtPKR(totalAdvance)}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs font-medium text-muted-foreground">Reimbursements</p>
                    <p className="text-2xl font-semibold tracking-tight tabular-nums mt-1">
                      {fmtPKR(totalReimb)}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-5 flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-muted-foreground">
                        Settled in Accounts
                      </p>
                      <p className="text-2xl font-semibold tracking-tight tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
                        {fmtPKR(totalSettled)}
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs gap-1.5"
                      onClick={exportSummaryCsv}
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export Report
                    </Button>
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardContent className="p-0 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 text-muted-foreground border-b">
                      <tr>
                        <th className="text-left py-3 px-4 font-medium">Employee</th>
                        <th className="text-left py-3 px-4 font-medium">Type</th>
                        <th className="text-left py-3 px-4 font-medium">Project / Account</th>
                        <th className="text-left py-3 px-4 font-medium">Date</th>
                        <th className="text-right py-3 px-4 font-medium">Amount</th>
                        <th className="text-left py-3 px-4 font-medium">Approval Stage</th>
                        {isTlOrAbove && (
                          <th className="text-right py-3 px-4 font-medium">Action</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {rows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-4">
                            <EmptyState
                              icon={Receipt}
                              title="No expenses recorded"
                              description="Submit an advance or project reimbursement to start the approval flow."
                              actionLabel="Submit Expense"
                              onAction={() => setModalOpen(true)}
                            />
                          </td>
                        </tr>
                      ) : (
                        rows.map((ex) => (
                          <tr key={ex.id} className="hover:bg-muted/30 transition-colors">
                            <td className="py-3.5 px-4 font-semibold">{ex.employeeName}</td>
                            <td className="py-3.5 px-4 capitalize">{ex.expenseType}</td>
                            <td className="py-3.5 px-4">
                              <div className="font-medium">{ex.projectTag}</div>
                              {ex.description && (
                                <div className="text-[11px] text-muted-foreground truncate max-w-xs">
                                  {ex.description}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-muted-foreground whitespace-nowrap">
                              {fmtDate(ex.createdAt)}
                            </td>
                            <td className="py-3.5 px-4 text-right font-semibold tabular-nums">
                              {fmtPKR(Number(ex.amount))}
                            </td>
                            <td className="py-3.5 px-4">
                              <StatusChip value={ex.status} />
                            </td>
                            {isTlOrAbove && (
                              <td className="py-3.5 px-4 text-right space-x-1.5">
                                {ex.status === "submitted" && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 text-xs"
                                    onClick={() =>
                                      runAction(
                                        () =>
                                          advanceExpenseStatusAction({
                                            expenseId: ex.id,
                                            nextStatus: "line_manager_approved",
                                          }),
                                        "Approved by Line Manager.",
                                        false,
                                      )
                                    }
                                  >
                                    LM Approve
                                  </Button>
                                )}
                                {ex.status === "line_manager_approved" && isManagerOrAdmin && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 text-xs"
                                    onClick={() =>
                                      runAction(
                                        () =>
                                          advanceExpenseStatusAction({
                                            expenseId: ex.id,
                                            nextStatus: "admin_ops_approved",
                                          }),
                                        "Approved by Admin/Ops.",
                                        false,
                                      )
                                    }
                                  >
                                    Admin/Ops Approve
                                  </Button>
                                )}
                                {ex.status === "admin_ops_approved" && isManagerOrAdmin && (
                                  <Button
                                    size="sm"
                                    className="h-7 text-xs"
                                    onClick={() => {
                                      setSettleTarget({
                                        id: ex.id,
                                        employeeName: ex.employeeName,
                                        amount: ex.amount,
                                        projectTag: ex.projectTag,
                                      });
                                      setSettleAdjAmount(ex.amount);
                                      setSettleNotes("");
                                    }}
                                  >
                                    Tag &amp; Adjust (Accounts)
                                  </Button>
                                )}
                              </td>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            </>
          );
        })()}

      {/* SECTION 3: ATTENDANCE */}
      {section === "attendance" &&
        (() => {
          const MONTH_LABELS = [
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
          const monthIdx = Number(attMonth);
          const yearNum = Number(attYear);
          const daysInMonth = new Date(yearNum, monthIdx + 1, 0).getDate();
          const pad2 = (n: number) => String(n).padStart(2, "0");
          const monthPrefix = `${yearNum}-${pad2(monthIdx + 1)}-`;
          const todayIso = new Date().toISOString().slice(0, 10);
          const yearOptions = Array.from(
            new Set([
              String(new Date().getFullYear()),
              ...attendance.map((a) => a.attendanceDate.slice(0, 4)),
            ]),
          ).sort((a, b) => Number(b) - Number(a));

          const scopedEmployees =
            attUserFilter === "all" ? employees : employees.filter((e) => e.id === attUserFilter);
          const monthRows = attendance.filter(
            (a) =>
              a.attendanceDate.startsWith(monthPrefix) &&
              (attUserFilter === "all" || a.profileId === attUserFilter),
          );
          const recordMap = new Map(
            monthRows.map((a) => [`${a.profileId}|${a.attendanceDate}`, a]),
          );
          const counts = { present: 0, absent: 0, leave: 0, half_day: 0 };
          for (const a of monthRows) {
            if (a.status in counts) {
              counts[a.status as keyof typeof counts] += 1;
            }
          }

          const rows = monthRows.filter(
            (a) =>
              !q || a.employeeName.toLowerCase().includes(q) || a.status.toLowerCase().includes(q),
          );

          const cellTone = (status: string | undefined) => {
            if (status === "present")
              return "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100";
            if (status === "absent")
              return "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100";
            if (status === "leave")
              return "bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100";
            if (status === "half_day")
              return "bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100";
            return "bg-white text-muted-foreground border-slate-200 hover:border-primary/40 hover:bg-muted/40";
          };
          const statusLetter = (status: string | undefined) =>
            status === "present"
              ? "P"
              : status === "absent"
                ? "A"
                : status === "leave"
                  ? "L"
                  : status === "half_day"
                    ? "H"
                    : "·";

          const openMark = (empId: string, dateStr: string) => {
            const rec = recordMap.get(`${empId}|${dateStr}`);
            if (rec && !isManagerOrAdmin) {
              toast.error(
                "Attendance already marked. Only Management or Admin can change a marked day.",
              );
              return;
            }
            setAttEmpId(empId);
            setAttDate(dateStr);
            setAttStatus((rec?.status as "present" | "absent" | "leave" | "half_day") ?? "present");
            setAttTime(rec?.checkInTime?.slice(0, 5) ?? new Date().toTimeString().slice(0, 5));
            setAttNotes(rec?.notes ?? "");
            setModalOpen(true);
          };

          const dayNumbers = Array.from({ length: daysInMonth }, (_, i) => i + 1);
          const monthLabel = `${MONTH_LABELS[monthIdx]} ${yearNum}`;
          const fileBase = `attendance-${yearNum}-${pad2(monthIdx + 1)}`;
          const scopeLabel =
            attUserFilter === "all"
              ? "All employees in scope"
              : (employees.find((e) => e.id === attUserFilter)?.fullName ?? "Employee");

          const buildExportRows = () =>
            scopedEmployees.map((emp) => {
              const totals = { present: 0, absent: 0, leave: 0, half_day: 0 };
              const perDay = dayNumbers.map((day) => {
                const rec = recordMap.get(`${emp.id}|${monthPrefix}${pad2(day)}`);
                if (rec && rec.status in totals) {
                  totals[rec.status as keyof typeof totals] += 1;
                }
                return rec ? statusLetter(rec.status) : "";
              });
              return { emp, perDay, totals };
            });

          const downloadCsv = () => {
            const head = [
              "Employee",
              "Designation",
              ...dayNumbers.map(String),
              "Present",
              "Absent",
              "Leave",
              "Half-Day",
            ];
            const body = buildExportRows().map((row) => [
              row.emp.fullName,
              row.emp.designation ?? "",
              ...row.perDay,
              String(row.totals.present),
              String(row.totals.absent),
              String(row.totals.leave),
              String(row.totals.half_day),
            ]);
            const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
            const csv = `\uFEFF${[head, ...body]
              .map((line) => line.map(escape).join(","))
              .join("\r\n")}`;
            const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `${fileBase}.csv`;
            link.click();
            URL.revokeObjectURL(url);
            toast.success(`Exported ${monthLabel} attendance as CSV.`);
          };

          const downloadPdf = async () => {
            setAttExporting("pdf");
            try {
              const { exportToBrandedPdf } = await import("@/lib/export-utils");
              const columns = [
                { header: "Employee", key: "employee", width: 38 },
                ...dayNumbers.map((day) => ({
                  header: String(day),
                  key: `d${day}`,
                  width: 6,
                })),
                { header: "P", key: "present", width: 8 },
                { header: "A", key: "absent", width: 8 },
                { header: "L", key: "leave", width: 8 },
                { header: "H", key: "halfDay", width: 8 },
              ];
              const rows = buildExportRows().map((row) => ({
                employee: `${row.emp.fullName}${row.emp.designation ? ` (${row.emp.designation})` : ""}`,
                ...Object.fromEntries(
                  dayNumbers.map((day, index) => [`d${day}`, row.perDay[index] || "·"]),
                ),
                present: String(row.totals.present),
                absent: String(row.totals.absent),
                leave: String(row.totals.leave),
                halfDay: String(row.totals.half_day),
              }));
              await exportToBrandedPdf({
                filename: fileBase,
                title: `Attendance Register — ${monthLabel}`,
                subtitle: `${scopeLabel} · P Present · A Absent · L Leave · H Half-Day`,
                summaryPairs: [
                  { label: "Month", value: monthLabel },
                  { label: "Employees", value: String(scopedEmployees.length) },
                  { label: "Present", value: String(counts.present) },
                  { label: "Absent", value: String(counts.absent) },
                  { label: "Leave", value: String(counts.leave) },
                  { label: "Half-Day", value: String(counts.half_day) },
                ],
                columns,
                rows,
                orientation: "landscape",
              });
              toast.success(`Exported ${monthLabel} attendance as PDF.`);
            } catch {
              toast.error("Could not generate the PDF. Please try again.");
            } finally {
              setAttExporting(null);
            }
          };

          return (
            <div className="space-y-3">
              <Card>
                <CardContent className="p-4 space-y-3">
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="space-y-1.5 w-36">
                      <Label className="text-xs">Month</Label>
                      <SearchableSelect
                        options={MONTH_LABELS.map((m, i) => ({
                          value: String(i),
                          label: m,
                        }))}
                        value={attMonth}
                        onValueChange={setAttMonth}
                      />
                    </div>
                    <div className="space-y-1.5 w-28">
                      <Label className="text-xs">Year</Label>
                      <SearchableSelect
                        options={yearOptions.map((y) => ({ value: y, label: y }))}
                        value={attYear}
                        onValueChange={setAttYear}
                      />
                    </div>
                    <div className="space-y-1.5 w-52">
                      <Label className="text-xs">Employee</Label>
                      <SearchableSelect
                        options={[{ value: "all", label: "All employees" }, ...empOptions]}
                        value={attUserFilter}
                        onValueChange={setAttUserFilter}
                      />
                    </div>
                    <div className="ml-auto flex flex-wrap items-center gap-2">
                      <div className="inline-flex rounded-lg border bg-white p-1">
                        <Button
                          type="button"
                          size="sm"
                          variant={attView === "month" ? "default" : "ghost"}
                          className="h-8 px-3 text-xs"
                          onClick={() => setAttView("month")}
                        >
                          Monthly
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={attView === "list" ? "default" : "ghost"}
                          className="h-8 px-3 text-xs"
                          onClick={() => setAttView("list")}
                        >
                          List
                        </Button>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 px-3 text-xs"
                        onClick={downloadCsv}
                      >
                        <Download className="h-3.5 w-3.5 mr-1.5" />
                        CSV
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 px-3 text-xs"
                        disabled={attExporting === "pdf"}
                        onClick={() => void downloadPdf()}
                      >
                        <FileText className="h-3.5 w-3.5 mr-1.5" />
                        {attExporting === "pdf" ? "Preparing..." : "PDF"}
                      </Button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="text-muted-foreground">
                      {MONTH_LABELS[monthIdx]} {yearNum}:
                    </span>
                    <StatusChip value={`${counts.present} present`} />
                    <StatusChip value={`${counts.absent} absent`} />
                    <StatusChip value={`${counts.leave} leave`} />
                    <StatusChip value={`${counts.half_day} half-day`} />
                    <span className="text-muted-foreground">
                      ·{" "}
                      {isManagerOrAdmin
                        ? "Click any day to mark or edit."
                        : "Click an empty day to mark; marked days can only be changed by Management/Admin."}
                    </span>
                  </div>
                </CardContent>
              </Card>

              {attView === "month" ? (
                <Card>
                  <CardContent className="p-0 overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/50 text-muted-foreground border-b">
                        <tr>
                          <th className="sticky left-0 z-10 bg-muted/50 text-left py-2 px-3 font-medium min-w-[160px]">
                            Employee
                          </th>
                          {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
                            const dow = new Date(yearNum, monthIdx, day).getDay();
                            return (
                              <th
                                key={day}
                                className={`py-2 px-0.5 text-center font-medium min-w-[36px] ${
                                  dow === 0 || dow === 6 ? "bg-muted/70" : ""
                                }`}
                              >
                                <div>{day}</div>
                                <div className="text-[9px] font-normal">
                                  {["S", "M", "T", "W", "T", "F", "S"][dow]}
                                </div>
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {scopedEmployees.map((emp) => (
                          <tr key={emp.id} className="hover:bg-muted/20">
                            <td className="sticky left-0 z-10 bg-card py-1.5 px-3">
                              <div className="font-semibold whitespace-nowrap">{emp.fullName}</div>
                              <div className="text-[10px] text-muted-foreground">
                                {emp.designation || "—"}
                              </div>
                            </td>
                            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
                              const dateStr = `${monthPrefix}${pad2(day)}`;
                              const rec = recordMap.get(`${emp.id}|${dateStr}`);
                              const dow = new Date(yearNum, monthIdx, day).getDay();
                              const weekend = dow === 0 || dow === 6;
                              const isFuture = dateStr > todayIso;
                              const isLocked = Boolean(rec) && !isManagerOrAdmin;
                              const cellTitle = rec
                                ? `${emp.fullName} · ${fmtDate(dateStr)} · ${rec.status.replace(
                                    "_",
                                    " ",
                                  )}${
                                    rec.checkInTime
                                      ? ` · check-in ${rec.checkInTime.slice(0, 5)}`
                                      : ""
                                  }${
                                    isManagerOrAdmin
                                      ? ` · recorded ${fmtDateTime(rec.createdAt)}`
                                      : " · locked (Management/Admin only)"
                                  }`
                                : `${emp.fullName} · ${fmtDate(dateStr)} · Not marked`;
                              return (
                                <td
                                  key={day}
                                  className={`p-0.5 text-center ${weekend ? "bg-muted/30" : ""}`}
                                >
                                  <button
                                    type="button"
                                    disabled={isFuture || isLocked}
                                    onClick={() => openMark(emp.id, dateStr)}
                                    title={cellTitle}
                                    className={`mx-auto flex h-9 w-9 flex-col items-center justify-center rounded-md border text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${cellTone(
                                      rec?.status,
                                    )}`}
                                  >
                                    <span>{statusLetter(rec?.status)}</span>
                                    {rec?.checkInTime && (
                                      <span className="text-[8px] font-normal tabular-nums">
                                        {rec.checkInTime.slice(0, 5)}
                                      </span>
                                    )}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                        {scopedEmployees.length === 0 && (
                          <tr>
                            <td
                              colSpan={daysInMonth + 1}
                              className="py-8 text-center text-muted-foreground"
                            >
                              No employees in scope.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>
              ) : (
                <Card>
                  <CardContent className="p-0 overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/50 text-muted-foreground border-b">
                        <tr>
                          <th className="text-left py-3 px-4 font-medium">Employee</th>
                          <th className="text-left py-3 px-4 font-medium">Date</th>
                          <th className="text-left py-3 px-4 font-medium">Check-in</th>
                          <th className="text-left py-3 px-4 font-medium">Status</th>
                          {isManagerOrAdmin && (
                            <th className="text-left py-3 px-4 font-medium">Recorded At</th>
                          )}
                          {isManagerOrAdmin && (
                            <th className="text-left py-3 px-4 font-medium">Marked By</th>
                          )}
                          <th className="text-left py-3 px-4 font-medium">Notes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {rows.length === 0 ? (
                          <tr>
                            <td colSpan={isManagerOrAdmin ? 7 : 5} className="p-4">
                              <EmptyState
                                icon={CalendarClock}
                                title="No attendance logs for this month"
                                description="Use the monthly grid or Mark Attendance to record attendance."
                                actionLabel="Mark Attendance"
                                onAction={() => setModalOpen(true)}
                              />
                            </td>
                          </tr>
                        ) : (
                          rows.map((a) => (
                            <tr key={a.id} className="hover:bg-muted/30">
                              <td className="py-3.5 px-4 font-semibold">{a.employeeName}</td>
                              <td className="py-3.5 px-4 text-muted-foreground tabular-nums">
                                {fmtDate(a.attendanceDate)}
                              </td>
                              <td className="py-3.5 px-4 text-muted-foreground tabular-nums">
                                {a.checkInTime ? a.checkInTime.slice(0, 5) : "—"}
                              </td>
                              <td className="py-3.5 px-4">
                                <StatusChip value={a.status} />
                              </td>
                              {isManagerOrAdmin && (
                                <td className="py-3.5 px-4 text-muted-foreground tabular-nums whitespace-nowrap">
                                  {fmtDateTime(a.createdAt)}
                                </td>
                              )}
                              {isManagerOrAdmin && (
                                <td className="py-3.5 px-4 text-muted-foreground">
                                  {a.markedByName || "—"}
                                </td>
                              )}
                              <td className="py-3.5 px-4 text-muted-foreground">
                                {a.notes || "—"}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>
              )}
            </div>
          );
        })()}

      {/* SECTION 4: LOANS & PERKS */}
      {section === "payroll" &&
        (() => {
          const rows = loansPerks.filter(
            (lp) =>
              !q || lp.employeeName.toLowerCase().includes(q) || lp.title.toLowerCase().includes(q),
          );
          return (
            <Card>
              <CardContent className="p-0 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50 text-muted-foreground border-b">
                    <tr>
                      <th className="text-left py-3 px-4 font-medium">Employee</th>
                      <th className="text-left py-3 px-4 font-medium">Category</th>
                      <th className="text-left py-3 px-4 font-medium">Title</th>
                      <th className="text-right py-3 px-4 font-medium">Amount</th>
                      <th className="text-left py-3 px-4 font-medium">Salary Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {rows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-4">
                          <EmptyState
                            icon={HandCoins}
                            title="No loans or perks attached"
                            description="Attach recurring perks (Fuel, Mobile, Medical) or employee loans to salary records."
                            actionLabel={isManagerOrAdmin ? "Add Loan or Perk" : undefined}
                            onAction={() => setModalOpen(true)}
                          />
                        </td>
                      </tr>
                    ) : (
                      rows.map((lp) => (
                        <tr key={lp.id} className="hover:bg-muted/30">
                          <td className="py-3.5 px-4 font-semibold">{lp.employeeName}</td>
                          <td className="py-3.5 px-4">
                            <StatusChip value={lp.entryType} />
                          </td>
                          <td className="py-3.5 px-4 font-medium">{lp.title}</td>
                          <td className="py-3.5 px-4 text-right font-semibold tabular-nums">
                            {fmtPKR(Number(lp.amount))}
                          </td>
                          <td className="py-3.5 px-4 text-muted-foreground">{lp.notes || "—"}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          );
        })()}

      {/* SECTION 5: ASSET REQUESTS */}
      {section === "asset-requests" &&
        (() => {
          const rows = assetRequests.filter(
            (r) =>
              !q ||
              r.employeeName.toLowerCase().includes(q) ||
              r.assetCategory.toLowerCase().includes(q) ||
              r.justification.toLowerCase().includes(q),
          );
          return (
            <Card>
              <CardContent className="p-0 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50 text-muted-foreground border-b">
                    <tr>
                      <th className="text-left py-3 px-4 font-medium">Employee</th>
                      <th className="text-left py-3 px-4 font-medium">Asset Category</th>
                      <th className="text-left py-3 px-4 font-medium">Asset Code / Serial</th>
                      <th className="text-left py-3 px-4 font-medium">Justification</th>
                      <th className="text-left py-3 px-4 font-medium">Date</th>
                      <th className="text-left py-3 px-4 font-medium">Status</th>
                      {isTlOrAbove && <th className="text-right py-3 px-4 font-medium">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {rows.length === 0 ? (
                      <tr>
                        <td colSpan={isTlOrAbove ? 7 : 6} className="p-4">
                          <EmptyState
                            icon={Boxes}
                            title="No asset requests found"
                            description="Submit a request for a laptop, phone, or company vehicle."
                            actionLabel="Request Asset"
                            onAction={() => setModalOpen(true)}
                          />
                        </td>
                      </tr>
                    ) : (
                      rows.map((r) => (
                        <tr key={r.id} className="hover:bg-muted/30">
                          <td className="py-3.5 px-4 font-semibold">{r.employeeName}</td>
                          <td className="py-3.5 px-4 capitalize font-medium">{r.assetCategory}</td>
                          <td className="py-3.5 px-4 text-muted-foreground tabular-nums">
                            {formatAssetIdentifiers(r)}
                          </td>
                          <td className="py-3.5 px-4 text-muted-foreground">{r.justification}</td>
                          <td className="py-3.5 px-4 text-muted-foreground whitespace-nowrap">
                            {fmtDate(r.createdAt)}
                          </td>
                          <td className="py-3.5 px-4">
                            <StatusChip value={r.status} />
                          </td>
                          {isTlOrAbove && (
                            <td className="py-3.5 px-4 text-right space-x-1.5">
                              {r.status === "pending" && (
                                <>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 text-xs"
                                    onClick={() =>
                                      runAction(
                                        () =>
                                          updateAssetRequestStatusAction({
                                            requestId: r.id,
                                            status: "approved",
                                          }),
                                        "Asset request approved.",
                                        false,
                                      )
                                    }
                                  >
                                    Approve
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 text-xs text-rose-600"
                                    onClick={() =>
                                      runAction(
                                        () =>
                                          updateAssetRequestStatusAction({
                                            requestId: r.id,
                                            status: "rejected",
                                          }),
                                        "Asset request rejected.",
                                        false,
                                      )
                                    }
                                  >
                                    Reject
                                  </Button>
                                </>
                              )}
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          );
        })()}

      {/* SECTION 6: PERFORMANCE (KPIs & OKRs) */}
      {section === "performance" &&
        (() => {
          const rows = reviews.filter((rev) => !q || rev.employeeName.toLowerCase().includes(q));
          return (
            <Card>
              <CardContent className="p-0 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50 text-muted-foreground border-b">
                    <tr>
                      <th className="text-left py-3 px-4 font-medium">Employee</th>
                      <th className="text-left py-3 px-4 font-medium">Period</th>
                      <th className="text-left py-3 px-4 font-medium">KPIs</th>
                      <th className="text-left py-3 px-4 font-medium">OKRs</th>
                      <th className="text-right py-3 px-4 font-medium">Overall Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {rows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-4">
                          <EmptyState
                            icon={Award}
                            title="No quarterly evaluations logged"
                            description="Record quarterly KPI targets and OKR outcomes for each team member."
                            actionLabel={isTlOrAbove ? "Log Evaluation" : undefined}
                            onAction={() => setModalOpen(true)}
                          />
                        </td>
                      </tr>
                    ) : (
                      rows.map((rev) => {
                        const kpiText = Array.isArray(rev.kpis)
                          ? ((rev.kpis[0] as { summary?: string })?.summary ?? "—")
                          : "—";
                        const okrText = Array.isArray(rev.okrs)
                          ? ((rev.okrs[0] as { summary?: string })?.summary ?? "—")
                          : "—";
                        return (
                          <tr key={rev.id} className="hover:bg-muted/30">
                            <td className="py-3.5 px-4 font-semibold">{rev.employeeName}</td>
                            <td className="py-3.5 px-4 font-medium">
                              {rev.quarter} {rev.reviewYear}
                            </td>
                            <td className="py-3.5 px-4 text-muted-foreground">{kpiText}</td>
                            <td className="py-3.5 px-4 text-muted-foreground">{okrText}</td>
                            <td className="py-3.5 px-4 text-right font-semibold tabular-nums">
                              {rev.overallScore}%
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          );
        })()}

      {/* SECTION 7: QUERY TRACKING */}
      {section === "queries" &&
        (() => {
          const rows = queries.filter(
            (qr) =>
              !q ||
              qr.employeeName.toLowerCase().includes(q) ||
              qr.subject.toLowerCase().includes(q),
          );
          return (
            <Card>
              <CardContent className="p-0 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50 text-muted-foreground border-b">
                    <tr>
                      <th className="text-left py-3 px-4 font-medium">Employee</th>
                      <th className="text-left py-3 px-4 font-medium">Query Subject</th>
                      <th className="text-left py-3 px-4 font-medium">Priority</th>
                      <th className="text-left py-3 px-4 font-medium">Status</th>
                      <th className="text-right py-3 px-4 font-medium">Resolution Time</th>
                      {isTlOrAbove && <th className="text-right py-3 px-4 font-medium">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {rows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-4">
                          <EmptyState
                            icon={LifeBuoy}
                            title="No queries logged"
                            description="Log employee queries to track resolution turnaround time."
                            actionLabel="Log Query"
                            onAction={() => setModalOpen(true)}
                          />
                        </td>
                      </tr>
                    ) : (
                      rows.map((qr) => (
                        <tr key={qr.id} className="hover:bg-muted/30">
                          <td className="py-3.5 px-4 font-semibold">{qr.employeeName}</td>
                          <td className="py-3.5 px-4">{qr.subject}</td>
                          <td className="py-3.5 px-4">
                            <StatusChip value={qr.priority} />
                          </td>
                          <td className="py-3.5 px-4">
                            <StatusChip value={qr.status} />
                          </td>
                          <td className="py-3.5 px-4 text-right font-medium tabular-nums">
                            {formatResolutionTime(qr.createdAt, qr.resolvedAt)}
                          </td>
                          {isTlOrAbove && (
                            <td className="py-3.5 px-4 text-right">
                              {qr.status !== "resolved" && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs"
                                  onClick={() =>
                                    runAction(
                                      () => resolveQueryLogAction({ queryId: qr.id }),
                                      "Query resolved.",
                                      false,
                                    )
                                  }
                                >
                                  Mark Resolved
                                </Button>
                              )}
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          );
        })()}

      {/* EDIT EMPLOYEE MODAL (Name, Phone, Designation, Code, Dept, CNIC, Salary) */}
      <Dialog open={Boolean(editingEmp)} onOpenChange={(o) => !o && setEditingEmp(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Employee Record</DialogTitle>
            <DialogDescription>
              Update employee identity, CNIC expiry alert date, and salary details.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Full Name</Label>
              <Input
                value={empName}
                onChange={(e) => setEmpName(e.target.value)}
                className="h-10"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Phone Number</Label>
                <Input
                  value={empPhone}
                  onChange={(e) => setEmpPhone(e.target.value)}
                  placeholder="03xx-xxxxxxx"
                  className="h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Designation</Label>
                <Input
                  value={empDesig}
                  onChange={(e) => setEmpDesig(e.target.value)}
                  placeholder="e.g. Senior DO"
                  className="h-10"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Employee Code</Label>
                <Input
                  value={empCode}
                  onChange={(e) => setEmpCode(e.target.value)}
                  placeholder="EMP-001"
                  className="h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Department</Label>
                <Input
                  value={empDept}
                  onChange={(e) => setEmpDept(e.target.value)}
                  placeholder="Sales / Operations"
                  className="h-10"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>CNIC Number</Label>
                <Input
                  value={empCnic}
                  onChange={(e) => setEmpCnic(e.target.value)}
                  placeholder="42101-xxxxxxx-x"
                  className="h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label>CNIC Expiry Date</Label>
                <Input
                  type="date"
                  value={empCnicExpiry}
                  onChange={(e) => setEmpCnicExpiry(e.target.value)}
                  className="h-10"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Base Salary (PKR)</Label>
              <Input
                type="text"
                inputMode="decimal"
                value={empSalary}
                onChange={(e) => setEmpSalary(e.target.value.replace(/[^0-9.]/g, ""))}
                className="h-10 tabular-nums"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="outline" onClick={() => setEditingEmp(null)}>
                Cancel
              </Button>
              <Button
                disabled={busy}
                onClick={() =>
                  editingEmp &&
                  runAction(
                    () =>
                      upsertEmployeeProfileAction({
                        profileId: editingEmp.id,
                        fullName: empName,
                        phone: empPhone,
                        designation: empDesig,
                        employeeCode: empCode,
                        department: empDept,
                        cnicNumber: empCnic,
                        cnicExpiryDate: empCnicExpiry,
                        baseSalary: empSalary || "0",
                      }),
                    "Employee record updated.",
                  )
                }
              >
                {busy ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* SECTION ACTION MODAL (Single clean modal matching active section) */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{meta.cta}</DialogTitle>
            <DialogDescription>{meta.subtitle}</DialogDescription>
          </DialogHeader>

          {section === "expenses" && (
            <div className="space-y-4 py-2">
              {isManagerOrAdmin && (
                <div className="space-y-1.5">
                  <Label>Tag to Employee</Label>
                  <SearchableSelect
                    options={empOptions}
                    value={expEmpId}
                    onValueChange={setExpEmpId}
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <Label>Expense Category</Label>
                <SearchableSelect
                  options={[
                    { value: "reimbursement", label: "Reimbursement" },
                    { value: "advance", label: "Advance" },
                  ]}
                  value={expType}
                  onValueChange={(v) => setExpType(v as "advance" | "reimbursement")}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Project / Account Tag</Label>
                <Input
                  value={expProject}
                  onChange={(e) => setExpProject(e.target.value)}
                  placeholder="e.g. Corporate Renewal Q4"
                  className="h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Amount (PKR)</Label>
                <Input
                  type="text"
                  inputMode="decimal"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                  placeholder="0"
                  className="h-10 tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Description (Optional)</Label>
                <Input
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  placeholder="Receipt or purpose details..."
                  className="h-10"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <Button variant="outline" onClick={() => setModalOpen(false)}>
                  Cancel
                </Button>
                <Button
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () =>
                        submitExpenseAction({
                          targetProfileId: isManagerOrAdmin ? expEmpId : undefined,
                          expenseType: expType,
                          projectTag: expProject,
                          amount: expAmount || "0",
                          description: expDesc,
                        }),
                      "Expense submitted for approval.",
                    )
                  }
                >
                  {busy ? "Submitting..." : "Submit Expense"}
                </Button>
              </div>
            </div>
          )}

          {section === "attendance" && (
            <div className="space-y-4 py-2">
              {attEditingRecord && (
                <div
                  className={`rounded-lg border px-3 py-2 text-xs space-y-0.5 ${
                    isManagerOrAdmin
                      ? "border-sky-200 bg-sky-50/70 text-sky-800"
                      : "border-amber-200 bg-amber-50 text-amber-800"
                  }`}
                >
                  <div>
                    Already marked:{" "}
                    <span className="font-semibold capitalize">
                      {attEditingRecord.status.replace("_", " ")}
                    </span>
                    {attEditingRecord.checkInTime
                      ? ` · selected check-in ${attEditingRecord.checkInTime.slice(0, 5)}`
                      : ""}
                  </div>
                  {isManagerOrAdmin && (
                    <div className="tabular-nums">
                      Recorded in database: {fmtDateTime(attEditingRecord.createdAt)}
                      {attEditingRecord.markedByName
                        ? ` · by ${attEditingRecord.markedByName}`
                        : ""}
                    </div>
                  )}
                  {!isManagerOrAdmin && (
                    <div className="font-medium">
                      Locked — only Management or Admin can change a marked day.
                    </div>
                  )}
                </div>
              )}
              {isTlOrAbove ? (
                <div className="space-y-1.5">
                  <Label>Employee</Label>
                  <SearchableSelect
                    options={empOptions}
                    value={attEmpId}
                    onValueChange={setAttEmpId}
                    disabled={attLockedForCaller}
                  />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label>Employee</Label>
                  <div className="h-10 rounded-md border bg-muted/40 px-3 flex items-center text-sm">
                    {employees.find((e) => e.id === currentUserId)?.fullName ?? "You"}
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Date</Label>
                  <Input
                    type="date"
                    value={attDate}
                    max={new Date().toISOString().slice(0, 10)}
                    disabled={attLockedForCaller}
                    onChange={(e) => setAttDate(e.target.value)}
                    className="h-10"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Check-in Time</Label>
                  <Input
                    type="time"
                    value={attTime}
                    disabled={attLockedForCaller || attStatus === "absent" || attStatus === "leave"}
                    onChange={(e) => setAttTime(e.target.value)}
                    className="h-10 tabular-nums disabled:opacity-50"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Status</Label>
                <SearchableSelect
                  options={[
                    { value: "present", label: "Present" },
                    { value: "absent", label: "Absent" },
                    { value: "leave", label: "Leave" },
                    { value: "half_day", label: "Half-Day" },
                  ]}
                  value={attStatus}
                  onValueChange={(v) =>
                    setAttStatus(v as "present" | "absent" | "leave" | "half_day")
                  }
                  disabled={attLockedForCaller}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Notes (Optional)</Label>
                <Input
                  value={attNotes}
                  onChange={(e) => setAttNotes(e.target.value)}
                  disabled={attLockedForCaller}
                  placeholder="Late arrival, half-day reason, etc."
                  className="h-10"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <Button variant="outline" onClick={() => setModalOpen(false)}>
                  Cancel
                </Button>
                <Button
                  disabled={busy || attLockedForCaller}
                  onClick={() =>
                    runAction(
                      () =>
                        markAttendanceAction({
                          profileId: isTlOrAbove ? attEmpId : currentUserId,
                          attendanceDate: attDate,
                          status: attStatus,
                          checkInTime: attTime,
                          notes: attNotes || undefined,
                        }),
                      "Attendance saved.",
                    )
                  }
                >
                  {busy ? "Saving..." : "Save Attendance"}
                </Button>
              </div>
            </div>
          )}

          {section === "payroll" && (
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label>Employee</Label>
                <SearchableSelect options={empOptions} value={lpEmpId} onValueChange={setLpEmpId} />
              </div>
              <div className="space-y-1.5">
                <Label>Entry Type</Label>
                <SearchableSelect
                  options={[
                    { value: "perk", label: "Perk (Fuel / Mobile / Medical)" },
                    { value: "loan", label: "Employee Loan" },
                  ]}
                  value={lpType}
                  onValueChange={(v) => setLpType(v as "loan" | "perk")}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Title</Label>
                <Input
                  value={lpTitle}
                  onChange={(e) => setLpTitle(e.target.value)}
                  placeholder="e.g. Monthly Fuel Allowance"
                  className="h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Amount (PKR)</Label>
                <Input
                  type="text"
                  inputMode="decimal"
                  value={lpAmount}
                  onChange={(e) => setLpAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                  placeholder="0"
                  className="h-10 tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Salary Notes (Optional)</Label>
                <Input
                  value={lpNotes}
                  onChange={(e) => setLpNotes(e.target.value)}
                  placeholder="Adjustment or repayment terms..."
                  className="h-10"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <Button variant="outline" onClick={() => setModalOpen(false)}>
                  Cancel
                </Button>
                <Button
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () =>
                        addLoanOrPerkAction({
                          profileId: lpEmpId,
                          entryType: lpType,
                          title: lpTitle,
                          amount: lpAmount || "0",
                          notes: lpNotes,
                        }),
                      "Loan/Perk attached to employee salary.",
                    )
                  }
                >
                  {busy ? "Saving..." : "Save Entry"}
                </Button>
              </div>
            </div>
          )}

          {section === "asset-requests" && (
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label>Asset Category</Label>
                <SearchableSelect
                  options={[
                    { value: "laptop", label: "Laptop" },
                    { value: "phone", label: "Phone" },
                    { value: "car", label: "Car" },
                    { value: "bike", label: "Bike" },
                    { value: "other", label: "Other" },
                  ]}
                  value={arCat}
                  onValueChange={(v) =>
                    setArCat(v as "phone" | "laptop" | "car" | "bike" | "other")
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Asset Code</Label>
                <Input
                  value={arCode}
                  onChange={(e) => setArCode(e.target.value)}
                  placeholder="e.g. AST-001"
                  className="h-10"
                />
              </div>
              {arCat === "phone" && (
                <div className="space-y-1.5">
                  <Label>IMEI Number</Label>
                  <Input
                    value={arImei}
                    onChange={(e) => setArImei(e.target.value.replace(/\D/g, ""))}
                    placeholder="14–16 digit IMEI"
                    inputMode="numeric"
                    className="h-10 tabular-nums"
                  />
                </div>
              )}
              {(arCat === "laptop" || arCat === "other") && (
                <div className="space-y-1.5">
                  <Label>Serial Number</Label>
                  <Input
                    value={arSerial}
                    onChange={(e) => setArSerial(e.target.value)}
                    placeholder="Manufacturer serial number"
                    className="h-10"
                  />
                </div>
              )}
              {(arCat === "car" || arCat === "bike") && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Chassis Number</Label>
                    <Input
                      value={arChassis}
                      onChange={(e) => setArChassis(e.target.value)}
                      placeholder="Chassis / VIN"
                      className="h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Registration / Plate No.</Label>
                    <Input
                      value={arReg}
                      onChange={(e) => setArReg(e.target.value)}
                      placeholder="e.g. LEA-1234"
                      className="h-10"
                    />
                  </div>
                </div>
              )}
              <div className="space-y-1.5">
                <Label>Justification</Label>
                <Input
                  value={arJust}
                  onChange={(e) => setArJust(e.target.value)}
                  placeholder="Reason for asset request..."
                  className="h-10"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <Button variant="outline" onClick={() => setModalOpen(false)}>
                  Cancel
                </Button>
                <Button
                  disabled={busy}
                  onClick={async () => {
                    const ok = await runAction(
                      () =>
                        submitAssetRequestAction({
                          assetCategory: arCat,
                          justification: arJust,
                          assetCode: arCode || undefined,
                          serialNumber: arSerial || undefined,
                          imeiNumber: arImei || undefined,
                          chassisNumber: arChassis || undefined,
                          registrationNumber: arReg || undefined,
                        }),
                      "Asset request submitted.",
                    );
                    if (ok) {
                      setArJust("");
                      setArCode("");
                      setArSerial("");
                      setArImei("");
                      setArChassis("");
                      setArReg("");
                    }
                  }}
                >
                  {busy ? "Submitting..." : "Submit Request"}
                </Button>
              </div>
            </div>
          )}

          {section === "performance" && (
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label>Employee</Label>
                <SearchableSelect options={empOptions} value={prEmpId} onValueChange={setPrEmpId} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Quarter</Label>
                  <SearchableSelect
                    options={[
                      { value: "Q1", label: "Q1" },
                      { value: "Q2", label: "Q2" },
                      { value: "Q3", label: "Q3" },
                      { value: "Q4", label: "Q4" },
                    ]}
                    value={prQuarter}
                    onValueChange={(v) => setPrQuarter(v as "Q1" | "Q2" | "Q3" | "Q4")}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Overall Score (%)</Label>
                  <Input
                    type="text"
                    inputMode="decimal"
                    value={prScore}
                    onChange={(e) => setPrScore(e.target.value.replace(/[^0-9.]/g, ""))}
                    className="h-10 tabular-nums"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>KPIs Summary</Label>
                <Input
                  value={prKpi}
                  onChange={(e) => setPrKpi(e.target.value)}
                  placeholder="Target vs achieved metrics..."
                  className="h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label>OKRs Summary</Label>
                <Input
                  value={prOkr}
                  onChange={(e) => setPrOkr(e.target.value)}
                  placeholder="Objectives and key results..."
                  className="h-10"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <Button variant="outline" onClick={() => setModalOpen(false)}>
                  Cancel
                </Button>
                <Button
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () =>
                        savePerformanceReviewAction({
                          profileId: prEmpId,
                          quarter: prQuarter,
                          reviewYear: new Date().getFullYear(),
                          kpiSummary: prKpi,
                          okrSummary: prOkr,
                          overallScore: prScore || "0",
                        }),
                      "Performance evaluation saved.",
                    )
                  }
                >
                  {busy ? "Saving..." : "Save Evaluation"}
                </Button>
              </div>
            </div>
          )}

          {section === "queries" && (
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label>Query Subject</Label>
                <Input
                  value={qSubject}
                  onChange={(e) => setQSubject(e.target.value)}
                  placeholder="Describe the query..."
                  className="h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Priority</Label>
                <SearchableSelect
                  options={[
                    { value: "low", label: "Low" },
                    { value: "medium", label: "Medium" },
                    { value: "high", label: "High" },
                    { value: "urgent", label: "Urgent" },
                  ]}
                  value={qPriority}
                  onValueChange={(v) => setQPriority(v as "low" | "medium" | "high" | "urgent")}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <Button variant="outline" onClick={() => setModalOpen(false)}>
                  Cancel
                </Button>
                <Button
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () =>
                        createQueryLogAction({
                          subject: qSubject,
                          priority: qPriority,
                        }),
                      "Query logged.",
                    )
                  }
                >
                  {busy ? "Logging..." : "Log Query"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ACCOUNTS TAG & FINAL ADJUSTMENT MODAL */}
      <Dialog open={Boolean(settleTarget)} onOpenChange={(o) => !o && setSettleTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Accounts Tag &amp; Final Adjustment</DialogTitle>
            <DialogDescription>
              Finalize {settleTarget?.employeeName}&apos;s expense ({settleTarget?.projectTag}) in
              Accounts.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Final Adjusted Amount (PKR)</Label>
              <Input
                type="text"
                inputMode="decimal"
                value={settleAdjAmount}
                onChange={(e) => setSettleAdjAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                className="h-10 tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Accounts Ledger Tag &amp; Adjustment Notes</Label>
              <Input
                value={settleNotes}
                onChange={(e) => setSettleNotes(e.target.value)}
                placeholder="e.g. Adjusted against advance / Voucher #..."
                className="h-10"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="outline" onClick={() => setSettleTarget(null)}>
                Cancel
              </Button>
              <Button
                disabled={busy}
                onClick={() => {
                  if (!settleTarget) return;
                  runAction(
                    async () => {
                      const res = await advanceExpenseStatusAction({
                        expenseId: settleTarget.id,
                        nextStatus: "accounts_settled",
                        adjustedAmount: settleAdjAmount || settleTarget.amount,
                        accountsNotes: settleNotes,
                      });
                      if (!res.error) setSettleTarget(null);
                      return res;
                    },
                    "Expense tagged, adjusted, and settled in Accounts.",
                    false,
                  );
                }}
              >
                {busy ? "Settling..." : "Confirm & Settle"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
