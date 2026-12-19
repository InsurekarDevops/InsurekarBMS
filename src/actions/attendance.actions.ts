"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  attendanceAccessLogs,
  attendanceCorrections,
  attendanceRecords,
  branches,
} from "@/db/schema";
import { assertAdmin, assertManagementOrAdmin, requireSession } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";
import { todayInKarachi } from "@/lib/notifications";
import {
  computeAttendanceRecordHash,
  decodeAndValidateSnapshot,
  evaluateGeofence,
} from "@/lib/services/attendance.service";
import { uploadObjectToR2 } from "@/lib/services/r2-storage.service";

const ClockInSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyMeters: z.number().min(0).max(50000),
  snapshotDataUrl: z.string().min(100, "Validation: Live camera snapshot is required."),
});

export async function clockInAttendanceAction(input: z.infer<typeof ClockInSchema>) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = ClockInSchema.parse(input);
    const todayPkt = todayInKarachi();

    // Prevent duplicate clock-ins for the same PKT day
    const existing = await db.query.attendanceRecords.findFirst({
      where: and(
        eq(attendanceRecords.employeeId, session.profileId),
        eq(attendanceRecords.attendanceDate, todayPkt),
      ),
      columns: { id: true, clockInAt: true },
    });
    if (existing) {
      throw new Error("Validation: Your attendance for today is already marked.");
    }

    // Validate live snapshot (magic bytes + size cap + SHA-256)
    const snapshot = decodeAndValidateSnapshot(parsed.snapshotDataUrl);

    // Evaluate geofence against all active branches
    const activeBranches = await db
      .select({
        id: branches.id,
        name: branches.name,
        latitude: branches.latitude,
        longitude: branches.longitude,
        radiusMeters: branches.radiusMeters,
      })
      .from(branches)
      .where(eq(branches.isActive, true));

    const geo = evaluateGeofence(
      parsed.latitude,
      parsed.longitude,
      parsed.accuracyMeters,
      activeBranches,
    );
    if (!geo.allowed) {
      throw new Error(geo.error);
    }

    // Capture request metadata (advisory audit trail for Admin/Management)
    const hdrs = await headers();
    const forwardedFor = hdrs.get("x-forwarded-for") || hdrs.get("x-real-ip") || "";
    const publicIp = forwardedFor.split(",")[0]?.trim() || null;
    const userAgent = hdrs.get("user-agent")?.slice(0, 300) || null;

    // Upload immutable snapshot to private R2 storage
    const recordId = crypto.randomUUID();
    const monthFolder = todayPkt.slice(0, 7);
    const r2Key = `attendance/${monthFolder}/${recordId}.${snapshot.ext}`;
    await uploadObjectToR2({
      key: r2Key,
      body: snapshot.buffer,
      contentType: snapshot.contentType,
    });

    // Hash-chain to the most recent attendance record
    const [latest] = await db
      .select({ recordHash: attendanceRecords.recordHash })
      .from(attendanceRecords)
      .orderBy(desc(attendanceRecords.createdAt))
      .limit(1);

    const prevHash = latest?.recordHash ?? "GENESIS";
    const now = new Date();
    const recordHash = computeAttendanceRecordHash({
      prevHash,
      employeeId: session.profileId,
      attendanceDate: todayPkt,
      clockInIso: now.toISOString(),
      snapshotSha256: snapshot.sha256,
    });

    await db.insert(attendanceRecords).values({
      id: recordId,
      employeeId: session.profileId,
      attendanceDate: todayPkt,
      clockInAt: now,
      branchId: geo.branch?.id ?? null,
      branchName: geo.branch?.name ?? null,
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

    revalidatePath("/hrms/attendance");
    return {
      marked: true,
      clockInAt: now.toISOString(),
    };
  });
}

const AddCorrectionSchema = z.object({
  attendanceRecordId: z.string().uuid("Validation: Invalid attendance record ID."),
  newStatus: z.enum(["verified_in_zone", "flagged_weak_gps", "present_corrected", "absent_corrected", "late_corrected"]),
  reason: z.string().trim().min(5, "Validation: A written reason (min 5 characters) is required."),
});

export async function addAttendanceCorrectionAction(input: z.infer<typeof AddCorrectionSchema>) {
  return safeActionHandler(async () => {
    const session = await assertAdmin();
    const parsed = AddCorrectionSchema.parse(input);

    const record = await db.query.attendanceRecords.findFirst({
      where: eq(attendanceRecords.id, parsed.attendanceRecordId),
      columns: { id: true, verificationStatus: true },
    });
    if (!record) {
      throw new Error("Not Found: Attendance record does not exist.");
    }

    await db.insert(attendanceCorrections).values({
      attendanceRecordId: record.id,
      correctedBy: session.profileId,
      reason: parsed.reason,
      previousStatus: record.verificationStatus,
      newStatus: parsed.newStatus,
    });

    revalidatePath("/hrms/attendance");
    return { corrected: true };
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
