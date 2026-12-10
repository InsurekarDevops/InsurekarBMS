"use client";

import { useClerk } from "@clerk/nextjs";
import { useSearchParams } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

const MESSAGES: Record<string, { title: string; body: string }> = {
  "not-provisioned": {
    title: "Account not provisioned",
    body: "This sign-in is valid, but no employee record is linked to it yet. Ask an administrator to create your user in Users — they will set your role and team.",
  },
  locked: {
    title: "Account locked",
    body: "Your account has been locked by an administrator. Contact them to restore access.",
  },
  ambiguous: {
    title: "Duplicate employee record",
    body: "Your email is linked to more than one employee profile, so access was refused to avoid showing the wrong person's data. Ask an administrator to merge the duplicate profiles.",
  },
  unverified: {
    title: "Email not verified",
    body: "Verify your email address in your account settings, then sign in again.",
  },
  session: {
    title: "Session could not be verified",
    body: "Your session expired or could not be read. Sign in again to continue.",
  },
};

export default function NoAccessClient() {
  const { signOut } = useClerk();
  const params = useSearchParams();
  const reason = params.get("reason") ?? "session";
  const message = MESSAGES[reason] ?? MESSAGES.session;

  return (
    <main className="min-h-screen flex items-center justify-center bg-muted/30 p-6">
      <div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <ShieldAlert className="h-5 w-5" />
          </span>
          <h1 className="text-lg font-semibold">{message.title}</h1>
        </div>
        <p className="text-sm text-muted-foreground leading-relaxed">{message.body}</p>
        <div className="flex gap-3 pt-1">
          <Button variant="outline" onClick={() => signOut({ redirectUrl: "/sign-in" })}>
            Sign out
          </Button>
          <Button onClick={() => window.location.assign("/dashboard")}>Try dashboard</Button>
        </div>
      </div>
    </main>
  );
}
