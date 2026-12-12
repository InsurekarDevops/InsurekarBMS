import { NextResponse } from "next/server";
import { getNotificationFeed } from "@/db/queries/notifications.queries";
import { getServerVisibilityScope } from "@/lib/rbac";
import { clientKey, hit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Live notification feed for the bell. Derived on each request from the same
 * tables the pages render, so it can never drift from the underlying records.
 */
export async function GET(req: Request) {
  const limit = hit(`notifications:${clientKey(req)}`, 120, 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { items: [], generatedAt: new Date().toISOString() },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  try {
    const scope = await getServerVisibilityScope();
    const items = await getNotificationFeed(scope);
    return NextResponse.json(
      { items, generatedAt: new Date().toISOString() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[notifications] feed failed:", error);
    return NextResponse.json({ error: "Unable to load notifications." }, { status: 500 });
  }
}
