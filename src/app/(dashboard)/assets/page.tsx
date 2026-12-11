import { redirect } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { assetAssignments, assets, profiles } from "@/db/schema";
import { assertManagementOrAdmin } from "@/lib/rbac";
import {
  AssetsClient,
  type AssetAssignmentRow,
  type AssetItem,
} from "@/components/admin/AssetsClient";

export const dynamic = "force-dynamic";

export default async function AssetsPage() {
  let session: Awaited<ReturnType<typeof assertManagementOrAdmin>>;
  try {
    session = await assertManagementOrAdmin();
  } catch {
    redirect("/dashboard");
  }

  const [assetRows, staffRows] = await Promise.all([
    db
      .select({
        id: assets.id,
        name: assets.name,
        category: assets.category,
        assetCode: assets.assetCode,
        serialNumber: assets.serialNumber,
        imeiNumber: assets.imeiNumber,
        chassisNumber: assets.chassisNumber,
        registrationNumber: assets.registrationNumber,
        assignedToId: assets.assignedTo,
        location: assets.location,
        purchaseDate: assets.purchaseDate,
        purchaseCost: assets.purchaseCost,
        salvageValue: assets.salvageValue,
        usefulLifeYears: assets.usefulLifeYears,
        status: assets.status,
        notes: assets.notes,
      })
      .from(assets)
      .orderBy(desc(assets.createdAt)),
    db
      .select({
        id: profiles.id,
        fullName: profiles.fullName,
        email: profiles.email,
      })
      .from(profiles)
      .orderBy(asc(profiles.fullName)),
  ]);

  const assignmentRows = await db
    .select({
      id: assetAssignments.id,
      assetId: assetAssignments.assetId,
      assetName: assets.name,
      profileId: assetAssignments.profileId,
      employeeName: profiles.fullName,
      assignedAt: assetAssignments.assignedAt,
      returnedAt: assetAssignments.returnedAt,
      returnCondition: assetAssignments.returnCondition,
      notes: assetAssignments.notes,
    })
    .from(assetAssignments)
    .innerJoin(assets, eq(assetAssignments.assetId, assets.id))
    .innerJoin(profiles, eq(assetAssignments.profileId, profiles.id))
    .orderBy(desc(assetAssignments.assignedAt))
    .limit(300);

  const initialAssets: AssetItem[] = assetRows.map((a) => ({
    id: a.id,
    name: a.name,
    category: a.category ?? "Other",
    serialNumber: a.serialNumber ?? "",
    assetCode: a.assetCode ?? undefined,
    imeiNumber: a.imeiNumber ?? undefined,
    chassisNumber: a.chassisNumber ?? undefined,
    registrationNumber: a.registrationNumber ?? undefined,
    purchaseDate: a.purchaseDate ? String(a.purchaseDate) : "",
    purchaseCost: a.purchaseCost,
    salvageValue: a.salvageValue,
    usefulLifeYears: String(a.usefulLifeYears),
    assignedToId: a.assignedToId ?? "",
    location: a.location ?? "",
    status: a.status,
    notes: a.notes ?? "",
  }));

  const initialAssignments: AssetAssignmentRow[] = assignmentRows.map((r) => ({
    id: r.id,
    assetId: r.assetId,
    assetName: r.assetName,
    profileId: r.profileId,
    employeeName: r.employeeName ?? "Unknown",
    assignedAt: r.assignedAt.toISOString(),
    returnedAt: r.returnedAt ? r.returnedAt.toISOString() : null,
    returnCondition: r.returnCondition,
    notes: r.notes,
  }));

  return (
    <AssetsClient
      initialAssets={initialAssets}
      initialAssignments={initialAssignments}
      canDelete={session.role === "admin"}
      staffOptions={staffRows.map((p) => ({
        value: p.id,
        label: p.fullName || p.email,
        sublabel: p.email,
      }))}
    />
  );
}
