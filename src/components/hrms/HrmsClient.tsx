"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { DocumentPreviewDialog } from "@/components/shared/DocumentPreviewDialog";
import {
  addLoanOrPerkAction,
  advanceExpenseStatusAction,
  allotAssetRequestAction,
  approvePayrollRunAction,
  attachExpenseReceiptAction,
  createQueryLogAction,
  deleteAssetRequestAction,
  deleteExpenseAction,
  deletePayrollRunAction,
  finalizePerformanceReviewAction,
  generatePayrollRunAction,
  markPayrollRunPaidAction,
  reopenQueryLogAction,
  resolveQueryLogAction,
  respondToQueryAction,
  savePerformanceReviewAction,
  submitAssetRequestAction,
  submitExpenseAction,
  updateAssetRequestStatusAction,
  updateExpenseAction,
  updatePayslipAction,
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
  Eye,
  FileText,
  HandCoins,
  LifeBuoy,
  Pencil,
  Plus,
  Receipt,
  Search,
  Users,
  X,
} from "lucide-react";

import { todayInKarachi } from "@/lib/notifications";
import { downloadPayslipPdf } from "@/lib/payslip-pdf";
import { downloadAssetHandoverPdf } from "@/lib/asset-handover-pdf";
export type HrmsSection =
  | "employees"
  | "expenses"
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
  station?: string | null;
  bankName?: string | null;
  bankAccountTitle?: string | null;
  bankAccountNumber?: string | null;
  bankIban?: string | null;
  cnicNumber: string | null;
  cnicExpiryDate: string | null;
  baseSalary: string;
  medicalAllowance?: string;
  fuelAllowance?: string;
  foodAccommodationAllowance?: string;
  eobiDeduction?: string;
  taxDeduction?: string;
  pfDeduction?: string;
  docCount: number;
}

