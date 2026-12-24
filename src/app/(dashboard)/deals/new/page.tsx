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

  const [
    clientRows,
    companyRows,
    typeRows,
    stageRows,
    sourceRows,
    staffRows,
    baseSetting,
    matrixSetting,
    openExcessRows,
  ] = await Promise.all([
    db.select().from(clients).where(clientWhere).orderBy(asc(clients.companyName)),
    db
      .select()
      .from(insuranceCompanies)
      .where(eq(insuranceCompanies.active, true))
      .orderBy(asc(insuranceCompanies.name)),
    db
      .select()
      .from(insuranceTypes)
      .where(eq(insuranceTypes.active, true))
      .orderBy(asc(insuranceTypes.name)),
    db.select().from(dealStages).orderBy(asc(dealStages.sortOrder)),
    db
      .select()
      .from(leadSources)
      .where(eq(leadSources.active, true))
      .orderBy(asc(leadSources.name)),
    scope.all
      ? db.select().from(profiles).orderBy(asc(profiles.fullName))
      : scope.role === "team_lead"
        ? db
            .select()
            .from(profiles)
            // A Team Lead keeps their own deals, so they must be selectable
            // even before any team is attached to them.
            .where(
              scope.ledTeamIds.length > 0
                ? or(
                    inArray(profiles.teamId, scope.ledTeamIds),
                    eq(profiles.id, scope.profileId),
                  )
                : eq(profiles.id, scope.profileId),
            )
            .orderBy(asc(profiles.fullName))
        : db
            .select()
            .from(profiles)
            .where(eq(profiles.id, scope.profileId))
            .orderBy(asc(profiles.fullName)),
    db.query.appSettings.findFirst({
      where: eq(appSettings.key, "tagged_premium_base_percentage"),
    }),
    db.query.appSettings.findFirst({
      where: eq(appSettings.key, "company_commission_matrix"),
    }),
    db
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
      ),
  ]);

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
