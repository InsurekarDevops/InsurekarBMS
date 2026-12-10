"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { and, eq, ne, sql } from "drizzle-orm";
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
export async function createMasterItemAction(input: z.infer<typeof CreateMasterItemSchema>) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const parsed = CreateMasterItemSchema.parse(input);

    switch (parsed.entity) {
      case "insurance_companies": {
        const [row] = await db.insert(insuranceCompanies).values({ name: parsed.name }).returning();
        revalidatePath("/admin/master-data");
        return row;
      }
      case "insurance_types": {
        const [row] = await db.insert(insuranceTypes).values({ name: parsed.name }).returning();
        revalidatePath("/admin/master-data");
        return row;
      }
      case "lead_sources": {
        const [row] = await db.insert(leadSources).values({ name: parsed.name }).returning();
        revalidatePath("/admin/master-data");
        return row;
      }
      case "deal_stages": {
        const duplicate = await db
          .select({ id: dealStages.id })
          .from(dealStages)
          .where(eq(dealStages.name, parsed.name))
          .limit(1);
        if (duplicate[0]) {
          throw new Error("Validation: A stage with this name already exists.");
        }

        const [{ maxSort }] = await db
          .select({
            maxSort: sql<number>`coalesce(max(${dealStages.sortOrder}), 0)`,
          })
          .from(dealStages);

        const [row] = await db
          .insert(dealStages)
          .values({
            name: parsed.name,
            sortOrder: parsed.sortOrder ?? Number(maxSort) + 10,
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
 * Admin-only edits for pipeline stages: rename, reorder and set the Won/Lost
 * reporting flags. "Invoice Issued" is a system stage because the database
 * trigger matches it by exact name, so renaming it is blocked.
 */
const UpdateMasterItemSchema = z.object({
  entity: MasterEntitySchema,
  id: z.string().uuid("Validation: Invalid ID"),
  name: z.string().trim().min(1, "Validation: Name is required").max(160),
  sortOrder: z.number().int().min(0).max(100000).optional(),
  isWon: z.boolean().optional(),
  isLost: z.boolean().optional(),
});

export async function updateMasterItemAction(input: z.infer<typeof UpdateMasterItemSchema>) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const parsed = UpdateMasterItemSchema.parse(input);

    if (parsed.entity !== "deal_stages") {
      throw new Error("Validation: Editing is only supported for pipeline stages.");
    }
    if (parsed.isWon && parsed.isLost) {
      throw new Error("Validation: A stage cannot be both Won and Lost.");
    }

    const existing = await db.query.dealStages.findFirst({
      where: eq(dealStages.id, parsed.id),
    });
    if (!existing) {
      throw new Error("Not Found: Pipeline stage not found.");
    }
    if (existing.name === "Invoice Issued" && parsed.name !== existing.name) {
      throw new Error('Validation: "Invoice Issued" is a system stage and cannot be renamed.');
    }

    const duplicate = await db
      .select({ id: dealStages.id })
      .from(dealStages)
      .where(and(eq(dealStages.name, parsed.name), ne(dealStages.id, parsed.id)))
      .limit(1);
    if (duplicate[0]) {
      throw new Error("Validation: A stage with this name already exists.");
    }

    const [row] = await db
      .update(dealStages)
      .set({
        name: parsed.name,
        sortOrder: parsed.sortOrder ?? existing.sortOrder,
        isWon: parsed.isWon ?? existing.isWon,
        isLost: parsed.isLost ?? existing.isLost,
      })
      .where(eq(dealStages.id, parsed.id))
      .returning();

    revalidatePath("/master");
    revalidatePath("/pipeline");
    revalidatePath("/deals");
    revalidatePath("/dashboard");
    revalidateTag("dashboard", { expire: 0 });
    return row;
  });
}

/**
 * Strictly enforces RBAC: Admin only. Management CANNOT delete master data.
 */
export async function deleteMasterItemAction(input: z.infer<typeof DeleteMasterItemSchema>) {
  return safeActionHandler(async () => {
    await assertCanDeleteMasterData();
    const parsed = DeleteMasterItemSchema.parse(input);

    try {
      switch (parsed.entity) {
        case "insurance_companies":
          await db.delete(insuranceCompanies).where(eq(insuranceCompanies.id, parsed.id));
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
  basePercentage: z
    .string()
    .refine((v) => !Number.isNaN(Number(v)) && Number(v) > 0 && Number(v) <= 100, {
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
    revalidateTag("dashboard", { expire: 0 });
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
