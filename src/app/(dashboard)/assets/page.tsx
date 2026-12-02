import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, profiles } from "@/db/schema";
import { assertManagementOrAdmin } from "@/lib/rbac";
import { AssetsClient, type AssetItem } from "@/components/admin/AssetsClient";

export const dynamic = "force-dynamic";

export default async function AssetsPage() {
  try {
    await assertManagementOrAdmin();
  } catch {
    redirect("/dashboard");
  }

  const [settingRow, staffRows] = await Promise.all([
    db.query.appSettings.findFirst({
      where: eq(appSettings.key, "company_assets_register"),
    }),
    db
      .select({
        id: profiles.id,
        fullName: profiles.fullName,
        email: profiles.email,
      })
      .from(profiles)
      .orderBy(asc(profiles.fullName)),
  ]);

  let initialAssets: AssetItem[] = [];
  if (settingRow?.value) {
    try {
      initialAssets = JSON.parse(settingRow.value);
    } catch {
      initialAssets = [];
    }
  }

  return (
    <AssetsClient
      initialAssets={initialAssets}
      staffOptions={staffRows.map((p) => ({
        value: p.id,
        label: p.fullName || p.email,
        sublabel: p.email,
      }))}
    />
  );
}
