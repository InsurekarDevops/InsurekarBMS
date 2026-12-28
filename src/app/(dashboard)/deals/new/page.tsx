import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import {
  appSettings,
  clients,
  dealStages,
  deals,
  insuranceCompanies,
  insuranceTypes,
  leadSources,
  profiles,
  travelExcessPayments,
} from "@/db/schema";
import { getServerVisibilityScope } from "@/lib/rbac";
import { NewDealClient } from "@/components/deals/NewDealClient";

export const dynamic = "force-dynamic";

export default async function NewDealPage() {
  const scope = await getServerVisibilityScope();

  const clientVisibility = scope.all
    ? undefined
    : scope.role === "team_lead"
      ? scope.ledTeamIds.length > 0
        ? or(
            inArray(clients.teamId, scope.ledTeamIds),
            eq(clients.teamLeadId, scope.profileId),
            eq(clients.doId, scope.profileId),
          )
        : eq(clients.doId, scope.profileId)
      : or(eq(clients.doId, scope.profileId), eq(clients.createdBy, scope.profileId));

  // Soft-deleted clients must never reappear in the picker.
  const clientWhere = clientVisibility
    ? and(isNull(clients.deletedAt), clientVisibility)
    : isNull(clients.deletedAt);

  // Load sequentially so Supavisor (transaction pooler) reuses one connection
  // instead of rejecting a 9-query burst with CONNECT_TIMEOUT.
  const clientRows = await db.select().from(clients).where(clientWhere).orderBy(asc(clients.companyName));
  const companyRows = await db
    .select()
    .from(insuranceCompanies)
    .where(eq(insuranceCompanies.active, true))
    .orderBy(asc(insuranceCompanies.name));
  const typeRows = await db
    .select()
    .from(insuranceTypes)
    .where(eq(insuranceTypes.active, true))
    .orderBy(asc(insuranceTypes.name));
  const stageRows = await db.select().from(dealStages).orderBy(asc(dealStages.sortOrder));
  const sourceRows = await db
    .select()
    .from(leadSources)
    .where(eq(leadSources.active, true))
    .orderBy(asc(leadSources.name));
  const staffRows = scope.all
    ? await db.select().from(profiles).orderBy(asc(profiles.fullName))
    : scope.role === "team_lead"
      ? await db
          .select()
          .from(profiles)
          .where(
            scope.ledTeamIds.length > 0
              ? or(
                  inArray(profiles.teamId, scope.ledTeamIds),
                  eq(profiles.id, scope.profileId),
                )
              : eq(profiles.id, scope.profileId),
          )
          .orderBy(asc(profiles.fullName))
      : await db
          .select()
          .from(profiles)
          .where(eq(profiles.id, scope.profileId))
          .orderBy(asc(profiles.fullName));
  const baseSetting = await db.query.appSettings.findFirst({
    where: eq(appSettings.key, "tagged_premium_base_percentage"),
  });
  const matrixSetting = await db.query.appSettings.findFirst({
    where: eq(appSettings.key, "company_commission_matrix"),
  });
  const openExcessRows = await db
    .select({
      id: travelExcessPayments.id,
      clientId: travelExcessPayments.clientId,
      dealNumber: deals.dealNumber,
      excessAmount: travelExcessPayments.excessAmount,
      notes: travelExcessPayments.notes,
    })
    .from(travelExcessPayments)
    .innerJoin(deals, eq(travelExcessPayments.dealId, deals.id))
    .where(
      and(
        eq(travelExcessPayments.disposition, "carry_forward"),
        isNull(travelExcessPayments.consumedByDealId),
      ),
    );

  let commissionMatrix: Record<string, Record<string, string>> = {};
  if (matrixSetting?.value) {
    try {
      commissionMatrix = JSON.parse(matrixSetting.value);
    } catch {
      commissionMatrix = {};
    }
  }

  return (
    <NewDealClient
      role={scope.role}
      currentUserId={scope.profileId}
      defaultBasePercentage={baseSetting?.value ?? "13"}
      commissionMatrix={commissionMatrix}
      openExcessCredits={openExcessRows
        .filter((r) => Boolean(r.clientId))
        .map((r) => ({
          id: r.id,
          clientId: r.clientId as string,
          dealNumber: r.dealNumber,
          excessAmount: String(r.excessAmount),
          notes: r.notes,
        }))}
      clientOptions={clientRows.map((c) => ({
        value: c.id,
        label: c.companyName || c.fullName || "Unnamed Client",
        sublabel: c.phone ?? undefined,
      }))}
      companyOptions={companyRows.map((c) => ({ value: c.id, label: c.name }))}
      typeOptions={typeRows.map((t) => ({ value: t.id, label: t.name }))}
      stageOptions={stageRows.map((s) => ({ value: s.id, label: s.name }))}
      lostStageIds={stageRows.filter((s) => s.isLost).map((s) => s.id)}
      wonStageIds={stageRows.filter((s) => s.isWon).map((s) => s.id)}
      sourceOptions={sourceRows.map((s) => ({ value: s.id, label: s.name }))}
      doOptions={staffRows.map((p) => ({
        value: p.id,
        label: p.fullName || p.email,
        sublabel: p.email,
      }))}
    />
  );
}
