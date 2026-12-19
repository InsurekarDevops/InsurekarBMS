"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { branches } from "@/db/schema";
import { assertAdmin } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

const BranchInputSchema = z.object({
  name: z.string().trim().min(1, "Validation: Branch name is required."),
  city: z.string().trim().optional().nullable(),
  address: z.string().trim().optional().nullable(),
  latitude: z.coerce.number().min(-90, "Validation: Latitude must be between -90 and 90.").max(90),
  longitude: z.coerce
    .number()
    .min(-180, "Validation: Longitude must be between -180 and 180.")
    .max(180),
  radiusMeters: z.coerce
    .number()
    .int()
    .min(25, "Validation: Radius must be at least 25 meters.")
    .max(5000, "Validation: Radius cannot exceed 5000 meters.")
    .default(175),
  isActive: z.boolean().default(true),
});

export async function createBranchAction(input: z.infer<typeof BranchInputSchema>) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const parsed = BranchInputSchema.parse(input);
    const [created] = await db
      .insert(branches)
      .values({
        name: parsed.name,
        city: parsed.city || null,
        address: parsed.address || null,
        latitude: parsed.latitude,
        longitude: parsed.longitude,
        radiusMeters: parsed.radiusMeters,
        isActive: parsed.isActive,
      })
      .returning({ id: branches.id });

    revalidatePath("/branches");
    return created;
  });
}

const UpdateBranchSchema = BranchInputSchema.partial().extend({
  id: z.string().uuid("Validation: Invalid branch ID."),
});

export async function updateBranchAction(input: z.infer<typeof UpdateBranchSchema>) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const { id, ...fields } = UpdateBranchSchema.parse(input);
    await db
      .update(branches)
      .set({
        ...(fields.name !== undefined ? { name: fields.name } : {}),
        ...(fields.city !== undefined ? { city: fields.city || null } : {}),
        ...(fields.address !== undefined ? { address: fields.address || null } : {}),
        ...(fields.latitude !== undefined ? { latitude: fields.latitude } : {}),
        ...(fields.longitude !== undefined ? { longitude: fields.longitude } : {}),
        ...(fields.radiusMeters !== undefined ? { radiusMeters: fields.radiusMeters } : {}),
        ...(fields.isActive !== undefined ? { isActive: fields.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(eq(branches.id, id));

    revalidatePath("/branches");
    return { updated: true };
  });
}

export async function deleteBranchAction(id: string) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const targetId = z.string().uuid("Validation: Invalid branch ID.").parse(id);
    await db.delete(branches).where(eq(branches.id, targetId));
    revalidatePath("/branches");
    return { deleted: true };
  });
}
