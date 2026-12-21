import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, isNotNull, lt } from "drizzle-orm";
import { db } from "@/db";
import { attendanceRecords } from "@/db/schema";
import { todayInKarachi } from "@/lib/notifications";
import { deleteObjectFromR2 } from "@/lib/services/r2-storage.service";

export const dynamic = "force-dynamic";

/** Snapshot retention: records older than this many PKT business days are purged. */
export const ATTENDANCE_SNAPSHOT_RETENTION_DAYS = 45;
const BATCH_LIMIT = 1000;

function shiftBusinessDate(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, (month ?? 1) - 1, (day ?? 1) + days));
  return shifted.toISOString().slice(0, 10);
}

/**
 * Daily cron: permanently destroys attendance snapshots whose business date is
 * older than the 45-day PKT retention window, while preserving the append-only
 * attendance ledger rows (only snapshot_r2_key / snapshot_purged_at change).
 *
 * Fails closed: refuses to run unless CRON_SECRET is configured and matches.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 503 });
  }
  if (req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cutoffDate = shiftBusinessDate(todayInKarachi(), -ATTENDANCE_SNAPSHOT_RETENTION_DAYS);

  const targets = await db
    .select({ id: attendanceRecords.id, snapshotR2Key: attendanceRecords.snapshotR2Key })
    .from(attendanceRecords)
    .where(
      and(
        isNotNull(attendanceRecords.snapshotR2Key),
        lt(attendanceRecords.attendanceDate, cutoffDate),
      ),
    )
    .orderBy(asc(attendanceRecords.clockInAt))
    .limit(BATCH_LIMIT);

  let purged = 0;
  let failed = 0;
  let orphanedObjects = 0;
  for (const row of targets) {
    if (!row.snapshotR2Key) continue;
    const r2Key = row.snapshotR2Key;
    try {
      // Clear the ledger pointer first: a leftover R2 object is recoverable,
      // while a ledger row pointing at a deleted object is a broken audit entry.
      await db
        .update(attendanceRecords)
        .set({ snapshotR2Key: null, snapshotPurgedAt: new Date() })
        .where(eq(attendanceRecords.id, row.id));
    } catch {
      failed++;
      continue;
    }
    purged++;
    try {
      await deleteObjectFromR2(r2Key);
    } catch (err) {
      orphanedObjects++;
      console.error(`[attendance-snapshot-purge] orphaned R2 object ${r2Key}:`, err);
    }
  }

  return NextResponse.json({
    ok: true,
    cutoffDate,
    retentionDays: ATTENDANCE_SNAPSHOT_RETENTION_DAYS,
    purged,
    failed,
    orphanedObjects,
  });
}
