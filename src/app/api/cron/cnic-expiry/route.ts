import { NextResponse } from "next/server";
import { and, eq, isNotNull, isNull, lt, lte, or } from "drizzle-orm";
import { db } from "@/db";
import { profiles } from "@/db/schema";
import { isEmailConfigured, sendEmail } from "@/lib/email";

export const dynamic = "force-dynamic";

const DAY_MS = 86_400_000;
const ALERT_WINDOW_DAYS = 30;
const COOLDOWN_DAYS = 30;

function isoDate(time: number) {
  return new Date(time).toISOString().slice(0, 10);
}

/**
 * Daily Vercel Cron: emails employees (and HR) whose CNIC expires within 30
 * days. The `cnic_reminder_sent_at` column keeps it idempotent, so repeated
 * runs during the cooldown window do not spam the same person.
 *
 * Protected by CRON_SECRET (sent by Vercel as `Authorization: Bearer ...`).
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = Date.now();
  const windowEnd = isoDate(now + ALERT_WINDOW_DAYS * DAY_MS);
  const cooldownStart = new Date(now - COOLDOWN_DAYS * DAY_MS);

  const due = await db
    .select({
      id: profiles.id,
      fullName: profiles.fullName,
      email: profiles.email,
      cnicNumber: profiles.cnicNumber,
      cnicExpiryDate: profiles.cnicExpiryDate,
    })
    .from(profiles)
    .where(
      and(
        isNotNull(profiles.cnicExpiryDate),
        lte(profiles.cnicExpiryDate, windowEnd),
        or(isNull(profiles.cnicReminderSentAt), lt(profiles.cnicReminderSentAt, cooldownStart)),
      ),
    );

  const hrEmail = process.env.HR_ALERT_EMAIL || process.env.BREVO_SENDER_EMAIL || "";
  const emailEnabled = isEmailConfigured();

  let sent = 0;
  const errors: string[] = [];

  if (emailEnabled) {
    for (const employee of due) {
      if (!employee.email) continue;
      const expiry = employee.cnicExpiryDate as string;
      const recipients = Array.from(new Set([employee.email, hrEmail].filter(Boolean)));

      try {
        await sendEmail({
          to: recipients,
          subject: `CNIC expiry reminder — ${employee.fullName || employee.email}`,
          html: [
            `<p>Hello ${employee.fullName || "Team"},</p>`,
            `<p>Your CNIC${employee.cnicNumber ? ` (${employee.cnicNumber})` : ""} expires on <strong>${expiry}</strong>.</p>`,
            `<p>Please submit a renewed copy to HR before the expiry date to keep payroll and statutory records compliant.</p>`,
            `<p>— Insurekar BMS</p>`,
          ].join(""),
        });

        await db
          .update(profiles)
          .set({ cnicReminderSentAt: new Date() })
          .where(eq(profiles.id, employee.id));
        sent += 1;
      } catch (error) {
        errors.push(
          `${employee.email}: ${error instanceof Error ? error.message : "Unknown error"}`,
        );
      }
    }
  }

  return NextResponse.json({
    checkedAt: new Date().toISOString(),
    windowEnd,
    due: due.length,
    emailEnabled,
    sent,
    errors,
  });
}
