import "server-only";
import { cache } from "react";
import { auth, currentUser } from "@clerk/nextjs/server";
import { and, eq, inArray } from "drizzle-orm";
import { db, withDbRetry } from "@/db";
import { profiles, teams, userPermissions, userRoles } from "@/db/schema";
import { levelAllows, PERM_DEFS, type AccessLevel, type PermAction } from "@/lib/permissions";

export type UserRole =
  | "admin"
  | "management"
  | "team_lead"
  | "do"
  | "operation"
  | "accounts";

export interface AuthenticatedSession {
  clerkUserId: string;
  profileId: string;
  role: UserRole;
  teamId: string | null;
  email: string;
  fullName: string;
}

export interface ServerVisibilityScope {
  all: boolean;
  role: UserRole;
  profileId: string;
  teamId: string | null;
  /** Team IDs led by this user when role === 'team_lead' */
  ledTeamIds: string[];
}

const SESSION_PROFILE_QUERY = {
  columns: {
    id: true,
    clerkUserId: true,
    email: true,
    fullName: true,
    teamId: true,
    isLocked: true,
  },
  with: {
    roles: {
      columns: { role: true },
    },
  },
} as const;

const USER_ROLES = [
  "admin",
  "management",
  "team_lead",
  "do",
  "operation",
  "accounts",
] as const;

/**
 * Highest-privilege wins. A user should only ever have one role row (the DB
 * enforces that since migration 0033), but if legacy rows slip through we must
 * never pick "whichever Postgres returned first" for an authorization decision.
 */
const ROLE_PRECEDENCE: readonly UserRole[] = [
  "admin",
  "management",
  "accounts",
  "operation",
  "team_lead",
  "do",
];

function resolvePrimaryRole(roles: { role: string }[] | undefined): UserRole {
  const present = new Set(roles?.map((r) => r.role));
  return ROLE_PRECEDENCE.find((role) => present.has(role)) ?? "do";
}

function isUserRole(value: unknown): value is UserRole {
  return typeof value === "string" && (USER_ROLES as readonly string[]).includes(value);
}

/**
 * Resolves the authenticated Clerk session against PostgreSQL directly
 * (never trusting stale JWT claims alone for high-risk actions) with a
 * Just-In-Time (JIT) profile lookup/upsert to eliminate Svix webhook races.
 * Wrapped in React `cache` so layout + page components share one DB read per request.
 */
export const requireSession = cache(async (): Promise<AuthenticatedSession> => {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Unauthorized: Authentication required");
  }

  // Supavisor occasionally drops a fresh connection; retry instead of letting
  // a transient pooler hiccup bubble up as an authentication failure (which
  // redirected users back to /sign-in).
  let profile = await withDbRetry(
    () =>
      db.query.profiles.findFirst({
        where: eq(profiles.clerkUserId, userId),
        ...SESSION_PROFILE_QUERY,
      }),
    { label: "session.profile" },
  );

  // JIT fallback if the Svix webhook hasn't created/linked the profile yet.
  if (!profile) {
    const clerkUser = await currentUser();
    const primaryEmail = clerkUser?.emailAddresses?.[0];
    const email = primaryEmail?.emailAddress?.trim().toLowerCase();
    if (!email) {
      throw new Error("Unauthorized: User email not found in session");
    }

    // Linking an existing employee record by email is only safe once Clerk has
    // verified the address. Otherwise anyone could sign up with a colleague's
    // email and inherit that profile's role, team and deal history.
    const emailVerified = primaryEmail?.verification?.status === "verified";

    const byEmail = await withDbRetry(() =>
      db.query.profiles.findMany({
        where: eq(profiles.email, email),
        limit: 2,
        ...SESSION_PROFILE_QUERY,
      }),
    );

    if (byEmail.length > 0) {
      if (!emailVerified) {
        throw new Error("Forbidden: Verify your email address in Clerk before signing in.");
      }
      if (byEmail.length > 1) {
        console.error(
          `[requireSession] ${byEmail.length} profiles share the email ${email}; refusing to guess.`,
        );
        throw new Error(
          "Forbidden: Your email matches more than one employee record. Ask an administrator to fix your profile.",
        );
      }

      const existingByEmail = byEmail[0];
      await withDbRetry(() =>
        db
          .update(profiles)
          .set({ clerkUserId: userId, updatedAt: new Date() })
          .where(eq(profiles.id, existingByEmail.id)),
      );
      profile = { ...existingByEmail, clerkUserId: userId };
    } else {
      // Invite-only provisioning. A profile is created by an Admin through
      // createUserAction (which tags the Clerk user `invited: true`) or by the
      // Clerk backend API. A stranger who self-signs-up gets no account at all
      // instead of an automatic "DO" profile with data access.
      const metadata = (clerkUser?.publicMetadata ?? {}) as {
        invited?: boolean;
        role?: string;
      };
      if (metadata.invited !== true) {
        throw new Error(
          "Forbidden: Your account has not been provisioned. Ask an administrator to create your user.",
        );
      }

      const newProfileId = crypto.randomUUID();
      const fullName =
        [clerkUser?.firstName, clerkUser?.lastName].filter(Boolean).join(" ") || email;
      await withDbRetry(() =>
        db.insert(profiles).values({
          id: newProfileId,
          clerkUserId: userId,
          email,
          fullName,
        }),
      );
      await withDbRetry(() =>
        db.insert(userRoles).values({
          userId: newProfileId,
          role: isUserRole(metadata.role) ? metadata.role : "do",
        }),
      );
      profile = await withDbRetry(() =>
        db.query.profiles.findFirst({
          where: eq(profiles.id, newProfileId),
          ...SESSION_PROFILE_QUERY,
        }),
      );
    }
  }

  if (!profile) {
    throw new Error("Unauthorized: Profile record could not be resolved");
  }

  if (profile.isLocked) {
    throw new Error("Forbidden: Your account has been locked by an administrator.");
  }

  const primaryRole = resolvePrimaryRole(profile.roles);

  return {
    clerkUserId: userId,
    profileId: profile.id,
    role: primaryRole,
    teamId: profile.teamId ?? null,
    email: profile.email,
    fullName: profile.fullName,
  };
});

