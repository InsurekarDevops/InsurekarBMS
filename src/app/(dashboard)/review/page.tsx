import { redirect } from "next/navigation";
import { and, asc, desc, inArray, isNull, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { dealStages, deals, insuranceTypes, profiles, teams, userRoles } from "@/db/schema";
import {
  getServerVisibilityScopeForAccountsSections as getServerVisibilityScope,
  requireSession,
} from "@/lib/rbac";
import { buildProductionFilter } from "@/lib/services/production-attribution.service";
import { buildUserProductionScopes } from "@/lib/services/target-achievement.service";
import type { SearchableOption } from "@/components/shared/SearchableSelect";
import {
  ReviewClient,
  type ReviewDealRow,
  type ReviewStage,
  type ReviewType,
} from "@/components/review/ReviewClient";

export const dynamic = "force-dynamic";

function monthOptions(): SearchableOption[] {
  const now = new Date();
  return Array.from({ length: 24 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    return {
      value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      label: d.toLocaleString("en-US", { month: "long", year: "numeric" }),
    };
  });
}

export default async function ReviewUserPage({
  searchParams,
}: {
  searchParams: Promise<{ userId?: string | string[] }>;
}) {
  let sessionRole: string | null = null;
  try {
    sessionRole = (await requireSession()).role;
  } catch {
    redirect("/dashboard");
  }
  if (
    sessionRole !== "admin" &&
    sessionRole !== "management" &&
    sessionRole !== "team_lead" &&
    sessionRole !== "accounts"
  ) {
    redirect("/dashboard");
  }

  const scope = await getServerVisibilityScope();
  const params = await searchParams;
  const requestedUserId = typeof params.userId === "string" ? params.userId : "";

  const [roleRows, profileRows, teamRows, stageRows, typeRows] = await Promise.all([
    db
      .select({ userId: userRoles.userId, role: userRoles.role })
      .from(userRoles)
      .where(inArray(userRoles.role, ["team_lead", "do"])),
    db
      .select({
        id: profiles.id,
        fullName: profiles.fullName,
        email: profiles.email,
        designation: profiles.designation,
        teamId: profiles.teamId,
      })
      .from(profiles)
      .orderBy(asc(profiles.fullName)),
    db.select({ id: teams.id, leadId: teams.leadId }).from(teams),
    db
      .select({
        id: dealStages.id,
        name: dealStages.name,
        isWon: dealStages.isWon,
        isLost: dealStages.isLost,
      })
      .from(dealStages)
      .orderBy(asc(dealStages.sortOrder)),
    db
      .select({ id: insuranceTypes.id, name: insuranceTypes.name })
      .from(insuranceTypes)
      .orderBy(asc(insuranceTypes.name)),
  ]);

  const roleByUser = new Map<string, "team_lead" | "do">();
  for (const row of roleRows) {
    if (row.role !== "team_lead" && row.role !== "do") continue;
    if (!roleByUser.has(row.userId) || row.role === "team_lead") {
      roleByUser.set(row.userId, row.role);
    }
  }

  // Team Leads may only review themselves and their own team members.
  const visibleProfiles = profileRows.filter((p) => {
    if (!roleByUser.has(p.id)) return false;
    if (scope.all) return true;
    if (p.id === scope.profileId) return true;
    return p.teamId !== null && scope.ledTeamIds.includes(p.teamId);
  });

  const visibleIds = new Set(visibleProfiles.map((p) => p.id));
  const selectedUserId = visibleIds.has(requestedUserId) ? requestedUserId : "";

  let selectedDeals: ReviewDealRow[] = [];
  if (selectedUserId) {
    const selectedProfile = visibleProfiles.find((p) => p.id === selectedUserId)!;
    const selectedRole = roleByUser.get(selectedUserId) ?? "do";
    const ledTeamIds = [
      ...teamRows.filter((t) => t.leadId === selectedUserId).map((t) => t.id),
      ...(selectedRole === "team_lead" && selectedProfile.teamId ? [selectedProfile.teamId] : []),
    ];

    const filters = buildUserProductionScopes(selectedRole, selectedUserId, ledTeamIds)
      .map((s) => buildProductionFilter(s))
      .filter((f): f is SQL => Boolean(f));

    const whereClause =
      filters.length > 0 ? and(isNull(deals.deletedAt), or(...filters)) : isNull(deals.deletedAt);

    selectedDeals = await db
      .select({
        id: deals.id,
        grossPremium: deals.grossPremium,
        stageId: deals.stageId,
        insuranceTypeId: deals.insuranceTypeId,
        createdAt: deals.createdAt,
      })
      .from(deals)
      .where(whereClause)
      .orderBy(desc(deals.createdAt));
  }

  const userOptions: SearchableOption[] = visibleProfiles.map((p) => {
    const role = roleByUser.get(p.id);
    return {
      value: p.id,
      label: p.fullName || p.email,
      sublabel: p.designation || (role === "team_lead" ? "Team Lead" : "DO"),
    };
  });

  const stages: ReviewStage[] = stageRows;
  const types: ReviewType[] = typeRows;

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Review User</h1>
        <p className="text-sm text-muted-foreground">
          {scope.all
            ? "Drill into any Team Lead or DO's pipeline, business, product mix and month-wise trend."
            : "Review your own and your team members' pipeline, business, product mix and month-wise trend."}
        </p>
      </div>
      <ReviewClient
        users={userOptions}
        selectedUserId={selectedUserId}
        deals={selectedDeals}
        stages={stages}
        types={types}
        monthOptions={monthOptions()}
        scopeKind={scope.all ? "all" : "team"}
      />
    </div>
  );
}
