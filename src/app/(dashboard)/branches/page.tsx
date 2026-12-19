import { asc } from "drizzle-orm";
import { db } from "@/db";
import { branches } from "@/db/schema";
import { assertAdmin } from "@/lib/rbac";
import { BranchesClient } from "@/components/admin/BranchesClient";

export const dynamic = "force-dynamic";

export default async function BranchesPage() {
  await assertAdmin();

  const rows = await db.select().from(branches).orderBy(asc(branches.name));

  return (
    <BranchesClient
      branches={rows.map((b) => ({
        id: b.id,
        name: b.name,
        city: b.city,
        address: b.address,
        latitude: b.latitude,
        longitude: b.longitude,
        radiusMeters: b.radiusMeters,
        isActive: b.isActive,
      }))}
    />
  );
}
