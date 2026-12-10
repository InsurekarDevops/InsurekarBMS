import { clerkMiddleware } from "@clerk/nextjs/server";

const PUBLIC_PREFIXES = ["/sign-in", "/sign-up", "/api/webhooks"];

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
 */
export default clerkMiddleware(async (auth, req) => {
  if (!isPublicPath(req.nextUrl.pathname)) {
    await auth.protect();
  }
});

export const config = {
  matcher: ["/((?!.*\\..*|_next).*)", "/", "/(api|trpc)(.*)"],
};
