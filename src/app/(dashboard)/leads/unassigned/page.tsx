import { redirect } from "next/navigation";
import { asc, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { deals, profiles, userRoles } from "@/db/schema";
import { assertAdmin } from "@/lib/rbac";
import { UnassignedLeadsClient } from "@/components/leads/UnassignedLeadsClient";

export const dynamic = "force-dynamic";

export default async function UnassignedLeadsPage() {
  try {
    await assertAdmin();
  } catch {
    redirect("/dashboard");
  }

  const [rows, staffRows] = await Promise.all([
    db
      .select({
        id: deals.id,
        dealNumber: deals.dealNumber,
        dealType: deals.dealType,
        grossPremium: deals.grossPremium,
        createdAt: deals.createdAt,
      })
      .from(deals)
      .where(isNull(deals.assignedDoId))
      .orderBy(desc(deals.createdAt))
      .limit(200),
    db
      .select({
        id: profiles.id,
        fullName: profiles.fullName,
        email: profiles.email,
        role: userRoles.role,
      })
      .from(profiles)
      .leftJoin(userRoles, eq(profiles.id, userRoles.userId))
      .orderBy(asc(profiles.fullName)),
  ]);

  const doOptions = staffRows.map((p) => ({
    value: p.id,
    label: p.fullName || p.email,
    sublabel: p.email,
  }));

  const teamLeadOptions = staffRows
    .filter((p) => p.role === "team_lead" || p.role === "admin" || p.role === "management")
    .map((p) => ({
      value: p.id,
      label: p.fullName || p.email,
      sublabel: p.email,
    }));

  return (
    <UnassignedLeadsClient
      rows={rows.map((d) => ({
        ...d,
        createdAt: d.createdAt.toISOString(),
      }))}
      doOptions={doOptions}
      teamLeadOptions={teamLeadOptions}
    />
  );
}
