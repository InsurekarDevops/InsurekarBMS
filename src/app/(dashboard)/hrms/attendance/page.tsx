import { and, asc, desc, eq, gte, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import {
  attendanceAbsenceMarks,
  attendanceAccessLogs,
  attendanceCorrections,
  attendanceRecords,
  profiles,
} from "@/db/schema";
import { assertPermission, getServerVisibilityScope } from "@/lib/rbac";
import { todayInKarachi } from "@/lib/notifications";
import { toDateInput } from "@/lib/format";
import {
  isAttendanceCorrectionStatus,
  resolveEffectiveAttendanceStatus,
} from "@/lib/services/attendance.service";
import {
  AttendanceClient,
  type AbsenceLogRow,
  type AdminAttendanceRow,
  type AttendanceSheetCell,
  type AttendanceSheetDay,
  type AttendanceSheetEmployee,
} from "@/components/hrms/AttendanceClient";

export const dynamic = "force-dynamic";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function nextMonthFirst(month: string): string {
  const [year, mon] = month.split("-").map(Number);
  if (mon === 12) return `${year + 1}-01-01`;
  return `${year}-${String(mon + 1).padStart(2, "0")}-01`;
}

function normalizeMonth(raw: string | string[] | undefined, fallback: string): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : fallback;
}

