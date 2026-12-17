"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PASSWORD_POLICY_HINT, validatePassword } from "@/lib/password-policy";
import { toast } from "sonner";
import { Bell, Eye, EyeOff, Lock, Monitor, Shield, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  changeMyPasswordAction,
  revokeSessionAdminAction,
  signOutOtherSessionsAction,
  updateMyNotificationsAction,
  updateMyProfileAction,
  type NotificationPrefs,
} from "@/actions/settings.actions";
import { fmtDate } from "@/lib/format";
import type { UserRole } from "@/lib/rbac";

export interface ActiveSessionRow {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  device: string;
  ipAddress: string;
  signedInAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

interface SettingsClientProps {
  profile: {
    fullName: string;
    email: string;
    phone: string;
    designation: string;
    role: UserRole;
    isLocked: boolean;
    lastSignInAt: string | null;
  };
  notifications: NotificationPrefs;
  activeSessions: ActiveSessionRow[];
}

function PasswordInputField({
  id,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        type={visible ? "text" : "password"}
        minLength={8}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="pr-10"
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide password" : "Show password"}
        className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

export function SettingsClient({
  profile,
  notifications: initialNotifications,
  activeSessions,
}: SettingsClientProps) {
  const router = useRouter();
  const isAdmin = profile.role === "admin";

  // Profile state
  const [fullName, setFullName] = useState(profile.fullName);
  const [phone, setPhone] = useState(profile.phone);
  const [designation, setDesignation] = useState(profile.designation);
  const [savingProfile, setSavingProfile] = useState(false);

  // Password state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  // Notification prefs state
  const [prefs, setPrefs] = useState<NotificationPrefs>(initialNotifications);
  const [savingPrefs, setSavingPrefs] = useState(false);

  // Sessions state
  const [revokingOthers, setRevokingOthers] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    const res = await updateMyProfileAction({
      fullName,
      phone: phone || null,
      designation: designation || null,
    });
    setSavingProfile(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Profile updated.");
    router.refresh();
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const policyErr = validatePassword(newPassword);
    if (policyErr) {
      setPasswordError(policyErr);
      toast.error(policyErr);
      return;
    }
    if (newPassword !== confirmPassword) {
      const mismatchErr = "Passwords do not match.";
      setPasswordError(mismatchErr);
      toast.error(mismatchErr);
      return;
    }
    setPasswordError(null);
    setSavingPassword(true);
    const res = await changeMyPasswordAction({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    setSavingPassword(false);
    if (res.error) {
      setPasswordError(res.error);
      toast.error(res.error);
      return;
    }
    toast.success("Password updated. Other devices were signed out.");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPasswordError(null);
  };

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    const res = await updateMyNotificationsAction(prefs);
    setSavingPrefs(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Notification preferences saved.");
  };

  const handleSignOutOthers = async () => {
    setRevokingOthers(true);
    const res = await signOutOtherSessionsAction();
    setRevokingOthers(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(`Signed out of ${res.data?.revokedCount ?? 0} other session(s).`);
    router.refresh();
  };

  const handleRevokeSession = async (sessionId: string) => {
    setRevokingId(sessionId);
    const res = await revokeSessionAdminAction(sessionId);
    setRevokingId(null);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Session revoked.");
    router.refresh();
  };

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Manage your profile, password, notifications and security.
        </p>
      </div>

      <Tabs defaultValue="profile" className="space-y-5">
        <TabsList className="h-auto flex-wrap justify-start gap-1 p-1">
          <TabsTrigger value="profile" className="gap-1.5">
            <User className="h-3.5 w-3.5" />
            Profile
          </TabsTrigger>
          <TabsTrigger value="password" className="gap-1.5">
            <Lock className="h-3.5 w-3.5" />
            Password
          </TabsTrigger>
          {isAdmin && (
            <>
              <TabsTrigger value="notifications" className="gap-1.5">
                <Bell className="h-3.5 w-3.5" />
                Notifications
              </TabsTrigger>
              <TabsTrigger value="security" className="gap-1.5">
                <Shield className="h-3.5 w-3.5" />
                Security
              </TabsTrigger>
            </>
          )}
          <TabsTrigger value="sessions" className="gap-1.5">
            <Monitor className="h-3.5 w-3.5" />
            Sessions
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <Card className="max-w-2xl">
            <CardContent className="p-6 space-y-5">
              <div>
                <h2 className="text-base font-semibold">Profile</h2>
                <p className="text-xs text-muted-foreground">Your personal information.</p>
              </div>
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="s-name">Full name</Label>
                  <Input
                    id="s-name"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="s-email">Email</Label>
                  <Input id="s-email" value={profile.email} disabled />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="s-phone">Phone</Label>
                  <Input id="s-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="s-desig">Designation</Label>
                  <Input
                    id="s-desig"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                  />
                </div>
                <Button type="submit" disabled={savingProfile}>
                  {savingProfile ? "Saving..." : "Save changes"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="password">
          <Card className="max-w-2xl">
            <CardContent className="p-6 space-y-5">
              <div>
                <h2 className="text-base font-semibold">Change password</h2>
                <p className="text-xs text-muted-foreground">{PASSWORD_POLICY_HINT}</p>
              </div>
              <form onSubmit={handleUpdatePassword} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="s-current-pass">Current password</Label>
                  <PasswordInputField
                    id="s-current-pass"
                    value={currentPassword}
                    onChange={(v) => {
                      setCurrentPassword(v);
                      if (passwordError) setPasswordError(null);
                    }}
                    placeholder="Enter your current password"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="s-new-pass">New password</Label>
                  <PasswordInputField
                    id="s-new-pass"
                    value={newPassword}
                    onChange={(v) => {
                      setNewPassword(v);
                      if (passwordError) setPasswordError(null);
                    }}
                    placeholder="Min 8 chars, A-Z, a-z, 0-9, symbol"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="s-conf-pass">Confirm password</Label>
                  <PasswordInputField
                    id="s-conf-pass"
                    value={confirmPassword}
                    onChange={(v) => {
                      setConfirmPassword(v);
                      if (passwordError) setPasswordError(null);
                    }}
                    placeholder="Re-enter new password"
                  />
                </div>
                {passwordError && (
                  <p className="text-xs font-medium text-destructive">{passwordError}</p>
                )}
                <Button type="submit" disabled={savingPassword}>
                  {savingPassword ? "Updating..." : "Update password"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notifications">
          <Card className="max-w-2xl">
            <CardContent className="p-6 space-y-5">
              <div>
                <h2 className="text-base font-semibold">Notifications</h2>
                <p className="text-xs text-muted-foreground">
                  Choose which email and in-app alerts you receive.
                </p>
              </div>
              <form onSubmit={handleSavePrefs} className="space-y-4">
                {(
                  [
                    [
                      "emailRenewals",
                      "Policy renewal reminders",
                      "Receive alerts for upcoming policy expirations.",
                    ],
                    [
                      "emailStageChanges",
                      "Deal stage updates",
                      "Notify when deals move across pipeline stages.",
                    ],
                    [
                      "emailTaskAssigned",
                      "Task assignments",
                      "Notify when a follow-up task is assigned to you.",
                    ],
                    [
                      "emailTicketUpdates",
                      "Service desk tickets",
                      "Notify when tickets or replies are updated.",
                    ],
                  ] as const
                ).map(([key, title, desc]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-4 py-2 border-b border-border last:border-0"
                  >
                    <div>
                      <div className="text-sm font-medium">{title}</div>
                      <div className="text-xs text-muted-foreground">{desc}</div>
                    </div>
                    <Switch
                      checked={prefs[key]}
                      onCheckedChange={(checked) =>
                        setPrefs((prev) => ({ ...prev, [key]: checked }))
                      }
                    />
                  </div>
                ))}
                <Button type="submit" disabled={savingPrefs}>
                  {savingPrefs ? "Saving..." : "Save preferences"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="security">
          <Card className="max-w-2xl">
            <CardContent className="p-6 space-y-4">
              <div>
                <h2 className="text-base font-semibold">Security</h2>
                <p className="text-xs text-muted-foreground">
                  Account access status and recent sign-in activity.
                </p>
              </div>
              <div className="divide-y divide-border text-sm">
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-muted-foreground">Role</span>
                  <Badge variant="outline" className="capitalize">
                    {profile.role.replace("_", " ")}
                  </Badge>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-muted-foreground">Account Status</span>
                  <Badge variant={profile.isLocked ? "destructive" : "secondary"}>
                    {profile.isLocked ? "Locked" : "Active"}
                  </Badge>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-muted-foreground">Last Sign In</span>
                  <span className="font-medium">
                    {profile.lastSignInAt ? fmtDate(profile.lastSignInAt) : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-muted-foreground">Authentication</span>
                  <span className="font-medium">Invite-only · Clerk Headless Auth</span>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sessions" className="space-y-5">
          <Card>
            <CardContent className="p-6 space-y-4">
              <div>
                <h2 className="text-base font-semibold">Your other sessions</h2>
                <p className="text-xs text-muted-foreground">
                  Sign out any other browsers or devices where your account is signed in.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={revokingOthers}
                onClick={handleSignOutOthers}
              >
                {revokingOthers ? "Signing out..." : "Sign out of my other sessions"}
              </Button>
            </CardContent>
          </Card>

          {isAdmin && (
            <Card>
              <CardContent className="p-6 space-y-4">
                <div>
                  <h2 className="text-base font-semibold">All active sessions (Admin)</h2>
                  <p className="text-xs text-muted-foreground">
                    Revoke sessions for any user across the organization.
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="border-b border-border text-xs text-muted-foreground">
                      <tr>
                        <th className="text-left pb-2 pr-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">User</th>
                        <th className="text-left pb-2 px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Device / User-Agent</th>
                        <th className="text-left pb-2 px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">IP</th>
                        <th className="text-left pb-2 px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Signed in</th>
                        <th className="text-left pb-2 px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Expires</th>
                        <th className="text-right pb-2 pl-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {activeSessions.map((s) => (
                        <tr key={s.id}>
                          <td className="py-2.5 pr-3">
                            <div className="font-medium">{s.userName}</div>
                            <div className="text-xs text-muted-foreground">{s.userEmail}</div>
                          </td>
                          <td className="py-2.5 px-3 text-muted-foreground">{s.device}</td>
                          <td className="py-2.5 px-3 text-muted-foreground tabular-nums">
                            {s.ipAddress}
                          </td>
                          <td className="py-2.5 px-3 text-muted-foreground whitespace-nowrap">
                            {fmtDate(s.signedInAt)}
                          </td>
                          <td className="py-2.5 px-3 text-muted-foreground whitespace-nowrap">
                            {fmtDate(s.expiresAt)}
                          </td>
                          <td className="py-2.5 pl-3 text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={s.isCurrent || revokingId === s.id}
                              onClick={() => handleRevokeSession(s.id)}
                            >
                              {s.isCurrent
                                ? "Current"
                                : revokingId === s.id
                                  ? "Revoking..."
                                  : "Revoke"}
                            </Button>
                          </td>
                        </tr>
                      ))}
                      {activeSessions.length === 0 && (
                        <tr>
                          <td
                            colSpan={6}
                            className="py-8 text-center text-xs text-muted-foreground"
                          >
                            No active sessions
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-muted-foreground">
                  Revoking signs the user out of every device they are logged into.
                </p>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
