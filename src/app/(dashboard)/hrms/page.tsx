import Link from "next/link";
import { asc, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { branches, employeeProfiles, payrollRuns, profiles, teams } from "@/db/schema";
import { assertManagementOrAdmin } from "@/lib/rbac";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { fmtPKR } from "@/lib/format";
import { Building2, Users, Wallet } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function HrmsDashboardPage() {
  await assertManagementOrAdmin();

  const [empRows, empMetaRows, teamRows, branchRows, payrollSummary] = await Promise.all([
    db
      .select({
        id: profiles.id,
        fullName: profiles.fullName,
        email: profiles.email,
        designation: profiles.designation,
        department: profiles.department,
        gender: profiles.gender,
        staffGrade: profiles.staffGrade,
        monthlySalary: profiles.monthlySalary,
        teamId: profiles.teamId,
        branchId: profiles.branchId,
      })
      .from(profiles)
      .where(
        or(isNull(profiles.employmentStatus), ne(profiles.employmentStatus, "terminated")),
      )
      .orderBy(asc(profiles.fullName)),
    db
      .select({
        profileId: employeeProfiles.profileId,
        baseSalary: employeeProfiles.baseSalary,
        lineManagerId: employeeProfiles.lineManagerId,
      })
      .from(employeeProfiles),
    db.select({ id: teams.id, name: teams.name, leadId: teams.leadId }).from(teams),
    db.select({ id: branches.id, name: branches.name }).from(branches),
    db
      .select({
        paidTotal: sql<string>`coalesce(sum(case when ${payrollRuns.status} = 'paid' then ${payrollRuns.netSalary} else 0 end), 0)::text`,
        pendingTotal: sql<string>`coalesce(sum(case when ${payrollRuns.status} <> 'paid' then ${payrollRuns.netSalary} else 0 end), 0)::text`,
      })
      .from(payrollRuns),
  ]);

  const baseSalaryByProfile = new Map(
    empMetaRows.map((e) => [e.profileId, Number(e.baseSalary ?? 0)]),
  );
  const lineManagerByProfile = new Map(
    empMetaRows.map((e) => [e.profileId, e.lineManagerId]),
  );
  const teamById = new Map(teamRows.map((t) => [t.id, t]));
  const branchById = new Map(branchRows.map((b) => [b.id, b.name]));

  const totalEmployees = empRows.length;
  const maleCount = empRows.filter((e) => e.gender === "male").length;
  const femaleCount = empRows.filter((e) => e.gender === "female").length;
  const unspecifiedGender = totalEmployees - maleCount - femaleCount;

  const monthlyPayrollTotal = empRows.reduce((sum, e) => {
    const sal = Number(e.monthlySalary ?? 0) || baseSalaryByProfile.get(e.id) || 0;
    return sum + sal;
  }, 0);

  const mgmtCount = empRows.filter((e) => e.staffGrade === "management").length;
  const middleCount = empRows.filter((e) => e.staffGrade === "middle_management").length;
  const lowerCount = totalEmployees - mgmtCount - middleCount;

  // Build 3-column reporting tree: Chief Executive -> Reports to CEO -> Reports to Manager
  const ceo =
    empRows.find((e) => /\bc\.?e\.?o\b|chief executive/i.test(e.designation ?? "")) ??
    empRows.find((e) => e.staffGrade === "management") ??
    empRows[0] ??
    null;

  const leadIds = new Set(teamRows.map((t) => t.leadId).filter((id): id is string => Boolean(id)));

  // Determine each employee's effective manager (lineManagerId, else team lead, else CEO)
  const reportsByManager = new Map<string, typeof empRows>();
  const directToCeo: typeof empRows = [];

  for (const emp of empRows) {
    if (ceo && emp.id === ceo.id) continue;
    const explicitMgr = lineManagerByProfile.get(emp.id);
    const teamLead = emp.teamId ? teamById.get(emp.teamId)?.leadId ?? null : null;

    let managerId: string | null = explicitMgr ?? null;
    if (!managerId && teamLead && teamLead !== emp.id) {
      managerId = teamLead;
    }

    if (!managerId || (ceo && managerId === ceo.id) || leadIds.has(emp.id)) {
      directToCeo.push(emp);
    } else {
      const list = reportsByManager.get(managerId) ?? [];
      list.push(emp);
      reportsByManager.set(managerId, list);
    }
  }

  // Sort managers with direct reports first for a clean top-down visual hierarchy
  directToCeo.sort((a, b) => {
    const diff = (reportsByManager.get(b.id)?.length ?? 0) - (reportsByManager.get(a.id)?.length ?? 0);
    return diff !== 0 ? diff : (a.fullName || a.email).localeCompare(b.fullName || b.email);
  });

  const getStationLabel = (emp: (typeof empRows)[number]) =>
    (emp.branchId ? branchById.get(emp.branchId) : null) ||
    (emp.teamId ? teamById.get(emp.teamId)?.name : null) ||
    "Head Office LHE";

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">HRMS Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Workforce overview by headcount, gender, payroll, staff grade, and organization hierarchy.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild size="sm" variant="outline">
            <Link href="/hrms/employees">Manage Employees</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/hrms/cost">Employee Cost &amp; P&amp;L</Link>
          </Button>
        </div>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <CardTitle className="text-xs uppercase text-muted-foreground">Total Employees</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold tabular-nums">{totalEmployees}</div>
            <p className="text-xs text-muted-foreground mt-1">Active staff in organization</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs uppercase text-muted-foreground">Gender Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm tabular-nums">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Male</span>
              <span className="font-semibold">{maleCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Female</span>
              <span className="font-semibold">{femaleCount}</span>
            </div>
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Not Set</span>
              <span>{unspecifiedGender}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <CardTitle className="text-xs uppercase text-muted-foreground">Monthly Base Payroll</CardTitle>
            <Wallet className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold tabular-nums">{fmtPKR(monthlyPayrollTotal)}</div>
            <p className="text-xs text-muted-foreground mt-1 tabular-nums">
              Paid Runs: {fmtPKR(Number(payrollSummary[0]?.paidTotal ?? 0))}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <CardTitle className="text-xs uppercase text-muted-foreground">Staff Grades</CardTitle>
            <Building2 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="space-y-1 text-sm tabular-nums">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Management</span>
              <span className="font-semibold">{mgmtCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Middle Management</span>
              <span className="font-semibold">{middleCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Lower Staff / Unassigned</span>
              <span className="font-semibold">{lowerCount}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Insurekar Organisation Structure — 3-Column Reporting Hierarchy Chart */}
      <Card>
        <CardHeader className="border-b pb-3">
          <CardTitle className="text-base">Insurekar Organisation Structure — Hierarchy Chart</CardTitle>
          <p className="text-xs text-muted-foreground">
            Direct reporting lines from the employee roster (Chief Executive → Department / Team Leads → Direct Reports).
          </p>
        </CardHeader>
        <CardContent className="p-5 overflow-x-auto">
          <div className="min-w-[820px]">
            {/* Column Headers */}
            <div className="grid grid-cols-[220px_28px_240px_28px_260px] items-center mb-3 text-xs font-semibold text-foreground">
              <div>Chief Executive</div>
              <div />
              <div>Reports to the CEO</div>
              <div />
              <div>Reports to the manager at left</div>
            </div>

            <div className="grid grid-cols-[220px_28px_1fr] items-start">
              {/* Column 1: CEO Node */}
              {ceo && (
                <Link
                  href={`/users/${ceo.id}`}
                  className="block rounded-md bg-[#0b3a66] text-white px-4 py-3 text-center shadow-xs hover:opacity-95 transition-opacity"
                >
                  <div className="font-semibold text-sm">{ceo.fullName || ceo.email}</div>
                  <div className="text-xs text-sky-100 mt-0.5">{ceo.designation || "C.E.O"}</div>
                  <div className="text-[11px] text-sky-200 mt-0.5">{getStationLabel(ceo)}</div>
                </Link>
              )}

              {/* Connector Spine from CEO */}
              <div className="flex justify-center pt-7">
                <div className="w-full border-t-2 border-slate-400/70" />
              </div>

              {/* Columns 2 & 3: Direct Reports to CEO + their teams */}
              <div className="border-l-2 border-slate-400/70 space-y-3">
                {directToCeo.map((mgr) => {
                  const subReports = reportsByManager.get(mgr.id) ?? [];
                  return (
                    <div
                      key={mgr.id}
                      className="grid grid-cols-[240px_28px_260px] items-start relative"
                    >
                      {/* Horizontal tick from CEO spine */}
                      <div className="flex items-start">
                        <div className="w-4 border-t-2 border-slate-400/70 mt-6 shrink-0" />
                        <Link
                          href={`/users/${mgr.id}`}
                          className="flex-1 rounded-md border border-slate-200 bg-slate-100/80 dark:bg-slate-800/60 dark:border-slate-700 px-3 py-2.5 text-center hover:border-primary/60 transition-colors"
                        >
                          <div className="font-semibold text-xs text-foreground">
                            {mgr.fullName || mgr.email}
                          </div>
                          <div className="text-[11px] text-muted-foreground mt-0.5">
                            {mgr.designation || "Manager"}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {getStationLabel(mgr)}
                          </div>
                        </Link>
                      </div>

                      {/* Connector to Column 3 */}
                      <div className="pt-6">
                        {subReports.length > 0 && (
                          <div className="w-full border-t-2 border-slate-400/70" />
                        )}
                      </div>

                      {/* Column 3: Manager's Direct Reports */}
                      {subReports.length > 0 ? (
                        <div className="border-l-2 border-slate-400/70 space-y-2">
                          {subReports.map((sub) => (
                            <div key={sub.id} className="flex items-center">
                              <div className="w-4 border-t-2 border-slate-400/70 shrink-0" />
                              <Link
                                href={`/users/${sub.id}`}
                                className="flex-1 rounded-md border border-slate-200/80 bg-slate-50 dark:bg-slate-900/50 dark:border-slate-800 px-3 py-2 text-center hover:border-primary/60 transition-colors"
                              >
                                <div className="font-medium text-xs text-foreground">
                                  {sub.fullName || sub.email}
                                </div>
                                <div className="text-[11px] text-muted-foreground mt-0.5">
                                  {sub.designation || "Executive"}
                                </div>
                                <div className="text-[11px] text-muted-foreground">
                                  {getStationLabel(sub)}
                                </div>
                              </Link>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
