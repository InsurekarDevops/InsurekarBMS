import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { ACTIVITY_COOKIE_NAME, evaluateIdleState } from "@/lib/session-idle";

const PUBLIC_PREFIXES = ["/sign-in", "/api/webhooks", "/api/cron"];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/**
 * Authentication only.
 *
 * Every authorization decision (role, granular permission, team/deal scope)
 * happens in Server Components, Server Actions and Route Handlers against
 * PostgreSQL through `src/lib/rbac.ts`. This file intentionally does not read
 * `sessionClaims.metadata.role`:
 *
 * - those claims go stale as soon as an Admin changes a role in the app, so a
 *   claim-based block either locks out a promoted user or lets a demoted one
 *   through;
 * - the previous checks guarded `/admin/*` — a route that does not exist — and
 *   two operations reports, while the real sensitive pages (`/users`,
 *   `/permissions`, `/accounts/approvals`) have always relied on the DB guards.
 *
 * Add a rule here only when it removes work before the app boots. Anything that
 * decides *what data a user may see* belongs in rbac.ts.
 *
 * `/api/cron` is public because Vercel Cron authenticates with
 * `Authorization: Bearer $CRON_SECRET`, not a user session. Every route under
 * it validates that secret itself and answers 401/503 otherwise.
 */
export default clerkMiddleware(async (auth, req) => {
  if (!isPublicPath(req.nextUrl.pathname)) {
    await auth.protect();
  }

  /**
   * Idle timeout (server-side half).
   *
   * The browser stamps `crm_activity` on every real interaction. Checking it
   * here — before the dashboard renders — means a refresh after the idle limit
   * goes straight to /sign-in instead of painting the dashboard and then
   * bouncing from `SessionTimeout` after hydration.
   *
   * Only document GETs are checked: API downloads and Server Action POSTs must
   * still complete for a user who stepped away mid-action.
   */
  if (req.method !== "GET") return;
  if (isPublicPath(req.nextUrl.pathname)) return;
  if (req.nextUrl.pathname.startsWith("/api/")) return;
  // Prefetch must never trigger a redirect out from under the visible page.
  if (req.headers.get("next-router-prefetch") === "1") return;

  const raw = req.cookies.get(ACTIVITY_COOKIE_NAME)?.value;
  if (!raw) return;
  const lastActivity = Number(raw);
  if (!Number.isFinite(lastActivity) || lastActivity <= 0) return;

  if (evaluateIdleState(Date.now(), lastActivity).status === "expired") {
    const url = req.nextUrl.clone();
    url.pathname = "/sign-in";
    url.search = "?expired=1";
    return NextResponse.redirect(url);
  }
});

export const config = {
  matcher: ["/((?!.*\\..*|_next).*)", "/", "/(api|trpc)(.*)"],
};
