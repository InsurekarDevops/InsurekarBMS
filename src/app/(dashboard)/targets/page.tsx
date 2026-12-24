import { redirect } from "next/navigation";
import { and, asc, eq, gte, inArray, isNull, lte, lt } from "drizzle-orm";
import { db } from "@/db";
import { dealStages, deals, profiles, teams, userRoles, userTargets } from "@/db/schema";
import { assertManagementOrAdmin } from "@/lib/rbac";
import {
  buildUserProductionScopes,
  computeAchievement,
  type AchievementDeal,
  type TargetRole,
} from "@/lib/services/target-achievement.service";
import { TargetsClient, type TargetRowData } from "@/components/targets/TargetsClient";

export const dynamic = "force-dynamic";

interface MonthOption {
  value: string;
  label: string;
}

function monthValue(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-01`;
}

/** Three months back through six months ahead, matching the legacy screen. */
function buildMonthOptions(): MonthOption[] {
  const now = new Date();
  const options: MonthOption[] = [];
  for (let i = -3; i <= 6; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    options.push({
      value: monthValue(d.getFullYear(), d.getMonth()),
      label: d.toLocaleString("en-US", { month: "long", year: "numeric" }),
    });
  }
  return options;
}

export default async function TargetsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string | string[] }>;
}) {
  try {
    await assertManagementOrAdmin();
  } catch {
    redirect("/dashboard");
  }

  const params = await searchParams;
  const months = buildMonthOptions();
  const now = new Date();
  const currentMonth = monthValue(now.getFullYear(), now.getMonth());
  const requested = typeof params.month === "string" ? params.month : "";
  const isValidMonth = /^\d{4}-(0[1-9]|1[0-2])-01$/.test(requested);
  const selectedMonth = isValidMonth ? requested : currentMonth;
  if (isValidMonth && !months.some((m) => m.value === selectedMonth)) {
    const [ry, rm] = selectedMonth.split("-").map(Number);
    const rd = new Date(ry, rm - 1, 1);
    months.push({
      value: selectedMonth,
      label: rd.toLocaleString("en-US", { month: "long", year: "numeric" }),
    });
    months.sort((a, b) => a.value.localeCompare(b.value));
  }

  const [year, month] = selectedMonth.split("-").map(Number);
  const monthStart = new Date(year, month - 1, 1);
  const monthEnd = new Date(year, month, 1);

  const [roleRows, targetRows, yearTargetRows, wonStageRows, monthDealRows, teamRows] = await Promise.all([
    db
      .select({ userId: userRoles.userId, role: userRoles.role })
      .from(userRoles)
      .where(inArray(userRoles.role, ["team_lead", "do"])),
    db.select().from(userTargets).where(eq(userTargets.periodMonth, selectedMonth)),
    db
      .select({
        userId: userTargets.userId,
        periodMonth: userTargets.periodMonth,
        targetAmount: userTargets.targetAmount,
      })
      .from(userTargets)
      .where(
        and(
          gte(userTargets.periodMonth, `${year}-01-01`),
          lte(userTargets.periodMonth, `${year}-12-01`),
        ),
      ),
    db.select({ id: dealStages.id, isWon: dealStages.isWon }).from(dealStages),
    db
      .select({
        id: deals.id,
        grossPremium: deals.grossPremium,
        stageId: deals.stageId,
        assignedDoId: deals.assignedDoId,
        teamLeadId: deals.teamLeadId,
        teamId: deals.teamId,
      })
      .from(deals)
      .where(
        and(
          isNull(deals.deletedAt),
          gte(deals.createdAt, monthStart),
          lt(deals.createdAt, monthEnd),
        ),
      ),
    db.select({ id: teams.id, leadId: teams.leadId }).from(teams),
  ]);

  const eligibleRoleByUser = new Map<string, TargetRole>();
  for (const row of roleRows) {
    if (row.role !== "team_lead" && row.role !== "do") continue;
    const existing = eligibleRoleByUser.get(row.userId);
    if (!existing || row.role === "team_lead") {
      eligibleRoleByUser.set(row.userId, row.role);
    }
  }

  const eligibleUserIds = Array.from(eligibleRoleByUser.keys());
  const profileRows =
    eligibleUserIds.length > 0
      ? await db
          .select({
            id: profiles.id,
            fullName: profiles.fullName,
            email: profiles.email,
            teamId: profiles.teamId,
            yearlyTarget: profiles.yearlyTarget,
            yearlyTargetYear: profiles.yearlyTargetYear,
          })
          .from(profiles)
          .where(inArray(profiles.id, eligibleUserIds))
          .orderBy(asc(profiles.fullName))
      : [];

  const wonStageIds = new Set(wonStageRows.filter((s) => s.isWon).map((s) => s.id));
  const wonDeals: AchievementDeal[] = monthDealRows
    .filter((d) => d.stageId !== null && wonStageIds.has(d.stageId))
    .map((d) => ({
      assignedDoId: d.assignedDoId,
      teamLeadId: d.teamLeadId,
      teamId: d.teamId,
      grossPremium: d.grossPremium,
      isWon: true,
    }));

  const targetByUser = new Map(targetRows.map((t) => [t.userId, t]));

  const rows: TargetRowData[] = profileRows.map((profile) => {
    const role = eligibleRoleByUser.get(profile.id) ?? "do";
    const ledTeamIds = [
      ...teamRows.filter((t) => t.leadId === profile.id).map((t) => t.id),
      ...(role === "team_lead" && profile.teamId ? [profile.teamId] : []),
    ];
    const scopes = buildUserProductionScopes(role, profile.id, ledTeamIds);
    const achieved = computeAchievement(wonDeals, scopes).amount;
    const target = targetByUser.get(profile.id);

    return {
      userId: profile.id,
      fullName: profile.fullName || profile.email,
      roleLabel: role === "team_lead" ? "Team Lead" : "DO",
      targetId: target?.id ?? null,
      targetAmount: target?.targetAmount ?? "",
      achieved,
      yearlyTarget: profile.yearlyTarget ? String(profile.yearlyTarget) : null,
      yearlyTargetYear: profile.yearlyTargetYear ?? null,
    };
  });

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Monthly Targets</h1>
        <p className="text-sm text-muted-foreground">
          Set monthly gross-premium targets for Team Leads and Development Officers.
        </p>
      </div>
      <TargetsClient
        rows={rows}
        months={months}
        selectedMonth={selectedMonth}
        yearTargets={yearTargetRows.map((t) => ({
          userId: t.userId,
          periodMonth: String(t.periodMonth),
          targetAmount: String(t.targetAmount),
        }))}
      />
    </div>
  );
}
