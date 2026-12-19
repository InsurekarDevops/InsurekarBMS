import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { attendanceAccessLogs, attendanceRecords } from "@/db/schema";
import { assertManagementOrAdmin } from "@/lib/rbac";
import { getObjectBufferFromR2 } from "@/lib/services/r2-storage.service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = await assertManagementOrAdmin();
    const id = req.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Missing attendance record id" }, { status: 400 });
    }

    const record = await db.query.attendanceRecords.findFirst({
      where: eq(attendanceRecords.id, id),
      columns: { id: true, snapshotR2Key: true, snapshotPurgedAt: true },
    });

    if (!record || !record.snapshotR2Key) {
      return NextResponse.json(
        { error: record?.snapshotPurgedAt ? "Snapshot purged per 45-day retention policy." : "Snapshot not found." },
        { status: 404 },
      );
    }

    // Log every Admin/Management snapshot view
    await db.insert(attendanceAccessLogs).values({
      actorId: session.profileId,
      action: "view_snapshot",
      attendanceRecordId: record.id,
    });

    const buffer = await getObjectBufferFromR2(record.snapshotR2Key);
    const contentType = record.snapshotR2Key.endsWith(".png") ? "image/png" : "image/jpeg";

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unauthorized";
    const status = msg.startsWith("Forbidden") ? 403 : msg.startsWith("Unauthorized") ? 401 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
