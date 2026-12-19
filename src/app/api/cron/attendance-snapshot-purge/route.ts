import { NextRequest, NextResponse } from "next/server";
import { and, isNotNull, lt } from "drizzle-orm";
import { db } from "@/db";
import { attendanceRecords } from "@/db/schema";
import { deleteObjectFromR2 } from "@/lib/services/r2-storage.service";

export const dynamic = "force-dynamic";

/**
 * Scheduled monthly purge (intended for the 15th of each month).
 * Permanently destroys attendance snapshots from previous months / older than 45 days
 * from private R2 storage while preserving the append-only attendance ledger rows.
 */
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Cutoff: 1st of current month (purges all previous months' photos when run on the 15th)
  const now = new Date();
  const firstOfCurrentMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-01`;

  const targets = await db
    .select({ id: attendanceRecords.id, snapshotR2Key: attendanceRecords.snapshotR2Key })
    .from(attendanceRecords)
    .where(
      and(
        isNotNull(attendanceRecords.snapshotR2Key),
        lt(attendanceRecords.attendanceDate, firstOfCurrentMonth),
      ),
    );

  let purged = 0;
  let failed = 0;
  for (const row of targets) {
    if (!row.snapshotR2Key) continue;
    try {
      await deleteObjectFromR2(row.snapshotR2Key);
      await db
        .update(attendanceRecords)
        .set({ snapshotR2Key: null, snapshotPurgedAt: new Date() })
        .where(and(isNotNull(attendanceRecords.snapshotR2Key), lt(attendanceRecords.attendanceDate, firstOfCurrentMonth)));
      purged++;
    } catch {
      failed++;
    }
  }

  return NextResponse.json({
    ok: true,
    cutoffDate: firstOfCurrentMonth,
    purged,
    failed,
  });
}
