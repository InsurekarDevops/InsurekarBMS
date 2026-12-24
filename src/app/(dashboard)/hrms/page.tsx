import Link from "next/link";
import { redirect } from "next/navigation";
import { asc, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { branches, employeeProfiles, payrollRuns, profiles, teams } from "@/db/schema";
import { requireSession } from "@/lib/rbac";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { fmtPKR } from "@/lib/format";
import { Building2, Users, Wallet } from "lucide-react";
import { HierarchyPdfButton } from "@/components/hrms/HierarchyPdfButton";
import { EditHierarchyModal } from "@/components/hrms/EditHierarchyModal";

export const dynamic = "force-dynamic";

export default async function HrmsDashboardPage() {
  const session = await requireSession();
  if (session.role !== "admin" && session.role !== "management" && session.role !== "accounts") {
    redirect("/dashboard");
  }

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
  const lowerCount = empRows.filter((e) => e.staffGrade === "lower_staff").length;
  const unassignedCount = totalEmployees - mgmtCount - middleCount - lowerCount;

  // Exact Insurekar 2027 Organisation Structure from HR PDF.
  // Automatically links each person to their BMS profile (`/users/[id]`) when present,
  // and renders non-BMS staff as clean read-only cards until added to BMS.
  const findProfileId = (patterns: string[]): string | null => {
    for (const pat of patterns) {
      const lower = pat.toLowerCase();
      const match = empRows.find(
        (e) =>
          (e.fullName || "").toLowerCase().includes(lower) ||
          (e.email || "").toLowerCase().includes(lower),
      );
      if (match) return match.id;
    }
    return null;
  };

  interface OrgNode {
    name: string;
    role: string;
    station: string;
    profileId: string | null;
  }

  const ceoNode: OrgNode = {
    name: "Muhammad Umar Malik",
    role: "C.E.O",
    station: "Head Office LHE",
    profileId: findProfileId(["Muhammad Umar Malik", "umar"]),
  };

  const orgBranches: Array<{ manager: OrgNode; reports: OrgNode[] }> = [
    {
      manager: {
        name: "Faizan Ahmed",
        role: "Operations Head",
        station: "Head Office LHE",
        profileId: findProfileId(["Faizan Ahmed"]),
      },
      reports: [
        {
          name: "Nabiha Mehmood",
          role: "Social Media Manager",
          station: "WFH",
          profileId: findProfileId(["Nabiha Mehmood"]),
        },
        {
          name: "Moeez Tariq",
          role: "Tech Operations",
          station: "Head Office LHE",
          profileId: findProfileId(["Moeez Tariq"]),
        },
        {
          name: "Muhammad Umer",
          role: "Operations Executive",
          station: "Head Office LHE",
          profileId: findProfileId(["Muhammad Umer"]),
        },
        {
          name: "Ali Raza",
          role: "Office Boy/Rider",
          station: "Head Office LHE",
          profileId: findProfileId(["Ali Raza"]),
        },
        {
          name: "Zoha",
          role: "Operations Executive",
          station: "Shahdara Branch",
          profileId: findProfileId(["Zoha"]),
        },
        {
          name: "Rizwan Saleem",
          role: "Software Developer",
          station: "WFH",
          profileId: findProfileId(["Rizwan Saleem"]),
        },
        {
          name: "Nouman",
          role: "Software Developer",
          station: "WFH + Head office LHE",
          profileId: findProfileId(["Nouman"]),
        },
      ],
    },
    {
      manager: {
        name: "Hassan Arshad",
        role: "Vice President Sales",
        station: "Head Office LHE",
        profileId: findProfileId(["Hassan Arshad"]),
      },
      reports: [],
    },
    {
      manager: {
        name: "Muhammad Haroon",
        role: "Corporate Business Manager",
        station: "Head Office LHE",
        profileId: findProfileId(["Muhammad Haroon"]),
      },
      reports: [
        {
          name: "Syed Zain Shah",
          role: "Sales Executive",
          station: "Head Office LHE",
          profileId: findProfileId(["Syed Zain"]),
        },
      ],
    },
    {
      manager: {
        name: "Amir Ali",
        role: "Senior Corporate Business Manager",
        station: "Shahdara Branch",
        profileId: findProfileId(["Amir Ali"]),
      },
      reports: [
        {
          name: "Wasif Latif",
          role: "Sales Executive",
          station: "Shahdara Branch",
          profileId: findProfileId(["Wasif Latif"]),
        },
        {
          name: "Muhammad Faizan",
          role: "Corporate Sales Executive",
          station: "Shahdara Branch",
          profileId: findProfileId(["Muhammad Faizan"]),
        },
        {
          name: "Malaika Umer",
          role: "Corporate Sales Executive",
          station: "Shahdara Branch",
          profileId: findProfileId(["Malaika Umer"]),
        },
        {
          name: "Qamar",
          role: "Sales Executive",
          station: "Sialkot Branch",
          profileId: findProfileId(["Qamar"]),
        },
        {
          name: "Iqra Umer",
          role: "Sales Executive",
          station: "Shahdara Branch",
          profileId: findProfileId(["Iqra Umar", "Iqra Umer"]),
        },
        {
          name: "Alisha",
          role: "Sales Executive",
          station: "Shahdara Branch",
          profileId: findProfileId(["Alisha"]),
        },
      ],
    },
    {
      manager: {
        name: "Muhammad Ali",
        role: "Team Lead",
        station: "Head Office LHE",
        profileId: findProfileId(["Muhammad Ali Tafique", "Muhammad Ali"]),
      },
      reports: [
        {
          name: "Iqra Naeem *",
          role: "Sales Executive",
          station: "Head Office LHE",
          profileId: findProfileId(["Iqra Naeem"]),
        },
      ],
    },
    {
      manager: {
        name: "Muaaz Siddique",
        role: "Regional Sales Manager-Karachi",
        station: "Karachi Branch",
        profileId: findProfileId(["Muaaz Siddiqi", "Muaaz Siddique"]),
      },
      reports: [],
    },
    {
      manager: {
        name: "Talha Rehman",
        role: "Business Development Manager",
        station: "Head Office LHE",
        profileId: findProfileId(["Talha Rehman"]),
      },
      reports: [],
    },
  ];

  const ceo = ceoNode.profileId ? empRows.find((e) => e.id === ceoNode.profileId) ?? null : null;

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
              <span className="text-muted-foreground">Lower Staff</span>
              <span className="font-semibold">{lowerCount}</span>
            </div>
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Unassigned</span>
              <span>{unassignedCount}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Insurekar Organisation Structure — 3-Column Reporting Hierarchy Chart */}
      <Card>
        <CardHeader className="border-b pb-3 flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">
              Insurekar Organisation Structure — Hierarchy Chart
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Direct reporting lines from the employee roster (Chief Executive → Department / Team Leads → Direct Reports).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {session.role === "admin" && (
              <EditHierarchyModal
                ceoId={ceo?.id ?? null}
                employees={empRows.map((e) => ({
                  id: e.id,
                  fullName: e.fullName || e.email,
                  designation: e.designation,
                  staffGrade: e.staffGrade,
                  lineManagerId: lineManagerByProfile.get(e.id) ?? null,
                }))}
              />
            )}
            <HierarchyPdfButton
              rows={[
                {
                  level: "Chief Executive",
                  employee: ceoNode.name,
                  designation: ceoNode.role,
                  reportsTo: "—",
                  station: ceoNode.station,
                },
                ...orgBranches.flatMap((b) => [
                  {
                    level: "Reports to CEO",
                    employee: b.manager.name,
                    designation: b.manager.role,
                    reportsTo: ceoNode.name,
                    station: b.manager.station,
                  },
                  ...b.reports.map((sub) => ({
                    level: "Direct Report",
                    employee: sub.name,
                    designation: sub.role,
                    reportsTo: b.manager.name,
                    station: sub.station,
                  })),
                ]),
              ]}
            />
          </div>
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
              {ceoNode.profileId ? (
                <Link
                  href={`/users/${ceoNode.profileId}`}
                  className="block rounded-md bg-[#0b3a66] text-white px-4 py-3 text-center shadow-xs hover:opacity-95 transition-opacity"
                >
                  <div className="font-semibold text-sm">{ceoNode.name}</div>
                  <div className="text-xs text-sky-100 mt-0.5">{ceoNode.role}</div>
                  <div className="text-[11px] text-sky-200 mt-0.5">{ceoNode.station}</div>
                </Link>
              ) : (
                <div className="rounded-md bg-[#0b3a66] text-white px-4 py-3 text-center shadow-xs">
                  <div className="font-semibold text-sm">{ceoNode.name}</div>
                  <div className="text-xs text-sky-100 mt-0.5">{ceoNode.role}</div>
                  <div className="text-[11px] text-sky-200 mt-0.5">{ceoNode.station}</div>
                </div>
              )}

              {/* Connector Spine from CEO */}
              <div className="flex justify-center pt-7">
                <div className="w-full border-t-2 border-slate-400/70" />
              </div>

              {/* Columns 2 & 3: Direct Reports to CEO + their teams */}
              <div className="border-l-2 border-slate-400/70 space-y-3">
                {orgBranches.map((branch) => {
                  const { manager, reports } = branch;
                  const managerCard = (
                    <>
                      <div className="font-semibold text-xs text-foreground">{manager.name}</div>
                      <div className="text-[11px] text-muted-foreground mt-0.5">{manager.role}</div>
                      <div className="text-[11px] text-muted-foreground">{manager.station}</div>
                    </>
                  );
                  return (
                    <div
                      key={manager.name}
                      className="grid grid-cols-[240px_28px_260px] items-start relative"
                    >
                      {/* Horizontal tick from CEO spine */}
                      <div className="flex items-start">
                        <div className="w-4 border-t-2 border-slate-400/70 mt-6 shrink-0" />
                        {manager.profileId ? (
                          <Link
                            href={`/users/${manager.profileId}`}
                            className="flex-1 rounded-md border border-slate-200 bg-slate-100/80 dark:bg-slate-800/60 dark:border-slate-700 px-3 py-2.5 text-center hover:border-primary/60 transition-colors"
                          >
                            {managerCard}
                          </Link>
                        ) : (
                          <div className="flex-1 rounded-md border border-dashed border-slate-300 bg-slate-100/50 dark:bg-slate-800/40 dark:border-slate-700 px-3 py-2.5 text-center">
                            {managerCard}
                          </div>
                        )}
                      </div>

                      {/* Connector to Column 3 */}
                      <div className="pt-6">
                        {reports.length > 0 && (
                          <div className="w-full border-t-2 border-slate-400/70" />
                        )}
                      </div>

                      {/* Column 3: Manager's Direct Reports */}
                      {reports.length > 0 ? (
                        <div className="border-l-2 border-slate-400/70 space-y-2">
                          {reports.map((sub) => {
                            const subCard = (
                              <>
                                <div className="font-medium text-xs text-foreground">{sub.name}</div>
                                <div className="text-[11px] text-muted-foreground mt-0.5">
                                  {sub.role}
                                </div>
                                <div className="text-[11px] text-muted-foreground">
                                  {sub.station}
                                </div>
                              </>
                            );
                            return (
                              <div key={sub.name} className="flex items-center">
                                <div className="w-4 border-t-2 border-slate-400/70 shrink-0" />
                                {sub.profileId ? (
                                  <Link
                                    href={`/users/${sub.profileId}`}
                                    className="flex-1 rounded-md border border-slate-200/80 bg-slate-50 dark:bg-slate-900/50 dark:border-slate-800 px-3 py-2 text-center hover:border-primary/60 transition-colors"
                                  >
                                    {subCard}
                                  </Link>
                                ) : (
                                  <div className="flex-1 rounded-md border border-dashed border-slate-300 bg-slate-50/60 dark:bg-slate-900/30 dark:border-slate-800 px-3 py-2 text-center">
                                    {subCard}
                                  </div>
                                )}
                              </div>
                            );
                          })}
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
