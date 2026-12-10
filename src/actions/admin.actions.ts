"use server";

import { revalidatePath } from "next/cache";
import { count, eq } from "drizzle-orm";
import { clerkClient } from "@clerk/nextjs/server";
import { z } from "zod";
import { db } from "@/db";
import { profiles, teams, userRoles } from "@/db/schema";
import { assertAdmin, assertManagementOrAdmin } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";
import { assertUserDeletable } from "@/lib/services/user-lifecycle.service";

function toClerkValidationError(err: unknown, fallback: string): Error {
  const clerkErr = err as {
    clerkError?: boolean;
    errors?: Array<{ longMessage?: string; message?: string }>;
  };
  const msg = clerkErr?.errors?.[0]?.longMessage || clerkErr?.errors?.[0]?.message;
  if (clerkErr?.clerkError && msg) {
    return new Error(`Validation: ${msg}`);
  }
  return err instanceof Error ? err : new Error(fallback);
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
        leadId: parsed.leadId ?? null,
      })
      .returning({ id: teams.id });
    revalidatePath("/teams");
    return created;
  });
}

export async function updateTeamLeadAction(input: { teamId: string; leadId: string | null }) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const teamId = z.string().uuid().parse(input.teamId);
    const leadId = input.leadId ? z.string().uuid().parse(input.leadId) : null;
    await db.update(teams).set({ leadId, updatedAt: new Date() }).where(eq(teams.id, teamId));
    revalidatePath("/teams");
    return { updated: true };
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
    await db.delete(teams).where(eq(teams.id, id));
    revalidatePath("/teams");
    return { deleted: true };
  });
}

const CreateUserSchema = z.object({
  fullName: z.string().trim().min(1, "Validation: Full name is required"),
  email: z.string().trim().email("Validation: Valid email is required"),
  password: z.string().min(8, "Validation: Password must be at least 8 characters").max(128),
  phone: z.string().trim().optional().nullable(),
  designation: z.string().trim().optional().nullable(),
  role: z.enum(["admin", "management", "team_lead", "do"]).default("do"),
  teamId: z.string().uuid().optional().nullable(),
});

export async function createUserAction(input: z.infer<typeof CreateUserSchema>) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const parsed = CreateUserSchema.parse(input);

    const clerk = await clerkClient();
    const existing = await clerk.users.getUserList({
      emailAddress: [parsed.email],
    });
    let clerkUserId = existing.data[0]?.id ?? null;

    // `invited` is only writable with the Clerk secret key, so it is our proof
    // that an Admin created this account. requireSession() and the webhook both
    // refuse to provision anyone without it.
    const inviteMetadata = {
      ...(existing.data[0]?.publicMetadata ?? {}),
      invited: true,
      role: parsed.role,
    };

    try {
      if (!clerkUserId) {
        const [firstName, ...rest] = parsed.fullName.split(" ");
        const createdClerk = await clerk.users.createUser({
          emailAddress: [parsed.email],
          firstName: firstName || undefined,
          lastName: rest.join(" ") || undefined,
          password: parsed.password,
          publicMetadata: inviteMetadata,
        });
        clerkUserId = createdClerk.id;
      } else {
        await clerk.users.updateUser(clerkUserId, {
          password: parsed.password,
          publicMetadata: inviteMetadata,
        });
      }
    } catch (err) {
      throw toClerkValidationError(err, "Validation: Unable to set user password.");
    }

    // The Clerk webhook may have created the row already (createUser fires
    // user.created asynchronously), so upsert instead of blind insert.
    const linked = await db.query.profiles.findFirst({
      where: eq(profiles.clerkUserId, clerkUserId),
      columns: { id: true },
    });

    const newId = linked?.id ?? crypto.randomUUID();
    if (linked) {
      await db
        .update(profiles)
        .set({
          email: parsed.email,
          fullName: parsed.fullName,
          phone: parsed.phone ?? null,
          designation: parsed.designation ?? null,
          teamId: parsed.teamId ?? null,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, newId));
    } else {
      await db.insert(profiles).values({
        id: newId,
        clerkUserId,
        email: parsed.email,
        fullName: parsed.fullName,
        phone: parsed.phone ?? null,
        designation: parsed.designation ?? null,
        teamId: parsed.teamId ?? null,
      });
    }

    // One role per user: replace rather than accumulate.
    await db.delete(userRoles).where(eq(userRoles.userId, newId));
    await db.insert(userRoles).values({
      userId: newId,
      role: parsed.role,
    });
    revalidatePath("/users");
    revalidatePath("/teams");
    return { id: newId };
  });
}

