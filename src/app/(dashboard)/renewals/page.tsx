import { and, asc, eq, isNotNull, or } from "drizzle-orm";
import { db } from "@/db";
import {
  clients,
  dealStages,
  deals,
  insuranceCompanies,
} from "@/db/schema";
import { buildDealScopeWhere } from "@/db/queries/deals.queries";
import { getServerVisibilityScope } from "@/lib/rbac";
import { RenewalsClient } from "@/components/operations/RenewalsClient";

export const dynamic = "force-dynamic";

export default async function RenewalsPage() {
  const scope = await getServerVisibilityScope();
  const scopeWhere = buildDealScopeWhere(scope);

  const [dealRows, stageRows, clientRows, companyRows] = await Promise.all([
    db
      .select({
        id: deals.id,
        dealNumber: deals.dealNumber,
        policyNumber: deals.policyNumber,
        clientId: deals.clientId,
        insuranceCompanyId: deals.insuranceCompanyId,
        grossPremium: deals.grossPremium,
        policyEndDate: deals.policyEndDate,
        dealType: deals.dealType,
        stageId: deals.stageId,
      })
      .from(deals)
      .where(
        and(
          scopeWhere,
          or(isNotNull(deals.policyEndDate), eq(deals.dealType, "renewal")),
        ),
      )
      .orderBy(asc(deals.policyEndDate)),
    db.select().from(dealStages),
    db
      .select({
        id: clients.id,
        companyName: clients.companyName,
        fullName: clients.fullName,
      })
      .from(clients),
    db
      .select({ id: insuranceCompanies.id, name: insuranceCompanies.name })
      .from(insuranceCompanies),
  ]);

  const wonSet = new Set(stageRows.filter((s) => s.isWon).map((s) => s.id));
  const lostSet = new Set(stageRows.filter((s) => s.isLost).map((s) => s.id));
  const clientMap = new Map(
    clientRows.map((c) => [c.id, c.companyName || c.fullName || "—"]),
  );
  const companyMap = new Map(companyRows.map((c) => [c.id, c.name]));

  return (
    <RenewalsClient
      rows={dealRows.map((d) => ({
        id: d.id,
        dealNumber: d.dealNumber,
        policyNumber: d.policyNumber ?? null,
        clientName: d.clientId ? (clientMap.get(d.clientId) ?? "—") : "—",
        companyName: d.insuranceCompanyId
          ? (companyMap.get(d.insuranceCompanyId) ?? "—")
          : "—",
        grossPremium: d.grossPremium,
        policyEndDate: d.policyEndDate ?? null,
        dealType: d.dealType,
        isWon: !!d.stageId && wonSet.has(d.stageId),
        isLost: !!d.stageId && lostSet.has(d.stageId),
      }))}
    />
  );
}
