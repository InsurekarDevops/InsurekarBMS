import { Webhook } from "svix";
import { headers } from "next/headers";
import { and, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { profiles, teams, userRoles } from "@/db/schema";

interface ClerkWebhookEvent {
  type: string;
  data: {
    id: string;
    email_addresses?: Array<{
      email_address: string;
      verification?: { status?: string };
    }>;
    first_name?: string | null;
    last_name?: string | null;
    public_metadata?: {
      invited?: boolean;
      role?: "admin" | "management" | "team_lead" | "do" | "operation" | "accounts";
      team_id?: string;
    };
  };
}

export async function POST(req: Request) {
  const webhookSecret = process.env.CLERK_WEBHOOK_SECRET;
  if (!webhookSecret) {
    return new Response("Missing CLERK_WEBHOOK_SECRET", { status: 500 });
  }

  const headerPayload = await headers();
  const svixId = headerPayload.get("svix-id");
  const svixTimestamp = headerPayload.get("svix-timestamp");
  const svixSignature = headerPayload.get("svix-signature");

  if (!svixId || !svixTimestamp || !svixSignature) {
    return new Response("Missing Svix verification headers", { status: 400 });
  }

  const body = await req.text();
  const wh = new Webhook(webhookSecret);
  let evt: ClerkWebhookEvent;

  try {
    evt = wh.verify(body, {
      "svix-id": svixId,
      "svix-timestamp": svixTimestamp,
      "svix-signature": svixSignature,
    }) as unknown as ClerkWebhookEvent;
  } catch (err) {
    console.error("[Clerk Webhook] Signature verification failed:", err);
    return new Response("Invalid webhook signature", { status: 400 });
  }

  const { type, data } = evt;
  const primaryEmail = data.email_addresses?.[0];
  const email = primaryEmail?.email_address?.trim().toLowerCase();
  const emailVerified = primaryEmail?.verification?.status === "verified";
  const fullName = [data.first_name, data.last_name].filter(Boolean).join(" ");

  if (type === "user.created" || type === "user.updated") {
    if (!email) {
      return new Response("OK (no email)", { status: 200 });
    }

    const existing = await db.query.profiles.findFirst({
      where: eq(profiles.clerkUserId, data.id),
    });

    // Only link an unclaimed profile when Clerk has verified the address;
    // otherwise a self-signup with a colleague's email would take over their
    // role, team and data.
    const existingByEmail = existing
      ? existing
      : emailVerified
        ? await db.query.profiles.findFirst({
            where: eq(profiles.email, email),
          })
        : null;

    if (existingByEmail) {
      // Clerk may rename an address. Never copy it over an email another active
      // profile already owns — once migration 0036 is applied that is a unique
      // violation, which would turn the webhook into a 500 and Clerk would
      // retry it forever. Unverified changes are ignored too.
      let nextEmail = existingByEmail.email;
      if (email !== existingByEmail.email) {
        if (!emailVerified) {
          console.warn(
            `[Clerk Webhook] Ignoring unverified email change for profile ${existingByEmail.id}`,
          );
        } else {
          const conflict = await db.query.profiles.findFirst({
            where: and(
              sql`lower(btrim(${profiles.email})) = ${email}`,
              ne(profiles.id, existingByEmail.id),
            ),
            columns: { id: true },
          });
          if (conflict) {
            console.warn(
              `[Clerk Webhook] ${email} already belongs to profile ${conflict.id}; keeping ${existingByEmail.email}`,
            );
          } else {
            nextEmail = email;
          }
        }
      }

      // An explicit `invited: false` in Clerk is an uninvite: revoke access but
      // keep the profile so financial/audit history stays attributable.
      const revoked = data.public_metadata?.invited === false;

      // Link the identity only when the profile is unclaimed or already this
      // identity; a different one means the email is duplicated in Clerk.
      const canLinkIdentity =
        !existingByEmail.clerkUserId || existingByEmail.clerkUserId === data.id;
      if (!canLinkIdentity) {
        console.warn(
          `[Clerk Webhook] ${email} matches profile ${existingByEmail.id} which is linked to another Clerk identity; not relinking.`,
        );
      }

      await db
        .update(profiles)
        .set({
          ...(canLinkIdentity ? { clerkUserId: data.id } : {}),
          email: nextEmail,
          fullName: fullName || existingByEmail.fullName,
          teamId: data.public_metadata?.team_id ?? existingByEmail.teamId,
          ...(revoked ? { isLocked: true } : {}),
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, existingByEmail.id));

      if (revoked) {
        await db
          .update(teams)
          .set({ leadId: null, updatedAt: new Date() })
          .where(eq(teams.leadId, existingByEmail.id));
      }

      // Only fill a role that is missing. The database is the source of truth
      // for role changes, so a stale Clerk payload must never demote anyone.
      const metadataRole = data.public_metadata?.role;
      if (metadataRole) {
        const [roleRow] = await db
          .select({ id: userRoles.id })
          .from(userRoles)
          .where(eq(userRoles.userId, existingByEmail.id))
          .limit(1);
        if (!roleRow) {
          await db.insert(userRoles).values({ userId: existingByEmail.id, role: metadataRole });
        }
      }
    } else if (data.public_metadata?.invited === true && emailVerified) {
      // Invite-only provisioning: Admin-created users (and only them) get a
      // profile from the webhook. Anyone else who signs up is ignored here and
      // blocked by requireSession().
      const profileId = crypto.randomUUID();
      await db.insert(profiles).values({
        id: profileId,
        clerkUserId: data.id,
        email,
        fullName: fullName || email,
        teamId: data.public_metadata?.team_id ?? null,
      });

      await db.insert(userRoles).values({
        userId: profileId,
        role: data.public_metadata?.role ?? "do",
      });
    }
  } else if (type === "user.deleted") {
    const deletedProfile = await db.query.profiles.findFirst({
      where: eq(profiles.clerkUserId, data.id),
      columns: { id: true },
    });
    // A revoked lead must not keep supervising.
    if (deletedProfile) {
      await db
        .update(teams)
        .set({ leadId: null, updatedAt: new Date() })
        .where(eq(teams.leadId, deletedProfile.id));
    }
    try {
      await db.delete(profiles).where(eq(profiles.clerkUserId, data.id));
    } catch {
      await db
        .update(profiles)
        .set({
          clerkUserId: null,
          isLocked: true,
          employmentStatus: "terminated",
          updatedAt: new Date(),
        })
        .where(eq(profiles.clerkUserId, data.id));
    }
  }

  return new Response("Webhook processed", { status: 200 });
}