/** 1. Admin only (user CRUD, team CRUD, permissions, master data deletion) */
export async function assertAdmin(): Promise<AuthenticatedSession> {
  const session = await requireSession();
  if (session.role !== "admin") {
    throw new Error("Forbidden: Super Admin access required");
  }
  return session;
}

/**
 * Enforces the client's strict Master Data rule:
 * Management CANNOT delete master data (insurance companies, types, deal stages, lead sources).
 */
export async function assertCanDeleteMasterData(): Promise<AuthenticatedSession> {
  const session = await requireSession();
  if (session.role !== "admin") {
    throw new Error("Forbidden: Management and subordinate roles cannot delete master data.");
  }
  return session;
}

/** 2. Admin or Management (reports, income analytics, global dashboards, referral bulk upload & partner assign) */
export async function assertManagementOrAdmin(): Promise<AuthenticatedSession> {
  const session = await requireSession();
  if (session.role !== "admin" && session.role !== "management") {
    throw new Error("Forbidden: Management or Admin access required");
  }
  return session;
}

/** 2b. Admin, Management, or Accounts (Accounts & HRMS sections) */
export async function assertAccountsOrAbove(): Promise<AuthenticatedSession> {
  const session = await requireSession();
  if (
    session.role !== "admin" &&
    session.role !== "management" &&
    session.role !== "accounts"
  ) {
    throw new Error("Forbidden: Accounts, Management, or Admin access required");
  }
  return session;
}

/** 2c. Admin, Management, or Operation (Operations Dept & Service Desk sections) */
export async function assertOperationsOrAbove(): Promise<AuthenticatedSession> {
  const session = await requireSession();
  if (
    session.role !== "admin" &&
    session.role !== "management" &&
    session.role !== "operation"
  ) {
    throw new Error("Forbidden: Operations, Management, or Admin access required");
  }
  return session;
}

/**
 * 3. Team Lead or above (scoped strictly to own team when role === 'team_lead')
 */
export async function assertTeamLeadOrAbove(targetTeamId?: string): Promise<AuthenticatedSession> {
  const session = await requireSession();
  if (session.role === "admin" || session.role === "management") {
    return session;
  }
  if (session.role === "team_lead") {
    if (targetTeamId) {
      // `teams.lead_id` is the only authority. Merely belonging to a team does
      // not grant supervisory access to it.
      const ledTeam = await db.query.teams.findFirst({
        where: and(eq(teams.leadId, session.profileId), eq(teams.id, targetTeamId)),
        columns: { id: true },
      });
      if (!ledTeam) {
        throw new Error("Forbidden: Team Leads may only access or assign within the teams they lead.");
      }
    }
    return session;
  }
  throw new Error("Forbidden: Supervisory access required");
}

/**
 * 4. Supervisory action on a specific employee.
 * Admin/Management are unrestricted; Team Leads may only act on themselves or
 * employees in the team they lead. Enforces team scope where the plain
 * `assertTeamLeadOrAbove()` guard does not receive a team id.
 */
export async function assertCanManageEmployee(
  targetProfileId: string,
): Promise<AuthenticatedSession> {
  const session = await requireSession();
  if (session.role === "admin" || session.role === "management") {
    return session;
  }
  if (session.role !== "team_lead") {
    throw new Error("Forbidden: Supervisory access required");
  }
  if (targetProfileId === session.profileId) {
    return session;
  }

  const target = await db.query.profiles.findFirst({
    where: eq(profiles.id, targetProfileId),
    columns: { teamId: true },
  });
  if (!target) {
    throw new Error("Not Found: Employee does not exist.");
  }
  if (!target.teamId) {
    throw new Error("Forbidden: Team Leads may only manage employees in their own team.");
  }
  return assertTeamLeadOrAbove(target.teamId);
}

