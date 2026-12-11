"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { assetAssignments, assets } from "@/db/schema";
import { assertAdmin, assertManagementOrAdmin, requireSession } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

const MoneySchema = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,2})?$/, "Validation: Enter a valid numeric amount")
  .default("0");

const AssetStatusSchema = z.enum(["active", "in_maintenance", "disposed"]);
const DateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Date must be YYYY-MM-DD");

const CreateAssetSchema = z.object({
  name: z.string().trim().min(1, "Validation: Asset name is required").max(160),
  category: z.string().trim().max(80).optional(),
  assetCode: z.string().trim().max(80).optional(),
  serialNumber: z.string().trim().max(120).optional(),
  imeiNumber: z.string().trim().max(60).optional(),
  chassisNumber: z.string().trim().max(60).optional(),
  registrationNumber: z.string().trim().max(60).optional(),
  purchaseDate: DateSchema.optional(),
  purchaseCost: MoneySchema,
  salvageValue: MoneySchema,
  usefulLifeYears: z.coerce.number().int().min(1).max(100).default(5),
  assignedTo: z.string().uuid().optional(),
  location: z.string().trim().max(160).optional(),
  status: AssetStatusSchema.default("active"),
  notes: z.string().trim().max(600).optional(),
});

export async function createAssetAction(input: z.input<typeof CreateAssetSchema>) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    await assertManagementOrAdmin();
    const parsed = CreateAssetSchema.parse(input);

    const [created] = await db
      .insert(assets)
      .values({
        name: parsed.name,
        category: parsed.category || null,
        assetCode: parsed.assetCode || null,
        serialNumber: parsed.serialNumber || null,
        imeiNumber: parsed.imeiNumber || null,
        chassisNumber: parsed.chassisNumber || null,
        registrationNumber: parsed.registrationNumber || null,
        purchaseDate: parsed.purchaseDate,
        purchaseCost: parsed.purchaseCost,
        salvageValue: parsed.salvageValue,
        usefulLifeYears: parsed.usefulLifeYears,
        assignedTo: parsed.assignedTo ?? null,
        location: parsed.location || null,
        status: parsed.status,
        notes: parsed.notes || null,
        createdBy: session.profileId,
      })
      .returning({ id: assets.id });

    if (parsed.assignedTo && created) {
      await db.insert(assetAssignments).values({
        assetId: created.id,
        profileId: parsed.assignedTo,
        assignedBy: session.profileId,
        notes: "Initial allotment on asset creation",
      });
    }

    revalidatePath("/assets");
    revalidatePath("/hrms/asset-requests");
    return { created: true, id: created?.id };
  });
}

export async function assignAssetAction(input: {
  assetId: string;
  profileId: string;
  notes?: string;
}) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    await assertManagementOrAdmin();
    const parsed = z
      .object({
        assetId: z.string().uuid(),
        profileId: z.string().uuid(),
        notes: z.string().trim().max(600).optional(),
      })
      .parse(input);

    const asset = await db.query.assets.findFirst({
      where: eq(assets.id, parsed.assetId),
      columns: { id: true, status: true },
    });
    if (!asset) throw new Error("Not Found: Asset does not exist.");
    if (asset.status === "disposed") {
      throw new Error("Validation: A disposed asset cannot be assigned.");
    }

    await db.transaction(async (tx) => {
      // Close any open assignment before opening a new one (unique open index).
      await tx
        .update(assetAssignments)
        .set({ returnedAt: new Date(), returnCondition: "reassigned" })
        .where(
          and(eq(assetAssignments.assetId, parsed.assetId), isNull(assetAssignments.returnedAt)),
        );

      await tx.insert(assetAssignments).values({
        assetId: parsed.assetId,
        profileId: parsed.profileId,
        assignedBy: session.profileId,
        notes: parsed.notes || null,
      });

      await tx
        .update(assets)
        .set({ assignedTo: parsed.profileId, status: "active", updatedAt: new Date() })
        .where(eq(assets.id, parsed.assetId));
    });

    revalidatePath("/assets");
    revalidatePath("/hrms/asset-requests");
    return { assigned: true };
  });
}

export async function returnAssetAction(input: {
  assetId: string;
  returnCondition?: string;
  notes?: string;
}) {
  return safeActionHandler(async () => {
    await requireSession();
    await assertManagementOrAdmin();
    const parsed = z
      .object({
        assetId: z.string().uuid(),
        returnCondition: z.string().trim().max(80).optional(),
        notes: z.string().trim().max(600).optional(),
      })
      .parse(input);

    await db.transaction(async (tx) => {
      await tx
        .update(assetAssignments)
        .set({
          returnedAt: new Date(),
          returnCondition: parsed.returnCondition || "returned",
          notes: parsed.notes || undefined,
        })
        .where(
          and(eq(assetAssignments.assetId, parsed.assetId), isNull(assetAssignments.returnedAt)),
        );

      await tx
        .update(assets)
        .set({ assignedTo: null, updatedAt: new Date() })
        .where(eq(assets.id, parsed.assetId));
    });

    revalidatePath("/assets");
    revalidatePath("/hrms/asset-requests");
    return { returned: true };
  });
}

export async function updateAssetStatusAction(input: {
  assetId: string;
  status: "active" | "in_maintenance" | "disposed";
}) {
  return safeActionHandler(async () => {
    await requireSession();
    await assertManagementOrAdmin();
    const parsed = z.object({ assetId: z.string().uuid(), status: AssetStatusSchema }).parse(input);

    await db
      .update(assets)
      .set({ status: parsed.status, updatedAt: new Date() })
      .where(eq(assets.id, parsed.assetId));

    revalidatePath("/assets");
    return { updated: true };
  });
}

export async function deleteAssetAction(input: { assetId: string }) {
  return safeActionHandler(async () => {
    await requireSession();
    // Destructive asset actions stay with Admin; Management can create/assign/return.
    await assertAdmin();
    const parsed = z.object({ assetId: z.string().uuid() }).parse(input);

    await db.delete(assets).where(eq(assets.id, parsed.assetId));
    revalidatePath("/assets");
    return { deleted: true };
  });
}
