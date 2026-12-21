"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  attendanceAbsenceMarks,
  attendanceAccessLogs,
  attendanceCorrections,
  attendanceRecords,
  branches,
  profiles,
} from "@/db/schema";
import { assertManagementOrAdmin, assertPermission } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";
import { todayInKarachi } from "@/lib/notifications";
import {
  computeAttendanceRecordHash,
  decodeAndValidateSnapshot,
  evaluateGeofence,
  resolveEffectiveAttendanceStatus,
  type AttendanceCorrectionStatus,
} from "@/lib/services/attendance.service";
import {
  deleteObjectFromR2,
  isValidR2Key,
  uploadObjectToR2,
} from "@/lib/services/r2-storage.service";

/** Base64 of a 3 MB image is ~4.2M chars; cap the incoming string before decode. */
const MAX_SNAPSHOT_DATA_URL_CHARS = 5_000_000;

const ClockInSchema = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  accuracyMeters: z.number().finite().min(0).max(50000),
  snapshotDataUrl: z
    .string()
    .min(100, "Validation: Live camera snapshot is required.")
    .max(MAX_SNAPSHOT_DATA_URL_CHARS, "Validation: Snapshot is too large."),
});

export async function clockInAttendanceAction(input: z.infer<typeof ClockInSchema>) {
  return safeActionHandler(async () => {
    const session = await assertPermission("hrms.attendance", "add");
    const parsed = ClockInSchema.parse(input);
    const todayPkt = todayInKarachi();

    // Fast fail before touching storage; re-checked under the append lock below.
    const existing = await db.query.attendanceRecords.findFirst({
      where: and(
        eq(attendanceRecords.employeeId, session.profileId),
        eq(attendanceRecords.attendanceDate, todayPkt),
      ),
      columns: { id: true },
    });
    if (existing) {
      throw new Error("Validation: Your attendance for today is already marked.");
    }

    // Validate live snapshot (magic bytes + size cap + SHA-256)
    const snapshot = decodeAndValidateSnapshot(parsed.snapshotDataUrl);

    // Evaluate geofence: the employee's assigned branch wins when it is active;
    // otherwise the nearest active branch. Active branches are loaded fresh on
    // every clock-in so newly added branches apply immediately.
    const [employeeProfile, activeBranches] = await Promise.all([
      db.query.profiles.findFirst({
        where: eq(profiles.id, session.profileId),
        columns: { branchId: true },
      }),
      db
        .select({
          id: branches.id,
          name: branches.name,
          latitude: branches.latitude,
          longitude: branches.longitude,
          radiusMeters: branches.radiusMeters,
        })
        .from(branches)
        .where(eq(branches.isActive, true)),
    ]);

    const geo = evaluateGeofence(
      parsed.latitude,
      parsed.longitude,
      parsed.accuracyMeters,
      activeBranches,
      employeeProfile?.branchId ?? null,
    );
    if (!geo.allowed) {
      throw new Error(geo.error);
    }

    // Advisory metadata for Admin/Management audit (never used for geofencing).
    const hdrs = await headers();
    const forwardedFor = hdrs.get("x-forwarded-for") || hdrs.get("x-real-ip") || "";
    const publicIp = forwardedFor.split(",")[0]?.trim().slice(0, 64) || null;
    const userAgent = hdrs.get("user-agent")?.slice(0, 300) || null;

    // Upload immutable snapshot to private R2 storage before the ledger append.
    const recordId = crypto.randomUUID();
    const monthFolder = todayPkt.slice(0, 7);
    const r2Key = `attendance/${monthFolder}/${recordId}.${snapshot.ext}`;
    if (!isValidR2Key(r2Key)) {
      throw new Error("Validation: Invalid snapshot storage key.");
    }

    await uploadObjectToR2({
      key: r2Key,
      body: snapshot.buffer,
      contentType: snapshot.contentType,
    });

    let clockInAt = new Date(0);
    try {
      clockInAt = await db.transaction(async (tx) => {
        // Serialize ledger appends so `prev_hash` can never fork.
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('attendance_records_chain'))`);

        const duplicate = await tx
          .select({ id: attendanceRecords.id })
          .from(attendanceRecords)
          .where(
            and(
              eq(attendanceRecords.employeeId, session.profileId),
              eq(attendanceRecords.attendanceDate, todayPkt),
            ),
          )
          .limit(1);
        if (duplicate.length > 0) {
          throw new Error("Validation: Your attendance for today is already marked.");
        }

        const [latest] = await tx
          .select({ recordHash: attendanceRecords.recordHash })
          .from(attendanceRecords)
          .orderBy(desc(attendanceRecords.createdAt), desc(attendanceRecords.id))
          .limit(1);

        const prevHash = latest?.recordHash ?? "GENESIS";
        const now = new Date();
        const branchId = geo.branch?.id ?? null;
        const branchName = geo.branch?.name ?? null;
        const recordHash = computeAttendanceRecordHash({
          id: recordId,
          prevHash,
          employeeId: session.profileId,
          attendanceDate: todayPkt,
          clockInIso: now.toISOString(),
          branchId,
          branchName,
          latitude: parsed.latitude,
          longitude: parsed.longitude,
          accuracyMeters: parsed.accuracyMeters,
          distanceMeters: geo.distanceMeters,
          verificationStatus: geo.status,
          publicIp,
          userAgent,
          snapshotSha256: snapshot.sha256,
          snapshotR2Key: r2Key,
        });

        await tx.insert(attendanceRecords).values({
          id: recordId,
          employeeId: session.profileId,
          attendanceDate: todayPkt,
          clockInAt: now,
          branchId,
          branchName,
          latitude: parsed.latitude,
          longitude: parsed.longitude,
          accuracyMeters: parsed.accuracyMeters,
          distanceMeters: geo.distanceMeters,
          verificationStatus: geo.status,
          publicIp,
          userAgent,
          snapshotR2Key: r2Key,
          snapshotSha256: snapshot.sha256,
          prevHash,
          recordHash,
        });

        return now;
      });
    } catch (err) {
      // Never leave an orphaned snapshot when the ledger append is rejected.
      await deleteObjectFromR2(r2Key).catch(() => undefined);
      throw err;
    }

    revalidatePath("/hrms/attendance");
    return {
      marked: true,
      clockInAt: clockInAt.toISOString(),
    };
  });
}

const AddCorrectionSchema = z.object({
  attendanceRecordId: z.string().uuid("Validation: Invalid attendance record ID."),
  newStatus: z.enum(["present", "absent", "half_day", "leave"]),
  reason: z
    .string()
    .trim()
    .min(5, "Validation: A written note (min 5 characters) is required.")
    .max(1000, "Validation: Reason is too long."),
});

/**
 * Admin and Management may correct an attendance record, but only by appending
 * a reason-gated correction event. The original clock-in row is never mutated.
 */
export async function addAttendanceCorrectionAction(input: z.infer<typeof AddCorrectionSchema>) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const parsed = AddCorrectionSchema.parse(input);

    const record = await db.query.attendanceRecords.findFirst({
      where: eq(attendanceRecords.id, parsed.attendanceRecordId),
      columns: { id: true },
    });
    if (!record) {
      throw new Error("Not Found: Attendance record does not exist.");
    }

    const existingCorrections = await db
      .select({
        newStatus: attendanceCorrections.newStatus,
        createdAt: attendanceCorrections.createdAt,
      })
      .from(attendanceCorrections)
      .where(eq(attendanceCorrections.attendanceRecordId, record.id));

    const previousStatus: AttendanceCorrectionStatus =
      resolveEffectiveAttendanceStatus(existingCorrections);

    await db.insert(attendanceCorrections).values({
      attendanceRecordId: record.id,
      correctedBy: session.profileId,
      reason: parsed.reason,
      previousStatus,
      newStatus: parsed.newStatus,
    });

    revalidatePath("/hrms/attendance");
    return { corrected: true };
  });
}

const MarkAbsenceSchema = z.object({
  employeeId: z.string().uuid("Validation: Invalid employee ID."),
  attendanceDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid attendance date."),
  status: z.enum(["absent", "leave", "half_day"]),
  reason: z
    .string()
    .trim()
    .min(5, "Validation: A written note (min 5 characters) is required.")
    .max(1000, "Validation: Reason is too long."),
});

/**
 * Admin / Management only: record an absence, leave or half-day for an employee
 * on a date where they have no clock-in record (payroll counts these days).
 * Append-only; a newer mark for the same employee + date overrides an older one.
 * A clock-in record always takes precedence, so this rejects dates that already
 * have one — use addAttendanceCorrectionAction for those instead.
 */
export async function markAttendanceAbsenceAction(input: z.infer<typeof MarkAbsenceSchema>) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const parsed = MarkAbsenceSchema.parse(input);

    const parsedDate = new Date(`${parsed.attendanceDate}T00:00:00Z`);
    if (
      Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== parsed.attendanceDate
    ) {
      throw new Error("Validation: Invalid attendance date.");
    }
    if (parsed.attendanceDate > todayInKarachi()) {
      throw new Error("Validation: Future dates cannot be marked absent.");
    }

    const employee = await db.query.profiles.findFirst({
      where: eq(profiles.id, parsed.employeeId),
      columns: { id: true },
    });
    if (!employee) {
      throw new Error("Not Found: Employee profile does not exist.");
    }

    const clockIn = await db.query.attendanceRecords.findFirst({
      where: and(
        eq(attendanceRecords.employeeId, parsed.employeeId),
        eq(attendanceRecords.attendanceDate, parsed.attendanceDate),
      ),
      columns: { id: true },
    });
    if (clockIn) {
      throw new Error(
        "Validation: This employee already has a clock-in record for that date. Use a correction on the record instead.",
      );
    }

    await db.insert(attendanceAbsenceMarks).values({
      employeeId: parsed.employeeId,
      attendanceDate: parsed.attendanceDate,
      status: parsed.status,
      reason: parsed.reason,
      markedBy: session.profileId,
    });

    revalidatePath("/hrms/attendance");
    return { marked: true };
  });
}

export async function logAttendanceExportAction() {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    await db.insert(attendanceAccessLogs).values({
      actorId: session.profileId,
      action: "export_sheet",
      attendanceRecordId: null,
    });
    return { logged: true };
  });
}
