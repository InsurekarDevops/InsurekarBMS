import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { attendanceCorrections, attendanceRecords, profiles } from "@/db/schema";
import { requireSession } from "@/lib/rbac";
import { todayInKarachi } from "@/lib/notifications";
import { toDateInput } from "@/lib/format";
import { AttendanceClient, type AdminAttendanceRow } from "@/components/hrms/AttendanceClient";

export const dynamic = "force-dynamic";

export default async function HrmsAttendancePage() {
  const session = await requireSession();
  const todayPkt = todayInKarachi();
  const isManager = session.role === "admin" || session.role === "management";

  const [todayRecord, allRecords, allCorrections, allProfiles] = await Promise.all([
    db.query.attendanceRecords.findFirst({
      where: and(
        eq(attendanceRecords.employeeId, session.profileId),
        eq(attendanceRecords.attendanceDate, todayPkt),
      ),
      columns: { id: true, clockInAt: true },
    }),
    isManager
      ? db
          .select()
          .from(attendanceRecords)
          .orderBy(desc(attendanceRecords.clockInAt))
          .limit(300)
      : Promise.resolve([]),
    isManager
      ? db
          .select()
          .from(attendanceCorrections)
          .orderBy(desc(attendanceCorrections.createdAt))
      : Promise.resolve([]),
    isManager
      ? db
          .select({ id: profiles.id, fullName: profiles.fullName, email: profiles.email })
          .from(profiles)
      : Promise.resolve([]),
  ]);

  const profileMap = new Map(allProfiles.map((p) => [p.id, p.fullName || p.email]));
  const corrByRecord = new Map<string, AdminAttendanceRow["corrections"]>();
  for (const c of allCorrections) {
    const list = corrByRecord.get(c.attendanceRecordId) ?? [];
    list.push({
      id: c.id,
      correctedByName: profileMap.get(c.correctedBy) ?? "Admin",
      reason: c.reason,
      previousStatus: c.previousStatus,
      newStatus: c.newStatus,
      createdAt: c.createdAt.toISOString(),
    });
    corrByRecord.set(c.attendanceRecordId, list);
  }

  const adminRows: AdminAttendanceRow[] = allRecords.map((r) => ({
    id: r.id,
    employeeName: profileMap.get(r.employeeId) ?? "Employee",
    attendanceDate: toDateInput(r.attendanceDate),
    clockInAt: r.clockInAt.toISOString(),
    branchName: r.branchName,
    latitude: r.latitude,
    longitude: r.longitude,
    accuracyMeters: r.accuracyMeters,
    distanceMeters: r.distanceMeters,
    verificationStatus: r.verificationStatus,
    publicIp: r.publicIp,
    userAgent: r.userAgent,
    hasSnapshot: Boolean(r.snapshotR2Key),
    snapshotPurgedAt: r.snapshotPurgedAt ? r.snapshotPurgedAt.toISOString() : null,
    corrections: corrByRecord.get(r.id) ?? [],
  }));

  return (
    <AttendanceClient
      role={session.role}
      todayMarked={Boolean(todayRecord)}
      todayClockInTime={todayRecord ? todayRecord.clockInAt.toISOString() : null}
      adminRows={adminRows}
    />
  );
}
