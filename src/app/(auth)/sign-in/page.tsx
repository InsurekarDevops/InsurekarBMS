"use client";

import { useAuth } from "@clerk/nextjs";
import { useSignIn } from "@clerk/nextjs/legacy";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { consumeExpiredFlag, markActivityNow } from "@/components/SessionTimeout";
import { markLoginPopupPending } from "@/lib/notification-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  formatAuthProviderError,
  PASSWORD_POLICY_HINT,
  validatePassword,
} from "@/lib/password-policy";
import { toast } from "sonner";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";

function getClerkErrorMessage(err: unknown, fallback: string): string {
  return formatAuthProviderError(err, fallback);
}

function PasswordInput({ className, ...props }: React.ComponentProps<typeof Input>) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <Input {...props} type={visible ? "text" : "password"} className={cn("pr-10", className)} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide password" : "Show password"}
        className="absolute inset-y-0 right-0 flex items-center rounded-sm px-3 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    </div>
  );
}

/**
 * Pixel-identical custom login UI (preserving src/routes/auth.tsx)
 * powered by Clerk's Headless / Custom Flow API on the Free Tier.
 */
function getSafeRedirectTarget(): string {
  if (typeof window === "undefined") return "/dashboard";
  const raw = new URLSearchParams(window.location.search).get("redirect_url");
  if (!raw) return "/dashboard";
  try {
    const parsed = new URL(raw, window.location.origin);
    if (parsed.origin !== window.location.origin) return "/dashboard";
    if (parsed.pathname.startsWith("/sign-in")) return "/dashboard";
    return `${parsed.pathname}${parsed.search}${parsed.hash}` || "/dashboard";
  } catch {
    return "/dashboard";
  }
}

