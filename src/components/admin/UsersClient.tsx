"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Lock, Plus, Trash2, Unlock } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import { createUserAction, deleteUserAction, updateUserAction } from "@/actions/admin.actions";

export interface UserRowItem {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  designation: string | null;
  teamId: string | null;
  role: "admin" | "management" | "team_lead" | "do";
  isLocked: boolean;
}

const ROLE_OPTIONS: SearchableOption[] = [
  { value: "do", label: "do" },
  { value: "team_lead", label: "team lead" },
  { value: "management", label: "management" },
  { value: "admin", label: "admin" },
];

export function UsersClient({
  users,
  teamOptions,
}: {
  users: UserRowItem[];
  teamOptions: SearchableOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [designation, setDesignation] = useState("");
  const [role, setRole] = useState<"admin" | "management" | "team_lead" | "do">("do");
  const [teamId, setTeamId] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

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
    setBusy(true);
    const res = await createUserAction({
      fullName: fullName.trim(),
      email: email.trim(),
      phone: phone.trim() || null,
      designation: designation.trim() || null,
      role,
      teamId: teamId || null,
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("User created.");
    setFullName("");
    setEmail("");
    setPhone("");
    setDesignation("");
    setRole("do");
    setTeamId("");
    setOpen(false);
    router.refresh();
  };

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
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

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="text-left px-4 py-3">Name</th>
                <th className="text-left px-4 py-3">Email</th>
                <th className="text-left px-4 py-3">Phone</th>
                <th className="text-left px-4 py-3">Designation</th>
                <th className="text-left px-4 py-3">Team</th>
                <th className="text-left px-4 py-3">Role</th>
                <th className="text-right px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-medium whitespace-nowrap">{u.fullName}</td>
                  <td className="px-4 py-3 text-muted-foreground">{u.email}</td>
                  <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                    {u.phone || "—"}
                  </td>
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
                  <td className="px-4 py-3 min-w-[140px]">
                    <SearchableSelect
                      options={ROLE_OPTIONS}
                      value={u.role}
                      onValueChange={async (val) => {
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
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        title={u.isLocked ? "Unlock user" : "Lock user"}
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
                          <Lock className="h-4 w-4 text-rose-600" />
                        ) : (
                          <Unlock className="h-4 w-4 text-muted-foreground" />
                        )}
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        title="Delete user"
                        aria-label={`Delete ${u.fullName}`}
                        onClick={() => setDeleteId(u.id)}
                      >
                        <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Create New User</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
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
                <Label htmlFor="u-phone">Phone</Label>
                <Input id="u-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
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
    </div>
  );
}
