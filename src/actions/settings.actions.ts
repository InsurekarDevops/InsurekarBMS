"use server";

import { revalidatePath } from "next/cache";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appSettings, profiles } from "@/db/schema";
import { assertAdmin, requireSession } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

const UpdateProfileSchema = z.object({
  fullName: z.string().trim().min(1, "Validation: Full name is required").max(160),
  phone: z.string().trim().max(50).optional().nullable(),
  designation: z.string().trim().max(120).optional().nullable(),
});

export async function updateMyProfileAction(input: z.infer<typeof UpdateProfileSchema>) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = UpdateProfileSchema.parse(input);

    await db
      .update(profiles)
      .set({
        fullName: parsed.fullName,
        phone: parsed.phone || null,
        designation: parsed.designation || null,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, session.profileId));

    if (session.clerkUserId) {
      try {
        const [firstName, ...rest] = parsed.fullName.split(" ");
        await (
          await clerkClient()
        ).users.updateUser(session.clerkUserId, {
          firstName: firstName || undefined,
          lastName: rest.join(" ") || undefined,
        });
      } catch (err) {
        console.error("[updateMyProfileAction] Clerk sync warning:", err);
      }
    }

    revalidatePath("/settings");
    return { updated: true };
  });
}

const ChangePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Validation: Current password is required"),
    newPassword: z.string().min(8, "Validation: Password must be at least 8 characters").max(128),
    confirmPassword: z.string().min(1, "Validation: Confirm password is required"),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "Validation: Passwords do not match",
    path: ["confirmPassword"],
  });

export async function changeMyPasswordAction(input: z.infer<typeof ChangePasswordSchema>) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const { sessionId } = await auth();
    const parsed = ChangePasswordSchema.parse(input);

    const clerk = await clerkClient();
    try {
      await clerk.users.verifyPassword({
        userId: session.clerkUserId,
        password: parsed.currentPassword,
      });
    } catch {
      throw new Error("Validation: Current password is incorrect.");
    }

    try {
      await clerk.users.updateUser(session.clerkUserId, {
        password: parsed.newPassword,
      });

      // Keep the current device signed in, revoke everything else.
      const activeSessions = await clerk.sessions.getSessionList({
        userId: session.clerkUserId,
        status: "active",
        limit: 100,
      });
      for (const active of activeSessions.data) {
        if (active.id !== sessionId) {
          await clerk.sessions.revokeSession(active.id);
        }
      }
    } catch (err) {
      const clerkErr = err as {
        clerkError?: boolean;
        errors?: Array<{ longMessage?: string; message?: string }>;
      };
      const msg = clerkErr?.errors?.[0]?.longMessage || clerkErr?.errors?.[0]?.message;
      if (clerkErr?.clerkError && msg) {
        throw new Error(`Validation: ${msg}`);
      }
      throw err;
    }

    await db
      .update(profiles)
      .set({ mustResetPassword: false, updatedAt: new Date() })
      .where(eq(profiles.id, session.profileId));

    revalidatePath("/settings");
    return { updated: true };
  });
}

const NotificationsSchema = z.object({
  emailRenewals: z.boolean(),
  emailStageChanges: z.boolean(),
  emailTaskAssigned: z.boolean(),
  emailTicketUpdates: z.boolean(),
});

export type NotificationPrefs = z.infer<typeof NotificationsSchema>;

export async function updateMyNotificationsAction(input: NotificationPrefs) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = NotificationsSchema.parse(input);
    const key = `user_prefs:${session.profileId}`;
    const value = JSON.stringify(parsed);

    await db
      .insert(appSettings)
      .values({ key, value })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value, updatedAt: new Date() },
      });

    revalidatePath("/settings");
    return parsed;
  });
}

export async function signOutOtherSessionsAction() {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const { sessionId: currentSessionId } = await auth();
    const clerk = await clerkClient();
    const list = await clerk.sessions.getSessionList({
      userId: session.clerkUserId,
      status: "active",
    });

    let revokedCount = 0;
    for (const s of list.data) {
      if (s.id !== currentSessionId) {
        await clerk.sessions.revokeSession(s.id);
        revokedCount++;
      }
    }

    revalidatePath("/settings");
    return { revokedCount };
  });
}

export async function revokeSessionAdminAction(sessionId: string) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const id = z.string().min(1, "Validation: Session ID is required").parse(sessionId);
    await (await clerkClient()).sessions.revokeSession(id);
    revalidatePath("/settings");
    return { revoked: true };
  });
}
