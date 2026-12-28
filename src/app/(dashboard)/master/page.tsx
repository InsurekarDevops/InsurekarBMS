import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  appSettings,
  dealStages,
  insuranceCompanies,
  insuranceTypes,
  leadSources,
} from "@/db/schema";
import { assertManagementOrAdmin } from "@/lib/rbac";
import { MasterDataClient } from "@/components/admin/MasterDataClient";

export const dynamic = "force-dynamic";

export default async function MasterDataPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  let session: Awaited<ReturnType<typeof assertManagementOrAdmin>>;
  try {
    session = await assertManagementOrAdmin();
  } catch {
    redirect("/dashboard");
  }

  const params = await searchParams;
  const requestedTab = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  const allowedTabs = ["companies", "commission", "types", "stages", "sources", "tagged"];
  const initialTab =
    requestedTab && allowedTabs.includes(requestedTab) ? requestedTab : "companies";

  // Load sequentially so Supavisor reuses a single pooled connection.
  const companies = await db.select().from(insuranceCompanies).orderBy(asc(insuranceCompanies.name));
  const types = await db.select().from(insuranceTypes).orderBy(asc(insuranceTypes.name));
  const stages = await db.select().from(dealStages).orderBy(asc(dealStages.sortOrder));
  const sources = await db.select().from(leadSources).orderBy(asc(leadSources.name));
  const baseSetting = await db.query.appSettings.findFirst({
    where: eq(appSettings.key, "tagged_premium_base_percentage"),
  });
  const matrixSetting = await db.query.appSettings.findFirst({
    where: eq(appSettings.key, "company_commission_matrix"),
  });

  let commissionMatrix: Record<string, Record<string, string>> = {};
  if (matrixSetting?.value) {
    try {
      commissionMatrix = JSON.parse(matrixSetting.value);
    } catch {
      commissionMatrix = {};
    }
  }

  return (
    <MasterDataClient
      companies={companies}
      types={types}
      stages={stages}
      sources={sources}
      taggedBasePercentage={baseSetting?.value ?? "13"}
      commissionMatrix={commissionMatrix}
      initialTab={initialTab}
      readOnly={session.role === "management"}
    />
  );
}
