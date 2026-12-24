import { NextResponse } from "next/server";
import { lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { permissionAuditLog } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cutoff = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000);
  const cutoffIso = cutoff.toISOString();
  await Promise.all([
    db.execute(sql`DELETE FROM public.activity_log WHERE created_at < ${cutoffIso}::timestamptz`),
    db.delete(permissionAuditLog).where(lt(permissionAuditLog.createdAt, cutoff)),
  ]);

  return NextResponse.json({
    ok: true,
    cutoff: cutoff.toISOString(),
    retentionDays: 45,
  });
}
