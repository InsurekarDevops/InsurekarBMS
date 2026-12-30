"use server";

import { revalidatePath } from "next/cache";
import { and, count, eq, isNull, ne, or, sql } from "drizzle-orm";
import { clerkClient } from "@clerk/nextjs/server";
import { z } from "zod";
import { db } from "@/db";
import { employeeProfiles, permissionAuditLog, profiles, teams, userPermissions, userRoles } from "@/db/schema";
import { assertAdmin, assertManagementOrAdmin } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";
import {
  assertUserDeletable,
  assertUserLockChangeAllowed,
  assertUserRoleChangeAllowed,
} from "@/lib/services/user-lifecycle.service";
import { formatAuthProviderError, strongPasswordSchema } from "@/lib/password-policy";

function toAuthValidationError(err: unknown, fallback: string): Error {
  const friendly = formatAuthProviderError(err, fallback);
  return new Error(friendly.startsWith("Validation:") ? friendly : `Validation: ${friendly}`);
}

const CreateTeamSchema = z.object({
  name: z.string().trim().min(1, "Validation: Team name is required"),
  location: z.string().trim().optional().nullable(),
  leadId: z.string().uuid().optional().nullable(),
});

export async function createTeamAction(input: z.infer<typeof CreateTeamSchema>) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const parsed = CreateTeamSchema.parse(input);
    const [created] = await db
      .insert(teams)
      .values({
        name: parsed.name,
        location: parsed.location ?? undefined,
        leadId: null,
      })
      .returning({ id: teams.id });

    // Creating a team "with a lead" must run the same setup as assigning one
    // later (role + profiles.team_id + lead pointer), otherwise the lead has
    // no supervisory access. Roll the team back if that setup fails.
    if (parsed.leadId) {
      try {
        await assignTeamLead(created.id, parsed.leadId);
      } catch (err) {
        await db.delete(teams).where(eq(teams.id, created.id));
        throw err;
      }
    }

    revalidatePath("/teams");
    revalidatePath("/users");
    return created;
  });
}

/**
 * Assigning a lead must complete the setup: the user's role and
 * `profiles.team_id` are what RBAC/scopes actually read, so writing only
 * `teams.lead_id` left a "lead" who had no supervisory access. A person may
 * lead multiple branches, so other teams they already lead keep their pointer;
 * `profiles.team_id` stays their primary membership when one is already set.
 */
async function assignTeamLead(teamId: string, leadId: string): Promise<void> {
  let clerkUserId: string | null = null;

  await db.transaction(async (tx) => {
    const [team] = await tx.select({ id: teams.id }).from(teams).where(eq(teams.id, teamId));
    if (!team) throw new Error("Not Found: Team does not exist.");

    const lead = await tx.query.profiles.findFirst({
      where: eq(profiles.id, leadId),
      columns: { id: true, employmentStatus: true, isLocked: true, clerkUserId: true },
      with: { roles: { columns: { role: true } } },
    });
    if (!lead) throw new Error("Not Found: Team lead does not exist.");
    if (lead.isLocked || lead.employmentStatus === "terminated") {
      throw new Error("Validation: A locked or terminated user cannot lead a team.");
    }

    // A lead can supervise more than one branch: claim this team without
    // releasing any other team they already lead. Keep their existing home
    // team membership if they have one; only fill it when it is empty.
    await tx.update(teams).set({ leadId, updatedAt: new Date() }).where(eq(teams.id, teamId));
    await tx
      .update(profiles)
      .set({ teamId, updatedAt: new Date() })
      .where(and(eq(profiles.id, leadId), isNull(profiles.teamId)));

    // Never demote an admin/management user who happens to lead a team.
    const currentRole = lead.roles[0]?.role ?? "do";
    if (currentRole === "do") {
      // A freshly promoted lead starts from the role baseline; overrides
      // granted while they were a DO must not survive the promotion.
      await tx.delete(userPermissions).where(eq(userPermissions.userId, leadId));
      await tx.delete(userRoles).where(eq(userRoles.userId, leadId));
      await tx.insert(userRoles).values({ userId: leadId, role: "team_lead" });
      clerkUserId = lead.clerkUserId;
    }
  });

  // Clerk is outside the transaction: a metadata outage must not undo the
  // local assignment, and `user_roles` is the source of truth for RBAC.
  if (clerkUserId) {
    try {
      const clerk = await clerkClient();
      const clerkUser = await clerk.users.getUser(clerkUserId);
      await clerk.users.updateUser(clerkUserId, {
        publicMetadata: { ...clerkUser.publicMetadata, invited: true, role: "team_lead" },
      });
    } catch (err) {
      console.error("[assignTeamLead] Clerk metadata sync failed:", err);
    }
  }
}

