import { notFound, redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { employeeDependents, employeeDocuments, employeeProfiles, profiles, teams, userRoles } from "@/db/schema";
import { assertAdmin } from "@/lib/rbac";
import { EmployeeProfileClient } from "@/components/admin/EmployeeProfileClient";

export const dynamic = "force-dynamic";

export default async function EmployeeProfilePage({ params }: { params: Promise<{ id: string }> }) {
  try {
    await assertAdmin();
  } catch {
    redirect("/dashboard");
  }

  const { id } = await params;

  const [profileRow, roleRow, docRows, depRows, empMetaRow] = await Promise.all([
    db.query.profiles.findFirst({ where: eq(profiles.id, id) }),
    db.query.userRoles.findFirst({ where: eq(userRoles.userId, id) }),
    db
      .select()
      .from(employeeDocuments)
      .where(eq(employeeDocuments.profileId, id))
      .orderBy(desc(employeeDocuments.createdAt)),
    db
      .select()
      .from(employeeDependents)
      .where(eq(employeeDependents.profileId, id))
      .orderBy(desc(employeeDependents.createdAt)),
    db.query.employeeProfiles.findFirst({ where: eq(employeeProfiles.profileId, id) }),
  ]);

  if (!profileRow) notFound();

  const teamRow = profileRow.teamId
    ? await db.query.teams.findFirst({
        where: eq(teams.id, profileRow.teamId),
      })
    : null;

  return (
    <EmployeeProfileClient
      canManage
      profile={{
        id: profileRow.id,
        fullName: profileRow.fullName,
        email: profileRow.email,
        role: roleRow?.role ?? "do",
        teamName: teamRow?.name ?? null,
        phone: profileRow.phone,
        department: profileRow.department,
        designation: profileRow.designation,
        gender: profileRow.gender ?? null,
        staffGrade: profileRow.staffGrade ?? null,
        employmentStatus: profileRow.employmentStatus,
        joiningDate: profileRow.joiningDate ? String(profileRow.joiningDate) : null,
        cnicNumber: profileRow.cnicNumber,
        cnicExpiryDate: profileRow.cnicExpiryDate ? String(profileRow.cnicExpiryDate) : null,
        dateOfBirth: profileRow.dateOfBirth ? String(profileRow.dateOfBirth) : null,
        address: profileRow.address,
        emergencyContact: profileRow.emergencyContact,
        yearlyTarget: profileRow.yearlyTarget ? String(profileRow.yearlyTarget) : null,
        yearlyTargetYear: profileRow.yearlyTargetYear ?? null,
      }}
      documents={docRows.map((d) => ({
        id: d.id,
        docType: d.docType,
        fileName: d.fileName,
        fileSizeBytes: d.fileSizeBytes,
        storagePath: d.storagePath,
        createdAt: d.createdAt.toISOString(),
      }))}
      dependents={depRows.map((d) => ({
        id: d.id,
        fullName: d.fullName,
        relationship: d.relationship,
        cnicNumber: d.cnicNumber,
        dateOfBirth: d.dateOfBirth ? String(d.dateOfBirth) : null,
        phone: d.phone,
        emergencyPhone: d.emergencyPhone,
        isEmergencyContact: d.isEmergencyContact,
        isNominee: d.isNominee,
        nomineeSharePercentage: String(d.nomineeSharePercentage),
      }))}
      employeeMeta={
        empMetaRow
          ? {
              station: empMetaRow.station,
              bankName: empMetaRow.bankName,
              bankAccountTitle: empMetaRow.bankAccountTitle,
              bankAccountNumber: empMetaRow.bankAccountNumber,
              bankIban: empMetaRow.bankIban,
              baseSalary: empMetaRow.baseSalary,
              medicalAllowance: empMetaRow.medicalAllowance,
              fuelAllowance: empMetaRow.fuelAllowance,
              foodAccommodationAllowance: empMetaRow.foodAccommodationAllowance,
              eobiDeduction: empMetaRow.eobiDeduction,
              taxDeduction: empMetaRow.taxDeduction,
              pfDeduction: empMetaRow.pfDeduction,
            }
          : null
      }
    />
  );
}