export interface HrmsClientProps {
  section: HrmsSection;
  role: "admin" | "management" | "team_lead" | "do" | "operation" | "accounts";
  currentUserId: string;
  employees: HrmsEmployeeRow[];
  expenseCategories: { id: string; name: string }[];
  performanceAttainment: {
    profileId: string;
    employeeName: string;
    department: string | null;
    deals: number;
    won: number;
    lost: number;
    pipelineValue: string;
    wonGross: string;
    wonNet: string;
    wonTagged: string;
    revenue: string | null;
    target: string;
    achievementPct: string;
    commission: string;
    expenses: string;
    quarterSalary: string | null;
    compensation: string | null;
  }[];
  performanceAttainmentByPeriod?: Record<
    string,
    HrmsClientProps["performanceAttainment"]
  >;
  performanceYear?: number;
  performanceQuarter: string;
  myAssets: {
    id: string;
    name: string;
    category: string | null;
    assetCode: string | null;
    serialNumber: string | null;
    status: string;
    assignedAt: string;
  }[];
  dependents: {
    id: string;
    profileId: string;
    employeeName: string;
    fullName: string;
    relationship: string;
    isNominee: boolean;
    nomineeSharePct: string | null;
    phone: string | null;
    emergencyPhone?: string | null;
    isEmergencyContact?: boolean;
  }[];
  expenseTrail: {
    id: string;
    expenseId: string | null;
    profileId: string;
    employeeName: string;
    actorName: string;
    action: string;
    details: string | null;
    createdAt: string;
  }[];
  expenses: {
    id: string;
    profileId: string;
    employeeName: string;
    expenseType: string;
    projectTag: string;
    expenseCategoryId: string | null;
    amount: string;
    description: string | null;
    status: string;
    billUrl?: string | null;
    billName?: string | null;
    receiptUrl: string | null;
    receiptName: string | null;
    rejectionReason: string | null;
    lineManagerApprovedByName: string | null;
    lineManagerApprovedAt: string | null;
    adminOpsApprovedByName: string | null;
    adminOpsApprovedAt: string | null;
    accountsSettledByName: string | null;
    accountsSettledAt: string | null;
    accountsNotes: string | null;
    createdAt: string;
  }[];
  payrollRuns: {
    id: string;
    month: number;
    year: number;
    status: string;
    notes: string | null;
    approvedAt: string | null;
    paidAt: string | null;
    createdAt: string;
  }[];
  payslips: {
    id: string;
    runId: string;
    profileId: string;
    employeeName: string;
    baseSalary: string;
    allowances: string;
    otHours?: string;
    otAllowance?: string;
    medicalAllowance?: string;
    fuelAllowance?: string;
    foodAccommodationAllowance?: string;
    arrearsAllowance?: string;
    grossPay?: string;
    workingDays: number;
    absentDays: string;
    perDayRate: string;
    absentDeduction: string;
    loanDeduction: string;
    eobiDeduction?: string;
    taxDeduction?: string;
    extraIncomeTax?: string;
    pfDeduction?: string;
    assetBuybackDeduction?: string;
    advanceSalaryDeduction?: string;
    otherDeductions: string;
    extraIncome?: string;
    monthlyBonus?: string;
    netPay: string;
    notes: string | null;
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
    assetId: string | null;
    createdAt: string;
  }[];
  assetRegister: {
    id: string;
    name: string;
    category: string | null;
    assetCode: string | null;
    serialNumber: string | null;
    status: string;
    assignedTo: string | null;
  }[];
  queryMessages: {
    id: string;
    queryId: string;
    authorName: string;
    message: string;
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
    selfScore: string;
    cycleStatus: string;
    reviewerNotes: string | null;
  }[];
  queries: {
    id: string;
    employeeName: string;
    subject: string;
    category: string;
    department: string;
    priority: string;
    status: string;
    assignedToName: string | null;
    createdAt: string;
    firstResponseAt: string | null;
    dueAt: string | null;
    resolvedAt: string | null;
    resolutionCategory: string | null;
    reopenedCount: number;
  }[];
}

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
  payroll: {
    title: "Payroll & Compensation",
    subtitle:
      "Process monthly payroll from salary and attendance, then manage employee loans and perks.",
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

function formatSla(dueAt: string | null, status: string) {
  if (status === "resolved") return "Met";
  if (!dueAt) return "No SLA";
  const diffMs = new Date(dueAt).getTime() - Date.now();
  const abs = Math.abs(diffMs);
  const hours = Math.floor(abs / 3_600_000);
  const minutes = Math.floor((abs % 3_600_000) / 60_000);
  const span = hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
  return diffMs < 0 ? `Overdue ${span}` : `${span} left`;
}

function isSlaOverdue(dueAt: string | null, status: string) {
  return status !== "resolved" && !!dueAt && new Date(dueAt).getTime() < Date.now();
}

function StatusChip({ value }: { value: string }) {
  const clean = value.replace(/_/g, " ");
  const isPositive =
    value === "present" ||
    value === "approved" ||
    value === "accounts_settled" ||
    value === "resolved" ||
    value === "finalized" ||
    value === "fulfilled";
  const isNegative = value === "absent" || value === "rejected";
  const isWarning =
    value === "pending" ||
    value === "submitted" ||
    value === "open" ||
    value === "half_day" ||
    value === "leave" ||
    value === "self_review" ||
    value === "manager_review";

  const tone = isPositive
    ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-400"
    : isNegative
      ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-400"
      : isWarning
        ? "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-400"
        : "border-border bg-muted text-foreground dark:border-border dark:bg-muted/60 dark:text-muted-foreground";

  return (
    <Badge variant="outline" className={`text-xs font-medium capitalize ${tone}`}>
      {clean}
    </Badge>
  );
}

export function HrmsClient({
  section,
  role,
  currentUserId,
  employees,
  expenseCategories,
  performanceAttainment,
  performanceAttainmentByPeriod,
  performanceYear,
  performanceQuarter,
  myAssets,
  dependents,
  expenses,
  expenseTrail,
  loansPerks,
  payrollRuns,
  payslips,
  assetRequests,
  assetRegister,
  queryMessages,
  reviews,
  queries,
}: HrmsClientProps) {
  const router = useRouter();
  const isManagerOrAdmin = role === "admin" || role === "management";
  const isAccountsOrAbove = isManagerOrAdmin || role === "accounts";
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
  const [empStation, setEmpStation] = React.useState("");
  const [empBankName, setEmpBankName] = React.useState("");
  const [empBankTitle, setEmpBankTitle] = React.useState("");
  const [empBankNumber, setEmpBankNumber] = React.useState("");
  const [empBankIban, setEmpBankIban] = React.useState("");
  const [empMedical, setEmpMedical] = React.useState("0");
  const [empFuel, setEmpFuel] = React.useState("0");
  const [empFood, setEmpFood] = React.useState("0");
  const [empEobi, setEmpEobi] = React.useState("0");
  const [empTax, setEmpTax] = React.useState("0");
  const [empPf, setEmpPf] = React.useState("0");

  // Modal States for Other Sections
  const [expEmpId, setExpEmpId] = React.useState(employees[0]?.id ?? currentUserId);
  const [expType, setExpType] = React.useState<"advance" | "reimbursement">("reimbursement");
  const [expProject, setExpProject] = React.useState("");
  const [expCategoryId, setExpCategoryId] = React.useState("");
  const [expAmount, setExpAmount] = React.useState("");
  const [expDesc, setExpDesc] = React.useState("");
  const [expBillFile, setExpBillFile] = React.useState<File | null>(null);
  const [editingExpense, setEditingExpense] = React.useState<
    HrmsClientProps["expenses"][number] | null
  >(null);
  const [editExpType, setEditExpType] = React.useState<"advance" | "reimbursement">("reimbursement");
  const [editExpProject, setEditExpProject] = React.useState("");
  const [editExpCategoryId, setEditExpCategoryId] = React.useState("");
  const [editExpAmount, setEditExpAmount] = React.useState("");
  const [editExpDesc, setEditExpDesc] = React.useState("");
  const [trailOpen, setTrailOpen] = React.useState(false);
  const [trailExpenseId, setTrailExpenseId] = React.useState<string | null>(null);
  const [settleTarget, setSettleTarget] = React.useState<{
    id: string;
    employeeName: string;
    amount: string;
    projectTag: string;
  } | null>(null);
  const [settleAdjAmount, setSettleAdjAmount] = React.useState("");
  const [settleNotes, setSettleNotes] = React.useState("");
  const [rejectTarget, setRejectTarget] = React.useState<{ id: string; name: string } | null>(null);
  const [rejectReason, setRejectReason] = React.useState("");
  const [uploadingReceiptId, setUploadingReceiptId] = React.useState<string | null>(null);
  const [previewReceipt, setPreviewReceipt] = React.useState<{
    id: string;
    fileName: string;
    kind: "receipt" | "bill";
  } | null>(null);

  const [lpEmpId, setLpEmpId] = React.useState(employees[0]?.id ?? "");
  const [lpType, setLpType] = React.useState<"loan" | "perk">("perk");
  const [lpTitle, setLpTitle] = React.useState("");
  const [lpAmount, setLpAmount] = React.useState("");
  const [lpMonthlyDeduction, setLpMonthlyDeduction] = React.useState("");
  const [lpNotes, setLpNotes] = React.useState("");

  const now = new Date();
  const [payrollMonth, setPayrollMonth] = React.useState(String(now.getMonth() + 1));
  const [payrollYear, setPayrollYear] = React.useState(String(now.getFullYear()));
  const [payrollNotes, setPayrollNotes] = React.useState("");
  const [selectedRunId, setSelectedRunId] = React.useState(payrollRuns[0]?.id ?? "");
  const [editingSlip, setEditingSlip] = React.useState<HrmsClientProps["payslips"][number] | null>(
    null,
  );
  const [slipFields, setSlipFields] = React.useState<Record<string, string>>({
    allowances: "0",
    otHours: "0",
    otAllowance: "0",
    medicalAllowance: "0",
    fuelAllowance: "0",
    foodAccommodationAllowance: "0",
    arrearsAllowance: "0",
    eobiDeduction: "0",
    taxDeduction: "0",
    extraIncomeTax: "0",
    pfDeduction: "0",
    assetBuybackDeduction: "0",
    advanceSalaryDeduction: "0",
    otherDeductions: "0",
    extraIncome: "0",
    monthlyBonus: "0",
  });
  const [slipNotes, setSlipNotes] = React.useState("");
  const [perfPeriod, setPerfPeriod] = React.useState<"quarter" | "month" | "year">("quarter");
  const [perfYear, setPerfYear] = React.useState(String(now.getFullYear()));
  const [perfQuarter, setPerfQuarter] = React.useState<"Q1" | "Q2" | "Q3" | "Q4">(
    `Q${Math.floor(now.getMonth() / 3) + 1}` as "Q1" | "Q2" | "Q3" | "Q4",
  );
  const [perfMonth, setPerfMonth] = React.useState(String(now.getMonth() + 1));

  const [arCat, setArCat] = React.useState<"phone" | "laptop" | "car" | "bike" | "other">("laptop");
  const [arJust, setArJust] = React.useState("");
  const [arCode, setArCode] = React.useState("");
  const [arSerial, setArSerial] = React.useState("");
  const [arImei, setArImei] = React.useState("");
  const [arChassis, setArChassis] = React.useState("");
  const [arReg, setArReg] = React.useState("");

  const [allotTarget, setAllotTarget] = React.useState<
    HrmsClientProps["assetRequests"][number] | null
  >(null);
  const [allotMode, setAllotMode] = React.useState<"existing" | "new">("new");
  const [allotAssetId, setAllotAssetId] = React.useState("");
  const [allotName, setAllotName] = React.useState("");
  const [allotNotes, setAllotNotes] = React.useState("");
  const [deleteRequestTarget, setDeleteRequestTarget] = React.useState<
    HrmsClientProps["assetRequests"][number] | null
  >(null);

  const [replyQueryId, setReplyQueryId] = React.useState<string | null>(null);
  const [replyText, setReplyText] = React.useState("");
  const [threadTarget, setThreadTarget] = React.useState<string | null>(null);

  const [prEmpId, setPrEmpId] = React.useState(employees[0]?.id ?? "");
  const [prQuarter, setPrQuarter] = React.useState<"Q1" | "Q2" | "Q3" | "Q4">("Q1");
  const [prKpiRows, setPrKpiRows] = React.useState<
    { name: string; weight: string; managerScore: string; selfScore: string }[]
  >([{ name: "", weight: "50", managerScore: "80", selfScore: "80" }]);
  const [prOkrRows, setPrOkrRows] = React.useState<
    { objective: string; keyResult: string; target: string; actual: string }[]
  >([{ objective: "", keyResult: "", target: "", actual: "" }]);
  const [prCycle, setPrCycle] = React.useState<"draft" | "self_review" | "manager_review">(
    "manager_review",
  );
  const [prNotes, setPrNotes] = React.useState("");

  const [qSubject, setQSubject] = React.useState("");
  const [qPriority, setQPriority] = React.useState<"low" | "medium" | "high" | "urgent">("medium");
  const [qDepartment, setQDepartment] = React.useState("operations");
  const [qAssignedTo, setQAssignedTo] = React.useState("");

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
    setEmpStation(e.station ?? "");
    setEmpBankName(e.bankName ?? "");
    setEmpBankTitle(e.bankAccountTitle ?? "");
    setEmpBankNumber(e.bankAccountNumber ?? "");
    setEmpBankIban(e.bankIban ?? "");
    setEmpMedical(e.medicalAllowance ?? "0");
    setEmpFuel(e.fuelAllowance ?? "0");
    setEmpFood(e.foodAccommodationAllowance ?? "0");
    setEmpEobi(e.eobiDeduction ?? "0");
    setEmpTax(e.taxDeduction ?? "0");
    setEmpPf(e.pfDeduction ?? "0");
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

  const applyAutoKpis = (profileId: string) => {
    const att = performanceAttainment.find((a) => a.profileId === profileId);
    if (!att) return;
    // Salary and compensation are withheld from non-admins, so deriving KPIs
    // would treat the salary as zero and overstate the contribution margin.
    if (att.quarterSalary === null) {
      toast.error("Salary figures are restricted; auto KPIs need salary and expense data.");
      return;
    }
    const achievement = Math.min(100, Math.max(0, Number(att.achievementPct) || 0));
    const revenue = Number(att.revenue ?? 0);
    const expenses = Number(att.expenses ?? 0);
    const salary = Number(att.quarterSalary ?? 0);
    const expenseRatio = revenue > 0 ? (expenses / revenue) * 100 : 0;
    const contribution = revenue - salary - expenses;
    const netMargin = revenue > 0 ? (contribution / revenue) * 100 : 0;

    setPrKpiRows([
      {
        name: "Won gross premium vs target",
        weight: "40",
        managerScore: String(Math.round(achievement)),
        selfScore: String(Math.round(achievement)),
      },
      {
        name: "Expense ratio to revenue",
        weight: "30",
        managerScore: String(Math.round(Math.max(0, 100 - expenseRatio))),
        selfScore: String(Math.round(Math.max(0, 100 - expenseRatio))),
      },
      {
        name: "Net contribution margin",
        weight: "30",
        managerScore: String(Math.round(Math.max(0, Math.min(100, netMargin)))),
        selfScore: String(Math.round(Math.max(0, Math.min(100, netMargin)))),
      },
    ]);

    setPrOkrRows([
      {
        // Targets are set (and achievement % is computed) in gross premium, so
        // the OKR must compare the same figure. It used to measure tagged
        // premium - a recognised-income derivative that is always smaller than
        // gross - against a gross target, so the same person looked on/off
        // track depending on which screen you opened.
        objective: "Achieve gross premium target",
        keyResult: "Won gross premium vs assigned quarterly target",
        target: att.target !== "0.00" ? att.target : att.wonGross,
        actual: att.wonGross,
      },
      {
        objective: "Grow revenue against compensation",
        keyResult: "Won revenue compared with salary + commission",
        target: att.compensation ?? "0",
        actual: att.revenue ?? "0",
      },
      {
        objective: "Keep expenses within 10% of revenue",
        keyResult: "Employee expenses as a share of won revenue",
        target: "10",
        actual: expenseRatio.toFixed(2),
      },
    ]);
  };

  const uploadExpenseFile = async (
    expenseId: string,
    file: File,
    docType: string,
  ): Promise<{ key: string; name: string } | null> => {
    if (file.size > 4.5 * 1024 * 1024) {
      toast.error(`${docType} exceeds the 4.5 MB limit. Please compress and retry.`);
      return null;
    }
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("folder", "expenses");
      formData.append("entityId", expenseId);
      formData.append("docType", docType);

      const response = await fetch("/api/r2/upload", { method: "POST", body: formData });
      const payload = (await response.json().catch(() => ({}))) as {
        key?: string;
        storagePath?: string;
        error?: string;
      };
      const key = payload.storagePath || payload.key;
      if (!response.ok || payload.error || !key) {
        toast.error(payload.error ?? `${docType} upload failed.`);
        return null;
      }
      return { key, name: file.name };
    } catch {
      toast.error(`${docType} upload failed.`);
      return null;
    }
  };

  const handleReceiptUpload = async (
    expenseId: string,
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setUploadingReceiptId(expenseId);
    try {
      const uploaded = await uploadExpenseFile(expenseId, file, "Receipt");
      if (!uploaded) return;
      const result = await attachExpenseReceiptAction({
        expenseId,
        receiptUrl: uploaded.key,
        receiptName: uploaded.name,
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Receipt attached.");
      router.refresh();
    } finally {
      setUploadingReceiptId(null);
    }
  };

  const handleSubmitExpense = async () => {
    setBusy(true);
    const res = await submitExpenseAction({
      targetProfileId: isManagerOrAdmin ? expEmpId : undefined,
      expenseType: expType,
      projectTag: expProject,
      expenseCategoryId: expCategoryId || undefined,
      amount: expAmount || "0",
      description: expDesc,
    });
    if (res.error) {
      setBusy(false);
      toast.error(res.error);
      return;
    }
    const expenseId = (res.data as { id?: string | null } | undefined)?.id ?? null;
    if (expenseId && expBillFile) {
      const uploaded = await uploadExpenseFile(expenseId, expBillFile, "Bill");
      if (uploaded) {
        await updateExpenseAction({
          expenseId,
          billUrl: uploaded.key,
          billName: uploaded.name,
        });
      }
    }
    setBusy(false);
    toast.success("Expense submitted for approval.");
    setExpBillFile(null);
    setModalOpen(false);
    router.refresh();
  };

  const openEditExpense = (ex: HrmsClientProps["expenses"][number]) => {
    setEditingExpense(ex);
    setEditExpType(ex.expenseType as "advance" | "reimbursement");
    setEditExpProject(ex.projectTag);
    setEditExpCategoryId(ex.expenseCategoryId ?? "");
    setEditExpAmount(ex.amount);
    setEditExpDesc(ex.description ?? "");
  };

  const openSlipAdjust = (slip: HrmsClientProps["payslips"][number]) => {
    setEditingSlip(slip);
    setSlipFields({
      allowances: slip.allowances,
      otHours: slip.otHours ?? "0",
      otAllowance: slip.otAllowance ?? "0",
      medicalAllowance: slip.medicalAllowance ?? "0",
      fuelAllowance: slip.fuelAllowance ?? "0",
      foodAccommodationAllowance: slip.foodAccommodationAllowance ?? "0",
      arrearsAllowance: slip.arrearsAllowance ?? "0",
      eobiDeduction: slip.eobiDeduction ?? "0",
      taxDeduction: slip.taxDeduction ?? "0",
      extraIncomeTax: slip.extraIncomeTax ?? "0",
      pfDeduction: slip.pfDeduction ?? "0",
      assetBuybackDeduction: slip.assetBuybackDeduction ?? "0",
      advanceSalaryDeduction: slip.advanceSalaryDeduction ?? "0",
      otherDeductions: slip.otherDeductions,
      extraIncome: slip.extraIncome ?? "0",
      monthlyBonus: slip.monthlyBonus ?? "0",
    });
    setSlipNotes(slip.notes ?? "");
  };

  const meta = SECTION_META[section];
  const q = search.trim().toLowerCase();

  const canTriggerCta =
    section === "expenses" ||
    section === "asset-requests" ||
    section === "queries" ||
    (section === "performance" && isManagerOrAdmin) ||
    (section === "payroll" && isManagerOrAdmin);

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: "HRMS", href: "/hrms/employees" }, { label: meta.title }]} />

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{meta.title}</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{meta.subtitle}</p>
        </div>
        {meta.cta && canTriggerCta && (
          <Button
            onClick={() => {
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
                          const canOpenDocs = isTlOrAbove || e.id === currentUserId;
                          return (
                            <tr key={e.id} className="hover:bg-muted/30 transition-colors">
                              <td className="py-3.5 px-4">
                                <div className="font-semibold text-foreground">{e.fullName}</div>
                                <div className="text-xs text-muted-foreground mt-0.5">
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
                                  <div className="text-xs text-muted-foreground mt-0.5">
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
                                <Badge variant="outline" className="text-xs">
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
                                  <Button asChild size="icon" variant="ghost" title="View employee profile" aria-label={`View profile for ${e.fullName}`}>
                                    <Link href={`/users/${e.id}`}>
                                      <Eye className="h-4 w-4 text-muted-foreground" />
                                    </Link>
                                  </Button>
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

          const exportSummaryExcel = async () => {
            try {
              const { exportToStyledExcel } = await import("@/lib/export-utils");
              await exportToStyledExcel({
                filename: `expense-summary-report-${todayInKarachi()}`,
                sheetName: "Expense Report",
                columns: [
                  { header: "Employee", key: "employeeName", width: 24 },
                  { header: "Expense Type", key: "expenseType", width: 16 },
                  { header: "Project / Account Tag", key: "projectTag", width: 26 },
                  { header: "Expense Head", key: "category", width: 20 },
                  { header: "Date", key: "date", width: 14 },
                  { header: "Amount (PKR)", key: "amount", width: 15 },
                  { header: "Approval Status", key: "status", width: 20 },
                  { header: "Description", key: "description", width: 32 },
                ],
                rows: rows.map((r) => ({
                  employeeName: r.employeeName,
                  expenseType: r.expenseType,
                  projectTag: r.projectTag,
                  category:
                    expenseCategories.find((c) => c.id === r.expenseCategoryId)?.name ?? "",
                  date: fmtDate(r.createdAt),
                  amount: Number(r.amount || 0),
                  status: r.status,
                  description: r.description ?? "",
                })),
              });
              toast.success("Expense report exported as Excel.");
            } catch {
              toast.error("Could not export expense report.");
            }
          };

          const exportSummaryPdf = async () => {
            try {
              const { exportToBrandedPdf } = await import("@/lib/export-utils");
              await exportToBrandedPdf({
                filename: `expense-summary-report-${todayInKarachi()}`,
                title: "Employee Expense Summary",
                subtitle: `${rows.length} records · Total ${fmtPKR(totalAll)}`,
                summaryPairs: [
                  { label: "Total", value: fmtPKR(totalAll) },
                  { label: "Advances", value: fmtPKR(totalAdvance) },
                  { label: "Reimbursements", value: fmtPKR(totalReimb) },
                  { label: "Settled", value: fmtPKR(totalSettled) },
                ],
                columns: [
                  { header: "Employee", key: "employee", width: 28 },
                  { header: "Type", key: "type", width: 16 },
                  { header: "Project / Account", key: "project", width: 32 },
                  { header: "Date", key: "date", width: 16 },
                  { header: "Amount", key: "amount", width: 20 },
                  { header: "Status", key: "status", width: 22 },
                  { header: "Description", key: "description", width: 34 },
                ],
                rows: rows.map((r) => ({
                  employee: r.employeeName,
                  type: r.expenseType,
                  project: r.projectTag,
                  date: fmtDate(r.createdAt),
                  amount: fmtPKR(Number(r.amount || 0)),
                  status: r.status,
                  description: r.description ?? "",
                })),
                orientation: "landscape",
              });
            } catch {
              toast.error("Could not export expense PDF.");
            }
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
                    <div className="flex flex-col gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs gap-1.5"
                        onClick={exportSummaryExcel}
                      >
                        <Download className="h-3.5 w-3.5" />
                        Excel
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs gap-1.5"
                        onClick={exportSummaryPdf}
                      >
                        <FileText className="h-3.5 w-3.5" />
                        PDF
                      </Button>
                    </div>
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
                          <td colSpan={isTlOrAbove ? 7 : 6} className="p-4">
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
                              {ex.expenseCategoryId && (
                                <div className="text-xs text-muted-foreground">
                                  {expenseCategories.find((c) => c.id === ex.expenseCategoryId)
                                    ?.name ?? "Expense head"}
                                </div>
                              )}
                              {ex.description && (
                                <div className="text-xs text-muted-foreground truncate max-w-xs">
                                  {ex.description}
                                </div>
                              )}
                              {ex.billUrl && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewReceipt({
                                      id: ex.id,
                                      fileName: ex.billName ?? "Bill",
                                      kind: "bill",
                                    })
                                  }
                                  className="mt-1 mr-2 inline-flex items-center gap-1 text-xs text-primary hover:underline"
                                >
                                  <FileText className="h-3 w-3" />
                                  {ex.billName ?? "Bill"}
                                </button>
                              )}
                              {ex.receiptUrl ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewReceipt({
                                      id: ex.id,
                                      fileName: ex.receiptName ?? "Receipt",
                                      kind: "receipt",
                                    })
                                  }
                                  className="mt-1 mr-2 inline-flex items-center gap-1 text-xs text-primary hover:underline"
                                >
                                  <Receipt className="h-3 w-3" />
                                  {ex.receiptName ?? "Receipt"}
                                </button>
                              ) : isAccountsOrAbove && ex.status !== "accounts_settled" ? (
                                <label className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer">
                                  <Receipt className="h-3 w-3" />
                                  {uploadingReceiptId === ex.id ? "Uploading..." : "Attach receipt"}
                                  <input
                                    type="file"
                                    className="hidden"
                                    accept=".pdf,.png,.jpg,.jpeg,.webp,.gif"
                                    disabled={uploadingReceiptId === ex.id}
                                    onChange={(e) => handleReceiptUpload(ex.id, e)}
                                  />
                                </label>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => {
                                  setTrailExpenseId(ex.id);
                                  setTrailOpen(true);
                                }}
                                className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                              >
                                <CalendarClock className="h-3 w-3" />
                                Trail
                              </button>
                            </td>
                            <td className="py-3.5 px-4 text-muted-foreground whitespace-nowrap">
                              {fmtDate(ex.createdAt)}
                            </td>
                            <td className="py-3.5 px-4 text-right font-semibold tabular-nums">
                              {fmtPKR(Number(ex.amount))}
                            </td>
                            <td className="py-3.5 px-4">
                              <StatusChip value={ex.status} />
                              <div className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                                {ex.lineManagerApprovedAt && (
                                  <div>
                                    LM: {ex.lineManagerApprovedByName ?? "—"} ·{" "}
                                    {fmtDate(ex.lineManagerApprovedAt)}
                                  </div>
                                )}
                                {ex.adminOpsApprovedAt && (
                                  <div>
                                    Ops: {ex.adminOpsApprovedByName ?? "—"} ·{" "}
                                    {fmtDate(ex.adminOpsApprovedAt)}
                                  </div>
                                )}
                                {ex.accountsSettledAt && (
                                  <div>
                                    Accounts: {ex.accountsSettledByName ?? "—"} ·{" "}
                                    {fmtDate(ex.accountsSettledAt)}
                                  </div>
                                )}
                                {ex.accountsNotes && <div>Note: {ex.accountsNotes}</div>}
                                {ex.rejectionReason && (
                                  <div className="text-rose-600 dark:text-rose-400">
                                    Reason: {ex.rejectionReason}
                                  </div>
                                )}
                              </div>
                            </td>
                            {isTlOrAbove && (
                              <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                                {ex.status !== "accounts_settled" &&
                                  (isManagerOrAdmin ||
                                    (ex.profileId === currentUserId &&
                                      ex.status === "submitted")) && (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 text-xs"
                                      onClick={() => openEditExpense(ex)}
                                    >
                                      Edit
                                    </Button>
                                  )}
                                {ex.status !== "accounts_settled" &&
                                  (isManagerOrAdmin ||
                                    (ex.profileId === currentUserId &&
                                      (ex.status === "submitted" || ex.status === "rejected"))) && (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 text-xs text-destructive hover:text-destructive"
                                      onClick={() =>
                                        runAction(
                                          () => deleteExpenseAction({ expenseId: ex.id }),
                                          "Expense deleted.",
                                          false,
                                        )
                                      }
                                    >
                                      Delete
                                    </Button>
                                  )}
                                {ex.status === "submitted" && ex.profileId !== currentUserId && (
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
                                {(ex.status === "submitted" ||
                                  ex.status === "line_manager_approved") &&
                                  ex.profileId !== currentUserId && (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 text-xs text-rose-600"
                                      onClick={() => {
                                        setRejectTarget({ id: ex.id, name: ex.employeeName });
                                        setRejectReason("");
                                      }}
                                    >
                                      Reject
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

      {/* SECTION 4a: MY PAYSLIPS (Team Lead / DO self-service) */}
      {section === "payroll" &&
        !isManagerOrAdmin &&
        role !== "accounts" &&
        (() => {
          const runLabel = (runId: string) => {
            const run = payrollRuns.find((r) => r.id === runId);
            if (!run) return "—";
            return `${new Date(run.year, run.month - 1, 1).toLocaleString("en-US", {
              month: "long",
            })} ${run.year}`;
          };
          const mySlips = payslips;
          return (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  {role === "team_lead" ? "Team Payslips" : "My Payslips"}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50 text-muted-foreground border-b">
                    <tr>
                      <th className="text-left py-3 px-4 font-medium">Employee</th>
                      <th className="text-left py-3 px-4 font-medium">Period</th>
                      <th className="text-right py-3 px-4 font-medium">Base Salary</th>
                      <th className="text-right py-3 px-4 font-medium">Allowances</th>
                      <th className="text-right py-3 px-4 font-medium">Deductions</th>
                      <th className="text-right py-3 px-4 font-medium">Net Pay</th>
                      <th className="text-left py-3 px-4 font-medium">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {mySlips.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-4">
                          <EmptyState
                            icon={HandCoins}
                            title="No payslips issued yet"
                            description="Payslips appear here once payroll for the month is processed and released."
                          />
                        </td>
                      </tr>
                    ) : (
                      mySlips.map((slip) => {
                        const deductions =
                          Number(slip.absentDeduction || 0) +
                          Number(slip.loanDeduction || 0) +
                          Number(slip.otherDeductions || 0);
                        return (
                          <tr key={slip.id} className="hover:bg-muted/30">
                            <td className="py-3.5 px-4 font-semibold">{slip.employeeName}</td>
                            <td className="py-3.5 px-4 font-semibold">{runLabel(slip.runId)}</td>
                            <td className="py-3.5 px-4 text-right tabular-nums">
                              {fmtPKR(Number(slip.baseSalary || 0))}
                            </td>
                            <td className="py-3.5 px-4 text-right tabular-nums">
                              {fmtPKR(Number(slip.allowances || 0))}
                            </td>
                            <td className="py-3.5 px-4 text-right tabular-nums text-rose-600 dark:text-rose-400">
                              {fmtPKR(deductions)}
                            </td>
                            <td className="py-3.5 px-4 text-right tabular-nums font-semibold">
                              {fmtPKR(Number(slip.netPay || 0))}
                            </td>
                            <td className="py-3.5 px-4 text-muted-foreground">
                              {slip.notes || "—"}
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

      {/* SECTION 4: PAYROLL RUNS */}
      {section === "payroll" &&
        (isManagerOrAdmin || role === "accounts") &&
        (() => {
          const selectedRun =
            payrollRuns.find((run) => run.id === selectedRunId) ?? payrollRuns[0] ?? null;
          const runSlips = selectedRun
            ? payslips
                .filter((slip) => slip.runId === selectedRun.id)
                .filter((slip) => !q || slip.employeeName.toLowerCase().includes(q))
            : [];
          const totals = runSlips.reduce(
            (acc, slip) => {
              acc.base += Number(slip.baseSalary || 0);
              acc.allowances += Number(slip.allowances || 0);
              acc.absent += Number(slip.absentDeduction || 0);
              acc.loan += Number(slip.loanDeduction || 0);
              acc.other += Number(slip.otherDeductions || 0);
              acc.net += Number(slip.netPay || 0);
              return acc;
            },
            { base: 0, allowances: 0, absent: 0, loan: 0, other: 0, net: 0 },
          );
          const monthLabel = selectedRun
            ? `${new Date(selectedRun.year, selectedRun.month - 1, 1).toLocaleString("en-US", { month: "long" })} ${selectedRun.year}`
            : `${new Date(Number(payrollYear), Number(payrollMonth) - 1, 1).toLocaleString("en-US", { month: "long" })} ${payrollYear}`;

          const exportHrmsReportExcel = async () => {
            if (!selectedRun) return;
            try {
              const { exportToStyledExcel } = await import("@/lib/export-utils");
              const cols = [
                { header: "Employee Name", key: "employeeName", width: 24 },
                { header: "CNIC No", key: "cnicNo", width: 18 },
                { header: "Monthly Salary", key: "monthlySalary", width: 15 },
                { header: "Attendance Days", key: "attendanceDays", width: 15 },
                { header: "Earned Basic", key: "earnedBasic", width: 14 },
                { header: "OT Hours", key: "otHours", width: 10 },
                { header: "OT Amount", key: "otAmount", width: 13 },
                { header: "Basic Salary", key: "basicSalary", width: 14 },
                { header: "Medical", key: "medical", width: 12 },
                { header: "Fuel Allowance", key: "fuel", width: 14 },
                { header: "Food", key: "food", width: 12 },
                { header: "Overtime Payment", key: "overtimePayment", width: 16 },
                { header: "Arrears", key: "arrears", width: 12 },
                { header: "Gross Pay", key: "grossPay", width: 14 },
                { header: "Absent Deduction", key: "absentDeduction", width: 16 },
                { header: "Tax", key: "tax", width: 12 },
                { header: "Employee PF Share", key: "pfShare", width: 17 },
                { header: "EOBI", key: "eobi", width: 11 },
                { header: "Loan", key: "loan", width: 12 },
                { header: "Extra Income", key: "extraIncome", width: 13 },
                { header: "Tax", key: "extraIncomeTax", width: 12 },
                { header: "Total Deduction", key: "totalDeduction", width: 15 },
                { header: "Net Pay", key: "netPay", width: 14 },
                { header: "Monthly Bonus", key: "monthlyBonus", width: 15 },
              ];
              const rows = runSlips.map((slip) => {
                const emp = employees.find((e) => e.id === slip.profileId);
                const base = Number(slip.baseSalary) || 0;
                const allowances = Number(slip.allowances) || 0;
                const ot = Number(slip.otAllowance ?? 0) || 0;
                const medical = Number(slip.medicalAllowance ?? 0) || 0;
                const fuel = Number(slip.fuelAllowance ?? 0) || 0;
                const food = Number(slip.foodAccommodationAllowance ?? 0) || 0;
                const arrears = Number(slip.arrearsAllowance ?? 0) || 0;
                const extraIncome = Number(slip.extraIncome ?? 0) || 0;
                const monthlyBonus = Number(slip.monthlyBonus ?? 0) || 0;
                const absent = Number(slip.absentDeduction) || 0;
                const loan = Number(slip.loanDeduction) || 0;
                const eobi = Number(slip.eobiDeduction ?? 0) || 0;
                const tax = Number(slip.taxDeduction ?? 0) || 0;
                const extraIncomeTax = Number(slip.extraIncomeTax ?? 0) || 0;
                const pf = Number(slip.pfDeduction ?? 0) || 0;
                const assetBuyback = Number(slip.assetBuybackDeduction ?? 0) || 0;
                const advanceSalary = Number(slip.advanceSalaryDeduction ?? 0) || 0;
                const other = Number(slip.otherDeductions) || 0;
                const gross = Number(slip.grossPay ?? 0) || base + allowances + extraIncome + monthlyBonus;
                const totalDeduction =
                  absent + loan + eobi + tax + extraIncomeTax + pf + assetBuyback + advanceSalary + other;
                const attendanceDays = Math.max(
                  0,
                  (Number(slip.workingDays) || 0) - (Number(slip.absentDays) || 0),
                );
                const perDay = Number(slip.perDayRate ?? 0) || (slip.workingDays ? base / slip.workingDays : 0);
                return {
                  employeeName: slip.employeeName,
                  cnicNo: emp?.cnicNumber ?? "",
                  monthlySalary: base,
                  attendanceDays,
                  earnedBasic: Number((perDay * attendanceDays).toFixed(2)),
                  otHours: Number(slip.otHours ?? 0) || 0,
                  otAmount: ot,
                  basicSalary: base,
                  medical,
                  fuel,
                  food,
                  overtimePayment: ot,
                  arrears,
                  grossPay: gross,
                  absentDeduction: absent,
                  tax,
                  pfShare: pf,
                  eobi,
                  loan,
                  extraIncome,
                  extraIncomeTax,
                  totalDeduction,
                  netPay: Number(slip.netPay) || 0,
                  monthlyBonus,
                };
              });
              await exportToStyledExcel({
                filename: `hrms-report-${selectedRun.year}-${String(selectedRun.month).padStart(2, "0")}`,
                sheetName: "HRMS Report",
                columns: cols,
                rows,
              });
              toast.success("HRMS report exported as Excel.");
            } catch {
              toast.error("Could not export HRMS report.");
            }
          };

          const exportAllowanceDeductionPdf = async (slip: (typeof payslips)[number]) => {
            try {
              const { exportToBrandedPdf } = await import("@/lib/export-utils");
              const emp = employees.find((e) => e.id === slip.profileId);
              const rows = [
                { item: "OT Allowance", type: "Allowance", amount: fmtPKR(Number(slip.otAllowance ?? 0)) },
                { item: "Medical Allowance", type: "Allowance", amount: fmtPKR(Number(slip.medicalAllowance ?? 0)) },
                { item: "Fuel Allowance", type: "Allowance", amount: fmtPKR(Number(slip.fuelAllowance ?? 0)) },
                { item: "Food / Accommodation", type: "Allowance", amount: fmtPKR(Number(slip.foodAccommodationAllowance ?? 0)) },
                { item: "Arrears", type: "Allowance", amount: fmtPKR(Number(slip.arrearsAllowance ?? 0)) },
                { item: "Extra Income", type: "Allowance", amount: fmtPKR(Number(slip.extraIncome ?? 0)) },
                { item: "Monthly Bonus", type: "Allowance", amount: fmtPKR(Number(slip.monthlyBonus ?? 0)) },
                { item: "Absent Deduction", type: "Deduction", amount: fmtPKR(Number(slip.absentDeduction)) },
                { item: "EOBI", type: "Deduction", amount: fmtPKR(Number(slip.eobiDeduction ?? 0)) },
                { item: "Income Tax", type: "Deduction", amount: fmtPKR(Number(slip.taxDeduction ?? 0)) },
                { item: "Extra Income Tax", type: "Deduction", amount: fmtPKR(Number(slip.extraIncomeTax ?? 0)) },
                { item: "Employee PF Share", type: "Deduction", amount: fmtPKR(Number(slip.pfDeduction ?? 0)) },
                { item: "Loan", type: "Deduction", amount: fmtPKR(Number(slip.loanDeduction)) },
                { item: "Asset Buyback", type: "Deduction", amount: fmtPKR(Number(slip.assetBuybackDeduction ?? 0)) },
                { item: "Advance Salary", type: "Deduction", amount: fmtPKR(Number(slip.advanceSalaryDeduction ?? 0)) },
                { item: "Other Deductions", type: "Deduction", amount: fmtPKR(Number(slip.otherDeductions)) },
              ];
              await exportToBrandedPdf({
                filename: `allowance-deduction-${slip.employeeName.replace(/\s+/g, "-").toLowerCase()}-${selectedRun?.year}-${String(selectedRun?.month).padStart(2, "0")}`,
                title: `Allowances & Deductions — ${slip.employeeName}`,
                subtitle: `${monthLabel} · CNIC: ${emp?.cnicNumber ?? "—"} · Gross ${fmtPKR(Number(slip.grossPay ?? slip.baseSalary))} · Net ${fmtPKR(Number(slip.netPay))}`,
                columns: [
                  { header: "Item", key: "item", width: 40 },
                  { header: "Type", key: "type", width: 24 },
                  { header: "Amount (PKR)", key: "amount", width: 26 },
                ],
                rows,
                orientation: "portrait",
              });
            } catch {
              toast.error("Could not export allowance/deduction PDF.");
            }
          };

          const exportBankCsv = () => {
            if (!selectedRun) return;
            const headers = ["Employee", "Net Pay (PKR)"];
            const csvRows = [
              headers.join(","),
              ...runSlips.map((slip) =>
                [`"${slip.employeeName.replace(/"/g, '""')}"`, slip.netPay].join(","),
              ),
            ].join("\r\n");
            const blob = new Blob([csvRows], { type: "text/csv;charset=utf-8;" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `payroll-bank-sheet-${selectedRun.year}-${String(selectedRun.month).padStart(2, "0")}.csv`;
            link.click();
            URL.revokeObjectURL(url);
            toast.success("Bank transfer sheet exported.");
          };

          const exportPayrollPdf = async () => {
            if (!selectedRun) return;
            try {
              const { exportToBrandedPdf } = await import("@/lib/export-utils");
              await exportToBrandedPdf({
                filename: `payroll-${selectedRun.year}-${String(selectedRun.month).padStart(2, "0")}`,
                title: `Payroll Register — ${monthLabel}`,
                subtitle: `${runSlips.length} employees · Status: ${selectedRun.status}`,
                summaryPairs: [
                  { label: "Base", value: fmtPKR(totals.base) },
                  { label: "Allowances", value: fmtPKR(totals.allowances) },
                  {
                    label: "Deductions",
                    value: fmtPKR(totals.absent + totals.loan + totals.other),
                  },
                  { label: "Net Payable", value: fmtPKR(totals.net) },
                ],
                columns: [
                  { header: "Employee", key: "employee", width: 40 },
                  { header: "Base", key: "base", width: 20 },
                  { header: "Allow.", key: "allowances", width: 18 },
                  { header: "Absent", key: "absent", width: 18 },
                  { header: "Loan", key: "loan", width: 18 },
                  { header: "Other", key: "other", width: 18 },
                  { header: "Net Pay", key: "net", width: 22 },
                ],
                rows: runSlips.map((slip) => ({
                  employee: slip.employeeName,
                  base: fmtPKR(Number(slip.baseSalary)),
                  allowances: fmtPKR(Number(slip.allowances)),
                  absent: fmtPKR(Number(slip.absentDeduction)),
                  loan: fmtPKR(Number(slip.loanDeduction)),
                  other: fmtPKR(Number(slip.otherDeductions)),
                  net: fmtPKR(Number(slip.netPay)),
                })),
                orientation: "landscape",
              });
              toast.success("Payroll register exported as PDF.");
            } catch {
              toast.error("Could not export payroll PDF.");
            }
          };

          return (
            <>
              <Card>
                <CardContent className="p-5 space-y-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                    <div>
                      <p className="text-sm font-semibold">Monthly Payroll</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Draft → Approved → Paid. Attendance absences and active loan deductions are
                        applied automatically and can be adjusted while the run is a draft.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="w-28 space-y-1.5">
                        <Label className="text-xs">Month</Label>
                        <SearchableSelect
                          options={Array.from({ length: 12 }, (_, i) => ({
                            value: String(i + 1),
                            label: new Date(2000, i, 1).toLocaleString("en-US", {
                              month: "short",
                            }),
                          }))}
                          value={payrollMonth}
                          onValueChange={setPayrollMonth}
                        />
                      </div>
                      <div className="w-24 space-y-1.5">
                        <Label className="text-xs">Year</Label>
                        <SearchableSelect
                          options={[
                            now.getFullYear() - 1,
                            now.getFullYear(),
                            now.getFullYear() + 1,
                          ].map((year) => ({ value: String(year), label: String(year) }))}
                          value={payrollYear}
                          onValueChange={setPayrollYear}
                        />
                      </div>
                      <Button
                        size="sm"
                        className="h-9 text-xs gap-1.5"
                        disabled={busy}
                        onClick={() =>
                          runAction(
                            () =>
                              generatePayrollRunAction({
                                month: Number(payrollMonth),
                                year: Number(payrollYear),
                                notes: payrollNotes || undefined,
                              }),
                            "Payroll draft generated.",
                          )
                        }
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Process Payroll
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-end gap-3 border-t pt-3">
                    <div className="w-64 space-y-1.5">
                      <Label className="text-xs">Payroll Run</Label>
                      <SearchableSelect
                        options={
                          payrollRuns.length
                            ? payrollRuns.map((run) => ({
                                value: run.id,
                                label: `${new Date(run.year, run.month - 1, 1).toLocaleString("en-US", { month: "short" })} ${run.year} · ${run.status}`,
                              }))
                            : [{ value: "", label: "No payroll runs yet" }]
                        }
                        value={selectedRun?.id ?? ""}
                        onValueChange={setSelectedRunId}
                      />
                    </div>
                    <Input
                      value={payrollNotes}
                      onChange={(e) => setPayrollNotes(e.target.value)}
                      placeholder="Optional run note…"
                      className="h-9 text-xs max-w-xs"
                    />
                    {selectedRun && (
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusChip value={selectedRun.status} />
                        {selectedRun.status === "draft" && (
                          <Button
                            size="sm"
                            className="h-8 text-xs"
                            disabled={busy}
                            onClick={() =>
                              runAction(
                                () => approvePayrollRunAction({ runId: selectedRun.id }),
                                "Payroll run approved.",
                                false,
                              )
                            }
                          >
                            Approve Run
                          </Button>
                        )}
                        {selectedRun.status === "approved" && (
                          <Button
                            size="sm"
                            className="h-8 text-xs"
                            disabled={busy}
                            onClick={() =>
                              runAction(
                                () => markPayrollRunPaidAction({ runId: selectedRun.id }),
                                "Payroll marked paid; loan balances updated.",
                              )
                            }
                          >
                            Mark Paid
                          </Button>
                        )}
                        {selectedRun.status === "draft" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 text-xs text-rose-600"
                            disabled={busy}
                            onClick={() =>
                              runAction(
                                () => deletePayrollRunAction({ runId: selectedRun.id }),
                                "Draft payroll run deleted.",
                              )
                            }
                          >
                            Delete Draft
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              {selectedRun && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <Card>
                      <CardContent className="p-5">
                        <p className="text-xs font-medium text-muted-foreground">Gross Salary</p>
                        <p className="text-2xl font-semibold tracking-tight tabular-nums mt-1">
                          {fmtPKR(totals.base + totals.allowances)}
                        </p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-5">
                        <p className="text-xs font-medium text-muted-foreground">
                          Attendance Deductions
                        </p>
                        <p className="text-2xl font-semibold tracking-tight tabular-nums mt-1 text-rose-600 dark:text-rose-400">
                          {fmtPKR(totals.absent)}
                        </p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-5">
                        <p className="text-xs font-medium text-muted-foreground">
                          Loan / Other Deductions
                        </p>
                        <p className="text-2xl font-semibold tracking-tight tabular-nums mt-1 text-rose-600 dark:text-rose-400">
                          {fmtPKR(totals.loan + totals.other)}
                        </p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-5 flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-medium text-muted-foreground">Net Payable</p>
                          <p className="text-2xl font-semibold tracking-tight tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
                            {fmtPKR(totals.net)}
                          </p>
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 text-xs gap-1.5"
                            onClick={exportBankCsv}
                          >
                            <Download className="h-3.5 w-3.5" />
                            Bank CSV
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 text-xs gap-1.5"
                            onClick={exportPayrollPdf}
                          >
                            <FileText className="h-3.5 w-3.5" />
                            PDF
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 text-xs gap-1.5"
                            onClick={exportHrmsReportExcel}
                          >
                            <Download className="h-3.5 w-3.5" />
                            HRMS Report Excel
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  </div>

                  <Card>
                    <CardContent className="p-0 overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-muted/50 text-muted-foreground border-b">
                          <tr>
                            <th className="text-left py-3 px-4 font-medium">Employee</th>
                            <th className="text-right py-3 px-4 font-medium">Base</th>
                            <th className="text-right py-3 px-4 font-medium">Allowances</th>
                            <th className="text-right py-3 px-4 font-medium">Absent</th>
                            <th className="text-right py-3 px-4 font-medium">Loan</th>
                            <th className="text-right py-3 px-4 font-medium">Other</th>
                            <th className="text-right py-3 px-4 font-medium">Net Pay</th>
                            <th className="text-right py-3 px-4 font-medium">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/70">
                          {runSlips.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="p-4">
                                <EmptyState
                                  icon={HandCoins}
                                  title="No payslips in this run"
                                  description="Payslips are generated automatically from employee salary and attendance when a run is processed."
                                />
                              </td>
                            </tr>
                          ) : (
                            runSlips.map((slip) => (
                              <tr key={slip.id} className="hover:bg-muted/30">
                                <td className="py-3.5 px-4 font-semibold">{slip.employeeName}</td>
                                <td className="py-3.5 px-4 text-right tabular-nums">
                                  {fmtPKR(Number(slip.baseSalary))}
                                </td>
                                <td className="py-3.5 px-4 text-right tabular-nums">
                                  {fmtPKR(Number(slip.allowances))}
                                </td>
                                <td className="py-3.5 px-4 text-right tabular-nums text-rose-600 dark:text-rose-400">
                                  {fmtPKR(Number(slip.absentDeduction))}
                                  <span className="block text-xs text-muted-foreground">
                                    {slip.absentDays} day(s) · {slip.workingDays} working
                                  </span>
                                </td>
                                <td className="py-3.5 px-4 text-right tabular-nums text-rose-600 dark:text-rose-400">
                                  {fmtPKR(Number(slip.loanDeduction))}
                                </td>
                                <td className="py-3.5 px-4 text-right tabular-nums text-rose-600 dark:text-rose-400">
                                  {fmtPKR(Number(slip.otherDeductions))}
                                </td>
                                <td className="py-3.5 px-4 text-right font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                                  {fmtPKR(Number(slip.netPay))}
                                </td>
                                <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 text-xs"
                                    onClick={() => {
                                      const emp = employees.find((e) => e.id === slip.profileId);
                                      const monthName = new Date(
                                        selectedRun.year,
                                        selectedRun.month - 1,
                                        1,
                                      ).toLocaleString("en-US", { month: "long" });
                                      const base = Number(slip.baseSalary) || 0;
                                      const ot = Number(slip.otAllowance ?? 0) || 0;
                                      const medical = Number(slip.medicalAllowance ?? 0) || 0;
                                      const fuel = Number(slip.fuelAllowance ?? 0) || 0;
                                      const food = Number(slip.foodAccommodationAllowance ?? 0) || 0;
                                      const arrears = Number(slip.arrearsAllowance ?? 0) || 0;
                                      const totalAllow = Number(slip.allowances) || 0;
                                      const otherAllow = Math.max(
                                        0,
                                        totalAllow - (ot + medical + fuel + food + arrears),
                                      );
                                      const gross = Number(slip.grossPay ?? 0) || base + totalAllow;
                                      downloadPayslipPdf({
                                        employeeName: slip.employeeName,
                                        employeeCode: emp?.employeeCode,
                                        department: emp?.department,
                                        bankName: emp?.bankName,
                                        bankAccountTitle: emp?.bankAccountTitle,
                                        bankAccountNumber: emp?.bankAccountNumber,
                                        bankIban: emp?.bankIban,
                                        monthLabel: monthName,
                                        year: selectedRun.year,
                                        status: selectedRun.status,
                                        baseSalary: base,
                                        otAllowance: ot,
                                        medicalAllowance: medical,
                                        fuelAllowance: fuel,
                                        foodAccommodationAllowance: food,
                                        arrearsAllowance: arrears,
                                        otherAllowances: otherAllow,
                                        extraIncome: Number(slip.extraIncome ?? 0) || 0,
                                        monthlyBonus: Number(slip.monthlyBonus ?? 0) || 0,
                                        grossPay: gross,
                                        eobiDeduction: Number(slip.eobiDeduction ?? 0) || 0,
                                        loanDeduction: Number(slip.loanDeduction) || 0,
                                        taxDeduction:
                                          (Number(slip.taxDeduction ?? 0) || 0) +
                                          (Number(slip.extraIncomeTax ?? 0) || 0),
                                        absentDeduction: Number(slip.absentDeduction) || 0,
                                        pfDeduction: Number(slip.pfDeduction ?? 0) || 0,
                                        assetBuybackDeduction:
                                          Number(slip.assetBuybackDeduction ?? 0) || 0,
                                        advanceSalaryDeduction:
                                          Number(slip.advanceSalaryDeduction ?? 0) || 0,
                                        otherDeductions: Number(slip.otherDeductions) || 0,
                                        netPay: Number(slip.netPay) || 0,
                                        workingDays: slip.workingDays,
                                        absentDays: Number(slip.absentDays) || 0,
                                        notes: slip.notes,
                                      });
                                    }}
                                  >
                                    PDF
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 text-xs"
                                    onClick={() => exportAllowanceDeductionPdf(slip)}
                                  >
                                    Allow/Ded PDF
                                  </Button>
                                  {selectedRun.status === "draft" ? (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-7 text-xs"
                                      onClick={() => openSlipAdjust(slip)}
                                    >
                                      Adjust
                                    </Button>
                                  ) : (
                                    <span className="text-xs text-muted-foreground">
                                      Locked
                                    </span>
                                  )}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </CardContent>
                  </Card>
                </>
              )}
            </>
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
            <>
              <div className="flex items-center justify-between pt-2">
                <div>
                  <p className="text-sm font-semibold">Loans &amp; Perks</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Active loans feed the monthly payroll deduction automatically; loans are reduced
                    when a run is marked paid.
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs gap-1.5"
                  onClick={() => {
                    if (!isManagerOrAdmin) setLpEmpId(currentUserId);
                    setModalOpen(true);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {isManagerOrAdmin ? "Add Loan / Perk" : "Apply for Loan / Perk"}
                </Button>
              </div>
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
                              actionLabel={isManagerOrAdmin ? "Add Loan or Perk" : "Apply for Loan / Perk"}
                              onAction={() => {
                                if (!isManagerOrAdmin) setLpEmpId(currentUserId);
                                setModalOpen(true);
                              }}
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
            </>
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
            <>
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">My Allotted Assets</CardTitle>
                </CardHeader>
                <CardContent className="p-0 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 text-muted-foreground border-b">
                      <tr>
                        <th className="text-left py-3 px-4 font-medium">Asset</th>
                        <th className="text-left py-3 px-4 font-medium">Category</th>
                        <th className="text-left py-3 px-4 font-medium">Code / Serial</th>
                        <th className="text-left py-3 px-4 font-medium">Allotted</th>
                        <th className="text-left py-3 px-4 font-medium">Status</th>
                        <th className="text-right py-3 px-4 font-medium">Forms</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {myAssets.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="text-center py-8 text-muted-foreground">
                            No assets currently allotted to you.
                          </td>
                        </tr>
                      ) : (
                        myAssets.map((asset) => {
                          const me = employees.find((e) => e.id === currentUserId);
                          return (
                            <tr key={asset.id} className="hover:bg-muted/30">
                              <td className="py-3.5 px-4 font-semibold">{asset.name}</td>
                              <td className="py-3.5 px-4 capitalize text-muted-foreground">
                                {asset.category ?? "—"}
                              </td>
                              <td className="py-3.5 px-4 text-muted-foreground">
                                {[asset.assetCode, asset.serialNumber].filter(Boolean).join(" · ") ||
                                  "—"}
                              </td>
                              <td className="py-3.5 px-4 text-muted-foreground whitespace-nowrap">
                                {fmtDate(asset.assignedAt)}
                              </td>
                              <td className="py-3.5 px-4">
                                <StatusChip value={asset.status} />
                              </td>
                              <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs"
                                  onClick={() =>
                                    downloadAssetHandoverPdf({
                                      mode: "handover",
                                      employeeName: me?.fullName ?? "Employee",
                                      employeeCode: me?.employeeCode,
                                      department: me?.department,
                                      designation: me?.designation,
                                      cnicNumber: me?.cnicNumber,
                                      phone: me?.phone,
                                      assetName: asset.name,
                                      assetCategory: asset.category,
                                      assetCode: asset.assetCode,
                                      serialNumber: asset.serialNumber,
                                      dateIso: asset.assignedAt.slice(0, 10),
                                    })
                                  }
                                >
                                  Handover PDF
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 text-xs"
                                  onClick={() =>
                                    downloadAssetHandoverPdf({
                                      mode: "return",
                                      employeeName: me?.fullName ?? "Employee",
                                      employeeCode: me?.employeeCode,
                                      department: me?.department,
                                      designation: me?.designation,
                                      cnicNumber: me?.cnicNumber,
                                      phone: me?.phone,
                                      assetName: asset.name,
                                      assetCategory: asset.category,
                                      assetCode: asset.assetCode,
                                      serialNumber: asset.serialNumber,
                                    })
                                  }
                                >
                                  Return PDF
                                </Button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </CardContent>
              </Card>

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
                        <th className="text-left py-3 px-4 font-medium">Allotted Asset</th>
                        {isTlOrAbove && (
                          <th className="text-right py-3 px-4 font-medium">Action</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {rows.length === 0 ? (
                        <tr>
                          <td colSpan={isTlOrAbove ? 8 : 7} className="p-4">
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
                            <td className="py-3.5 px-4 capitalize font-medium">
                              {r.assetCategory}
                            </td>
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
                            <td className="py-3.5 px-4 text-muted-foreground">
                              {r.assetId
                                ? (assetRegister.find((a) => a.id === r.assetId)?.name ??
                                  "Allotted")
                                : "—"}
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
                                              status: isManagerOrAdmin
                                                ? "approved"
                                                : "line_manager_approved",
                                            }),
                                          isManagerOrAdmin
                                            ? "Asset request approved."
                                            : "Asset request approved by Line Manager.",
                                          false,
                                        )
                                      }
                                    >
                                      {isManagerOrAdmin ? "Approve" : "LM Approve"}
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
                                {r.status === "line_manager_approved" && isManagerOrAdmin && (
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
                                {r.status === "approved" && !r.assetId && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 text-xs"
                                    onClick={() => {
                                      setAllotTarget(r);
                                      setAllotMode("new");
                                      setAllotAssetId("");
                                      setAllotName("");
                                      setAllotNotes("");
                                    }}
                                  >
                                    Allot Asset
                                  </Button>
                                )}
                                {role === "admin" && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 text-xs text-rose-600"
                                    onClick={() => setDeleteRequestTarget(r)}
                                  >
                                    Delete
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

      {/* SECTION 6: PERFORMANCE (KPIs & OKRs) */}
      {section === "performance" &&
        (() => {
          const quarterForMonth = (m: number) => `Q${Math.floor((m - 1) / 3) + 1}`;
          const periodQuarter =
            perfPeriod === "quarter"
              ? perfQuarter
              : perfPeriod === "month"
                ? quarterForMonth(Number(perfMonth))
                : null;
          const filteredReviews = reviews.filter((rev) => {
            if (rev.reviewYear !== Number(perfYear)) return false;
            if (periodQuarter && rev.quarter !== periodQuarter) return false;
            return true;
          });
          const selectedPeriodKey =
            perfPeriod === "quarter"
              ? `quarter-${perfYear}-${perfQuarter}`
              : perfPeriod === "month"
                ? `month-${perfYear}-${String(perfMonth).padStart(2, "0")}`
                : `year-${perfYear}`;
          const periodAttainment = performanceAttainmentByPeriod
            ? (performanceAttainmentByPeriod[selectedPeriodKey] ?? [])
            : performanceAttainment;
          const periodLabel =
            perfPeriod === "quarter"
              ? `${perfQuarter} ${perfYear}`
              : perfPeriod === "month"
                ? `${MONTH_LABELS[Number(perfMonth) - 1] ?? perfMonth} ${perfYear}`
                : `Annual ${perfYear}`;
          const rows = filteredReviews.filter(
            (rev) => !q || rev.employeeName.toLowerCase().includes(q),
          );
          const finalized = rows.filter((rev) => rev.cycleStatus === "finalized");
          const teamAverage = finalized.length
            ? finalized.reduce((sum, rev) => sum + Number(rev.overallScore || 0), 0) /
              finalized.length
            : 0;

          const okrLabelsFor = (employeeName: string) => {
            const rev = filteredReviews.find((r) => r.employeeName === employeeName);
            if (!rev || !Array.isArray(rev.okrs)) return "—";
            const labels = (rev.okrs as unknown[])
              .map((item) => {
                const okr = item as { objective?: string; summary?: string };
                return okr.objective || okr.summary || "";
              })
              .filter(Boolean);
            return labels.length ? labels.join(", ") : "—";
          };

          const exportPerformanceReport = async () => {
            try {
              const { exportToStyledExcel } = await import("@/lib/export-utils");
              await exportToStyledExcel({
                filename: `performance-report-${perfPeriod}-${perfYear}${perfPeriod === "quarter" ? `-${perfQuarter}` : perfPeriod === "month" ? `-${String(perfMonth).padStart(2, "0")}` : ""}`,
                sheetName: "Performance Report",
                columns: [
                  { header: "Employee", key: "employee", width: 24 },
                  { header: "Period", key: "period", width: 14 },
                  { header: "Target (PKR)", key: "target", width: 16 },
                  { header: "Won Gross (PKR)", key: "wonGross", width: 18 },
                  { header: "Achievement %", key: "achievement", width: 14 },
                  { header: "Self Score", key: "selfScore", width: 12 },
                  { header: "Manager Score", key: "overallScore", width: 14 },
                  { header: "Cycle Status", key: "cycleStatus", width: 14 },
                  { header: "Linked OKRs", key: "okrs", width: 40 },
                  { header: "Reviewer Notes", key: "notes", width: 32 },
                ],
                rows: periodAttainment
                  .filter((a) => !q || a.employeeName.toLowerCase().includes(q))
                  .map((a) => {
                    const rev = filteredReviews.find((r) => r.employeeName === a.employeeName);
                    return {
                      employee: a.employeeName,
                      period: periodLabel,
                      target: Number(a.target),
                      wonGross: Number(a.wonGross),
                      achievement: Number(a.achievementPct),
                      selfScore: rev ? Number(rev.selfScore) : "",
                      overallScore: rev ? Number(rev.overallScore) : "",
                      cycleStatus: rev?.cycleStatus ?? "not reviewed",
                      okrs: okrLabelsFor(a.employeeName),
                      notes: rev?.reviewerNotes ?? "",
                    };
                  }),
              });
              toast.success("Performance report exported as Excel.");
            } catch {
              toast.error("Could not export performance report.");
            }
          };

          return (
            <>
              <Card>
                <CardContent className="p-4 flex flex-wrap items-end gap-3">
                  <div className="w-32 space-y-1.5">
                    <Label className="text-xs">Report Period</Label>
                    <SearchableSelect
                      options={[
                        { value: "quarter", label: "Quarterly" },
                        { value: "month", label: "Monthly" },
                        { value: "year", label: "Annual" },
                      ]}
                      value={perfPeriod}
                      onValueChange={(v) => setPerfPeriod(v as "quarter" | "month" | "year")}
                    />
                  </div>
                  <div className="w-24 space-y-1.5">
                    <Label className="text-xs">Year</Label>
                    <SearchableSelect
                      options={[
                        String(now.getFullYear() - 1),
                        String(now.getFullYear()),
                        String(now.getFullYear() + 1),
                      ].map((y) => ({ value: y, label: y }))}
                      value={perfYear}
                      onValueChange={setPerfYear}
                    />
                  </div>
                  {perfPeriod === "quarter" && (
                    <div className="w-28 space-y-1.5">
                      <Label className="text-xs">Quarter</Label>
                      <SearchableSelect
                        options={["Q1", "Q2", "Q3", "Q4"].map((qq) => ({ value: qq, label: qq }))}
                        value={perfQuarter}
                        onValueChange={(v) => setPerfQuarter(v as "Q1" | "Q2" | "Q3" | "Q4")}
                      />
                    </div>
                  )}
                  {perfPeriod === "month" && (
                    <div className="w-36 space-y-1.5">
                      <Label className="text-xs">Month</Label>
                      <SearchableSelect
                        options={MONTH_LABELS.map((m, i) => ({
                          value: String(i + 1),
                          label: m,
                        }))}
                        value={perfMonth}
                        onValueChange={setPerfMonth}
                      />
                    </div>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 text-xs gap-1.5"
                    onClick={exportPerformanceReport}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export {periodLabel} Report
                  </Button>
                </CardContent>
              </Card>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs font-medium text-muted-foreground">Reviews Logged</p>
                    <p className="text-2xl font-semibold tracking-tight tabular-nums mt-1">
                      {rows.length}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs font-medium text-muted-foreground">Finalized</p>
                    <p className="text-2xl font-semibold tracking-tight tabular-nums mt-1">
                      {finalized.length}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs font-medium text-muted-foreground">
                      Team Average (Finalized)
                    </p>
                    <p className="text-2xl font-semibold tracking-tight tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
                      {teamAverage.toFixed(1)}%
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
                        <th className="text-left py-3 px-4 font-medium">Period</th>
                        <th className="text-left py-3 px-4 font-medium">Weighted KPIs</th>
                        <th className="text-right py-3 px-4 font-medium">Self / Manager</th>
                        <th className="text-left py-3 px-4 font-medium">Cycle</th>
                        {isManagerOrAdmin && (
                          <th className="text-right py-3 px-4 font-medium">Action</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {rows.length === 0 ? (
                        <tr>
                          <td colSpan={isManagerOrAdmin ? 6 : 5} className="p-4">
                            <EmptyState
                              icon={Award}
                              title="No quarterly evaluations logged"
                              description="Record weighted KPI targets, self scores, and manager scores for each team member."
                              actionLabel={isManagerOrAdmin ? "Log Evaluation" : undefined}
                              onAction={isManagerOrAdmin ? () => setModalOpen(true) : undefined}
                            />
                          </td>
                        </tr>
                      ) : (
                        rows.map((rev) => {
                          const kpiList = Array.isArray(rev.kpis) ? rev.kpis : [];
                          const kpiText =
                            kpiList
                              .map((item) => {
                                const kpi = item as {
                                  name?: string;
                                  summary?: string;
                                  weight?: number;
                                };
                                const label = kpi.name || kpi.summary || "KPI";
                                return kpi.weight ? `${label} (${kpi.weight}%)` : label;
                              })
                              .join(", ") || "—";
                          return (
                            <tr key={rev.id} className="hover:bg-muted/30">
                              <td className="py-3.5 px-4 font-semibold">{rev.employeeName}</td>
                              <td className="py-3.5 px-4 font-medium">
                                {rev.quarter} {rev.reviewYear}
                              </td>
                              <td className="py-3.5 px-4 text-muted-foreground max-w-xs">
                                <p className="truncate">{kpiText}</p>
                                {(() => {
                                  const okrList = Array.isArray(rev.okrs) ? rev.okrs : [];
                                  const labels = okrList
                                    .map((item) => {
                                      const okr = item as { objective?: string; summary?: string };
                                      return okr.objective || okr.summary || "";
                                    })
                                    .filter(Boolean);
                                  if (labels.length === 0) return null;
                                  return (
                                    <p className="text-xs text-muted-foreground/80 truncate mt-0.5">
                                      OKRs: {labels.join(", ")}
                                    </p>
                                  );
                                })()}
                              </td>
                              <td className="py-3.5 px-4 text-right font-semibold tabular-nums">
                                <span className="text-muted-foreground">{rev.selfScore}%</span>
                                <span className="mx-1 text-muted-foreground">/</span>
                                <span>{rev.overallScore}%</span>
                              </td>
                              <td className="py-3.5 px-4">
                                <StatusChip value={rev.cycleStatus} />
                              </td>
                              {isManagerOrAdmin && (
                                <td className="py-3.5 px-4 text-right">
                                  {rev.cycleStatus !== "finalized" ? (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-7 text-xs"
                                      disabled={busy}
                                      onClick={() =>
                                        runAction(
                                          () =>
                                            finalizePerformanceReviewAction({ reviewId: rev.id }),
                                          "Review finalized.",
                                          false,
                                        )
                                      }
                                    >
                                      Finalize
                                    </Button>
                                  ) : (
                                    <span className="text-xs text-muted-foreground">
                                      Locked
                                    </span>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">
                    Computed Attainment — {periodLabel}
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 text-muted-foreground border-b">
                      <tr>
                        <th className="text-left py-3 px-4 font-medium">Employee</th>
                        <th className="text-right py-3 px-4 font-medium">Deals</th>
                        <th className="text-right py-3 px-4 font-medium">Won / Lost</th>
                        <th className="text-right py-3 px-4 font-medium">Won Gross</th>
                        <th className="text-right py-3 px-4 font-medium">Target</th>
                        <th className="text-right py-3 px-4 font-medium">Achievement</th>
                        <th className="text-right py-3 px-4 font-medium">Revenue</th>
                        <th className="text-right py-3 px-4 font-medium">Commission</th>
                        <th className="text-right py-3 px-4 font-medium">Expenses</th>
                        <th className="text-right py-3 px-4 font-medium">Compensation</th>
                        <th className="text-left py-3 px-4 font-medium">Linked OKRs</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {periodAttainment.filter(
                        (a) => !q || a.employeeName.toLowerCase().includes(q),
                      ).length === 0 ? (
                        <tr>
                          <td colSpan={11} className="text-center py-10 text-muted-foreground">
                            No production data for this period.
                          </td>
                        </tr>
                      ) : (
                        periodAttainment
                          .filter((a) => !q || a.employeeName.toLowerCase().includes(q))
                          .map((a) => (
                            <tr key={a.profileId} className="hover:bg-muted/30">
                              <td className="py-3.5 px-4 font-semibold">
                                {a.employeeName}
                                {a.department && (
                                  <span className="block text-xs font-normal text-muted-foreground">
                                    {a.department}
                                  </span>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-right tabular-nums">{a.deals}</td>
                              <td className="py-3.5 px-4 text-right tabular-nums">
                                <span className="text-emerald-600 dark:text-emerald-400">
                                  {a.won}
                                </span>
                                {" / "}
                                <span className="text-rose-600 dark:text-rose-400">{a.lost}</span>
                              </td>
                              <td className="py-3.5 px-4 text-right tabular-nums">
                                {fmtPKR(Number(a.wonGross))}
                              </td>
                              <td className="py-3.5 px-4 text-right tabular-nums">
                                {fmtPKR(Number(a.target))}
                              </td>
                              <td className="py-3.5 px-4 text-right font-semibold tabular-nums">
                                {Number(a.achievementPct).toFixed(1)}%
                              </td>
                              <td className="py-3.5 px-4 text-right tabular-nums">
                                {a.revenue === null ? "—" : fmtPKR(Number(a.revenue))}
                              </td>
                              <td className="py-3.5 px-4 text-right tabular-nums">
                                {fmtPKR(Number(a.commission))}
                              </td>
                              <td className="py-3.5 px-4 text-right tabular-nums">
                                {fmtPKR(Number(a.expenses))}
                              </td>
                              <td className="py-3.5 px-4 text-right font-medium tabular-nums">
                                {a.compensation === null ? "—" : fmtPKR(Number(a.compensation))}
                              </td>
                              <td className="py-3.5 px-4 text-muted-foreground max-w-xs truncate">
                                {okrLabelsFor(a.employeeName)}
                              </td>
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

      {/* SECTION 7: QUERY TRACKING */}
      {section === "queries" &&
        (() => {
          const rows = queries.filter(
            (qr) =>
              !q ||
              qr.employeeName.toLowerCase().includes(q) ||
              qr.subject.toLowerCase().includes(q),
          );
          const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
          const openedThisMonth = rows.filter(
            (qr) => new Date(qr.createdAt).getTime() >= monthStart,
          ).length;
          const resolvedThisMonth = rows.filter(
            (qr) => qr.resolvedAt && new Date(qr.resolvedAt).getTime() >= monthStart,
          );
          const overdueCount = rows.filter((qr) => isSlaOverdue(qr.dueAt, qr.status)).length;
          const breachedCount = rows.filter(
            (qr) =>
              (qr.resolvedAt &&
                qr.dueAt &&
                new Date(qr.resolvedAt).getTime() > new Date(qr.dueAt).getTime()) ||
              isSlaOverdue(qr.dueAt, qr.status),
          ).length;
          const resolvedDurations = rows
            .filter((qr) => qr.resolvedAt)
            .map(
              (qr) =>
                (new Date(qr.resolvedAt as string).getTime() - new Date(qr.createdAt).getTime()) /
                3_600_000,
            )
            .filter((hours) => Number.isFinite(hours) && hours >= 0);
          const avgResolutionHours = resolvedDurations.length
            ? resolvedDurations.reduce((sum, hours) => sum + hours, 0) / resolvedDurations.length
            : null;

          return (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs font-medium text-muted-foreground">Opened This Month</p>
                    <p className="text-2xl font-semibold tracking-tight tabular-nums mt-1">
                      {openedThisMonth}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs font-medium text-muted-foreground">Resolved This Month</p>
                    <p className="text-2xl font-semibold tracking-tight tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
                      {resolvedThisMonth.length}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs font-medium text-muted-foreground">Avg Resolution</p>
                    <p className="text-2xl font-semibold tracking-tight tabular-nums mt-1">
                      {avgResolutionHours === null
                        ? "—"
                        : avgResolutionHours < 24
                          ? `${avgResolutionHours.toFixed(1)}h`
                          : `${(avgResolutionHours / 24).toFixed(1)}d`}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs font-medium text-muted-foreground">Currently Overdue</p>
                    <p className="text-2xl font-semibold tracking-tight tabular-nums mt-1 text-rose-600 dark:text-rose-400">
                      {overdueCount}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs font-medium text-muted-foreground">SLA Breaches</p>
                    <p className="text-2xl font-semibold tracking-tight tabular-nums mt-1 text-rose-600 dark:text-rose-400">
                      {breachedCount}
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
                        <th className="text-left py-3 px-4 font-medium">Department</th>
                        <th className="text-left py-3 px-4 font-medium">Query Subject</th>
                        <th className="text-left py-3 px-4 font-medium">Priority</th>
                        <th className="text-left py-3 px-4 font-medium">SLA</th>
                        <th className="text-left py-3 px-4 font-medium">Assigned To</th>
                        <th className="text-left py-3 px-4 font-medium">Status</th>
                        <th className="text-left py-3 px-4 font-medium">1st Response</th>
                        <th className="text-right py-3 px-4 font-medium">Resolution Time</th>
                        <th className="text-right py-3 px-4 font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {rows.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="p-4">
                            <EmptyState
                              icon={LifeBuoy}
                              title="No queries logged"
                              description="Log employee queries to track resolution turnaround time against SLA."
                              actionLabel="Log Query"
                              onAction={() => setModalOpen(true)}
                            />
                          </td>
                        </tr>
                      ) : (
                        rows.map((qr) => {
                          const overdue = isSlaOverdue(qr.dueAt, qr.status);
                          return (
                            <tr
                              key={qr.id}
                              className={
                                overdue ? "bg-rose-50/60 dark:bg-rose-950/20" : "hover:bg-muted/30"
                              }
                            >
                              <td className="py-3.5 px-4 font-semibold">{qr.employeeName}</td>
                              <td className="py-3.5 px-4 capitalize text-muted-foreground">
                                {qr.department}
                              </td>
                              <td className="py-3.5 px-4">
                                <div>{qr.subject}</div>
                                <div className="text-xs text-muted-foreground capitalize">
                                  {qr.category}
                                  {qr.reopenedCount > 0 && ` · reopened ${qr.reopenedCount}×`}
                                  {qr.resolutionCategory && ` · ${qr.resolutionCategory}`}
                                </div>
                              </td>
                              <td className="py-3.5 px-4">
                                <StatusChip value={qr.priority} />
                              </td>
                              <td
                                className={`py-3.5 px-4 whitespace-nowrap font-medium ${
                                  overdue ? "text-rose-600 dark:text-rose-400" : ""
                                }`}
                              >
                                {formatSla(qr.dueAt, qr.status)}
                              </td>
                              <td className="py-3.5 px-4 text-muted-foreground">
                                {qr.assignedToName ?? "Unassigned"}
                              </td>
                              <td className="py-3.5 px-4">
                                <StatusChip value={qr.status} />
                              </td>
                              <td className="py-3.5 px-4 text-muted-foreground tabular-nums">
                                {qr.firstResponseAt
                                  ? formatResolutionTime(qr.createdAt, qr.firstResponseAt)
                                  : "—"}
                              </td>
                              <td className="py-3.5 px-4 text-right font-medium tabular-nums">
                                {formatResolutionTime(qr.createdAt, qr.resolvedAt)}
                              </td>
                              <td className="py-3.5 px-4 text-right space-x-1.5">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs"
                                  onClick={() => {
                                    setReplyQueryId(qr.id);
                                    setReplyText("");
                                  }}
                                >
                                  Respond
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 text-xs"
                                  onClick={() => setThreadTarget(qr.id)}
                                >
                                  Thread
                                  {queryMessages.filter((m) => m.queryId === qr.id).length > 0 &&
                                    ` (${queryMessages.filter((m) => m.queryId === qr.id).length})`}
                                </Button>
                                {isTlOrAbove &&
                                  (qr.status !== "resolved" ? (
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
                                  ) : (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 text-xs"
                                      onClick={() =>
                                        runAction(
                                          () => reopenQueryLogAction({ queryId: qr.id }),
                                          "Query reopened.",
                                          false,
                                        )
                                      }
                                    >
                                      Reopen
                                    </Button>
                                  ))}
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
            <div className="grid grid-cols-2 gap-3">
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
              <div className="space-y-1.5">
                <Label>Station / Branch</Label>
                <Input
                  value={empStation}
                  onChange={(e) => setEmpStation(e.target.value)}
                  placeholder="e.g. Karachi"
                  className="h-10"
                />
              </div>
            </div>
            <div className="rounded-md border p-3 space-y-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Default Monthly Allowances &amp; Deductions (auto-applied in payroll)
              </p>
              <p className="text-[11px] text-muted-foreground">
                Monthly variable items — OT hours/amount, arrears, extra income, extra income tax,
                and monthly bonus — are entered per month via Payroll → Adjust Payslip.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {(
                  [
                    [empMedical, setEmpMedical, "Medical Allowance"],
                    [empFuel, setEmpFuel, "Fuel Allowance"],
                    [empFood, setEmpFood, "Food / Accommodation"],
                    [empEobi, setEmpEobi, "EOBI Deduction"],
                    [empTax, setEmpTax, "Income Tax"],
                    [empPf, setEmpPf, "Employee PF Share"],
                  ] as const
                ).map(([value, setter, label]) => (
                  <div key={label} className="space-y-1.5">
                    <Label className="text-xs">{label}</Label>
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={value}
                      onChange={(e) =>
                        setter(e.target.value.replace(/[^0-9.]/g, ""))
                      }
                      className="h-9 tabular-nums text-xs"
                    />
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-md border p-3 space-y-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Bank Account Details (for salary transfer)
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Bank Name</Label>
                  <Input
                    value={empBankName}
                    onChange={(e) => setEmpBankName(e.target.value)}
                    placeholder="e.g. Meezan Bank"
                    className="h-10"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Account Title</Label>
                  <Input
                    value={empBankTitle}
                    onChange={(e) => setEmpBankTitle(e.target.value)}
                    placeholder="As per bank record"
                    className="h-10"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Account Number</Label>
                  <Input
                    value={empBankNumber}
                    onChange={(e) => setEmpBankNumber(e.target.value)}
                    placeholder="Account number"
                    className="h-10"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>IBAN</Label>
                  <Input
                    value={empBankIban}
                    onChange={(e) => setEmpBankIban(e.target.value)}
                    placeholder="PK00XXXX0000000000000000"
                    className="h-10"
                  />
                </div>
              </div>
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
                        station: empStation,
                        bankName: empBankName,
                        bankAccountTitle: empBankTitle,
                        bankAccountNumber: empBankNumber,
                        bankIban: empBankIban,
                        medicalAllowance: empMedical || "0",
                        fuelAllowance: empFuel || "0",
                        foodAccommodationAllowance: empFood || "0",
                        eobiDeduction: empEobi || "0",
                        taxDeduction: empTax || "0",
                        pfDeduction: empPf || "0",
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

      <Dialog open={Boolean(editingSlip)} onOpenChange={(o) => !o && setEditingSlip(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Adjust Payslip — Allowances / Deductions</DialogTitle>
            <DialogDescription>
              {editingSlip
                ? `${editingSlip.employeeName} · base ${fmtPKR(Number(editingSlip.baseSalary))} · attendance deduction ${fmtPKR(Number(editingSlip.absentDeduction))}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                Allowances &amp; Earnings
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {(
                  [
                    ["otHours", "OT Hours"],
                    ["otAllowance", "OT Allowance"],
                    ["medicalAllowance", "Medical Allowance"],
                    ["fuelAllowance", "Fuel Allowance"],
                    ["foodAccommodationAllowance", "Food / Accommodation"],
                    ["arrearsAllowance", "Arrears"],
                    ["extraIncome", "Extra Income"],
                    ["monthlyBonus", "Monthly Bonus"],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className="space-y-1.5">
                    <Label className="text-xs">{label}</Label>
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={slipFields[key] ?? "0"}
                      onChange={(e) =>
                        setSlipFields((prev) => ({
                          ...prev,
                          [key]: e.target.value.replace(/[^0-9.]/g, ""),
                        }))
                      }
                      className="h-9 tabular-nums text-xs"
                    />
                  </div>
                ))}
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                Deductions
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {(
                  [
                    ["eobiDeduction", "EOBI"],
                    ["taxDeduction", "Income Tax"],
                    ["extraIncomeTax", "Extra Income Tax"],
                    ["pfDeduction", "Employee PF Share"],
                    ["assetBuybackDeduction", "Asset Buyback"],
                    ["advanceSalaryDeduction", "Advance Salary"],
                    ["otherDeductions", "Other Deductions"],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className="space-y-1.5">
                    <Label className="text-xs">{label}</Label>
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={slipFields[key] ?? "0"}
                      onChange={(e) =>
                        setSlipFields((prev) => ({
                          ...prev,
                          [key]: e.target.value.replace(/[^0-9.]/g, ""),
                        }))
                      }
                      className="h-9 tabular-nums text-xs"
                    />
                  </div>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Input
                value={slipNotes}
                onChange={(e) => setSlipNotes(e.target.value)}
                placeholder="Adjustment reason..."
                className="h-10"
              />
            </div>
            <div className="rounded-md border bg-muted/40 p-3 text-xs space-y-1">
              {editingSlip &&
                (() => {
                  const n = (k: string) => Number(slipFields[k] || 0);
                  const itemizedAllow =
                    n("otAllowance") +
                    n("medicalAllowance") +
                    n("fuelAllowance") +
                    n("foodAccommodationAllowance") +
                    n("arrearsAllowance");
                  const allowances = itemizedAllow > 0 ? itemizedAllow : Number(editingSlip.allowances || 0);
                  const gross =
                    Number(editingSlip.baseSalary) +
                    allowances +
                    n("extraIncome") +
                    n("monthlyBonus");
                  const deductions =
                    Number(editingSlip.absentDeduction) +
                    Number(editingSlip.loanDeduction) +
                    n("eobiDeduction") +
                    n("taxDeduction") +
                    n("extraIncomeTax") +
                    n("pfDeduction") +
                    n("assetBuybackDeduction") +
                    n("advanceSalaryDeduction") +
                    n("otherDeductions");
                  return (
                    <>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Gross Pay</span>
                        <span className="font-semibold tabular-nums">{fmtPKR(gross)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Total Deductions</span>
                        <span className="font-semibold tabular-nums text-rose-600">
                          {fmtPKR(deductions)}
                        </span>
                      </div>
                      <div className="flex justify-between border-t pt-1">
                        <span className="text-muted-foreground">Recalculated Net Pay</span>
                        <span className="font-semibold tabular-nums">
                          {fmtPKR(Math.max(0, gross - deductions))}
                        </span>
                      </div>
                    </>
                  );
                })()}
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="outline" onClick={() => setEditingSlip(null)}>
                Cancel
              </Button>
              <Button
                disabled={busy}
                onClick={() =>
                  editingSlip &&
                  runAction(
                    () =>
                      updatePayslipAction({
                        payslipId: editingSlip.id,
                        allowances: String(
                          ["otAllowance", "medicalAllowance", "fuelAllowance", "foodAccommodationAllowance", "arrearsAllowance"].reduce(
                            (sum, k) => sum + Number(slipFields[k] || 0),
                            0,
                          ),
                        ),
                        otHours: slipFields.otHours || "0",
                        otAllowance: slipFields.otAllowance || "0",
                        medicalAllowance: slipFields.medicalAllowance || "0",
                        fuelAllowance: slipFields.fuelAllowance || "0",
                        foodAccommodationAllowance: slipFields.foodAccommodationAllowance || "0",
                        arrearsAllowance: slipFields.arrearsAllowance || "0",
                        eobiDeduction: slipFields.eobiDeduction || "0",
                        taxDeduction: slipFields.taxDeduction || "0",
                        extraIncomeTax: slipFields.extraIncomeTax || "0",
                        pfDeduction: slipFields.pfDeduction || "0",
                        assetBuybackDeduction: slipFields.assetBuybackDeduction || "0",
                        advanceSalaryDeduction: slipFields.advanceSalaryDeduction || "0",
                        otherDeductions: slipFields.otherDeductions || "0",
                        extraIncome: slipFields.extraIncome || "0",
                        monthlyBonus: slipFields.monthlyBonus || "0",
                        notes: slipNotes,
                      }),
                    "Payslip adjusted.",
                  )
                }
              >
                {busy ? "Saving..." : "Save Adjustment"}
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
                <Label>Expense Head (Accounts)</Label>
                <SearchableSelect
                  options={expenseCategories.map((c) => ({ value: c.id, label: c.name }))}
                  value={expCategoryId}
                  onValueChange={setExpCategoryId}
                  placeholder="Select expense head"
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
              <div className="space-y-1.5">
                <Label>Upload Bill (Optional, max 4.5 MB)</Label>
                <Input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.gif"
                  onChange={(e) => setExpBillFile(e.target.files?.[0] ?? null)}
                  className="h-10 text-xs"
                />
                {expBillFile && (
                  <p className="text-xs text-muted-foreground">Selected: {expBillFile.name}</p>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <Button variant="outline" onClick={() => setModalOpen(false)}>
                  Cancel
                </Button>
                <Button disabled={busy} onClick={handleSubmitExpense}>
                  {busy ? "Submitting..." : "Submit Expense"}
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
                <Label>
                  {lpType === "loan" ? "Loan Amount (PKR)" : "Monthly Perk Amount (PKR)"}
                </Label>
                <Input
                  type="text"
                  inputMode="decimal"
                  value={lpAmount}
                  onChange={(e) => setLpAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                  placeholder="0"
                  className="h-10 tabular-nums"
                />
              </div>
              {lpType === "loan" && (
                <div className="space-y-1.5">
                  <Label>Monthly Deduction (PKR)</Label>
                  <Input
                    type="text"
                    inputMode="decimal"
                    value={lpMonthlyDeduction}
                    onChange={(e) => setLpMonthlyDeduction(e.target.value.replace(/[^0-9.]/g, ""))}
                    placeholder="Amount recovered each payroll run"
                    className="h-10 tabular-nums"
                  />
                  <p className="text-xs text-muted-foreground">
                    Deducted from net salary on each payroll run until the loan balance clears.
                  </p>
                </div>
              )}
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
                          profileId: isManagerOrAdmin ? lpEmpId : currentUserId,
                          entryType: lpType,
                          title: lpTitle,
                          amount: lpAmount || "0",
                          monthlyDeduction: lpType === "loan" ? lpMonthlyDeduction || "0" : "0",
                          notes: lpNotes,
                        }),
                      isManagerOrAdmin
                        ? "Loan/Perk attached to employee salary."
                        : "Loan/Perk request submitted.",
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
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/30 px-3 py-2">
                <p className="text-xs text-muted-foreground">
                  Auto-derive KPIs/OKRs from tagged premium, salary and expenses.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => applyAutoKpis(prEmpId)}
                  disabled={!isManagerOrAdmin}
                  title={
                    isManagerOrAdmin
                      ? undefined
                      : "Salary data is restricted to Admin and Management."
                  }
                >
                  Use Auto KPIs
                </Button>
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
                  <Label>Cycle Status</Label>
                  <SearchableSelect
                    options={[
                      { value: "draft", label: "Draft" },
                      { value: "self_review", label: "Self Review" },
                      { value: "manager_review", label: "Manager Review" },
                    ]}
                    value={prCycle}
                    onValueChange={(v) =>
                      setPrCycle(v as "draft" | "self_review" | "manager_review")
                    }
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Weighted KPIs</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs gap-1"
                    onClick={() =>
                      setPrKpiRows((prev) => [
                        ...prev,
                        { name: "", weight: "25", managerScore: "80", selfScore: "80" },
                      ])
                    }
                  >
                    <Plus className="h-3 w-3" />
                    KPI
                  </Button>
                </div>
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {prKpiRows.map((row, index) => (
                    <div key={index} className="rounded-md border p-2 space-y-2">
                      <div className="flex items-center gap-2">
                        <Input
                          value={row.name}
                          onChange={(e) =>
                            setPrKpiRows((prev) =>
                              prev.map((item, i) =>
                                i === index ? { ...item, name: e.target.value } : item,
                              ),
                            )
                          }
                          placeholder={`KPI ${index + 1} name`}
                          className="h-8 text-xs flex-1"
                        />
                        {prKpiRows.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs text-rose-600"
                            onClick={() =>
                              setPrKpiRows((prev) => prev.filter((_, i) => i !== index))
                            }
                          >
                            ×
                          </Button>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">Weight %</Label>
                          <Input
                            type="text"
                            inputMode="decimal"
                            value={row.weight}
                            onChange={(e) =>
                              setPrKpiRows((prev) =>
                                prev.map((item, i) =>
                                  i === index
                                    ? { ...item, weight: e.target.value.replace(/[^0-9.]/g, "") }
                                    : item,
                                ),
                              )
                            }
                            className="h-8 text-xs tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">Self %</Label>
                          <Input
                            type="text"
                            inputMode="decimal"
                            value={row.selfScore}
                            onChange={(e) =>
                              setPrKpiRows((prev) =>
                                prev.map((item, i) =>
                                  i === index
                                    ? {
                                        ...item,
                                        selfScore: e.target.value.replace(/[^0-9.]/g, ""),
                                      }
                                    : item,
                                ),
                              )
                            }
                            className="h-8 text-xs tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">Manager %</Label>
                          <Input
                            type="text"
                            inputMode="decimal"
                            value={row.managerScore}
                            onChange={(e) =>
                              setPrKpiRows((prev) =>
                                prev.map((item, i) =>
                                  i === index
                                    ? {
                                        ...item,
                                        managerScore: e.target.value.replace(/[^0-9.]/g, ""),
                                      }
                                    : item,
                                ),
                              )
                            }
                            className="h-8 text-xs tabular-nums"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="rounded-md border bg-muted/40 p-2 text-xs flex justify-between">
                  <span className="text-muted-foreground">Weighted result</span>
                  <span className="font-semibold tabular-nums">
                    {(() => {
                      const totalWeight = prKpiRows.reduce(
                        (sum, row) => sum + Number(row.weight || 0),
                        0,
                      );
                      if (totalWeight <= 0) return "0.0% / 0.0%";
                      const self = prKpiRows.reduce(
                        (sum, row) => sum + Number(row.weight || 0) * Number(row.selfScore || 0),
                        0,
                      );
                      const manager = prKpiRows.reduce(
                        (sum, row) => sum + Number(row.weight || 0) * Number(row.managerScore || 0),
                        0,
                      );
                      return `${(self / totalWeight).toFixed(1)}% / ${(manager / totalWeight).toFixed(1)}%`;
                    })()}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>OKRs (Objectives &amp; Key Results)</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs gap-1"
                    onClick={() =>
                      setPrOkrRows((prev) => [
                        ...prev,
                        { objective: "", keyResult: "", target: "", actual: "" },
                      ])
                    }
                  >
                    <Plus className="h-3 w-3" />
                    Key Result
                  </Button>
                </div>
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {prOkrRows.map((row, index) => (
                    <div key={index} className="rounded-md border p-2 space-y-2">
                      <div className="flex items-center gap-2">
                        <Input
                          value={row.objective}
                          onChange={(e) =>
                            setPrOkrRows((prev) =>
                              prev.map((item, i) =>
                                i === index ? { ...item, objective: e.target.value } : item,
                              ),
                            )
                          }
                          placeholder={`Objective ${index + 1}`}
                          className="h-8 text-xs flex-1"
                        />
                        {prOkrRows.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                            onClick={() =>
                              setPrOkrRows((prev) => prev.filter((_, i) => i !== index))
                            }
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                      <Input
                        value={row.keyResult}
                        onChange={(e) =>
                          setPrOkrRows((prev) =>
                            prev.map((item, i) =>
                              i === index ? { ...item, keyResult: e.target.value } : item,
                            ),
                          )
                        }
                        placeholder="Key result"
                        className="h-8 text-xs"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">Target</Label>
                          <Input
                            type="text"
                            inputMode="decimal"
                            value={row.target}
                            onChange={(e) =>
                              setPrOkrRows((prev) =>
                                prev.map((item, i) =>
                                  i === index
                                    ? { ...item, target: e.target.value.replace(/[^0-9.]/g, "") }
                                    : item,
                                ),
                              )
                            }
                            className="h-8 text-xs tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">Actual</Label>
                          <Input
                            type="text"
                            inputMode="decimal"
                            value={row.actual}
                            onChange={(e) =>
                              setPrOkrRows((prev) =>
                                prev.map((item, i) =>
                                  i === index
                                    ? { ...item, actual: e.target.value.replace(/[^0-9.]/g, "") }
                                    : item,
                                ),
                              )
                            }
                            className="h-8 text-xs tabular-nums"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Reviewer Notes</Label>
                <Input
                  value={prNotes}
                  onChange={(e) => setPrNotes(e.target.value)}
                  placeholder="Strengths, improvement areas..."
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
                          kpis: prKpiRows
                            .filter((row) => row.name.trim().length > 0)
                            .map((row) => ({
                              name: row.name,
                              weight: Number(row.weight || 0),
                              managerScore: Number(row.managerScore || 0),
                              selfScore: Number(row.selfScore || 0),
                            })),
                          okrs: prOkrRows
                            .filter(
                              (row) =>
                                row.objective.trim().length > 0 && row.keyResult.trim().length > 0,
                            )
                            .map((row) => ({
                              objective: row.objective,
                              keyResult: row.keyResult,
                              target: Number(row.target || 0),
                              actual: Number(row.actual || 0),
                            })),
                          cycleStatus: prCycle,
                          reviewerNotes: prNotes,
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
              <div className="space-y-1.5">
                <Label>Route to Department</Label>
                <SearchableSelect
                  options={[
                    { value: "operations", label: "Operations" },
                    { value: "accounts", label: "Accounts" },
                    { value: "hrms", label: "HRMS" },
                    { value: "sales", label: "Sales" },
                    { value: "it", label: "IT" },
                    { value: "general", label: "General" },
                  ]}
                  value={qDepartment}
                  onValueChange={setQDepartment}
                />
              </div>
              {isManagerOrAdmin && (
                <div className="space-y-1.5">
                  <Label>Assign To (optional)</Label>
                  <SearchableSelect
                    options={employees.map((e) => ({ value: e.id, label: e.fullName }))}
                    value={qAssignedTo}
                    onValueChange={setQAssignedTo}
                    placeholder="Unassigned"
                  />
                </div>
              )}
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
                          department: qDepartment as
                            "operations" | "accounts" | "hrms" | "sales" | "it" | "general",
                          assignedTo: qAssignedTo || undefined,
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

      {/* ASSET REQUEST DELETE CONFIRMATION (ADMIN ONLY) */}
      <Dialog
        open={Boolean(deleteRequestTarget)}
        onOpenChange={(o) => !o && setDeleteRequestTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Asset Request</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 text-sm">
            <p className="text-muted-foreground">
              {deleteRequestTarget?.employeeName}&apos;s {deleteRequestTarget?.assetCategory}{" "}
              request will be permanently removed. This cannot be undone.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="outline" onClick={() => setDeleteRequestTarget(null)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={busy}
                onClick={async () => {
                  if (!deleteRequestTarget) return;
                  const deleted = await runAction(
                    () => deleteAssetRequestAction({ requestId: deleteRequestTarget.id }),
                    "Asset request deleted.",
                    false,
                  );
                  if (deleted) setDeleteRequestTarget(null);
                }}
              >
                {busy ? "Deleting..." : "Delete Request"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* EXPENSE REJECTION MODAL */}
      <Dialog open={Boolean(rejectTarget)} onOpenChange={(o) => !o && setRejectTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reject Expense</DialogTitle>
            <DialogDescription>
              {rejectTarget?.name}&apos;s expense will be returned with the reason below.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Rejection Reason</Label>
              <Input
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Missing receipt / not project-related"
                className="h-10"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="outline" onClick={() => setRejectTarget(null)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={busy}
                onClick={() => {
                  if (!rejectTarget) return;
                  runAction(
                    async () => {
                      const res = await advanceExpenseStatusAction({
                        expenseId: rejectTarget.id,
                        nextStatus: "rejected",
                        rejectionReason: rejectReason || undefined,
                      });
                      if (!res.error) setRejectTarget(null);
                      return res;
                    },
                    "Expense rejected.",
                    false,
                  );
                }}
              >
                {busy ? "Rejecting..." : "Confirm Rejection"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(allotTarget)} onOpenChange={(o) => !o && setAllotTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Allot Asset</DialogTitle>
            <DialogDescription>
              {allotTarget
                ? `Allot a company asset to ${allotTarget.employeeName} for the approved ${allotTarget.assetCategory} request.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Source</Label>
              <SearchableSelect
                options={[
                  { value: "new", label: "Create new asset from request" },
                  { value: "existing", label: "Use an existing register asset" },
                ]}
                value={allotMode}
                onValueChange={(v) => setAllotMode(v as "existing" | "new")}
              />
            </div>
            {allotMode === "existing" ? (
              <div className="space-y-1.5">
                <Label>Asset</Label>
                <SearchableSelect
                  options={assetRegister
                    .filter(
                      (a) =>
                        !a.assignedTo &&
                        (a.category ?? "").toLowerCase() ===
                          (allotTarget?.assetCategory ?? "").toLowerCase(),
                    )
                    .map((a) => ({
                      value: a.id,
                      label: a.name,
                      sublabel:
                        [a.assetCode, a.serialNumber].filter(Boolean).join(" · ") || undefined,
                    }))}
                  value={allotAssetId}
                  onValueChange={setAllotAssetId}
                  placeholder="Select an available asset"
                />
                {assetRegister.filter(
                  (a) =>
                    !a.assignedTo &&
                    (a.category ?? "").toLowerCase() ===
                      (allotTarget?.assetCategory ?? "").toLowerCase(),
                ).length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    No available {allotTarget?.assetCategory} in the register. Create a new one
                    instead.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label>Asset Name</Label>
                <Input
                  value={allotName}
                  onChange={(e) => setAllotName(e.target.value)}
                  placeholder={`${allotTarget?.assetCategory ?? "Asset"} — ${allotTarget?.justification.slice(0, 40) ?? ""}`}
                  className="h-10"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Input
                value={allotNotes}
                onChange={(e) => setAllotNotes(e.target.value)}
                placeholder="Optional handover notes"
                className="h-10"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="outline" onClick={() => setAllotTarget(null)}>
                Cancel
              </Button>
              <Button
                disabled={busy || (allotMode === "existing" && !allotAssetId)}
                onClick={() => {
                  if (!allotTarget) return;
                  runAction(
                    async () => {
                      const res = await allotAssetRequestAction({
                        requestId: allotTarget.id,
                        createAsset: allotMode === "new",
                        assetId: allotMode === "existing" ? allotAssetId : undefined,
                        assetName: allotMode === "new" ? allotName || undefined : undefined,
                        notes: allotNotes || undefined,
                      });
                      if (!res.error) setAllotTarget(null);
                      return res;
                    },
                    "Asset allotted and added to the register.",
                    false,
                  );
                }}
              >
                {busy ? "Allotting..." : "Allot Asset"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(replyQueryId)}
        onOpenChange={(o) => {
          if (!o) {
            setReplyQueryId(null);
            setReplyText("");
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Respond to Query</DialogTitle>
            <DialogDescription>
              Replies from the assigned department stamp the first-response SLA. The requester can
              also post follow-up messages here.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Message</Label>
              <Input
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Type your response..."
                className="h-10"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button
                variant="outline"
                onClick={() => {
                  setReplyQueryId(null);
                  setReplyText("");
                }}
              >
                Cancel
              </Button>
              <Button
                disabled={busy || !replyText.trim()}
                onClick={() => {
                  if (!replyQueryId) return;
                  runAction(
                    async () => {
                      const res = await respondToQueryAction({
                        queryId: replyQueryId,
                        message: replyText,
                      });
                      if (!res.error) {
                        setReplyQueryId(null);
                        setReplyText("");
                      }
                      return res;
                    },
                    "Response posted.",
                    false,
                  );
                }}
              >
                {busy ? "Posting..." : "Post Response"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(threadTarget)} onOpenChange={(o) => !o && setThreadTarget(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Query Thread</DialogTitle>
            <DialogDescription>
              Conversation between the requester and the responding department.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 max-h-80 overflow-y-auto">
            {queryMessages.filter((m) => m.queryId === threadTarget).length === 0 ? (
              <p className="text-sm text-muted-foreground">No messages yet.</p>
            ) : (
              queryMessages
                .filter((m) => m.queryId === threadTarget)
                .map((m) => (
                  <div key={m.id} className="rounded-md border bg-muted/30 p-3">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span className="font-medium">{m.authorName}</span>
                      <span>{fmtDateTime(m.createdAt)}</span>
                    </div>
                    <p className="text-sm mt-1 whitespace-pre-wrap">{m.message}</p>
                  </div>
                ))
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t">
            <Button
              variant="outline"
              onClick={() => {
                setThreadTarget(null);
              }}
            >
              Close
            </Button>
            <Button
              onClick={() => {
                if (!threadTarget) return;
                setReplyQueryId(threadTarget);
                setThreadTarget(null);
                setReplyText("");
              }}
            >
              Respond
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(editingExpense)} onOpenChange={(o) => !o && setEditingExpense(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Expense</DialogTitle>
            <DialogDescription>
              {editingExpense
                ? `Update ${editingExpense.employeeName}'s expense (${editingExpense.projectTag}).`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Expense Category</Label>
              <SearchableSelect
                options={[
                  { value: "reimbursement", label: "Reimbursement" },
                  { value: "advance", label: "Advance" },
                ]}
                value={editExpType}
                onValueChange={(v) => setEditExpType(v as "advance" | "reimbursement")}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Expense Head (Accounts)</Label>
              <SearchableSelect
                options={expenseCategories.map((c) => ({ value: c.id, label: c.name }))}
                value={editExpCategoryId}
                onValueChange={setEditExpCategoryId}
                placeholder="Select expense head"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Project / Account Tag</Label>
              <Input
                value={editExpProject}
                onChange={(e) => setEditExpProject(e.target.value)}
                className="h-10"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Amount (PKR)</Label>
              <Input
                type="text"
                inputMode="decimal"
                value={editExpAmount}
                onChange={(e) => setEditExpAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                className="h-10 tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Description</Label>
              <Input
                value={editExpDesc}
                onChange={(e) => setEditExpDesc(e.target.value)}
                className="h-10"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="outline" onClick={() => setEditingExpense(null)}>
                Cancel
              </Button>
              <Button
                disabled={busy}
                onClick={() =>
                  editingExpense &&
                  runAction(
                    () =>
                      updateExpenseAction({
                        expenseId: editingExpense.id,
                        expenseType: editExpType,
                        projectTag: editExpProject,
                        expenseCategoryId: editExpCategoryId || null,
                        amount: editExpAmount || "0",
                        description: editExpDesc,
                      }),
                    "Expense updated.",
                  )
                }
              >
                {busy ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={trailOpen}
        onOpenChange={(o) => {
          setTrailOpen(o);
          if (!o) setTrailExpenseId(null);
        }}
      >
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Expense Trail</DialogTitle>
            <DialogDescription>
              Audit history for this expense claim across submission, approvals, receipts and
              settlement.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            {expenseTrail.filter((ev) => !trailExpenseId || ev.expenseId === trailExpenseId)
              .length === 0 ? (
              <p className="text-xs text-muted-foreground">No trail events recorded yet.</p>
            ) : (
              expenseTrail
                .filter((ev) => !trailExpenseId || ev.expenseId === trailExpenseId)
                .map((ev) => (
                  <div key={ev.id} className="rounded-md border p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold capitalize">
                        {ev.action.replace(/_/g, " ")}
                      </span>
                      <span className="text-muted-foreground">
                        {fmtDateTime(ev.createdAt)}
                      </span>
                    </div>
                    <div className="text-muted-foreground mt-0.5">
                      {ev.employeeName} · by {ev.actorName}
                    </div>
                    {ev.details && <div className="mt-1">{ev.details}</div>}
                  </div>
                ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      {previewReceipt && (
        <DocumentPreviewDialog
          open={Boolean(previewReceipt)}
          onOpenChange={(open) => {
            if (!open) setPreviewReceipt(null);
          }}
          fileName={previewReceipt.fileName}
          docType={previewReceipt.kind === "bill" ? "Expense Bill" : "Expense Receipt"}
          previewUrl={`/api/hrms/expense-receipt?id=${previewReceipt.id}&kind=${previewReceipt.kind}`}
          downloadUrl={`/api/hrms/expense-receipt?id=${previewReceipt.id}&kind=${previewReceipt.kind}&download=1`}
        />
      )}
    </div>
  );
}
