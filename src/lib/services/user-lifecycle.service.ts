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