export async function updateTeamLeadAction(input: { teamId: string; leadId: string | null }) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const teamId = z.string().uuid().parse(input.teamId);
    const leadId = input.leadId ? z.string().uuid().parse(input.leadId) : null;

    if (leadId) {
      await assignTeamLead(teamId, leadId);
    } else {
      const cleared = await db
        .update(teams)
        .set({ leadId: null, updatedAt: new Date() })
        .where(eq(teams.id, teamId))
        .returning({ id: teams.id });
      if (cleared.length === 0) throw new Error("Not Found: Team does not exist.");
    }

    revalidatePath("/teams");
    revalidatePath("/users");
    return { updated: true };
  });
}

export async function updateTeamAction(input: {
  teamId: string;
  name: string;
  location?: string | null;
}) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const parsed = z
      .object({
        teamId: z.string().uuid("Validation: Invalid team ID"),
        name: z.string().trim().min(1, "Validation: Team name is required").max(120),
        location: z.string().trim().max(160).optional().nullable(),
      })
      .parse(input);

    const updated = await db
      .update(teams)
      .set({
        name: parsed.name,
        location: parsed.location ?? "",
        updatedAt: new Date(),
      })
      .where(eq(teams.id, parsed.teamId))
      .returning({ id: teams.id });

    if (updated.length === 0) throw new Error("Not Found: Team does not exist.");

    revalidatePath("/teams");
    revalidatePath("/users");
    revalidatePath("/dashboard");
    return { updated: true };
  });
}

export async function addTeamMemberAction(input: { teamId: string; profileId: string }) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const parsed = z
      .object({
        teamId: z.string().uuid("Validation: Invalid team ID"),
        profileId: z.string().uuid("Validation: Invalid user ID"),
      })
      .parse(input);

    const [team] = await db.select({ id: teams.id }).from(teams).where(eq(teams.id, parsed.teamId));
    if (!team) throw new Error("Not Found: Team does not exist.");

    const member = await db.query.profiles.findFirst({
      where: eq(profiles.id, parsed.profileId),
      columns: { id: true, isLocked: true, employmentStatus: true },
    });
    if (!member) throw new Error("Not Found: User does not exist.");
    if (member.isLocked || member.employmentStatus === "terminated") {
      throw new Error("Validation: A locked or terminated user cannot be added to a team.");
    }

    await db
      .update(profiles)
      .set({ teamId: parsed.teamId, updatedAt: new Date() })
      .where(eq(profiles.id, parsed.profileId));

    revalidatePath("/teams");
    revalidatePath("/users");
    revalidatePath("/dashboard");
    return { added: true };
  });
}

export async function removeTeamMemberAction(input: { teamId: string; profileId: string }) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const parsed = z
      .object({
        teamId: z.string().uuid("Validation: Invalid team ID"),
        profileId: z.string().uuid("Validation: Invalid user ID"),
      })
      .parse(input);

    await db.transaction(async (tx) => {
      await tx
        .update(profiles)
        .set({ teamId: null, updatedAt: new Date() })
        .where(and(eq(profiles.id, parsed.profileId), eq(profiles.teamId, parsed.teamId)));

      // If the removed member was also this team's lead, clear the lead pointer
      // so the team never references someone who is no longer a member.
      await tx
        .update(teams)
        .set({ leadId: null, updatedAt: new Date() })
        .where(and(eq(teams.id, parsed.teamId), eq(teams.leadId, parsed.profileId)));
    });

    revalidatePath("/teams");
    revalidatePath("/users");
    revalidatePath("/dashboard");
    return { removed: true };
  });
}

