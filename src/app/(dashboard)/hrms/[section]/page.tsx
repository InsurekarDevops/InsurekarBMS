import { notFound, redirect } from "next/navigation";
import Decimal from "decimal.js";
import { and, asc, desc, eq, gte, inArray, isNull, lt, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  assetAssignments,
  assetRequests,
  assets,
  dealStages,
  deals,
  employeeDependents,
  employeeDocuments,
  employeeExpenseEvents,
  employeeExpenses,
  employeeLoansPerks,
  employeeProfiles,
  expenseCategories,
  hrmsPayrollRuns,
  payables,
  payslips,
  performanceReviews,
  profiles,
  queryLogMessages,
  queryLogs,
  userTargets,
} from "@/db/schema";
import {
  getPermissionLevel,
  getServerVisibilityScopeForAccountsSections as getServerVisibilityScope,
  requireSession,
} from "@/lib/rbac";
import { levelAllows } from "@/lib/permissions";
import { getDealPlanRatios } from "@/db/queries/deals.queries";
import { loadPayrollCommissionReportData } from "@/lib/services/payroll-commission-report.service";
import { HrmsClient, type HrmsSection } from "@/components/hrms/HrmsClient";
import { PayrollCommissionReportClient } from "@/components/hrms/PayrollCommissionReportClient";

export const dynamic = "force-dynamic";

const VALID_SECTIONS: HrmsSection[] = [
  "employees",
  "expenses",
  "payroll",
  "asset-requests",
  "performance",
  "queries",
];

/**
 * HRMS is Admin/Management, with two scoped exceptions:
 * - Employees: Team Leads get a read-only view of profiles in teams they lead.
 * - Performance: Team Leads see KPIs/OKRs for teams they lead.
 * Attendance has its own dedicated page at /hrms/attendance.
 * Writes remain gated inside each action.
 */
const SECTION_ROLES: Record<
  HrmsSection,
  readonly ("admin" | "management" | "team_lead" | "do" | "operation" | "accounts")[]
> = {
  employees: ["admin", "management", "team_lead", "accounts"],
  expenses: ["admin", "management", "team_lead", "do", "operation", "accounts"],
  payroll: ["admin", "management", "team_lead", "do", "operation", "accounts"],
  "asset-requests": ["admin", "management", "team_lead", "do", "operation", "accounts"],
  performance: ["admin", "management", "team_lead", "do", "operation", "accounts"],
  queries: ["admin", "management", "team_lead", "do", "operation", "accounts"],
};

