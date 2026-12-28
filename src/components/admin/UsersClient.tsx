"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
  Unlock,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import {
  createUserAction,
  deleteUserAction,
  resetUserPasswordAction,
  updateUserAction,
  updateUserProfileAction,
} from "@/actions/admin.actions";
import { updateEmployeeProfileDetailsAction } from "@/actions/employee-profile.actions";
import { fmtDate } from "@/lib/format";
import { PASSWORD_POLICY_HINT, validatePassword } from "@/lib/password-policy";

export interface UserRowItem {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  designation: string | null;
  teamId: string | null;
  branchId: string | null;
  role: "admin" | "management" | "team_lead" | "do" | "operation" | "accounts";
  isLocked: boolean;
  isOnline?: boolean;
  lastLoginAt: string | null;
}

const ROLE_OPTIONS: SearchableOption[] = [
  { value: "do", label: "do" },
  { value: "team_lead", label: "team lead" },
  { value: "operation", label: "operation" },
  { value: "accounts", label: "accounts" },
  { value: "management", label: "management" },
  { value: "admin", label: "admin" },
];

export function UsersClient({
  users,
  teamOptions,
  branchOptions = [],
  currentUserId,
  rehireProfiles,
}: {
  users: UserRowItem[];
  teamOptions: SearchableOption[];
  branchOptions?: SearchableOption[];
  currentUserId: string;
  rehireProfiles: { id: string; fullName: string; email: string }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [reuseProfileId, setReuseProfileId] = useState("");
  const [password, setPassword] = useState("");
  const [showCreatePass, setShowCreatePass] = useState(false);
  const [createPassError, setCreatePassError] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [designation, setDesignation] = useState("");
  const [department, setDepartment] = useState("");
  const [cnicNumber, setCnicNumber] = useState("");
  const [cnicExpiryDate, setCnicExpiryDate] = useState("");
  const [joiningDate, setJoiningDate] = useState("");
  const [role, setRole] = useState<
    "admin" | "management" | "team_lead" | "do" | "operation" | "accounts"
  >("do");
  const [teamId, setTeamId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [resetUser, setResetUser] = useState<UserRowItem | null>(null);
  const [editUser, setEditUser] = useState<UserRowItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editDesignation, setEditDesignation] = useState("");

  const handleSaveEditUser = async () => {
    if (!editUser) return;
    const res = await updateUserProfileAction({
      profileId: editUser.id,
      fullName: editName,
      phone: editPhone || null,
      designation: editDesignation || null,
    });
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("User profile updated.");
    setEditUser(null);
    router.refresh();
  };
  const [resetPass, setResetPass] = useState("");
  const [showResetPass, setShowResetPass] = useState(false);
  const [resetPassError, setResetPassError] = useState<string | null>(null);

  const deleteTarget = users.find((u) => u.id === deleteId) ?? null;

  const handleDelete = async () => {
    if (!deleteId || busy) return;
    setBusy(true);
    const res = await deleteUserAction(deleteId);
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("User deleted. Access revoked.");
    setDeleteId(null);
    router.refresh();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim() || busy) return;
    const passwordErr = validatePassword(password);
    if (passwordErr) {
      setCreatePassError(passwordErr);
      toast.error(passwordErr);
      return;
    }
    setCreatePassError(null);
    setBusy(true);
    const res = await createUserAction({
      fullName: fullName.trim(),
      email: email.trim(),
      password,
      phone: phone.trim() || null,
      designation: designation.trim() || null,
      role,
      teamId: teamId || null,
      branchId: branchId || null,
      reuseProfileId: reuseProfileId || null,
    });
    setBusy(false);
    if (res.error) {
      setCreatePassError(res.error);
      toast.error(res.error);
      return;
    }
    if (
      res.data?.id &&
      (department.trim() || cnicNumber.trim() || cnicExpiryDate || joiningDate)
    ) {
      await updateEmployeeProfileDetailsAction({
        profileId: res.data.id,
        fullName: fullName.trim(),
        phone: phone.trim() || null,
        designation: designation.trim() || null,
        department: department.trim() || null,
        cnicNumber: cnicNumber.trim() || null,
        cnicExpiryDate: cnicExpiryDate || null,
        joiningDate: joiningDate || null,
      });
    }
    toast.success("User created.");
    setFullName("");
    setEmail("");
    setReuseProfileId("");
    setPassword("");
    setPhone("");
    setDesignation("");
    setDepartment("");
    setCnicNumber("");
    setCnicExpiryDate("");
    setJoiningDate("");
    setRole("do");
    setTeamId("");
    setBranchId("");
    setOpen(false);
    router.refresh();
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUser || busy) return;
    const passwordErr = validatePassword(resetPass);
    if (passwordErr) {
      setResetPassError(passwordErr);
      toast.error(passwordErr);
      return;
    }
    setResetPassError(null);
    setBusy(true);
    const res = await resetUserPasswordAction({
      userId: resetUser.id,
      newPassword: resetPass,
    });
    setBusy(false);
    if (res.error) {
      setResetPassError(res.error);
      toast.error(res.error);
      return;
    }
    toast.success(`Password updated for ${resetUser.fullName}.`);
    setResetUser(null);
    setResetPass("");
    setResetPassError(null);
    router.refresh();
  };

  const [sortKey, setSortKey] = useState<"name" | "team" | "branch" | "role" | "lastLogin">("lastLogin");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const toggleSort = (key: "name" | "team" | "branch" | "role" | "lastLogin") => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "lastLogin" ? "desc" : "asc");
    }
  };

  const teamNameMap = useMemo(
    () => new Map(teamOptions.map((t) => [t.value, t.label])),
    [teamOptions],
  );
  const branchNameMap = useMemo(
    () => new Map(branchOptions.map((b) => [b.value, b.label])),
    [branchOptions],
  );

  const sortedUsers = useMemo(() => {
    const dir = sortDir === "asc" ? 1 : -1;
    return users.slice().sort((a, b) => {
      if (sortKey === "lastLogin") {
        const ta = a.lastLoginAt ? new Date(a.lastLoginAt).getTime() : -1;
        const tb = b.lastLoginAt ? new Date(b.lastLoginAt).getTime() : -1;
        if (ta !== tb) return (ta - tb) * dir;
        return a.fullName.localeCompare(b.fullName);
      }
      if (sortKey === "team") {
        const va = (a.teamId ? teamNameMap.get(a.teamId) : "") || "";
        const vb = (b.teamId ? teamNameMap.get(b.teamId) : "") || "";
        const cmp = va.localeCompare(vb);
        return cmp !== 0 ? cmp * dir : a.fullName.localeCompare(b.fullName);
      }
      if (sortKey === "branch") {
        const va = (a.branchId ? branchNameMap.get(a.branchId) : "") || "";
        const vb = (b.branchId ? branchNameMap.get(b.branchId) : "") || "";
        const cmp = va.localeCompare(vb);
        return cmp !== 0 ? cmp * dir : a.fullName.localeCompare(b.fullName);
      }
      if (sortKey === "role") {
        const cmp = a.role.localeCompare(b.role);
        return cmp !== 0 ? cmp * dir : a.fullName.localeCompare(b.fullName);
      }
      return a.fullName.localeCompare(b.fullName) * dir;
    });
  }, [users, sortKey, sortDir, teamNameMap, branchNameMap]);

  const SortIcon = ({ col }: { col: "name" | "team" | "branch" | "role" | "lastLogin" }) => {
    if (sortKey !== col) return <ArrowUpDown className="h-3.5 w-3.5 opacity-40" />;
    return sortDir === "asc" ? (
      <ChevronUp className="h-3.5 w-3.5 text-primary" />
    ) : (
      <ChevronDown className="h-3.5 w-3.5 text-primary" />
    );
  };

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Users</h1>
          <p className="text-sm text-muted-foreground">
            Manage roles, teams and DO profiles. Create accounts for new Development Officers and
            Team Leads.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="mr-1.5 h-4 w-4" />
          New User
        </Button>
      </div>

      <Card className="overflow-hidden">
        <CardContent className="p-0">
          <div className="w-full max-h-[85vh] overflow-auto [scrollbar-width:thin]">
          <table className="w-full min-w-[920px] text-sm">
            <thead className="sticky top-0 z-20 bg-muted border-b text-xs uppercase text-muted-foreground">
              <tr>
                <th className="sticky left-0 z-30 bg-muted border-r text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <button
                    type="button"
                    onClick={() => toggleSort("name")}
                    className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                  >
                    Name <SortIcon col="name" />
                  </button>
                </th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Email</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Designation</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <button
                    type="button"
                    onClick={() => toggleSort("team")}
                    className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                  >
                    Team <SortIcon col="team" />
                  </button>
                </th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <button
                    type="button"
                    onClick={() => toggleSort("branch")}
                    className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                  >
                    Branch <SortIcon col="branch" />
                  </button>
                </th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <button
                    type="button"
                    onClick={() => toggleSort("role")}
                    className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                  >
                    Role <SortIcon col="role" />
                  </button>
                </th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <button
                    type="button"
                    onClick={() => toggleSort("lastLogin")}
                    className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                  >
                    Last Login <SortIcon col="lastLogin" />
                  </button>
                </th>
                <th className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {sortedUsers.map((u) => (
                <tr key={u.id} className="hover:bg-muted/30">
                  <td className="sticky left-0 z-10 bg-card border-r px-4 py-3 font-medium whitespace-nowrap">
                    <span>{u.fullName}</span>
                    {u.isLocked && (
                      <Badge variant="destructive" className="ml-2 text-xs px-1.5 py-0">
                        LOCKED
                      </Badge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{u.email}</td>
                  <td className="px-4 py-3 text-muted-foreground">{u.designation || "—"}</td>
                  <td className="px-4 py-3 min-w-[170px]">
                    <SearchableSelect
                      options={[{ value: "", label: "—" }, ...teamOptions]}
                      value={u.teamId ?? ""}
                      onValueChange={async (val) => {
                        const res = await updateUserAction({
                          userId: u.id,
                          teamId: val || null,
                        });
                        if (res.error) toast.error(res.error);
                        else {
                          toast.success("Team updated.");
                          router.refresh();
                        }
                      }}
                    />
                  </td>
                  <td className="px-4 py-3 min-w-[170px]">
                    <SearchableSelect
                      options={[{ value: "", label: "—" }, ...branchOptions]}
                      value={u.branchId ?? ""}
                      onValueChange={async (val) => {
                        const res = await updateUserAction({
                          userId: u.id,
                          branchId: val || null,
                        });
                        if (res.error) toast.error(res.error);
                        else {
                          toast.success("Branch updated.");
                          router.refresh();
                        }
                      }}
                    />
                  </td>
                  <td className="px-4 py-3 min-w-[140px]">
                    {u.id === currentUserId ? (
                      <Badge
                        variant="outline"
                        className="text-xs capitalize whitespace-nowrap"
                        title="You cannot change your own role"
                      >
                        {u.role.replace("_", " ")}
                      </Badge>
                    ) : (
                      <SearchableSelect
                        options={ROLE_OPTIONS}
                        value={u.role}
                        onValueChange={async (val) => {
                          if (!val || val === u.role) return;
                          const res = await updateUserAction({
                            userId: u.id,
                            role: val as UserRowItem["role"],
                          });
                          if (res.error) toast.error(res.error);
                          else {
                            toast.success("Role updated.");
                            router.refresh();
                          }
                        }}
                      />
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                    {u.isOnline ? (
                      <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-50 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-400 dark:hover:bg-emerald-950/40 gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                        Online
                      </Badge>
                    ) : u.lastLoginAt ? (() => {
                      const diffSec = Math.max(0, Math.floor((Date.now() - new Date(u.lastLoginAt).getTime()) / 1000));
                      if (diffSec < 300) {
                        return (
                          <div className="flex items-center gap-1.5">
                            <span className="inline-block h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                            <Badge variant="outline" className="text-xs font-medium border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-400">
                              Online ({diffSec < 60 ? `${diffSec}s` : `${Math.floor(diffSec / 60)}m`} ago)
                            </Badge>
                          </div>
                        );
                      }
                      if (diffSec < 3600) {
                        return <span className="text-xs tabular-nums">{Math.floor(diffSec / 60)}m ago</span>;
                      }
                      if (diffSec < 86400) {
                        return <span className="text-xs tabular-nums">{Math.floor(diffSec / 3600)}h ago</span>;
                      }
                      return (
                        <span
                          suppressHydrationWarning
                          className="text-xs tabular-nums"
                          title={new Date(u.lastLoginAt).toLocaleString()}
                        >
                          {fmtDate(u.lastLoginAt)} {new Date(u.lastLoginAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                        </span>
                      );
                    })() : (
                      <Badge variant="outline" className="text-xs font-normal text-muted-foreground">
                        Never
                      </Badge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          aria-label={`Actions for ${u.fullName}`}
                        >
                          <MoreVertical className="h-4 w-4 text-muted-foreground" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-44">
                        <DropdownMenuItem asChild>
                          <Link href={`/users/${u.id}`} className="flex items-center gap-2 cursor-pointer">
                            <Eye className="h-4 w-4 text-muted-foreground" />
                            View Profile
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="flex items-center gap-2 cursor-pointer"
                          onClick={() => {
                            setEditUser(u);
                            setEditName(u.fullName);
                            setEditPhone(u.phone ?? "");
                            setEditDesignation(u.designation ?? "");
                          }}
                        >
                          <Pencil className="h-4 w-4 text-muted-foreground" />
                          Edit Details
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="flex items-center gap-2 cursor-pointer"
                          onClick={() => {
                            setResetUser(u);
                            setResetPass("");
                            setShowResetPass(false);
                          }}
                        >
                          <KeyRound className="h-4 w-4 text-muted-foreground" />
                          Reset Password
                        </DropdownMenuItem>
                        {u.id !== currentUserId && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              className="flex items-center gap-2 cursor-pointer"
                              onClick={async () => {
                                const res = await updateUserAction({
                                  userId: u.id,
                                  isLocked: !u.isLocked,
                                });
                                if (res.error) toast.error(res.error);
                                else {
                                  toast.success(u.isLocked ? "User unlocked." : "User locked.");
                                  router.refresh();
                                }
                              }}
                            >
                              {u.isLocked ? (
                                <>
                                  <Unlock className="h-4 w-4 text-emerald-600" />
                                  Unlock User
                                </>
                              ) : (
                                <>
                                  <Lock className="h-4 w-4 text-amber-600" />
                                  Lock User
                                </>
                              )}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="flex items-center gap-2 cursor-pointer text-destructive focus:text-destructive"
                              onClick={() => setDeleteId(u.id)}
                            >
                              <Trash2 className="h-4 w-4" />
                              Delete User
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Create New User</DialogTitle>
            <DialogDescription>
              Add an agent, team lead, manager or admin. They can sign in with the password you set.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            {rehireProfiles.length > 0 && (
              <div className="space-y-1.5">
                <Label>Rehire a terminated profile</Label>
                <SearchableSelect
                  options={[
                    { value: "", label: "New user" },
                    ...rehireProfiles.map((p) => ({
                      value: p.id,
                      label: `${p.fullName} (${p.email})`,
                    })),
                  ]}
                  value={reuseProfileId}
                  onValueChange={(val) => {
                    setReuseProfileId(val);
                    const picked = rehireProfiles.find((p) => p.id === val);
                    if (picked) {
                      setFullName(picked.fullName);
                      setEmail(picked.email);
                    }
                  }}
                />
                <p className="text-xs text-muted-foreground">
                  Keeps the employee&apos;s deal, client and audit history. Change the email below
                  if they return with a new address.
                </p>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="u-name">Full Name *</Label>
              <Input
                id="u-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="u-email">Email *</Label>
                <Input
                  id="u-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="u-pass">Password *</Label>
                <div className="relative">
                  <Input
                    id="u-pass"
                    type={showCreatePass ? "text" : "password"}
                    minLength={8}
                    placeholder="Min 8 chars, A-Z, a-z, 0-9, symbol"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (createPassError) setCreatePassError(null);
                    }}
                    required
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreatePass((v) => !v)}
                    aria-label={showCreatePass ? "Hide password" : "Show password"}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground"
                  >
                    {showCreatePass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-muted-foreground">{PASSWORD_POLICY_HINT}</p>
                {createPassError && (
                  <p className="text-xs font-medium text-destructive">{createPassError}</p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="u-phone">Phone</Label>
                <Input id="u-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="u-desig">Designation</Label>
                <Input
                  id="u-desig"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Role</Label>
                <SearchableSelect
                  options={ROLE_OPTIONS}
                  value={role}
                  onValueChange={(v) => setRole(v as UserRowItem["role"])}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Team</Label>
                <SearchableSelect
                  options={[{ value: "", label: "None" }, ...teamOptions]}
                  value={teamId}
                  onValueChange={setTeamId}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Branch</Label>
                <SearchableSelect
                  options={[{ value: "", label: "None" }, ...branchOptions]}
                  value={branchId}
                  onValueChange={setBranchId}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="u-dept">Department</Label>
                <Input
                  id="u-dept"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="u-join">Joining Date</Label>
                <Input
                  id="u-join"
                  type="date"
                  value={joiningDate}
                  onChange={(e) => setJoiningDate(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="u-cnic">CNIC Number</Label>
                <Input
                  id="u-cnic"
                  placeholder="XXXXX-XXXXXXX-X"
                  value={cnicNumber}
                  onChange={(e) => setCnicNumber(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="u-cnic-exp">CNIC Expiry Date</Label>
                <Input
                  id="u-cnic-exp"
                  type="date"
                  value={cnicExpiryDate}
                  onChange={(e) => setCnicExpiryDate(e.target.value)}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Creating..." : "Create"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!deleteId}
        onOpenChange={(value) => {
          if (!value && !busy) setDeleteId(null);
        }}
      >
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Delete User</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            This revokes{" "}
            <span className="font-medium text-foreground">
              {deleteTarget?.fullName ?? "this user"}
            </span>
            &apos;s sign-in access and deactivates the account. Financial, deal and audit history is
            retained. This cannot be undone from the UI.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setDeleteId(null)}
            >
              Cancel
            </Button>
            <Button type="button" variant="destructive" disabled={busy} onClick={handleDelete}>
              {busy ? "Deleting..." : "Delete"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!resetUser}
        onOpenChange={(value) => {
          if (!value && !busy) {
            setResetUser(null);
            setResetPass("");
            setResetPassError(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Reset Password</DialogTitle>
            <DialogDescription>
              Set a new password for{" "}
              <span className="font-medium text-foreground">
                {resetUser?.fullName ?? "this user"}
              </span>{" "}
              ({resetUser?.email}).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleResetPassword} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="reset-user-pass">New Password *</Label>
              <div className="relative">
                <Input
                  id="reset-user-pass"
                  type={showResetPass ? "text" : "password"}
                  minLength={8}
                  placeholder="Min 8 chars, A-Z, a-z, 0-9, symbol"
                  value={resetPass}
                  onChange={(e) => {
                    setResetPass(e.target.value);
                    if (resetPassError) setResetPassError(null);
                  }}
                  required
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowResetPass((v) => !v)}
                  aria-label={showResetPass ? "Hide password" : "Show password"}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground"
                >
                  {showResetPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p className="text-[11px] text-muted-foreground">{PASSWORD_POLICY_HINT}</p>
              {resetPassError && (
                <p className="text-xs font-medium text-destructive">{resetPassError}</p>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setResetUser(null);
                  setResetPass("");
                  setResetPassError(null);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Updating..." : "Update Password"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(editUser)} onOpenChange={(o) => !o && setEditUser(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit User Profile</DialogTitle>
            <DialogDescription>
              Update full name, phone number, and designation.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label>Full Name *</Label>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Phone Number</Label>
              <Input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} placeholder="03xx-xxxxxxx" />
            </div>
            <div className="space-y-1">
              <Label>Designation</Label>
              <Input value={editDesignation} onChange={(e) => setEditDesignation(e.target.value)} placeholder="e.g. Senior DO" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setEditUser(null)}>Cancel</Button>
              <Button onClick={handleSaveEditUser}>Save Changes</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
