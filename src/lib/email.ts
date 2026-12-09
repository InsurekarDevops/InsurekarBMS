import "server-only";
import { fetchWithTimeout } from "@/lib/safe-action";

const BREVO_ENDPOINT = "https://api.brevo.com/v3/smtp/email";

export interface EmailMessage {
  to: string[];
  subject: string;
  html: string;
}

/**
 * Brevo is the only outbound email provider wired for this project. Calls are
 * no-ops unless the API key and a verified sender are configured, so the app
 * keeps working (in-app alerts only) on environments without email access.
 */
export function isEmailConfigured(): boolean {
  return Boolean(process.env.BREVO_API_KEY && process.env.BREVO_SENDER_EMAIL);
}

export async function sendEmail(
  message: EmailMessage,
): Promise<{ sent: boolean; skipped?: boolean }> {
  const recipients = message.to.map((email) => email.trim()).filter(Boolean);
  if (!isEmailConfigured() || recipients.length === 0) {
    return { sent: false, skipped: true };
  }

  const senderEmail = process.env.BREVO_SENDER_EMAIL as string;
  const senderName = process.env.BREVO_SENDER_NAME || "Insurekar BMS";

  const response = await fetchWithTimeout(
    BREVO_ENDPOINT,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "api-key": process.env.BREVO_API_KEY as string,
      },
      body: JSON.stringify({
        sender: { email: senderEmail, name: senderName },
        to: recipients.map((email) => ({ email })),
        subject: message.subject,
        htmlContent: message.html,
      }),
    },
    15000,
  );

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Email: Brevo rejected the request (${response.status}). ${detail}`.trim());
  }

  return { sent: true };
}