export default async function HrmsSectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!VALID_SECTIONS.includes(section as HrmsSection)) {
    notFound();
  }

  const session = await requireSession();
  const sectionKey = section as HrmsSection;

  if (!SECTION_ROLES[sectionKey].includes(session.role)) {
    redirect("/dashboard");
  }

  // Load sequentially: Supavisor (transaction mode) rejects bursts of
  // simultaneously opened connections with "write CONNECT_TIMEOUT", which used
  // to take the whole page down. Sequential awaits reuse one pooled connection.
  const allProfiles = await db.select().from(profiles).orderBy(asc(profiles.fullName));
  const allEmpProfiles = await db.select().from(employeeProfiles);

  const allDependents: (typeof employeeDependents.$inferSelect)[] =
    sectionKey === "employees" ? await db.select().from(employeeDependents) : [];
  const allDocuments: (typeof employeeDocuments.$inferSelect)[] =
    sectionKey === "employees" ? await db.select().from(employeeDocuments) : [];
  const allExpenses: (typeof employeeExpenses.$inferSelect)[] =
    sectionKey === "expenses"
      ? await db
          .select()
          .from(employeeExpenses)
          .orderBy(desc(employeeExpenses.createdAt))
          .limit(200)
      : [];
  const allExpenseEvents: (typeof employeeExpenseEvents.$inferSelect)[] =
    sectionKey === "expenses"
      ? await db
          .select()
          .from(employeeExpenseEvents)
          .orderBy(desc(employeeExpenseEvents.createdAt))
          .limit(2000)
      : [];
  const allLoansPerks: (typeof employeeLoansPerks.$inferSelect)[] =
    sectionKey === "payroll"
      ? await db
          .select()
          .from(employeeLoansPerks)
          .orderBy(desc(employeeLoansPerks.createdAt))
          .limit(200)
      : [];
  const allPayrollRuns: (typeof hrmsPayrollRuns.$inferSelect)[] =
    sectionKey === "payroll"
      ? await db
          .select()
          .from(hrmsPayrollRuns)
          .orderBy(desc(hrmsPayrollRuns.year), desc(hrmsPayrollRuns.month))
          .limit(36)
      : [];
  const allPayslips: (typeof payslips.$inferSelect)[] =
    sectionKey === "payroll"
      ? await db.select().from(payslips).orderBy(desc(payslips.createdAt)).limit(5000)
      : [];
  const allAssetRequests: (typeof assetRequests.$inferSelect)[] =
    sectionKey === "asset-requests"
      ? await db.select().from(assetRequests).orderBy(desc(assetRequests.createdAt)).limit(200)
      : [];
  const allReviews: (typeof performanceReviews.$inferSelect)[] =
    sectionKey === "performance"
      ? await db
          .select()
          .from(performanceReviews)
          .orderBy(desc(performanceReviews.createdAt))
          .limit(200)
      : [];
  const allQueries: (typeof queryLogs.$inferSelect)[] =
    sectionKey === "queries"
      ? await db.select().from(queryLogs).orderBy(desc(queryLogs.createdAt)).limit(200)
      : [];
  const allQueryMessages =
    sectionKey === "queries"
      ? await db
          .select()
          .from(queryLogMessages)
          .orderBy(asc(queryLogMessages.createdAt))
          .limit(2000)
      : [];
  const allAssets =
    sectionKey === "asset-requests"
      ? await db
          .select({
            id: assets.id,
            name: assets.name,
            category: assets.category,
            assetCode: assets.assetCode,
            serialNumber: assets.serialNumber,
            status: assets.status,
            assignedTo: assets.assignedTo,
          })
          .from(assets)
          .orderBy(asc(assets.name))
          .limit(500)
      : [];

  const now = new Date();
  const quarterIndex = Math.floor(now.getMonth() / 3);
  const quarterStartMonth = quarterIndex * 3;
  const quarterStart = new Date(now.getFullYear(), quarterStartMonth, 1);
  const quarterEnd = new Date(now.getFullYear(), quarterStartMonth + 3, 1);
  const quarterLabel = `Q${quarterIndex + 1} ${now.getFullYear()}`;
  const yearStart = new Date(now.getFullYear(), 0, 1);
  const yearEnd = new Date(now.getFullYear() + 1, 0, 1);
  const yearMonthKeys = Array.from(
    { length: 12 },
    (_, i) => `${now.getFullYear()}-${String(i + 1).padStart(2, "0")}-01`,
  );

  const expenseCategoryOptions =
    sectionKey === "expenses"
      ? (
          await db
            .select({ id: expenseCategories.id, name: expenseCategories.name })
            .from(expenseCategories)
            .orderBy(expenseCategories.name)
        ).filter((c) => !/\bbonus(es)?\b/i.test(c.name))
      : [];

  const attainmentDeals =
    sectionKey === "performance"
      ? await db
          .select({
            id: deals.id,
            assignedDoId: deals.assignedDoId,
            grossPremium: deals.grossPremium,
            netPremium: deals.netPremium,
            taggedPremium: deals.taggedPremium,
            totalIncome: deals.totalIncome,
            isWon: dealStages.isWon,
            isLost: dealStages.isLost,
            createdAt: deals.createdAt,
          })
          .from(deals)
          .leftJoin(dealStages, eq(deals.stageId, dealStages.id))
          .where(
            and(
              gte(deals.createdAt, yearStart),
              lt(deals.createdAt, yearEnd),
              isNull(deals.deletedAt),
            ),
          )
      : [];

  const attainmentPlanRatios =
    sectionKey === "performance"
      ? await getDealPlanRatios(attainmentDeals.map((d) => d.id))
      : new Map<string, Decimal>();
  const attainmentRatio = (dealId: string) =>
    attainmentPlanRatios.get(dealId) ?? new Decimal(1);

  const attainmentTargets =
    sectionKey === "performance"
      ? await db
          .select({
            userId: userTargets.userId,
            targetAmount: userTargets.targetAmount,
            periodMonth: userTargets.periodMonth,
          })
          .from(userTargets)
          .where(inArray(userTargets.periodMonth, yearMonthKeys))
      : [];

  const attainmentCommissions =
    sectionKey === "performance"
      ? await db
          .select({
            payeeProfileId: payables.payeeProfileId,
            amount: payables.originalAmount,
            createdAt: payables.createdAt,
          })
          .from(payables)
          .where(
            and(
              eq(payables.category, "commission"),
              gte(payables.createdAt, yearStart),
              lt(payables.createdAt, yearEnd),
            ),
          )
      : [];

  const attainmentExpenses =
    sectionKey === "performance"
      ? await db
          .select({
            profileId: employeeExpenses.profileId,
            amount: employeeExpenses.amount,
            createdAt: employeeExpenses.createdAt,
          })
          .from(employeeExpenses)
          .where(
            and(
              gte(employeeExpenses.createdAt, yearStart),
              lt(employeeExpenses.createdAt, yearEnd),
            ),
          )
      : [];

  const myAssets =
    sectionKey === "asset-requests"
      ? await db
          .select({
            id: assets.id,
            name: assets.name,
            category: assets.category,
            assetCode: assets.assetCode,
            serialNumber: assets.serialNumber,
            status: assets.status,
            assignedAt: assetAssignments.assignedAt,
          })
          .from(assets)
          .leftJoin(
            assetAssignments,
            and(eq(assetAssignments.assetId, assets.id), isNull(assetAssignments.returnedAt)),
          )
          .where(and(eq(assets.assignedTo, session.profileId), ne(assets.status, "disposed")))
      : [];

  // Compensation is gated by hrms.payroll (Admin/Management/Accounts by
  // default; other roles need an explicit grant). Do not ship salaries or
  // payroll-run metadata to the client for those without access.
  const canSeeSalary = levelAllows(await getPermissionLevel("hrms.payroll"), "view");

  const nameMap = new Map(allProfiles.map((p) => [p.id, p.fullName]));
  const empMetaMap = new Map(allEmpProfiles.map((e) => [e.profileId, e]));
  const docCountMap = new Map<string, number>();
  for (const d of allDocuments) {
    docCountMap.set(d.profileId, (docCountMap.get(d.profileId) ?? 0) + 1);
  }

  // Team Leads see every team they lead (not just their home team); DOs see only
  // themselves. Same resolution the deals/clients DALs use.
  const scope = await getServerVisibilityScope();
  const scopedProfiles = scope.all
    ? allProfiles
    : scope.role === "team_lead"
      ? allProfiles.filter(
          (p) =>
            p.id === scope.profileId || (p.teamId !== null && scope.ledTeamIds.includes(p.teamId)),
        )
      : allProfiles.filter((p) => p.id === scope.profileId);

  const allowedIds = new Set(scopedProfiles.map((p) => p.id));
  const visiblePayslips = allPayslips.filter((slip) =>
    canSeeSalary || session.role === "team_lead"
      ? allowedIds.has(slip.profileId)
      : slip.profileId === session.profileId,
  );
  const visiblePayrollRunIds = new Set(visiblePayslips.map((slip) => slip.runId));
  const visiblePayrollRuns = canSeeSalary
    ? allPayrollRuns
    : allPayrollRuns.filter((run) => visiblePayrollRunIds.has(run.id));

  const employees = scopedProfiles.map((p) => {
    const meta = empMetaMap.get(p.id);
    return {
      id: p.id,
      fullName: p.fullName,
      email: p.email,
      phone: p.phone,
      designation: p.designation,
      employeeCode: meta?.employeeCode ?? null,
      department: meta?.department ?? p.department ?? null,
      station: meta?.station ?? null,
      bankName: meta?.bankName ?? null,
      bankAccountTitle: meta?.bankAccountTitle ?? null,
      bankAccountNumber: meta?.bankAccountNumber ?? null,
      bankIban: meta?.bankIban ?? null,
      cnicNumber: meta?.cnicNumber ?? p.cnicNumber ?? null,
      cnicExpiryDate: meta?.cnicExpiryDate ?? (p.cnicExpiryDate ? String(p.cnicExpiryDate) : null),
      baseSalary: canSeeSalary ? (meta?.baseSalary ?? "0") : "0",
      medicalAllowance: canSeeSalary ? (meta?.medicalAllowance ?? "0") : "0",
      fuelAllowance: canSeeSalary ? (meta?.fuelAllowance ?? "0") : "0",
      foodAccommodationAllowance: canSeeSalary
        ? (meta?.foodAccommodationAllowance ?? "0")
        : "0",
      eobiDeduction: canSeeSalary ? (meta?.eobiDeduction ?? "0") : "0",
      taxDeduction: canSeeSalary ? (meta?.taxDeduction ?? "0") : "0",
      pfDeduction: canSeeSalary ? (meta?.pfDeduction ?? "0") : "0",
      docCount: docCountMap.get(p.id) ?? 0,
    };
  });

  const buildAttainment = (opts: {
    start: Date;
    end: Date;
    monthKeys: string[];
    salaryMonths: number;
  }) => {
    if (sectionKey !== "performance") return [];
    const periodDeals = attainmentDeals.filter(
      (d) => d.createdAt >= opts.start && d.createdAt < opts.end,
    );
    const periodTargets = attainmentTargets.filter((t) =>
      opts.monthKeys.includes(String(t.periodMonth)),
    );
    const periodCommissions = attainmentCommissions.filter(
      (c) => c.createdAt >= opts.start && c.createdAt < opts.end,
    );
    const periodExpenses = attainmentExpenses.filter(
      (e) => e.createdAt >= opts.start && e.createdAt < opts.end,
    );
    return employees.map((employee) => {
      const mine = periodDeals.filter((d) => d.assignedDoId === employee.id);
      const won = mine.filter((d) => d.isWon === true);
      const lost = mine.filter((d) => d.isLost === true);
      const pipeline = mine.filter((d) => !d.isWon && !d.isLost);

      const wonGross = won.reduce(
        (acc, d) => acc.plus(new Decimal(d.grossPremium ?? 0)),
        new Decimal(0),
      );
      const wonNet = won.reduce(
        (acc, d) => acc.plus(new Decimal(d.netPremium ?? 0)),
        new Decimal(0),
      );
      const wonTagged = won.reduce(
        (acc, d) =>
          acc.plus(new Decimal(d.taggedPremium ?? 0).times(attainmentRatio(d.id))),
        new Decimal(0),
      );
      const revenue = won.reduce(
        (acc, d) =>
          acc.plus(new Decimal(d.totalIncome ?? 0).times(attainmentRatio(d.id))),
        new Decimal(0),
      );
      const pipelineValue = pipeline.reduce(
        (acc, d) => acc.plus(new Decimal(d.grossPremium ?? 0)),
        new Decimal(0),
      );
      const target = periodTargets
        .filter((t) => t.userId === employee.id)
        .reduce((acc, t) => acc.plus(new Decimal(t.targetAmount ?? 0)), new Decimal(0));
      const commission = periodCommissions
        .filter((c) => c.payeeProfileId === employee.id)
        .reduce((acc, c) => acc.plus(new Decimal(c.amount ?? 0)), new Decimal(0));
      const expense = periodExpenses
        .filter((e) => e.profileId === employee.id)
        .reduce((acc, e) => acc.plus(new Decimal(e.amount ?? 0)), new Decimal(0));
      const quarterSalary = canSeeSalary
        ? new Decimal(employee.baseSalary ?? 0).times(opts.salaryMonths)
        : new Decimal(0);
      const achievementPct = target.gt(0) ? wonGross.div(target).times(100) : new Decimal(0);

      return {
        profileId: employee.id,
        employeeName: employee.fullName,
        department: employee.department,
        deals: mine.length,
        won: won.length,
        lost: lost.length,
        pipelineValue: pipelineValue.toFixed(2),
        wonGross: wonGross.toFixed(2),
        wonNet: wonNet.toFixed(2),
        wonTagged: wonTagged.toFixed(2),
        revenue: canSeeSalary ? revenue.toFixed(2) : null,
        target: target.toFixed(2),
        achievementPct: achievementPct.toFixed(2),
        commission: commission.toFixed(2),
        expenses: expense.toFixed(2),
        quarterSalary: canSeeSalary ? quarterSalary.toFixed(2) : null,
        compensation: canSeeSalary ? commission.plus(quarterSalary).toFixed(2) : null,
      };
    });
  };

  const performanceAttainmentByPeriod: Record<string, ReturnType<typeof buildAttainment>> = {};
  if (sectionKey === "performance") {
    const y = now.getFullYear();
    for (let m = 0; m < 12; m++) {
      const start = new Date(y, m, 1);
      const end = new Date(y, m + 1, 1);
      const key = `${y}-${String(m + 1).padStart(2, "0")}-01`;
      performanceAttainmentByPeriod[`month-${y}-${String(m + 1).padStart(2, "0")}`] =
        buildAttainment({ start, end, monthKeys: [key], salaryMonths: 1 });
    }
    for (let q = 0; q < 4; q++) {
      const start = new Date(y, q * 3, 1);
      const end = new Date(y, q * 3 + 3, 1);
      const monthKeys = [0, 1, 2].map(
        (i) => `${y}-${String(q * 3 + i + 1).padStart(2, "0")}-01`,
      );
      performanceAttainmentByPeriod[`quarter-${y}-Q${q + 1}`] = buildAttainment({
        start,
        end,
        monthKeys,
        salaryMonths: 3,
      });
    }
    performanceAttainmentByPeriod[`year-${y}`] = buildAttainment({
      start: yearStart,
      end: yearEnd,
      monthKeys: yearMonthKeys,
      salaryMonths: 12,
    });
  }
  const performanceAttainment =
    performanceAttainmentByPeriod[`quarter-${now.getFullYear()}-Q${quarterIndex + 1}`] ?? [];
  const payrollReportData =
    sectionKey === "payroll" &&
    (session.role === "admin" || session.role === "management" || session.role === "accounts")
      ? await loadPayrollCommissionReportData()
      : null;

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-6">
      <HrmsClient
        section={section as HrmsSection}
        role={session.role}
        currentUserId={session.profileId}
        employees={employees}
        expenseCategories={expenseCategoryOptions}
        performanceAttainment={performanceAttainment}
        performanceAttainmentByPeriod={performanceAttainmentByPeriod}
        performanceYear={now.getFullYear()}
        performanceQuarter={quarterLabel}
        myAssets={myAssets.map((a) => ({
          id: a.id,
          name: a.name,
          category: a.category,
          assetCode: a.assetCode,
          serialNumber: a.serialNumber,
          status: a.status,
          assignedAt: (a.assignedAt ?? new Date()).toISOString(),
        }))}
        dependents={allDependents
          .filter((d) => allowedIds.has(d.profileId))
          .map((d) => ({
            id: d.id,
            profileId: d.profileId,
            employeeName: nameMap.get(d.profileId) ?? "Unknown",
            fullName: d.fullName,
            relationship: d.relationship,
            isNominee: d.isNominee,
            nomineeSharePct: d.nomineeSharePercentage,
            phone: d.phone,
            emergencyPhone: d.emergencyPhone,
            isEmergencyContact: d.isEmergencyContact,
          }))}
        expenses={allExpenses
          .filter((e) => allowedIds.has(e.profileId))
          .map((e) => ({
            id: e.id,
            profileId: e.profileId,
            employeeName: nameMap.get(e.profileId) ?? "Unknown",
            expenseType: e.expenseType,
            projectTag: e.projectTag,
            expenseCategoryId: e.expenseCategoryId ?? null,
            amount: e.amount,
            description: e.description,
            status: e.status,
            billUrl: e.billUrl,
            billName: e.billName,
            receiptUrl: e.receiptUrl,
            receiptName: e.receiptName,
            rejectionReason: e.rejectionReason,
            lineManagerApprovedByName: e.lineManagerApprovedBy
              ? (nameMap.get(e.lineManagerApprovedBy) ?? null)
              : null,
            lineManagerApprovedAt: e.lineManagerApprovedAt
              ? e.lineManagerApprovedAt.toISOString()
              : null,
            adminOpsApprovedByName: e.adminOpsApprovedBy
              ? (nameMap.get(e.adminOpsApprovedBy) ?? null)
              : null,
            adminOpsApprovedAt: e.adminOpsApprovedAt ? e.adminOpsApprovedAt.toISOString() : null,
            accountsSettledByName: e.accountsSettledBy
              ? (nameMap.get(e.accountsSettledBy) ?? null)
              : null,
            accountsSettledAt: e.accountsSettledAt ? e.accountsSettledAt.toISOString() : null,
            accountsNotes: e.accountsNotes,
            createdAt: e.createdAt.toISOString(),
          }))}
        expenseTrail={allExpenseEvents
          .filter((ev) => allowedIds.has(ev.profileId))
          .map((ev) => ({
            id: ev.id,
            expenseId: ev.expenseId,
            profileId: ev.profileId,
            employeeName: nameMap.get(ev.profileId) ?? "Unknown",
            actorName: ev.actorId ? (nameMap.get(ev.actorId) ?? "System") : "System",
            action: ev.action,
            details: ev.details,
            createdAt: ev.createdAt.toISOString(),
          }))}
        payrollRuns={visiblePayrollRuns.map((run) => ({
          id: run.id,
          month: run.month,
          year: run.year,
          status: run.status,
          notes: run.notes,
          approvedAt: run.approvedAt ? run.approvedAt.toISOString() : null,
          paidAt: run.paidAt ? run.paidAt.toISOString() : null,
          createdAt: run.createdAt.toISOString(),
        }))}
        payslips={visiblePayslips
          .map((slip) => ({
            id: slip.id,
            runId: slip.runId,
            profileId: slip.profileId,
            employeeName: nameMap.get(slip.profileId) ?? "Unknown",
            baseSalary: slip.baseSalary,
            allowances: slip.allowances,
            otHours: slip.otHours,
            otAllowance: slip.otAllowance,
            medicalAllowance: slip.medicalAllowance,
            fuelAllowance: slip.fuelAllowance,
            foodAccommodationAllowance: slip.foodAccommodationAllowance,
            arrearsAllowance: slip.arrearsAllowance,
            grossPay: slip.grossPay,
            workingDays: slip.workingDays,
            absentDays: slip.absentDays,
            perDayRate: slip.perDayRate,
            absentDeduction: slip.absentDeduction,
            loanDeduction: slip.loanDeduction,
            eobiDeduction: slip.eobiDeduction,
            taxDeduction: slip.taxDeduction,
            extraIncomeTax: slip.extraIncomeTax,
            pfDeduction: slip.pfDeduction,
            assetBuybackDeduction: slip.assetBuybackDeduction,
            advanceSalaryDeduction: slip.advanceSalaryDeduction,
            otherDeductions: slip.otherDeductions,
            extraIncome: slip.extraIncome,
            monthlyBonus: slip.monthlyBonus,
            netPay: slip.netPay,
            notes: slip.notes,
          }))}
        loansPerks={allLoansPerks
          .filter((l) =>
            canSeeSalary ? allowedIds.has(l.profileId) : l.profileId === session.profileId,
          )
          .map((l) => ({
            id: l.id,
            profileId: l.profileId,
            employeeName: nameMap.get(l.profileId) ?? "Unknown",
            entryType: l.entryType,
            title: l.title,
            amount: l.amount,
            monthlyDeduction: l.monthlyDeduction,
            remainingBalance: l.remainingBalance,
            notes: l.notes,
          }))}
        assetRequests={allAssetRequests
          .filter((r) => allowedIds.has(r.profileId))
          .map((r) => ({
            id: r.id,
            profileId: r.profileId,
            employeeName: nameMap.get(r.profileId) ?? "Unknown",
            assetCategory: r.assetCategory,
            assetCode: r.assetCode,
            serialNumber: r.serialNumber,
            imeiNumber: r.imeiNumber,
            chassisNumber: r.chassisNumber,
            registrationNumber: r.registrationNumber,
            justification: r.justification,
            urgency: r.urgency,
            status: r.status,
            assetId: r.assetId,
            createdAt: r.createdAt.toISOString(),
          }))}
        assetRegister={allAssets
          .filter((a) => scope.all || !a.assignedTo || allowedIds.has(a.assignedTo))
          .map((a) => ({
            id: a.id,
            name: a.name,
            category: a.category,
            assetCode: a.assetCode,
            serialNumber: a.serialNumber,
            status: a.status,
            assignedTo: a.assignedTo,
          }))}
        reviews={allReviews
          .filter((r) => allowedIds.has(r.profileId))
          .map((r) => ({
            id: r.id,
            profileId: r.profileId,
            employeeName: nameMap.get(r.profileId) ?? "Unknown",
            quarter: r.quarter,
            reviewYear: r.reviewYear,
            kpis: r.kpis,
            okrs: r.okrs,
            overallScore: r.overallScore,
            selfScore: r.selfScore,
            cycleStatus: r.cycleStatus,
            reviewerNotes: r.reviewerNotes,
          }))}
        queries={allQueries
          .filter((q) => !q.profileId || allowedIds.has(q.profileId))
          .map((q) => ({
            id: q.id,
            employeeName: q.profileId ? (nameMap.get(q.profileId) ?? "Unknown") : "System",
            subject: q.subject,
            category: q.category,
            department: q.department,
            priority: q.priority,
            status: q.status,
            assignedToName: q.assignedTo ? (nameMap.get(q.assignedTo) ?? null) : null,
            createdAt: q.createdAt.toISOString(),
            firstResponseAt: q.firstResponseAt ? q.firstResponseAt.toISOString() : null,
            dueAt: q.dueAt ? q.dueAt.toISOString() : null,
            resolvedAt: q.resolvedAt ? q.resolvedAt.toISOString() : null,
            resolutionCategory: q.resolutionCategory,
            reopenedCount: q.reopenedCount,
          }))}
        queryMessages={allQueryMessages.map((m) => ({
          id: m.id,
          queryId: m.queryId,
          authorName: m.authorId ? (nameMap.get(m.authorId) ?? "System") : "System",
          message: m.message,
          createdAt: m.createdAt.toISOString(),
        }))}
      />
      {payrollReportData && (
        <div className="pt-4 border-t">
          <PayrollCommissionReportClient {...payrollReportData} />
        </div>
      )}
    </div>
  );
}
