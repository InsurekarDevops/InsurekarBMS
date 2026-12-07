import { asc, desc, eq, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import { clients, dealStageRemarks, dealStages, deals, profiles } from "@/db/schema";
import { getServerVisibilityScope } from "@/lib/rbac";
import { PipelineClient } from "@/components/deals/PipelineClient";

export const dynamic = "force-dynamic";

export default async function PipelinePage() {
  const scope = await getServerVisibilityScope();

  const whereClause = scope.all
    ? undefined
    : scope.role === "team_lead"
      ? scope.ledTeamIds.length > 0
        ? or(
            inArray(deals.teamId, scope.ledTeamIds),
            eq(deals.teamLeadId, scope.profileId),
            eq(deals.assignedDoId, scope.profileId),
          )
        : eq(deals.assignedDoId, scope.profileId)
      : eq(deals.assignedDoId, scope.profileId);

  const [stages, dealRows, clientRows, profileRows] = await Promise.all([
    db.select().from(dealStages).orderBy(asc(dealStages.sortOrder)),
    db
      .select()
      .from(deals)
      .where(whereClause)
      .orderBy(desc(deals.createdAt))
      .limit(400),
    db
      .select({
        id: clients.id,
        fullName: clients.fullName,
        companyName: clients.companyName,
        phone: clients.phone,
        designation: clients.pocDesignation,
        city: clients.city,
      })
      .from(clients),
    db.select({ id: profiles.id, fullName: profiles.fullName }).from(profiles),
  ]);

  const dealIds = dealRows.map((d) => d.id);
  const remarkRows =
    dealIds.length > 0
      ? await db
          .select()
          .from(dealStageRemarks)
          .where(inArray(dealStageRemarks.dealId, dealIds))
          .orderBy(desc(dealStageRemarks.createdAt))
      : [];

  const stageMap = new Map(stages.map((s) => [s.id, s.name]));
  const profileMap = new Map(profileRows.map((p) => [p.id, p.fullName]));

  return (
    <PipelineClient
      stages={stages.map((s) => ({
        id: s.id,
        name: s.name,
        sortOrder: s.sortOrder,
      }))}
      deals={dealRows.map((d) => ({
        id: d.id,
        dealNumber: d.dealNumber,
        dealType: d.dealType,
        stageId: d.stageId,
        clientId: d.clientId,
        assignedDoId: d.assignedDoId,
        assignedDoName: d.assignedDoId
          ? (profileMap.get(d.assignedDoId) ?? null)
          : null,
        city: d.city,
        grossPremium: Number(d.grossPremium || 0),
        taggedPremium: Number(d.taggedPremium || 0),
      }))}
      users={profileRows.map((p) => ({
        id: p.id,
        name: p.fullName || "User",
      }))}
      clients={clientRows}
      remarks={remarkRows.map((r) => ({
        id: r.id,
        dealId: r.dealId,
        stageId: r.stageId,
        stageName: r.stageId ? (stageMap.get(r.stageId) ?? null) : null,
        remark: r.remark,
        createdByName: r.createdBy ? (profileMap.get(r.createdBy) ?? null) : null,
        createdAt: r.createdAt.toISOString(),
      }))}
      canSeeFinancials={scope.role === "admin" || scope.role === "management"}
    />
  );
}