export async function updateUserProfileAction(input: {
  profileId: string;
  fullName: string;
  phone?: string | null;
  designation?: string | null;
}) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const parsed = z
      .object({
        profileId: z.string().uuid("Validation: Invalid user ID"),
        fullName: z.string().trim().min(1, "Validation: Full name is required").max(160),
        phone: z.string().trim().max(40).optional().nullable(),
        designation: z.string().trim().max(120).optional().nullable(),
      })
      .parse(input);

    await db
      .update(profiles)
      .set({
        fullName: parsed.fullName,
        phone: parsed.phone || null,
        designation: parsed.designation || null,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, parsed.profileId));

    // Keep the Clerk identity display name in sync. Best-effort: the local
    // profile is authoritative, so a Clerk outage must not roll back the edit.
    const target = await db.query.profiles.findFirst({
      where: eq(profiles.id, parsed.profileId),
      columns: { clerkUserId: true },
    });
    if (target?.clerkUserId) {
      try {
        const [firstName, ...rest] = parsed.fullName.split(" ");
        await (
          await clerkClient()
        ).users.updateUser(target.clerkUserId, {
          firstName: firstName || undefined,
          lastName: rest.join(" ") || undefined,
        });
      } catch {
        // Ignore Clerk sync failures; local profile already saved.
      }
    }

    revalidatePath("/users");
    return { updated: true };
  });
}

export async function deleteTeamAction(teamId: string) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const id = z.string().uuid().parse(teamId);
    await db.transaction(async (tx) => {
      await tx.execute(sql`UPDATE public.tax_records SET team_id = NULL WHERE team_id = ${id}`);
      await tx.execute(sql`UPDATE public.deals SET team_id = NULL WHERE team_id = ${id}`);
      await tx.execute(sql`UPDATE public.profiles SET team_id = NULL WHERE team_id = ${id}`);
      await tx.execute(sql`UPDATE public.referral_leads SET assigned_team_id = NULL WHERE assigned_team_id = ${id}`);
      await tx.delete(teams).where(eq(teams.id, id));
    });
    revalidatePath("/teams");
    return { deleted: true };
  });
}

const CreateUserSchema = z.object({
  fullName: z.string().trim().min(1, "Validation: Full name is required"),
  email: z.string().trim().email("Validation: Valid email is required"),
  password: strongPasswordSchema,
  phone: z.string().trim().optional().nullable(),
  designation: z.string().trim().optional().nullable(),
  role: z.enum(["admin", "management", "team_lead", "do", "operation", "accounts"]).default("do"),
  teamId: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  /** Rehire an existing terminated profile under a new email address. */
  reuseProfileId: z.string().uuid().optional().nullable(),
});

