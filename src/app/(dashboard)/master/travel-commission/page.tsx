import { asc } from "drizzle-orm";
import { db } from "@/db";
import { insuranceCompanies, travelCommissionSettings } from "@/db/schema";
import { assertManagementOrAdmin } from "@/lib/rbac";
import { TravelCommissionClient } from "@/components/admin/TravelCommissionClient";

export const dynamic = "force-dynamic";

export default async function MasterTravelCommissionPage() {
  const session = await assertManagementOrAdmin();

  const [companies, settings] = await Promise.all([
    db
      .select({ id: insuranceCompanies.id, name: insuranceCompanies.name })
      .from(insuranceCompanies)
      .orderBy(asc(insuranceCompanies.name)),
    db.select().from(travelCommissionSettings),
  ]);

  const companyMap = new Map(companies.map((c) => [c.id, c.name]));

  return (
    <TravelCommissionClient
      isAdmin={session.role === "admin"}
      companyOptions={companies.map((c) => ({ value: c.id, label: c.name }))}
      rows={settings.map((s) => ({
        id: s.id,
        companyId: s.companyId,
        companyName: companyMap.get(s.companyId) ?? "Unknown",
        payableCommissionPct: String(s.payableCommissionPct),
        notes: s.notes,
      }))}
    />
  );
}