export default function SignInPage() {
  const { isLoaded: authLoaded, isSignedIn } = useAuth();
  const { isLoaded, signIn, setActive } = useSignIn();
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "verify" | "forgot" | "reset">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [verifyCode, setVerifyCode] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);

  useEffect(() => {
    // The middleware redirects an idle refresh with `?expired=1`; the client
    // idle logout leaves the localStorage flag instead. Honor both.
    const expiredByRedirect =
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("expired") === "1";
    if (expiredByRedirect || consumeExpiredFlag()) {
      setSessionExpired(true);
    }
  }, []);

  useEffect(() => {
    if (!authLoaded || !isSignedIn) return;
    const expiredByRedirect =
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("expired") === "1";
    if (expiredByRedirect || sessionExpired) return;
    markActivityNow();
    router.replace(getSafeRedirectTarget());
  }, [authLoaded, isSignedIn, sessionExpired, router]);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLoaded) return;
    setBusy(true);
    try {
      const result = await signIn.create({
        identifier: email,
        password,
      });

      if (result.status === "complete") {
        await setActive({ session: result.createdSessionId });
        markActivityNow();
        markLoginPopupPending();
        router.push(getSafeRedirectTarget());
      } else if (
        result.status === "needs_second_factor" ||
        (result.status as string) === "needs_client_trust"
      ) {
        const hasEmailCode = result.supportedSecondFactors?.some(
          (f) => f.strategy === "email_code",
        );
        if (hasEmailCode) {
          await signIn.prepareSecondFactor({ strategy: "email_code" });
          setVerifyCode("");
          setMode("verify");
          toast.info("New device detected. Enter the verification code sent to your email.");
        } else {
          toast.error("Additional verification required. Please contact administrator.");
        }
      } else {
        toast.error("Additional verification required. Please contact administrator.");
      }
    } catch (err: unknown) {
      const clerkErr = err as { errors?: Array<{ code?: string }> };
      if (clerkErr.errors?.[0]?.code === "session_exists") {
        markActivityNow();
        markLoginPopupPending();
        router.push("/dashboard");
        return;
      }
      toast.error(getClerkErrorMessage(err, "Invalid email or password."));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifySecondFactor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLoaded) return;
    setBusy(true);
    try {
      const result = await signIn.attemptSecondFactor({
        strategy: "email_code",
        code: verifyCode.trim(),
      });
      if (result.status === "complete") {
        await setActive({ session: result.createdSessionId });
        markActivityNow();
        markLoginPopupPending();
        router.push(getSafeRedirectTarget());
      } else {
        toast.error("Additional verification required. Please contact administrator.");
      }
    } catch (err: unknown) {
      toast.error(getClerkErrorMessage(err, "Invalid verification code."));
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLoaded) return;
    setBusy(true);
    try {
      await signIn.create({
        strategy: "reset_password_email_code",
        identifier: email,
      });
      toast.success("Reset code sent. Check your email.");
      setResetCode("");
      setNewPassword("");
      setMode("reset");
    } catch (err: unknown) {
      toast.error(getClerkErrorMessage(err, "Unable to send reset code."));
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLoaded) return;
    const policyErr = validatePassword(newPassword);
    if (policyErr) {
      toast.error(policyErr);
      return;
    }
    setBusy(true);
    try {
      const result = await signIn.attemptFirstFactor({
        strategy: "reset_password_email_code",
        code: resetCode.trim(),
        password: newPassword,
      });

      if (result.status === "complete") {
        await setActive({ session: result.createdSessionId });
        markActivityNow();
        markLoginPopupPending();
        toast.success("Password updated. Signing you in...");
        router.push("/dashboard");
      } else {
        toast.error("Additional verification required. Please contact administrator.");
      }
    } catch (err: unknown) {
      toast.error(getClerkErrorMessage(err, "Invalid reset code or password."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:grid lg:grid-cols-12 bg-background">
      {/* Left Editorial Hero (Desktop) / Top Banner (Mobile) */}
      <div className="relative h-64 sm:h-72 lg:h-auto lg:min-h-screen lg:col-span-7 overflow-hidden bg-slate-950 text-white flex flex-col justify-between p-6 sm:p-8 lg:p-12">
        <img
          src="/login-hero.jpg"
          alt="Insurekar Broker Management System"
          className="absolute inset-0 h-full w-full object-cover object-top"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-slate-950/45" />

        {/* Mobile Top Brand Bar */}
        <div className="relative z-10 flex items-center lg:hidden">
          <div className="inline-flex items-center gap-2.5 rounded-lg bg-white/95 px-3 py-1.5 shadow-xs">
            <img
              src="/insurekar-logo.webp"
              alt="Insurekar"
              className="h-7 w-auto max-w-[132px] object-contain"
            />
          </div>
        </div>

        {/* Desktop Spacer */}
        <div className="hidden lg:block" />

        {/* Editorial Headline & Copy */}
        <div className="relative z-10 max-w-lg space-y-2.5 lg:space-y-3">
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-semibold leading-[1.15] tracking-tight">
            Insurekar
            <br />
            Broker Management System
          </h2>
          <p className="text-xs sm:text-sm lg:text-base text-white/80 leading-relaxed">
            Clients, deals, pipeline, renewals, documents, income — one platform for your entire
            team.
          </p>
        </div>
      </div>

      {/* Right Form Panel (Desktop) / Bottom Content (Mobile) */}
      <div className="flex-1 lg:col-span-5 flex flex-col justify-between bg-muted/30 dark:bg-background px-6 py-8 sm:px-10 lg:px-12 lg:py-10">
        {/* Desktop Spacer (keeps card centered vertically) */}
        <div className="hidden lg:block" />

        <div className="w-full max-w-[420px] mx-auto my-auto rounded-2xl border border-border/70 bg-card p-7 sm:p-9 shadow-[0_12px_36px_rgb(15,23,42,0.06)] dark:shadow-none">
          {/* Desktop Brand Header */}
          <div className="hidden lg:flex flex-col items-center pb-6 mb-6 border-b border-border/60">
            <img
              src="/insurekar-logo.webp"
              alt="Insurekar"
              className="h-14 w-auto object-contain dark:rounded-xl dark:bg-white/95 dark:px-4 dark:py-2"
            />
          </div>
          {mode === "signin" ? (
            <>
              <h1 className="text-2xl font-semibold tracking-tight">Sign in to your desk.</h1>
              <p className="text-sm text-muted-foreground mt-1">
                Use the credentials provided by your administrator.
              </p>
              {sessionExpired && (
                <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  Your session expired due to inactivity. Please sign in again.
                </div>
              )}
              <form onSubmit={handleSignIn} className="mt-6 space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    className="h-11"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password">Password</Label>
                    <button
                      type="button"
                      onClick={() => setMode("forgot")}
                      className="rounded-sm text-sm text-primary hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <PasswordInput
                    id="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    className="h-11"
                  />
                </div>
                <Button type="submit" className="h-11 w-full" disabled={busy}>
                  {busy ? "Signing in..." : "Sign in"}
                </Button>
              </form>
            </>
          ) : mode === "verify" ? (
            <>
              <button
                type="button"
                onClick={() => setMode("signin")}
                className="mb-4 inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <ArrowLeft className="w-4 h-4" /> Back to sign in
              </button>
              <h1 className="text-2xl font-semibold tracking-tight">Verify your sign-in</h1>
              <p className="text-sm text-muted-foreground mt-1">
                Enter the 6-digit verification code sent to{" "}
                <span className="font-medium text-foreground">{email}</span>.
              </p>
              <form onSubmit={handleVerifySecondFactor} className="mt-6 space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="verify-code">Verification code</Label>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!isLoaded) return;
                        try {
                          await signIn.prepareSecondFactor({ strategy: "email_code" });
                          toast.success("Verification code resent.");
                        } catch (err: unknown) {
                          toast.error(getClerkErrorMessage(err, "Could not resend code."));
                        }
                      }}
                      className="rounded-sm text-sm text-primary hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    >
                      Resend code
                    </button>
                  </div>
                  <Input
                    id="verify-code"
                    type="text"
                    inputMode="numeric"
                    required
                    placeholder="6-digit code"
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value)}
                    autoComplete="one-time-code"
                    className="h-11"
                  />
                </div>
                <Button type="submit" className="h-11 w-full" disabled={busy}>
                  {busy ? "Verifying..." : "Verify & Sign in"}
                </Button>
              </form>
            </>
          ) : mode === "forgot" ? (
            <>
              <button
                type="button"
                onClick={() => setMode("signin")}
                className="mb-4 inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <ArrowLeft className="w-4 h-4" /> Back to sign in
              </button>
              <h1 className="text-2xl font-semibold tracking-tight">Reset password</h1>
              <p className="text-sm text-muted-foreground mt-1">
                Enter your work email and we&apos;ll send a 6-digit reset code.
              </p>
              <form onSubmit={handleForgot} className="mt-6 space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="reset-email">Work email</Label>
                  <Input
                    id="reset-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    className="h-11"
                  />
                </div>
                <Button type="submit" className="h-11 w-full" disabled={busy}>
                  {busy ? "Sending..." : "Send reset code"}
                </Button>
              </form>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setMode("signin")}
                className="mb-4 inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <ArrowLeft className="w-4 h-4" /> Back to sign in
              </button>
              <h1 className="text-2xl font-semibold tracking-tight">Enter reset code</h1>
              <p className="text-sm text-muted-foreground mt-1">
                Enter the 6-digit code sent to{" "}
                <span className="font-medium text-foreground">{email}</span> and choose a new
                password.
              </p>
              <form onSubmit={handleResetPassword} className="mt-6 space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="reset-code">Verification code</Label>
                    <button
                      type="button"
                      onClick={() => setMode("forgot")}
                      className="rounded-sm text-sm text-primary hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    >
                      Resend / change email
                    </button>
                  </div>
                  <Input
                    id="reset-code"
                    type="text"
                    inputMode="numeric"
                    required
                    placeholder="6-digit code"
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    autoComplete="one-time-code"
                    className="h-11"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="new-password">New password</Label>
                  <PasswordInput
                    id="new-password"
                    required
                    minLength={8}
                    placeholder="Min 8 chars, A-Z, a-z, 0-9, symbol"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    className="h-11"
                  />
                  <p className="text-[11px] text-muted-foreground">{PASSWORD_POLICY_HINT}</p>
                </div>
                <Button type="submit" className="h-11 w-full" disabled={busy}>
                  {busy ? "Updating password..." : "Set new password"}
                </Button>
              </form>
            </>
          )}
          <p className="mt-5 text-xs text-muted-foreground">
            Contact your administrator to request access.
          </p>
        </div>

        <p className="hidden lg:block text-center text-xs text-muted-foreground/70">
          &copy; {new Date().getFullYear()} Insurekar &middot; Secure Broker Workspace
        </p>
      </div>
    </div>
  );
}