export default async function HrmsAttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string | string[] }>;
}) {
  const session = await assertPermission("hrms.attendance", "view");
  const todayPkt = todayInKarachi();
  const scope = await getServerVisibilityScope();
  const isManager = session.role === "admin" || session.role === "management";
  const canViewAll = isManager || session.role === "accounts";
  const isTeamLead = session.role === "team_lead";
  const canViewSheet = canViewAll || isTeamLead;

  const sp = await searchParams;
  const month = normalizeMonth(sp.month, todayPkt.slice(0, 7));
  const [yearStr, monthStr] = month.split("-");
  const yearNum = Number(yearStr);
  const monthIdx = Number(monthStr) - 1;
  const startDate = `${month}-01`;
  const endDate = nextMonthFirst(month);
  const monthLabel = `${MONTH_NAMES[monthIdx]} ${yearNum}`;

  const daysInMonth = new Date(Date.UTC(yearNum, monthIdx + 1, 0)).getUTCDate();
  const WEEKDAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];
  const days: AttendanceSheetDay[] = Array.from({ length: daysInMonth }, (_, i) => {
    const day = i + 1;
    const date = `${month}-${String(day).padStart(2, "0")}`;
    const weekday = WEEKDAY_LETTERS[new Date(Date.UTC(yearNum, monthIdx, day)).getUTCDay()];
    return { date, day, weekday };
  });

  // Sequential awaits keep Supavisor (transaction mode) happy with one pooled
  // connection instead of a burst of parallel ones.
  const todayRecord = await db.query.attendanceRecords.findFirst({
    where: and(
      eq(attendanceRecords.employeeId, session.profileId),
      eq(attendanceRecords.attendanceDate, todayPkt),
    ),
    columns: { id: true, clockInAt: true },
  });

  const myMonthRecords = await db
    .select({
      id: attendanceRecords.id,
      attendanceDate: attendanceRecords.attendanceDate,
      clockInAt: attendanceRecords.clockInAt,
      branchName: attendanceRecords.branchName,
      verificationStatus: attendanceRecords.verificationStatus,
    })
    .from(attendanceRecords)
    .where(
      and(
        eq(attendanceRecords.employeeId, session.profileId),
        gte(attendanceRecords.attendanceDate, startDate),
        lt(attendanceRecords.attendanceDate, endDate),
      ),
    )
    .orderBy(asc(attendanceRecords.attendanceDate));

  const myRecordIds = myMonthRecords.map((r) => r.id);
  const myCorrections =
    myRecordIds.length > 0
      ? await db
          .select({
            attendanceRecordId: attendanceCorrections.attendanceRecordId,
            newStatus: attendanceCorrections.newStatus,
            createdAt: attendanceCorrections.createdAt,
          })
          .from(attendanceCorrections)
          .where(inArray(attendanceCorrections.attendanceRecordId, myRecordIds))
      : [];

  const myMarks = await db
    .select({
      attendanceDate: attendanceAbsenceMarks.attendanceDate,
      status: attendanceAbsenceMarks.status,
      reason: attendanceAbsenceMarks.reason,
      createdAt: attendanceAbsenceMarks.createdAt,
      markedByName: profiles.fullName,
      markedByEmail: profiles.email,
    })
    .from(attendanceAbsenceMarks)
    .leftJoin(profiles, eq(profiles.id, attendanceAbsenceMarks.markedBy))
    .where(
      and(
        eq(attendanceAbsenceMarks.employeeId, session.profileId),
        gte(attendanceAbsenceMarks.attendanceDate, startDate),
        lt(attendanceAbsenceMarks.attendanceDate, endDate),
      ),
    )
    .orderBy(desc(attendanceAbsenceMarks.createdAt), desc(attendanceAbsenceMarks.id));

  // All-employee data (Admin/Management/Accounts) or team-scoped (Team Lead).
  const rawProfiles = canViewSheet
    ? await db
        .select({
          id: profiles.id,
          fullName: profiles.fullName,
          email: profiles.email,
          designation: profiles.designation,
          teamId: profiles.teamId,
        })
        .from(profiles)
        .orderBy(asc(profiles.fullName))
    : [];
  const allProfiles = canViewAll
    ? rawProfiles
    : rawProfiles.filter(
        (p) =>
          p.id === session.profileId ||
          (p.teamId !== null && scope.ledTeamIds.includes(p.teamId)),
      );
  const allRecords = isManager
    ? await db
        .select()
        .from(attendanceRecords)
        .orderBy(desc(attendanceRecords.clockInAt))
        .limit(300)
    : [];
  const allCorrections = canViewSheet
    ? await db.select().from(attendanceCorrections).orderBy(desc(attendanceCorrections.createdAt))
    : [];

  const monthRecords = canViewSheet
    ? await db
        .select({
          id: attendanceRecords.id,
          employeeId: attendanceRecords.employeeId,
          attendanceDate: attendanceRecords.attendanceDate,
          clockInAt: attendanceRecords.clockInAt,
          branchName: attendanceRecords.branchName,
          verificationStatus: attendanceRecords.verificationStatus,
        })
        .from(attendanceRecords)
        .where(
          and(
            gte(attendanceRecords.attendanceDate, startDate),
            lt(attendanceRecords.attendanceDate, endDate),
          ),
        )
        .orderBy(asc(attendanceRecords.attendanceDate))
    : [];

  const monthMarks = canViewSheet
    ? await db
        .select({
          id: attendanceAbsenceMarks.id,
          employeeId: attendanceAbsenceMarks.employeeId,
          attendanceDate: attendanceAbsenceMarks.attendanceDate,
          status: attendanceAbsenceMarks.status,
          reason: attendanceAbsenceMarks.reason,
          markedBy: attendanceAbsenceMarks.markedBy,
          createdAt: attendanceAbsenceMarks.createdAt,
        })
        .from(attendanceAbsenceMarks)
        .where(
          and(
            gte(attendanceAbsenceMarks.attendanceDate, startDate),
            lt(attendanceAbsenceMarks.attendanceDate, endDate),
          ),
        )
        .orderBy(desc(attendanceAbsenceMarks.createdAt), desc(attendanceAbsenceMarks.id))
    : [];

  if (canViewAll) {
    // All-employee sheet views (IP, device, location, status) are themselves
    // audited, including read-only Accounts access.
    try {
      await db.insert(attendanceAccessLogs).values({
        actorId: session.profileId,
        action: "view_records",
        attendanceRecordId: null,
      });
    } catch (err) {
      console.error("[attendance] failed to record view_records access log:", err);
    }
  }

  const profileMap = new Map(
    allProfiles.map((p) => [p.id, p.fullName || p.email]),
  );

  // --- My monthly sheet ---
  const myCorrectionsByRecord = new Map<
    string,
    { newStatus: string; createdAt: Date }[]
  >();
  for (const c of myCorrections) {
    const list = myCorrectionsByRecord.get(c.attendanceRecordId) ?? [];
    list.push({ newStatus: c.newStatus, createdAt: c.createdAt });
    myCorrectionsByRecord.set(c.attendanceRecordId, list);
  }
  const myRecordsByDate = new Map(
    myMonthRecords.map((r) => [toDateInput(r.attendanceDate), r]),
  );
  const myLatestMarkByDate = new Map<
    string,
    { status: string; reason: string; markedByName: string | null }
  >();
  for (const mark of myMarks) {
    const date = toDateInput(mark.attendanceDate);
    if (myLatestMarkByDate.has(date)) continue;
    myLatestMarkByDate.set(date, {
      status: mark.status,
      reason: mark.reason,
      markedByName: mark.markedByName || mark.markedByEmail || null,
    });
  }

  const mySheet: Record<string, AttendanceSheetCell> = {};
  for (const d of days) {
    if (d.date > todayPkt) {
      mySheet[d.date] = { status: "future" };
      continue;
    }
    const rec = myRecordsByDate.get(d.date);
    if (rec) {
      const effective = resolveEffectiveAttendanceStatus(
        myCorrectionsByRecord.get(rec.id) ?? [],
      );
      mySheet[d.date] = {
        status: effective,
        clockInAt: rec.clockInAt.toISOString(),
        branchName: rec.branchName,
        verificationStatus: rec.verificationStatus,
      };
      continue;
    }
    const mark = myLatestMarkByDate.get(d.date);
    if (
      mark &&
      isAttendanceCorrectionStatus(mark.status) &&
      mark.status !== "present"
    ) {
      mySheet[d.date] = {
        status: mark.status,
        reason: mark.reason,
        markedByName: mark.markedByName,
      };
      continue;
    }
    mySheet[d.date] = { status: "not_marked" };
  }

  // --- All-employees monthly sheet (Admin / Management) ---
  let sheetEmployees: AttendanceSheetEmployee[] = [];
  let absenceLog: AbsenceLogRow[] = [];
  let employeeOptions: { value: string; label: string }[] = [];

  if (canViewAll) {
    const correctionsByRecord = new Map<
      string,
      { newStatus: string; createdAt: Date }[]
    >();
    for (const c of allCorrections) {
      const list = correctionsByRecord.get(c.attendanceRecordId) ?? [];
      list.push({ newStatus: c.newStatus, createdAt: c.createdAt });
      correctionsByRecord.set(c.attendanceRecordId, list);
    }

    const monthRecordByKey = new Map<string, (typeof monthRecords)[number]>();
    for (const rec of monthRecords) {
      monthRecordByKey.set(`${rec.employeeId}|${toDateInput(rec.attendanceDate)}`, rec);
    }
    const latestMarkByKey = new Map<string, (typeof monthMarks)[number]>();
    for (const mark of monthMarks) {
      const key = `${mark.employeeId}|${toDateInput(mark.attendanceDate)}`;
      if (!latestMarkByKey.has(key)) latestMarkByKey.set(key, mark);
    }

    sheetEmployees = allProfiles.map((p) => {
      const cells: Record<string, AttendanceSheetCell> = {};
      for (const d of days) {
        if (d.date > todayPkt) {
          cells[d.date] = { status: "future" };
          continue;
        }
        const key = `${p.id}|${d.date}`;
        const rec = monthRecordByKey.get(key);
        if (rec) {
          const effective = resolveEffectiveAttendanceStatus(
            correctionsByRecord.get(rec.id) ?? [],
          );
          cells[d.date] = {
            status: effective,
            clockInAt: rec.clockInAt.toISOString(),
            branchName: rec.branchName,
            verificationStatus: rec.verificationStatus,
          };
          continue;
        }
        const mark = latestMarkByKey.get(key);
        if (
          mark &&
          isAttendanceCorrectionStatus(mark.status) &&
          mark.status !== "present"
        ) {
          cells[d.date] = {
            status: mark.status,
            reason: mark.reason,
            markedByName: profileMap.get(mark.markedBy) ?? null,
          };
          continue;
        }
        cells[d.date] = { status: "not_marked" };
      }
      return {
        id: p.id,
        name: p.fullName || p.email,
        designation: p.designation ?? null,
        cells,
      };
    });

    absenceLog = monthMarks.map((m) => ({
      id: m.id,
      employeeName: profileMap.get(m.employeeId) ?? "Employee",
      attendanceDate: toDateInput(m.attendanceDate),
      status: m.status,
      reason: m.reason,
      markedByName: profileMap.get(m.markedBy) ?? "Admin",
      createdAt: m.createdAt.toISOString(),
    }));

    employeeOptions = allProfiles.map((p) => ({
      value: p.id,
      label: p.fullName || p.email,
    }));
  }

  // --- Existing audit records list (Admin / Management) ---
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

  const adminRows: AdminAttendanceRow[] = allRecords.map((r) => {
    const corrections = corrByRecord.get(r.id) ?? [];
    return {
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
      effectiveStatus: resolveEffectiveAttendanceStatus(corrections),
      corrections,
    };
  });

  return (
    <AttendanceClient
      role={session.role}
      todayMarked={Boolean(todayRecord)}
      todayClockInTime={todayRecord ? todayRecord.clockInAt.toISOString() : null}
      adminRows={adminRows}
      month={month}
      monthLabel={monthLabel}
      days={days}
      todayPkt={todayPkt}
      mySheet={mySheet}
      sheetEmployees={sheetEmployees}
      absenceLog={absenceLog}
      employeeOptions={employeeOptions}
    />
  );
}
