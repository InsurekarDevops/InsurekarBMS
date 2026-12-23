import { notFound, redirect } from "next/navigation";
import { and, desc, eq, isNull, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  assetAssignments,
  assets,
  employeeDependents,
  employeeDocuments,
  employeeProfiles,
  profiles,
  teams,
  userRoles,
} from "@/db/schema";
import {
  getServerVisibilityScopeForAccountsSections as getServerVisibilityScope,
  requireSession,
} from "@/lib/rbac";
import { EmployeeProfileClient } from "@/components/admin/EmployeeProfileClient";

export const dynamic = "force-dynamic";

export default async function HrmsEmployeeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession();
  const { id } = await params;

  // Sequential loads keep this page on one pooled connection (Supavisor
  // times out bursts of new connections).
  const profileRow = await db.query.profiles.findFirst({
    where: eq(profiles.id, id),
  });
  if (!profileRow) notFound();

  // HRMS employee records are Admin/Management; Team Leads may open only the
  // profiles of employees in teams they lead, read-only.
  const scope = await getServerVisibilityScope();
  const isLedTeamMember =
    session.role === "team_lead" &&
    profileRow.teamId !== null &&
    scope.ledTeamIds.includes(profileRow.teamId);
  if (!scope.all && !isLedTeamMember) {
    redirect("/dashboard");
  }

  const roleRow = await db.query.userRoles.findFirst({
    where: eq(userRoles.userId, id),
  });
  const docRows = await db
    .select()
    .from(employeeDocuments)
    .where(eq(employeeDocuments.profileId, id))
    .orderBy(desc(employeeDocuments.createdAt));
  const depRows = await db
    .select()
    .from(employeeDependents)
    .where(eq(employeeDependents.profileId, id))
    .orderBy(desc(employeeDependents.createdAt));

  const empMetaRow = await db.query.employeeProfiles.findFirst({
    where: eq(employeeProfiles.profileId, id),
  });

  const teamRow = profileRow.teamId
    ? await db.query.teams.findFirst({
        where: eq(teams.id, profileRow.teamId),
      })
    : null;

  const assetRows = await db
    .select({
      id: assets.id,
      name: assets.name,
      category: assets.category,
      assetCode: assets.assetCode,
      serialNumber: assets.serialNumber,
      status: assets.status,
      assignedAt: assetAssignments.assignedAt,
    })
    .from(assets)
    .leftJoin(
      assetAssignments,
      and(eq(assetAssignments.assetId, assets.id), isNull(assetAssignments.returnedAt)),
    )
    .where(and(eq(assets.assignedTo, id), ne(assets.status, "disposed")));

  return (
    <EmployeeProfileClient
      canManage={session.role === "admin" || session.role === "management"}
      backHref="/hrms/employees"
      backLabel="Back to Employees"
      profile={{
        id: profileRow.id,
        fullName: profileRow.fullName,
        email: profileRow.email,
        role: roleRow?.role ?? "do",
        teamName: teamRow?.name ?? null,
        phone: profileRow.phone,
        department: profileRow.department,
        designation: profileRow.designation,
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
      dependents={depRows.map((dep) => ({
        id: dep.id,
        fullName: dep.fullName,
        relationship: dep.relationship,
        cnicNumber: dep.cnicNumber,
        dateOfBirth: dep.dateOfBirth ? String(dep.dateOfBirth) : null,
        phone: dep.phone,
        emergencyPhone: dep.emergencyPhone,
        isEmergencyContact: dep.isEmergencyContact,
        isNominee: dep.isNominee,
        nomineeSharePercentage: dep.nomineeSharePercentage,
      }))}
      assets={assetRows.map((a) => ({
        id: a.id,
        name: a.name,
        category: a.category,
        assetCode: a.assetCode,
        serialNumber: a.serialNumber,
        status: a.status,
        assignedAt: a.assignedAt ? a.assignedAt.toISOString() : null,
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
