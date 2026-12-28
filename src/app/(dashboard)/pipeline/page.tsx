import { asc, desc, eq, inArray, or } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { clients, dealInstallments, dealStageRemarks, dealStages, deals, profiles } from "@/db/schema";
import { assertPermission, getServerVisibilityScope } from "@/lib/rbac";
import { PipelineClient } from "@/components/deals/PipelineClient";

export const dynamic = "force-dynamic";

export default async function PipelinePage() {
  try {
    await assertPermission("deals.pipeline", "view");
  } catch {
    redirect("/dashboard");
  }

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
    db.select().from(deals).where(whereClause).orderBy(desc(deals.createdAt)),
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
    scope.all
      ? db.select({ id: profiles.id, fullName: profiles.fullName }).from(profiles).orderBy(asc(profiles.fullName))
      : scope.role === "team_lead"
        ? db
            .select({ id: profiles.id, fullName: profiles.fullName })
            .from(profiles)
            .where(
              scope.ledTeamIds.length > 0
                ? or(eq(profiles.id, scope.profileId), inArray(profiles.teamId, scope.ledTeamIds))
                : eq(profiles.id, scope.profileId),
            )
            .orderBy(asc(profiles.fullName))
        : db
            .select({ id: profiles.id, fullName: profiles.fullName })
            .from(profiles)
            .where(eq(profiles.id, scope.profileId))
            .orderBy(asc(profiles.fullName)),
  ]);

  const dealIds = dealRows.map((d) => d.id);
  const [remarkRows, installmentRows] = await Promise.all([
    dealIds.length > 0
      ? db
          .select()
          .from(dealStageRemarks)
          .where(inArray(dealStageRemarks.dealId, dealIds))
          .orderBy(desc(dealStageRemarks.createdAt))
      : Promise.resolve([]),
    dealIds.length > 0
      ? db
          .select({
            dealId: dealInstallments.dealId,
            amount: dealInstallments.amount,
            grossPremium: dealInstallments.grossPremium,
            netPremium: dealInstallments.netPremium,
            paidAmount: dealInstallments.paidAmount,
            paymentStatus: dealInstallments.paymentStatus,
            paidDate: dealInstallments.paidDate,
          })
          .from(dealInstallments)
          .where(inArray(dealInstallments.dealId, dealIds))
      : Promise.resolve([]),
  ]);

  const stageMap = new Map(stages.map((s) => [s.id, s.name]));
  const profileMap = new Map(profileRows.map((p) => [p.id, p.fullName]));

  return (
    <PipelineClient
      stages={stages.map((s) => ({
        id: s.id,
        name: s.name,
        sortOrder: s.sortOrder,
        isWon: s.isWon,
        isLost: s.isLost,
      }))}
      deals={dealRows.map((d) => ({
        id: d.id,
        dealNumber: d.dealNumber,
        dealType: d.dealType,
        stageId: d.stageId,
        clientId: d.clientId,
        assignedDoId: d.assignedDoId,
        assignedDoName: d.assignedDoId ? (profileMap.get(d.assignedDoId) ?? null) : null,
        city: d.city,
        grossPremium: Number(d.grossPremium || 0),
        taggedPremium: Number(d.taggedPremium || 0),
        netPremium: Number(d.netPremium || 0),
        commissionPercentage: Number(d.commissionPercentage || 0),
        marketingBudgetPercentage: Number(d.marketingBudgetPercentage || 0),
        loading: Number(d.loading || 0),
        b2bCommission: Number(d.b2bCommission || 0),
        b2bTakerName: d.b2bTakerName,
        paymentDestination: d.paymentDestination,
      }))}
      users={profileRows.map((p) => ({
        id: p.id,
        name: p.fullName || "User",
      }))}
      clients={clientRows}
      installments={installmentRows}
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