export async function createUserAction(input: z.infer<typeof CreateUserSchema>) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const parsed = CreateUserSchema.parse(input);
    const email = parsed.email.trim().toLowerCase();

    // Reuse an existing profile for the same address (rehire or an old row
    // that was never linked to Clerk) instead of creating a duplicate email.
    const localMatches = await db.query.profiles.findMany({
      where: sql`lower(btrim(${profiles.email})) = ${email}`,
      with: { roles: { columns: { role: true } } },
    });
    const activeMatches = localMatches.filter((p) => p.employmentStatus !== "terminated");
    if (activeMatches.length > 1) {
      throw new Error(
        "Validation: More than one active profile uses this email. Fix the duplicates first.",
      );
    }

    // Rehire: a terminated employee may return under a new address. Without an
    // explicit profile id their history would be orphaned and a second profile
    // created, so require the link to be chosen by the admin.
    let rehireProfile: {
      id: string;
      email: string;
      clerkUserId: string | null;
      employmentStatus: string | null;
    } | null = null;
    if (parsed.reuseProfileId) {
      rehireProfile =
        (await db.query.profiles.findFirst({
          where: eq(profiles.id, parsed.reuseProfileId),
          columns: { id: true, email: true, clerkUserId: true, employmentStatus: true },
        })) ?? null;
      if (!rehireProfile) {
        throw new Error("Not Found: The profile selected for rehire does not exist.");
      }
      if (rehireProfile.employmentStatus !== "terminated") {
        throw new Error(
          "Validation: That profile is still active. Edit the existing user instead of rehiring.",
        );
      }
      const conflict = activeMatches.find((p) => p.id !== rehireProfile?.id);
      if (conflict) {
        throw new Error("Validation: Another active profile already uses this email.");
      }
    }

    const existingProfile = rehireProfile ?? activeMatches[0] ?? localMatches[0] ?? null;

    const clerk = await clerkClient();
    const clerkMatches = await clerk.users.getUserList({ emailAddress: [email] });
    const clerkMatch = clerkMatches.data[0] ?? null;

    // A terminated profile may still point at an old Clerk identity. Reuse it
    // only when it is the same identity; otherwise retire it so it cannot
    // re-provision itself through the invite branch of requireSession().
    let priorClerkUserId = existingProfile?.clerkUserId ?? null;
    if (rehireProfile?.clerkUserId) {
      if (clerkMatch && clerkMatch.id === rehireProfile.clerkUserId) {
        priorClerkUserId = rehireProfile.clerkUserId;
      } else {
        const staleClerkId = rehireProfile.clerkUserId;
        priorClerkUserId = null;
        try {
          await clerk.users.deleteUser(staleClerkId);
        } catch (cleanupErr) {
          console.error("[createUserAction] Could not retire the old Clerk identity:", cleanupErr);
          await clerk.users
            .updateUser(staleClerkId, {
              publicMetadata: { invited: false },
            })
            .catch(() => undefined);
        }
      }
    }

    if (priorClerkUserId && clerkMatch && priorClerkUserId !== clerkMatch.id) {
      throw new Error(
        "Validation: This email is already associated with another account. Resolve the duplicate first.",
      );
    }
    if (clerkMatch) {
      const linked = await db.query.profiles.findFirst({
        where: eq(profiles.clerkUserId, clerkMatch.id),
        columns: { id: true },
      });
      if (linked && linked.id !== existingProfile?.id) {
        throw new Error("Validation: This email is already linked to another user profile.");
      }
    }

    let clerkUserId = priorClerkUserId ?? clerkMatch?.id ?? null;
    let createdClerkUserId: string | null = null;

    // `invited` is only writable with the Clerk secret key, so it is our proof
    // that an Admin created this account. requireSession() and the webhook both
    // refuse to provision anyone without it.
    const inviteMetadata = {
      ...(clerkMatch?.publicMetadata ?? {}),
      invited: true,
      role: parsed.role,
    };

    try {
      if (!clerkUserId) {
        const [firstName, ...rest] = parsed.fullName.split(" ");
        const createdClerk = await clerk.users.createUser({
          emailAddress: [email],
          firstName: firstName || undefined,
          lastName: rest.join(" ") || undefined,
          password: parsed.password,
          publicMetadata: inviteMetadata,
        });
        clerkUserId = createdClerk.id;
        createdClerkUserId = createdClerk.id;
      } else {
        await clerk.users.updateUser(clerkUserId, {
          password: parsed.password,
          publicMetadata: inviteMetadata,
        });
      }
    } catch (err) {
      throw toAuthValidationError(
        err,
        "Unable to set user password. Please choose a different password that meets all requirements.",
      );
    }

    // The Clerk webhook may have created the row already (createUser fires
    // user.created asynchronously), so upsert instead of blind insert.
    const linked = await db.query.profiles.findFirst({
      where: eq(profiles.clerkUserId, clerkUserId),
      columns: { id: true },
    });

    // The webhook can provision a fresh row for this brand-new identity before
    // the rehire write lands. Keep the historical profile and drop the
    // duplicate, otherwise the unique clerk_user_id index rejects the update.
    if (linked && existingProfile && linked.id !== existingProfile.id) {
      try {
        await db.delete(profiles).where(eq(profiles.id, linked.id));
      } catch (dupErr) {
        console.error("[createUserAction] Could not remove duplicate webhook row:", dupErr);
      }
    }

    const newId = existingProfile?.id ?? linked?.id ?? crypto.randomUUID();

    try {
      // Profile + role must land together: a silent role-insert failure used to
      // leave an "admin" with no role row (provisioned as `do` by default).
      await db.transaction(async (tx) => {
        if (existingProfile || linked) {
          const reactivating = existingProfile?.employmentStatus === "terminated";
          await tx
            .update(profiles)
            .set({
              clerkUserId,
              email,
              fullName: parsed.fullName,
              phone: parsed.phone ?? null,
              designation: parsed.designation ?? null,
              teamId: parsed.teamId ?? null,
              branchId: parsed.branchId ?? null,
              ...(reactivating ? { employmentStatus: "active", isLocked: false } : {}),
              updatedAt: new Date(),
            })
            .where(eq(profiles.id, newId));
        } else {
          await tx.insert(profiles).values({
            id: newId,
            clerkUserId,
            email,
            fullName: parsed.fullName,
            phone: parsed.phone ?? null,
            designation: parsed.designation ?? null,
            teamId: parsed.teamId ?? null,
            branchId: parsed.branchId ?? null,
            employmentStatus: "active",
          });
        }

        // One role per user: replace rather than accumulate. Permissions are
        // reset too, so a rehired profile cannot inherit old DO/lead grants.
        await tx.delete(userPermissions).where(eq(userPermissions.userId, newId));
        await tx.delete(userRoles).where(eq(userRoles.userId, newId));
        await tx.insert(userRoles).values({
          userId: newId,
          role: parsed.role,
        });

        // Auto-create HRMS employee profile with a generated employee code if missing
        const existingEmp = await tx.query.employeeProfiles.findFirst({
          where: eq(employeeProfiles.profileId, newId),
          columns: { id: true },
        });
        if (!existingEmp) {
          await tx.insert(employeeProfiles).values({
            profileId: newId,
            employeeCode: `EMP-${newId.slice(0, 8).toUpperCase()}`,
          });
        }
      });
    } catch (err) {
      // Do not leave an invited Clerk identity behind for a user we failed to
      // create — it could provision itself on first sign-in.
      if (createdClerkUserId) {
        await clerk.users.deleteUser(createdClerkUserId).catch((cleanupErr) => {
          console.error("[createUserAction] Clerk rollback failed:", cleanupErr);
        });
      }
      throw err;
    }

    // keep the team lead pointer in step with the role/team assignment
    await syncTeamLeadForProfile(newId, parsed.role, parsed.teamId ?? null);

    revalidatePath("/users");
    revalidatePath("/teams");
    return { id: newId };
  });
}

