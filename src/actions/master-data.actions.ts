"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  appSettings,
  dealStages,
  insuranceCompanies,
  insuranceTypes,
  leadSources,
} from "@/db/schema";
import { assertAdmin, assertCanDeleteMasterData } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

const MasterEntitySchema = z.enum([
  "insurance_companies",
  "insurance_types",
  "deal_stages",
  "lead_sources",
]);

const CreateMasterItemSchema = z.object({
  entity: MasterEntitySchema,
  name: z.string().trim().min(1, "Validation: Name is required").max(160),
  sortOrder: z.number().int().optional(),
  isWon: z.boolean().optional(),
  isLost: z.boolean().optional(),
});

const DeleteMasterItemSchema = z.object({
  entity: MasterEntitySchema,
  id: z.string().uuid("Validation: Invalid ID"),
});

/** Admin-only creation of master data (companies, types, stages, sources). */
export async function createMasterItemAction(
  input: z.infer<typeof CreateMasterItemSchema>,
) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const parsed = CreateMasterItemSchema.parse(input);

    switch (parsed.entity) {
      case "insurance_companies": {
        const [row] = await db
          .insert(insuranceCompanies)
          .values({ name: parsed.name })
          .returning();
        revalidatePath("/admin/master-data");
        return row;
      }
      case "insurance_types": {
        const [row] = await db
          .insert(insuranceTypes)
          .values({ name: parsed.name })
          .returning();
        revalidatePath("/admin/master-data");
        return row;
      }
      case "lead_sources": {
        const [row] = await db
          .insert(leadSources)
          .values({ name: parsed.name })
          .returning();
        revalidatePath("/admin/master-data");
        return row;
      }
      case "deal_stages": {
        const [row] = await db
          .insert(dealStages)
          .values({
            name: parsed.name,
            sortOrder: parsed.sortOrder ?? 0,
            isWon: parsed.isWon ?? false,
            isLost: parsed.isLost ?? false,
          })
          .returning();
        revalidatePath("/admin/master-data");
        return row;
      }
    }
  });
}

/**
 * Strictly enforces RBAC: Admin only. Management CANNOT delete master data.
 */
export async function deleteMasterItemAction(
  input: z.infer<typeof DeleteMasterItemSchema>,
) {
  return safeActionHandler(async () => {
    await assertCanDeleteMasterData();
    const parsed = DeleteMasterItemSchema.parse(input);

    try {
      switch (parsed.entity) {
        case "insurance_companies":
          await db
            .delete(insuranceCompanies)
            .where(eq(insuranceCompanies.id, parsed.id));
          break;
        case "insurance_types":
          await db.delete(insuranceTypes).where(eq(insuranceTypes.id, parsed.id));
          break;
        case "lead_sources":
          await db.delete(leadSources).where(eq(leadSources.id, parsed.id));
          break;
        case "deal_stages":
          await db.delete(dealStages).where(eq(dealStages.id, parsed.id));
          break;
      }
    } catch (err: unknown) {
      const e = err as { code?: string; cause?: { code?: string }; message?: string };
      if (
        e?.code === "23503" ||
        e?.cause?.code === "23503" ||
        e?.message?.includes("foreign key constraint")
      ) {
        throw new Error(
          "Validation: Cannot delete this item because it is already used by existing deals or records.",
        );
      }
      throw err;
    }

    revalidatePath("/master");
    revalidatePath("/admin/master-data");
    return { deleted: true, id: parsed.id };
  });
}


const UpdateTaggedBaseSchema = z.object({
  basePercentage: z.string().refine((v) => !Number.isNaN(Number(v)) && Number(v) > 0 && Number(v) <= 100, {
    message: "Validation: Base percentage must be between 0 and 100",
  }),
});

export async function updateTaggedBaseAction(input: { basePercentage: string }) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const { basePercentage } = UpdateTaggedBaseSchema.parse(input);
    await db
      .insert(appSettings)
      .values({ key: "tagged_premium_base_percentage", value: basePercentage })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: basePercentage, updatedAt: new Date() },
      });
    revalidatePath("/master");
    revalidatePath("/dashboard");
    revalidatePath("/deals/new");
    return { basePercentage };
  });
}


const UpdateCommissionMatrixSchema = z.object({
  matrix: z.record(z.string(), z.record(z.string(), z.string())),
});

export async function updateCommissionMatrixAction(input: {
  matrix: Record<string, Record<string, string>>;
}) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const { matrix } = UpdateCommissionMatrixSchema.parse(input);
    const serialized = JSON.stringify(matrix);
    await db
      .insert(appSettings)
      .values({ key: "company_commission_matrix", value: serialized })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: serialized, updatedAt: new Date() },
      });
    revalidatePath("/master");
    revalidatePath("/deals/new");
    return { saved: true };
  });
}
