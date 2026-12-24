"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { employeeDependents, employeeDocuments, employeeProfiles, profiles } from "@/db/schema";
import { assertAdmin, assertManagementOrAdmin } from "@/lib/rbac";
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

const OptMoney = z
  .string()
  .trim()
  .refine((v) => {
    try {
      const n = Number(v || "0");
      return Number.isFinite(n) && n >= 0;
    } catch {
      return false;
    }
  }, "Validation: Amount must be a non-negative number.");

const UpdateProfileDetailsSchema = z.object({
  profileId: z.string().uuid(),
  fullName: z.string().trim().min(1, "Validation: Full name is required"),
  phone: z.string().trim().max(40).optional().nullable(),
  department: z.string().trim().max(120).optional().nullable(),
  designation: z.string().trim().max(120).optional().nullable(),
  gender: z.enum(["male", "female", "other"]).optional().nullable(),
  staffGrade: z.enum(["management", "middle_management", "lower_staff"]).optional().nullable(),
  employmentStatus: z.string().trim().max(40).optional().nullable(),
  joiningDate: DateOnlySchema,
  cnicNumber: z.string().trim().max(30).optional().nullable(),
  cnicExpiryDate: DateOnlySchema,
  dateOfBirth: DateOnlySchema,
  address: z.string().trim().max(400).optional().nullable(),
  emergencyContact: z.string().trim().max(120).optional().nullable(),
  station: z.string().trim().max(120).optional().nullable(),
  bankName: z.string().trim().max(120).optional().nullable(),
  bankAccountTitle: z.string().trim().max(160).optional().nullable(),
  bankAccountNumber: z.string().trim().max(60).optional().nullable(),
  bankIban: z.string().trim().max(60).optional().nullable(),
  baseSalary: OptMoney.optional(),
  medicalAllowance: OptMoney.optional(),
  fuelAllowance: OptMoney.optional(),
  foodAccommodationAllowance: OptMoney.optional(),
  eobiDeduction: OptMoney.optional(),
  taxDeduction: OptMoney.optional(),
  pfDeduction: OptMoney.optional(),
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
        ...(parsed.gender !== undefined ? { gender: parsed.gender || null } : {}),
        ...(parsed.staffGrade !== undefined ? { staffGrade: parsed.staffGrade || null } : {}),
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

    const hasHrFields =
      parsed.station !== undefined ||
      parsed.bankName !== undefined ||
      parsed.bankAccountTitle !== undefined ||
      parsed.bankAccountNumber !== undefined ||
      parsed.bankIban !== undefined ||
      parsed.baseSalary !== undefined ||
      parsed.medicalAllowance !== undefined ||
      parsed.fuelAllowance !== undefined ||
      parsed.foodAccommodationAllowance !== undefined ||
      parsed.eobiDeduction !== undefined ||
      parsed.taxDeduction !== undefined ||
      parsed.pfDeduction !== undefined;

    if (hasHrFields) {
      const existing = await db.query.employeeProfiles.findFirst({
        where: eq(employeeProfiles.profileId, parsed.profileId),
        columns: { id: true },
      });
      const patch = {
        ...(parsed.station !== undefined ? { station: parsed.station || null } : {}),
        ...(parsed.bankName !== undefined ? { bankName: parsed.bankName || null } : {}),
        ...(parsed.bankAccountTitle !== undefined
          ? { bankAccountTitle: parsed.bankAccountTitle || null }
          : {}),
        ...(parsed.bankAccountNumber !== undefined
          ? { bankAccountNumber: parsed.bankAccountNumber || null }
          : {}),
        ...(parsed.bankIban !== undefined ? { bankIban: parsed.bankIban || null } : {}),
        ...(parsed.baseSalary !== undefined ? { baseSalary: parsed.baseSalary || "0" } : {}),
        ...(parsed.medicalAllowance !== undefined
          ? { medicalAllowance: parsed.medicalAllowance || "0" }
          : {}),
        ...(parsed.fuelAllowance !== undefined
          ? { fuelAllowance: parsed.fuelAllowance || "0" }
          : {}),
        ...(parsed.foodAccommodationAllowance !== undefined
          ? { foodAccommodationAllowance: parsed.foodAccommodationAllowance || "0" }
          : {}),
        ...(parsed.eobiDeduction !== undefined
          ? { eobiDeduction: parsed.eobiDeduction || "0" }
          : {}),
        ...(parsed.taxDeduction !== undefined
          ? { taxDeduction: parsed.taxDeduction || "0" }
          : {}),
        ...(parsed.pfDeduction !== undefined ? { pfDeduction: parsed.pfDeduction || "0" } : {}),
        updatedAt: new Date(),
      };
      if (existing) {
        await db
          .update(employeeProfiles)
          .set(patch)
          .where(eq(employeeProfiles.id, existing.id));
      } else {
        await db.insert(employeeProfiles).values({
          profileId: parsed.profileId,
          baseSalary: parsed.baseSalary || "0",
          medicalAllowance: parsed.medicalAllowance || "0",
          fuelAllowance: parsed.fuelAllowance || "0",
          foodAccommodationAllowance: parsed.foodAccommodationAllowance || "0",
          eobiDeduction: parsed.eobiDeduction || "0",
          taxDeduction: parsed.taxDeduction || "0",
          pfDeduction: parsed.pfDeduction || "0",
          station: parsed.station || null,
          bankName: parsed.bankName || null,
          bankAccountTitle: parsed.bankAccountTitle || null,
          bankAccountNumber: parsed.bankAccountNumber || null,
          bankIban: parsed.bankIban || null,
        });
      }
    }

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
  emergencyPhone: z.string().trim().max(40).optional().nullable(),
  isEmergencyContact: z.boolean().default(false),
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
        emergencyPhone: parsed.emergencyPhone || null,
        isEmergencyContact: parsed.isEmergencyContact,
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

export async function updateEmployeeHierarchyAndGradeAction(input: {
  profileId: string;
  staffGrade?: string | null;
  lineManagerId?: string | null;
  hierarchyOrder?: number | null;
}) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const parsed = z
      .object({
        profileId: z.string().uuid("Validation: Invalid employee ID"),
        staffGrade: z
          .enum(["management", "middle_management", "lower_staff"])
          .optional()
          .nullable(),
        lineManagerId: z.string().uuid().optional().nullable(),
        hierarchyOrder: z.number().int().min(0).max(9999).optional().nullable(),
      })
      .parse(input);

    if (parsed.lineManagerId && parsed.lineManagerId === parsed.profileId) {
      throw new Error("Validation: An employee cannot report to themselves.");
    }

    if (parsed.staffGrade !== undefined) {
      await db
        .update(profiles)
        .set({ staffGrade: parsed.staffGrade, updatedAt: new Date() })
        .where(eq(profiles.id, parsed.profileId));
    }

    if (parsed.lineManagerId !== undefined || parsed.hierarchyOrder !== undefined) {
      const existing = await db.query.employeeProfiles.findFirst({
        where: eq(employeeProfiles.profileId, parsed.profileId),
        columns: { id: true },
      });
      const patch: {
        lineManagerId?: string | null;
        hierarchyOrder?: number | null;
        updatedAt: Date;
      } = { updatedAt: new Date() };
      if (parsed.lineManagerId !== undefined) patch.lineManagerId = parsed.lineManagerId;
      if (parsed.hierarchyOrder !== undefined) patch.hierarchyOrder = parsed.hierarchyOrder;

      if (existing) {
        await db
          .update(employeeProfiles)
          .set(patch)
          .where(eq(employeeProfiles.id, existing.id));
      } else {
        await db.insert(employeeProfiles).values({
          profileId: parsed.profileId,
          lineManagerId: parsed.lineManagerId ?? null,
          hierarchyOrder: parsed.hierarchyOrder ?? null,
        });
      }
    }

    revalidatePath("/hrms");
    revalidatePath("/hrms/employees");
    revalidatePath(`/users/${parsed.profileId}`);
    return { updated: true };
  });
}