/**
 * `teams.lead_id` is the source of truth for supervisory scopes (targets,
 * review queue, deal `team_lead_id`). Assigning the `team_lead` role used to
 * only touch `profiles.team_id`, so the lead was never recognised.
 */
async function syncTeamLeadForProfile(
  profileId: string,
  role: "admin" | "management" | "team_lead" | "do" | "operation" | "accounts",
  teamId: string | null,
): Promise<void> {
  if (role === "team_lead") {
    // Assigning a lead to a team claims that team without releasing any other
    // branch they already lead. A lead with no home team keeps existing
    // pointers as-is instead of losing every supervisory scope.
    if (teamId) {
      await db
        .update(teams)
        .set({ leadId: profileId, updatedAt: new Date() })
        .where(eq(teams.id, teamId));
    }
    return;
  }
  // Demoted: they can no longer be the lead of any team.
  await db
    .update(teams)
    .set({ leadId: null, updatedAt: new Date() })
    .where(eq(teams.leadId, profileId));
}

const UpdateUserSchema = z.object({
  userId: z.string().uuid("Validation: Invalid user ID"),
  role: z.enum(["admin", "management", "team_lead", "do", "operation", "accounts"]).optional(),
  teamId: z.string().uuid("Validation: Invalid team ID").optional().nullable(),
  branchId: z.string().uuid("Validation: Invalid branch ID").optional().nullable(),
  isLocked: z.boolean().optional(),
});

/** Admins that can actually sign in: locked/terminated rows never count. */
async function getActiveAdminCount(): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(userRoles)
    .innerJoin(profiles, eq(profiles.id, userRoles.userId))
    .where(
      and(
        eq(userRoles.role, "admin"),
        eq(profiles.isLocked, false),
        or(isNull(profiles.employmentStatus), ne(profiles.employmentStatus, "terminated")),
      ),
    );
  return Number(row?.total ?? 0);
}