function defaultLevelForRole(role: UserRole, key: string): AccessLevel {
  if (role === "accounts") {
    if (
      key.startsWith("accounts.") ||
      key.startsWith("hrms.") ||
      key === "admin.payroll" ||
      key === "admin.expenses" ||
      key === "operations.expenses"
    ) {
      return "full";
    }
    return "none";
  }
  if (role === "operation") {
    if (key.startsWith("operations.")) {
      return "full";
    }
    if (key === "hrms.attendance") {
      return "add";
    }
  }
  return PERM_DEFS[key]?.defaultLevel ?? "none";
}

/**
 * Resolves the authoritative server-side visibility scope for Drizzle DAL queries.
 */
export async function getServerVisibilityScope(): Promise<ServerVisibilityScope> {
  const session = await requireSession();

  if (session.role === "admin" || session.role === "management") {
    return {
      all: true,
      role: session.role,
      profileId: session.profileId,
      teamId: session.teamId,
      ledTeamIds: [],
    };
  }

  if (session.role === "accounts" || session.role === "operation") {
    return {
      all: false,
      role: session.role,
      profileId: session.profileId,
      teamId: session.teamId,
      ledTeamIds: [],
    };
  }

  if (session.role === "team_lead") {
    // Only teams this user actually leads. A `team_lead` role with no
    // `teams.lead_id` row has no team-wide visibility; they fall back to their
    // own assignments, exactly like a DO.
    const ledTeams = await db.query.teams.findMany({
      where: eq(teams.leadId, session.profileId),
      columns: { id: true },
    });

    return {
      all: false,
      role: "team_lead",
      profileId: session.profileId,
      teamId: session.teamId,
      ledTeamIds: ledTeams.map((t) => t.id),
    };
  }

  return {
    all: false,
    role: "do",
    profileId: session.profileId,
    teamId: session.teamId,
    ledTeamIds: [],
  };
}

/**
 * Visibility scope for company-wide sections the Accounts role works in
 * (HRMS, Accounts and Dashboard). Accounts sees every user, employee and
 * financial row there, while other modules keep the normal scoped visibility.
 */
export async function getServerVisibilityScopeForAccountsSections(): Promise<ServerVisibilityScope> {
  const scope = await getServerVisibilityScope();
  if (scope.role === "accounts") {
    return { ...scope, all: true };
  }
  return scope;
}

/**
 * Resolves a granular permission key server-side. Admin/Management always have
 * full access. Everything else is deny-by-default: without an explicit grant in
 * the permission matrix a Team Lead/DO gets "none", except for keys that declare
 * a permissive `defaultLevel` (e.g. the deal pipeline, which DOs work in daily).
 */
export const getPermissionLevel = cache(async (key: string): Promise<AccessLevel> => {
  const session = await requireSession();

  if (session.role === "admin" || session.role === "management") {
    return "full";
  }

  const row = await withDbRetry(() =>
    db.query.userPermissions.findFirst({
      where: and(eq(userPermissions.userId, session.profileId), eq(userPermissions.permKey, key)),
      columns: { level: true },
    }),
  );

  if (row?.level) {
    return row.level as AccessLevel;
  }

  return defaultLevelForRole(session.role, key);
});

/**
 * Resolves many granular permission keys in a single round-trip. The dashboard
 * shell needs ~10 keys on every navigation; issuing one query per key meant ten
 * extra trips to the pooler before the page could render.
 */
export const getPermissionLevels = cache(
  async (keys: readonly string[]): Promise<Record<string, AccessLevel>> => {
    const session = await requireSession();
    const levels: Record<string, AccessLevel> = {};

    if (session.role === "admin" || session.role === "management") {
      for (const key of keys) levels[key] = "full";
      return levels;
    }

    const rows = await withDbRetry(
      () =>
        db
          .select({ permKey: userPermissions.permKey, level: userPermissions.level })
          .from(userPermissions)
          .where(
            and(
              eq(userPermissions.userId, session.profileId),
              inArray(userPermissions.permKey, [...keys]),
            ),
          ),
      { label: "permission-levels" },
    );

    const stored = new Map(rows.map((row) => [row.permKey, row.level as AccessLevel]));
    for (const key of keys) {
      levels[key] = stored.get(key) ?? defaultLevelForRole(session.role, key);
    }
    return levels;
  },
);

/**
 * Throws unless the signed-in user may perform `action` on the given
 * granular permission key (for example "deals.pipeline").
 */
export async function assertPermission(
  key: string,
  action: PermAction = "view",
): Promise<AuthenticatedSession> {
  const session = await requireSession();
  const level = await getPermissionLevel(key);
  if (!levelAllows(level, action)) {
    throw new Error(`Forbidden: You do not have ${action} access to ${key}.`);
  }
  return session;
}