export async function updateUserAction(input: {
  userId: string;
  role?: "admin" | "management" | "team_lead" | "do";
  teamId?: string | null;
  isLocked?: boolean;
}) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const userId = z.string().uuid().parse(input.userId);
    if (input.teamId !== undefined || input.isLocked !== undefined) {
      await db
        .update(profiles)
        .set({
          ...(input.teamId !== undefined ? { teamId: input.teamId } : {}),
          ...(input.isLocked !== undefined ? { isLocked: input.isLocked } : {}),
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, userId));
    }
    if (input.role !== undefined) {
      // Replace instead of upsert: `user_roles` is unique per user (migration
      // 0033), and an `onConflictDoUpdate` on `user_id` alone used to throw on
      // every role change because no such constraint existed.
      await db.delete(userRoles).where(eq(userRoles.userId, userId));
      await db.insert(userRoles).values({ userId, role: input.role });
    }
    revalidatePath("/users");
    revalidatePath("/teams");
    return { updated: true };
  });
}

const ResetUserPasswordSchema = z.object({
  userId: z.string().uuid("Validation: Invalid user ID"),
  newPassword: z.string().min(8, "Validation: Password must be at least 8 characters").max(128),
});

export async function resetUserPasswordAction(input: z.infer<typeof ResetUserPasswordSchema>) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const parsed = ResetUserPasswordSchema.parse(input);

    const target = await db.query.profiles.findFirst({
      where: eq(profiles.id, parsed.userId),
    });
    if (!target) {
      throw new Error("Validation: User not found.");
    }

    const clerk = await clerkClient();
    let clerkUserId = target.clerkUserId;

    try {
      if (!clerkUserId) {
        const existing = await clerk.users.getUserList({
          emailAddress: [target.email],
        });
        clerkUserId = existing.data[0]?.id ?? null;
        if (!clerkUserId) {
          const [firstName, ...rest] = (target.fullName || target.email).split(" ");
          const createdClerk = await clerk.users.createUser({
            emailAddress: [target.email],
            firstName: firstName || undefined,
            lastName: rest.join(" ") || undefined,
            password: parsed.newPassword,
          });
          clerkUserId = createdClerk.id;
        } else {
          await clerk.users.updateUser(clerkUserId, {
            password: parsed.newPassword,
          });
        }
      } else {
        await clerk.users.updateUser(clerkUserId, {
          password: parsed.newPassword,
        });
      }
    } catch (err) {
      throw toClerkValidationError(err, "Validation: Password rejected by authentication policy.");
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

    const [adminRow] = await db
      .select({ total: count() })
      .from(userRoles)
      .where(eq(userRoles.role, "admin"));
    const [targetAdminRow] = await db
      .select({ total: count() })
      .from(userRoles)
      .where(eq(userRoles.userId, targetId));

    assertUserDeletable({
      actorProfileId: session.profileId,
      targetProfileId: targetId,
      targetIsAdmin: Number(targetAdminRow?.total ?? 0) > 0,
      adminCount: Number(adminRow?.total ?? 0),
    });

    if (target.clerkUserId) {
      try {
        await (await clerkClient()).users.deleteUser(target.clerkUserId);
      } catch (err) {
        // Local lock below still revokes access if Clerk is unreachable.
        console.error("[deleteUserAction] Clerk deletion failed:", err);
      }
    }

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