export async function updateUserAction(input: {
  userId: string;
  role?: "admin" | "management" | "team_lead" | "do" | "operation" | "accounts";
  teamId?: string | null;
  branchId?: string | null;
  isLocked?: boolean;
}) {
  return safeActionHandler(async () => {
    const session = await assertAdmin();
    const parsed = UpdateUserSchema.parse(input);

    const target = await db.query.profiles.findFirst({
      where: eq(profiles.id, parsed.userId),
      columns: { id: true, isLocked: true, clerkUserId: true, teamId: true },
      with: { roles: { columns: { role: true } } },
    });
    if (!target) {
      throw new Error("Not Found: User does not exist.");
    }

    const targetIsAdmin = target.roles.some((r) => r.role === "admin");
    const needsAdminCount =
      (parsed.role !== undefined && targetIsAdmin) || (parsed.isLocked === true && targetIsAdmin);
    const activeAdminCount = needsAdminCount ? await getActiveAdminCount() : 0;

    if (parsed.role !== undefined) {
      assertUserRoleChangeAllowed({
        actorProfileId: session.profileId,
        targetProfileId: parsed.userId,
        targetIsAdmin,
        nextRole: parsed.role,
        activeAdminCount,
      });
    }
    if (parsed.isLocked !== undefined) {
      assertUserLockChangeAllowed({
        actorProfileId: session.profileId,
        targetProfileId: parsed.userId,
        targetIsAdmin,
        nextLocked: parsed.isLocked,
        activeAdminCount,
      });
    }

    // Profile, role and lead pointer must land together. Two separate
    // statements without a transaction could leave a user with no role row,
    // which `resolvePrimaryRole()` silently treats as `do`.
    await db.transaction(async (tx) => {
      if (
        parsed.teamId !== undefined ||
        parsed.branchId !== undefined ||
        parsed.isLocked !== undefined
      ) {
        await tx
          .update(profiles)
          .set({
            ...(parsed.teamId !== undefined ? { teamId: parsed.teamId } : {}),
            ...(parsed.branchId !== undefined ? { branchId: parsed.branchId } : {}),
            ...(parsed.isLocked !== undefined ? { isLocked: parsed.isLocked } : {}),
            updatedAt: new Date(),
          })
          .where(eq(profiles.id, parsed.userId));
      }
      if (parsed.role !== undefined) {
        // Replace instead of upsert: `user_roles` is unique per user (migration
        // 0033), and an `onConflictDoUpdate` on `user_id` alone used to throw on
        // every role change because no such constraint existed.
        await tx.delete(userRoles).where(eq(userRoles.userId, parsed.userId));
        await tx.insert(userRoles).values({ userId: parsed.userId, role: parsed.role });

        // A role change starts from that role's baseline. Keeping explicit
        // grants from the previous role is how a demoted Team Lead retained
        // "full" accounts access.
        await tx.delete(userPermissions).where(eq(userPermissions.userId, parsed.userId));
        await tx.insert(permissionAuditLog).values({
          targetUserId: parsed.userId,
          userAffected: parsed.userId,
          changedBy: session.profileId,
          changeType: "permissions_reset_on_role_change",
          details: { role: parsed.role },
        });
      }
      // A locked user cannot supervise: drop every team pointer aimed at them.
      if (parsed.isLocked === true) {
        await tx
          .update(teams)
          .set({ leadId: null, updatedAt: new Date() })
          .where(eq(teams.leadId, parsed.userId));
      }
    });

    if (parsed.role !== undefined) {
      // Keep Clerk metadata in step so a re-provision (JIT) cannot restore an
      // old, more privileged role.
      if (target.clerkUserId) {
        try {
          const clerk = await clerkClient();
          const clerkUser = await clerk.users.getUser(target.clerkUserId);
          await clerk.users.updateUser(target.clerkUserId, {
            publicMetadata: {
              ...clerkUser.publicMetadata,
              invited: true,
              role: parsed.role,
            },
          });
        } catch (err) {
          console.error("[updateUserAction] Clerk metadata sync failed:", err);
        }
      }
    }

    // Keep `teams.lead_id` in step: role demotions must release the lead slot,
    // and promoting/moving a team lead must claim it. A lock already cleared
    // every pointer above, so it must never re-claim one.
    if (parsed.isLocked !== true && (parsed.role !== undefined || parsed.teamId !== undefined)) {
      const targetRole = parsed.role ?? target.roles[0]?.role ?? "do";
      const targetTeamId = parsed.teamId !== undefined ? parsed.teamId : target.teamId;
      await syncTeamLeadForProfile(parsed.userId, targetRole, targetTeamId);
    }

    revalidatePath("/users");
    revalidatePath("/teams");
    return { updated: true };
  });
}

const ResetUserPasswordSchema = z.object({
  userId: z.string().uuid("Validation: Invalid user ID"),
  newPassword: strongPasswordSchema,
});

