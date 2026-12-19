export type LifecycleRole = "admin" | "management" | "team_lead" | "do" | "operation" | "accounts";

export interface UserRoleChangeGuardInput {
  actorProfileId: string;
  targetProfileId: string;
  targetIsAdmin: boolean;
  nextRole: LifecycleRole;
  activeAdminCount: number;
}

/**
 * A role change is the easiest way to lock the BMS out of its own admin area.
 * Self-changes are refused (another admin must do it) and the last *active*
 * admin can never be demoted — locked/terminated admins do not count.
 */
export function assertUserRoleChangeAllowed(input: UserRoleChangeGuardInput): void {
  if (input.actorProfileId === input.targetProfileId) {
    throw new Error("Forbidden: You cannot change your own role. Ask another admin to do it.");
  }
  if (input.targetIsAdmin && input.nextRole !== "admin" && input.activeAdminCount <= 1) {
    throw new Error(
      "Validation: Cannot demote the last active admin. Promote another admin first.",
    );
  }
}

export interface UserLockChangeGuardInput {
  actorProfileId: string;
  targetProfileId: string;
  targetIsAdmin: boolean;
  nextLocked: boolean;
  activeAdminCount: number;
}

/** Self-lock and locking the final active admin are both irreversible foot-guns. */
export function assertUserLockChangeAllowed(input: UserLockChangeGuardInput): void {
  if (!input.nextLocked) return;
  if (input.actorProfileId === input.targetProfileId) {
    throw new Error("Forbidden: You cannot lock your own account.");
  }
  if (input.targetIsAdmin && input.activeAdminCount <= 1) {
    throw new Error("Validation: Cannot lock the last active admin. Promote another admin first.");
  }
}

export interface UserDeletionGuardInput {
  actorProfileId: string;
  targetProfileId: string;
  targetIsAdmin: boolean;
  adminCount: number;
}

/**
 * Refuses the two irreversible RBAC foot-guns before any database write:
 * self-deletion and removing the final admin. Pure so it can be unit tested
 * without touching PostgreSQL.
 */
export function assertUserDeletable(input: UserDeletionGuardInput): void {
  if (input.actorProfileId === input.targetProfileId) {
    throw new Error("Forbidden: You cannot delete your own account.");
  }
  if (input.targetIsAdmin && input.adminCount <= 1) {
    throw new Error(
      "Validation: Cannot delete the last remaining admin. Promote another admin first.",
    );
  }
}
