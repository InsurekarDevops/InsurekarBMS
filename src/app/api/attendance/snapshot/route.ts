import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { attendanceAccessLogs, attendanceRecords } from "@/db/schema";
import { requireSession } from "@/lib/rbac";
import { parseAttachmentKey } from "@/lib/services/attachment-access";
import { getObjectBufferFromR2, isValidR2Key } from "@/lib/services/r2-storage.service";

export const dynamic = "force-dynamic";

const RecordIdSchema = z.string().uuid();

export async function GET(req: NextRequest) {
  try {
    const session = await requireSession();
    if (
      session.role !== "admin" &&
      session.role !== "management" &&
      session.role !== "accounts"
    ) {
      throw new Error("Forbidden: Attendance snapshots require Admin, Management or Accounts access.");
    }
    const parsedId = RecordIdSchema.safeParse(req.nextUrl.searchParams.get("id"));
    if (!parsedId.success) {
      return NextResponse.json({ error: "Invalid attendance record id." }, { status: 400 });
    }

    const record = await db.query.attendanceRecords.findFirst({
      where: eq(attendanceRecords.id, parsedId.data),
      columns: { id: true, snapshotR2Key: true, snapshotPurgedAt: true },
    });

    if (!record || !record.snapshotR2Key) {
      return NextResponse.json(
        {
          error: record?.snapshotPurgedAt
            ? "Snapshot purged per 45-day retention policy."
            : "Snapshot not found.",
        },
        { status: 404 },
      );
    }

    const r2Key = record.snapshotR2Key;
    if (!isValidR2Key(r2Key) || parseAttachmentKey(r2Key)?.folder !== "attendance") {
      return NextResponse.json({ error: "Snapshot not found." }, { status: 404 });
    }

    // Log every Admin/Management snapshot view
    await db.insert(attendanceAccessLogs).values({
      actorId: session.profileId,
      action: "view_snapshot",
      attendanceRecordId: record.id,
    });

    const buffer = await getObjectBufferFromR2(r2Key);
    const contentType = r2Key.endsWith(".png") ? "image/png" : "image/jpeg";

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": "inline",
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.startsWith("Forbidden")) {
      return NextResponse.json({ error: msg }, { status: 403 });
    }
    if (msg.startsWith("Unauthorized")) {
      return NextResponse.json({ error: msg }, { status: 401 });
    }
    console.error("[attendance/snapshot] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