export async function resetUserPasswordAction(input: z.infer<typeof ResetUserPasswordSchema>) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const parsed = ResetUserPasswordSchema.parse(input);

    const target = await db.query.profiles.findFirst({
      where: eq(profiles.id, parsed.userId),
      with: { roles: { columns: { role: true } } },
    });
    if (!target) {
      throw new Error("Validation: User not found.");
    }
    const targetRole = target.roles[0]?.role ?? "do";

    const clerk = await clerkClient();
    let clerkUserId = target.clerkUserId;

    try {
      if (!clerkUserId) {
        const existing = await clerk.users.getUserList({
          emailAddress: [target.email],
        });
        const found = existing.data[0];
        if (found) {
          // Duplicate local emails must never let a reset change someone
          // else's Clerk password.
          const linkedProfile = await db.query.profiles.findFirst({
            where: eq(profiles.clerkUserId, found.id),
            columns: { id: true },
          });
          if (linkedProfile && linkedProfile.id !== target.id) {
            throw new Error(
              "Validation: This email is already linked to another user. Fix the duplicate profile first.",
            );
          }
          clerkUserId = found.id;
          await clerk.users.updateUser(found.id, {
            password: parsed.newPassword,
            signOutOfOtherSessions: true,
            publicMetadata: {
              ...(found.publicMetadata ?? {}),
              invited: true,
              role: targetRole,
            },
          });
        } else {
          const [firstName, ...rest] = (target.fullName || target.email).split(" ");
          const createdClerk = await clerk.users.createUser({
            emailAddress: [target.email],
            firstName: firstName || undefined,
            lastName: rest.join(" ") || undefined,
            password: parsed.newPassword,
            publicMetadata: { invited: true, role: targetRole },
          });
          clerkUserId = createdClerk.id;
        }
      } else {
        await clerk.users.updateUser(clerkUserId, {
          password: parsed.newPassword,
          signOutOfOtherSessions: true,
        });
      }
    } catch (err) {
      throw toAuthValidationError(
        err,
        "Unable to update password. Please choose a different password that meets all requirements.",
      );
    }

    await db
      .update(profiles)
      .set({ clerkUserId, mustResetPassword: false, updatedAt: new Date() })
      .where(eq(profiles.id, target.id));

    revalidatePath("/users");
    return { reset: true };
  });
}

/**
 * Revokes a user's access ("delete" in this Clerk-backed architecture).
 * Financial and audit history is intentionally retained: the profile is
 * soft-disabled (isLocked + terminated) and the Clerk identity is removed.
 * Mirrors the `user.deleted` webhook so behaviour is identical either way.
 */
export async function deleteUserAction(userId: string) {
  return safeActionHandler(async () => {
    const session = await assertAdmin();
    const targetId = z.string().uuid().parse(userId);

    const target = await db.query.profiles.findFirst({
      where: eq(profiles.id, targetId),
    });
    if (!target) {
      throw new Error("Validation: User not found.");
    }

    const [targetAdminRow] = await db
      .select({ total: count() })
      .from(userRoles)
      .where(eq(userRoles.userId, targetId));

    assertUserDeletable({
      actorProfileId: session.profileId,
      targetProfileId: targetId,
      targetIsAdmin: Number(targetAdminRow?.total ?? 0) > 0,
      adminCount: await getActiveAdminCount(),
    });

    if (target.clerkUserId) {
      try {
        await (await clerkClient()).users.deleteUser(target.clerkUserId);
      } catch (err) {
        // Never delete the local profile while the Clerk identity survives:
        // JIT would recreate it from the `invited` metadata on the next sign-in.
        console.error("[deleteUserAction] Clerk deletion failed:", err);
        throw new Error(
          "Validation: Could not revoke the authentication identity. The user was not deleted; please try again shortly.",
        );
      }
    }

    // A revoked lead must not keep supervising: clear every team pointer before
    // the profile row disappears or is soft-disabled.
    await db
      .update(teams)
      .set({ leadId: null, updatedAt: new Date() })
      .where(eq(teams.leadId, targetId));

    try {
      await db.delete(profiles).where(eq(profiles.id, targetId));
    } catch {
      // Historical deals/clients reference this profile via ON DELETE RESTRICT;
      // soft-disable and unlink Clerk identity so it disappears from active Users.
      await db
        .update(profiles)
        .set({
          clerkUserId: null,
          isLocked: true,
          employmentStatus: "terminated",
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, targetId));
    }

    revalidatePath("/users");
    revalidatePath("/teams");
    revalidatePath("/review");
    revalidatePath("/targets");
    return { deleted: true as const, userId: targetId };
  });
}
