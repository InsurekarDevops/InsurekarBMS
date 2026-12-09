"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { employeeDependents, employeeDocuments, profiles } from "@/db/schema";
import { assertManagementOrAdmin } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB per file
const MAX_EMPLOYEE_TOTAL_BYTES = 10 * 1024 * 1024; // 10 MB total per employee

/** Accepts an empty value or a strict YYYY-MM-DD date (Postgres `date`). */
const DateOnlySchema = z
  .string()
  .trim()
  .refine(
    (value) => value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value),
    "Validation: Dates must use the YYYY-MM-DD format",
  )
  .optional()
  .nullable();

const UpdateProfileDetailsSchema = z.object({
  profileId: z.string().uuid(),
  fullName: z.string().trim().min(1, "Validation: Full name is required"),
  phone: z.string().trim().max(40).optional().nullable(),
  department: z.string().trim().max(120).optional().nullable(),
  designation: z.string().trim().max(120).optional().nullable(),
  employmentStatus: z.string().trim().max(40).optional().nullable(),
  joiningDate: DateOnlySchema,
  cnicNumber: z.string().trim().max(30).optional().nullable(),
  cnicExpiryDate: DateOnlySchema,
  dateOfBirth: DateOnlySchema,
  address: z.string().trim().max(400).optional().nullable(),
  emergencyContact: z.string().trim().max(120).optional().nullable(),
});

export async function updateEmployeeProfileDetailsAction(
  input: z.infer<typeof UpdateProfileDetailsSchema>,
) {
  return safeActionHandler(async () => {
    await assertManagementOrAdmin();
    const parsed = UpdateProfileDetailsSchema.parse(input);

    await db
      .update(profiles)
      .set({
        fullName: parsed.fullName,
        phone: parsed.phone || null,
        department: parsed.department || null,
        designation: parsed.designation || null,
        employmentStatus: parsed.employmentStatus || null,
        joiningDate: parsed.joiningDate || null,
        cnicNumber: parsed.cnicNumber || null,
        cnicExpiryDate: parsed.cnicExpiryDate || null,
        dateOfBirth: parsed.dateOfBirth || null,
        address: parsed.address || null,
        emergencyContact: parsed.emergencyContact || null,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, parsed.profileId));

    revalidatePath(`/users/${parsed.profileId}`);
    revalidatePath("/users");
    revalidatePath("/hrms/employees");
    revalidatePath(`/hrms/employees/${parsed.profileId}`);
    return { updated: true };
  });
}

const RecordEmployeeDocSchema = z.object({
  profileId: z.string().uuid(),
  docType: z.enum([
    "Profile Picture",
    "CNIC",
    "Educational Document",
    "CV / Resume",
    "Experience Letter",
  ]),
  fileName: z.string().trim().min(1),
  fileSizeBytes: z.number().int().min(1),
  storagePath: z.string().trim().min(1),
});

export async function recordEmployeeDocumentAction(input: z.infer<typeof RecordEmployeeDocSchema>) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const parsed = RecordEmployeeDocSchema.parse(input);

    if (parsed.fileSizeBytes > MAX_FILE_BYTES) {
      throw new Error("Validation: File size exceeds the 2 MB per-file limit.");
    }

    const usageRows = await db
      .select({
        total: sql<number>`COALESCE(SUM(${employeeDocuments.fileSizeBytes}), 0)::int`,
      })
      .from(employeeDocuments)
      .where(eq(employeeDocuments.profileId, parsed.profileId));

    const currentTotal = Number(usageRows[0]?.total ?? 0);
    if (currentTotal + parsed.fileSizeBytes > MAX_EMPLOYEE_TOTAL_BYTES) {
      throw new Error(
        "Validation: Employee storage quota (10 MB max) exceeded. Delete an older document first.",
      );
    }

    const [created] = await db
      .insert(employeeDocuments)
      .values({
        profileId: parsed.profileId,
        docType: parsed.docType,
        fileName: parsed.fileName,
        fileSizeBytes: parsed.fileSizeBytes,
        storagePath: parsed.storagePath,
        uploadedBy: session.profileId,
      })
      .returning();

    if (parsed.docType === "Profile Picture") {
      await db
        .update(profiles)
        .set({ profilePictureUrl: parsed.storagePath, updatedAt: new Date() })
        .where(eq(profiles.id, parsed.profileId));
    }

    revalidatePath(`/users/${parsed.profileId}`);
    revalidatePath("/hrms/employees");
    revalidatePath(`/hrms/employees/${parsed.profileId}`);
    return created;
  });
}

const DeleteEmployeeDocSchema = z.object({
  docId: z.string().uuid(),
  profileId: z.string().uuid(),
});

export async function deleteEmployeeDocumentAction(input: { docId: string; profileId: string }) {
  return safeActionHandler(async () => {
    await assertManagementOrAdmin();
    const parsed = DeleteEmployeeDocSchema.parse(input);

    await db
      .delete(employeeDocuments)
      .where(
        and(
          eq(employeeDocuments.id, parsed.docId),
          eq(employeeDocuments.profileId, parsed.profileId),
        ),
      );

    revalidatePath(`/users/${parsed.profileId}`);
    revalidatePath("/hrms/employees");
    revalidatePath(`/hrms/employees/${parsed.profileId}`);
    return { deleted: true };
  });
}

const AddDependentSchema = z.object({
  profileId: z.string().uuid(),
  fullName: z.string().trim().min(1, "Validation: Dependent name is required"),
  relationship: z.string().trim().min(1, "Validation: Relationship is required"),
  cnicNumber: z.string().trim().max(30).optional().nullable(),
  dateOfBirth: DateOnlySchema,
  phone: z.string().trim().max(40).optional().nullable(),
  isNominee: z.boolean().default(false),
  nomineeSharePercentage: z.string().default("0"),
});

export async function addEmployeeDependentAction(input: z.infer<typeof AddDependentSchema>) {
  return safeActionHandler(async () => {
    await assertManagementOrAdmin();
    const parsed = AddDependentSchema.parse(input);
    const share = parsed.isNominee
      ? Math.min(100, Math.max(0, Number(parsed.nomineeSharePercentage || 0))).toFixed(2)
      : "0.00";

    const [created] = await db
      .insert(employeeDependents)
      .values({
        profileId: parsed.profileId,
        fullName: parsed.fullName,
        relationship: parsed.relationship,
        cnicNumber: parsed.cnicNumber || null,
        dateOfBirth: parsed.dateOfBirth || null,
        phone: parsed.phone || null,
        isNominee: parsed.isNominee,
        nomineeSharePercentage: share,
      })
      .returning();

    revalidatePath(`/users/${parsed.profileId}`);
    revalidatePath("/hrms/employees");
    revalidatePath(`/hrms/employees/${parsed.profileId}`);
    return created;
  });
}

const DeleteEmployeeDependentSchema = z.object({
  dependentId: z.string().uuid(),
  profileId: z.string().uuid(),
});

export async function deleteEmployeeDependentAction(input: {
  dependentId: string;
  profileId: string;
}) {
  return safeActionHandler(async () => {
    await assertManagementOrAdmin();
    const parsed = DeleteEmployeeDependentSchema.parse(input);

    await db
      .delete(employeeDependents)
      .where(
        and(
          eq(employeeDependents.id, parsed.dependentId),
          eq(employeeDependents.profileId, parsed.profileId),
        ),
      );

    revalidatePath(`/users/${parsed.profileId}`);
    revalidatePath("/hrms/employees");
    revalidatePath(`/hrms/employees/${parsed.profileId}`);
    return { deleted: true };
  });
}
