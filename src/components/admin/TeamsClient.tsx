"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import {
  addTeamMemberAction,
  createTeamAction,
  deleteTeamAction,
  removeTeamMemberAction,
  updateTeamAction,
  updateTeamLeadAction,
} from "@/actions/admin.actions";

export interface TeamCardItem {
  id: string;
  name: string;
  location: string | null;
  leadId: string | null;
  members: { id: string; fullName: string; designation: string | null }[];
}

export function TeamsClient({
  teams,
  staffOptions,
}: {
  teams: TeamCardItem[];
  staffOptions: SearchableOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [leadId, setLeadId] = useState("");
  const [editingTeam, setEditingTeam] = useState<TeamCardItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editLocation, setEditLocation] = useState("");

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTeam || !editName.trim() || busy) return;
    setBusy(true);
    const res = await updateTeamAction({
      teamId: editingTeam.id,
      name: editName.trim(),
      location: editLocation.trim() || null,
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Team updated.");
    setEditingTeam(null);
    router.refresh();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    const res = await createTeamAction({
      name: name.trim(),
      location: location.trim() || null,
      leadId: leadId || null,
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Team created.");
    setName("");
    setLocation("");
    setLeadId("");
    setOpen(false);
    router.refresh();
  };

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Teams</h1>
          <p className="text-sm text-muted-foreground">
            Branches and team leads. DOs are managed in Users.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="mr-1.5 h-4 w-4" />
          New Team
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {teams.map((t) => (
          <Card key={t.id}>
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <CardTitle className="text-base">{t.name}</CardTitle>
                  {t.location && (
                    <p className="text-xs text-muted-foreground mt-0.5">{t.location}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">
                    {t.members.length} {t.members.length === 1 ? "member" : "members"}
                  </span>
                  <Button
                    size="icon"
                    aria-label="Edit team"
                    variant="ghost"
                    className="h-7 w-7"
                    onClick={() => {
                      setEditingTeam(t);
                      setEditName(t.name);
                      setEditLocation(t.location ?? "");
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    aria-label="Delete team"
                    variant="ghost"
                    className="h-7 w-7 text-rose-600"
                    onClick={async () => {
                      const res = await deleteTeamAction(t.id);
                      if (res.error) toast.error(res.error);
                      else {
                        toast.success("Team deleted.");
                        router.refresh();
                      }
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Team Lead</Label>
                <SearchableSelect
                  options={[{ value: "", label: "Assign a team lead" }, ...staffOptions]}
                  value={t.leadId ?? ""}
                  onValueChange={async (val) => {
                    const res = await updateTeamLeadAction({
                      teamId: t.id,
                      leadId: val || null,
                    });
                    if (res.error) toast.error(res.error);
                    else {
                      toast.success("Team lead updated.");
                      router.refresh();
                    }
                  }}
                  placeholder="Assign a team lead"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground">Members</Label>
                {t.members.length === 0 ? (
                  <p className="text-xs italic text-muted-foreground">No members yet</p>
                ) : (
                  <div className="space-y-1 text-xs">
                    {t.members.map((m) => (
                      <div key={m.id} className="flex items-center justify-between gap-2 py-0.5">
                        <div className="min-w-0">
                          <span className="font-medium text-foreground">{m.fullName}</span>
                          <span className="text-muted-foreground ml-2">
                            {m.designation || "Member"}
                          </span>
                        </div>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Remove ${m.fullName} from team`}
                          className="h-6 w-6 text-rose-600 shrink-0"
                          onClick={async () => {
                            const res = await removeTeamMemberAction({
                              teamId: t.id,
                              profileId: m.id,
                            });
                            if (res.error) toast.error(res.error);
                            else {
                              toast.success(`${m.fullName} removed from team.`);
                              router.refresh();
                            }
                          }}
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="pt-1">
                  <SearchableSelect
                    options={staffOptions.filter(
                      (opt) => !t.members.some((m) => m.id === opt.value),
                    )}
                    value=""
                    placeholder="+ Add member to team..."
                    searchPlaceholder="Search employee..."
                    onValueChange={async (val) => {
                      if (!val) return;
                      const res = await addTeamMemberAction({
                        teamId: t.id,
                        profileId: val,
                      });
                      if (res.error) toast.error(res.error);
                      else {
                        toast.success("Member added to team.");
                        router.refresh();
                      }
                    }}
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>New Team</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="tm-name">Team Name *</Label>
              <Input id="tm-name" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tm-loc">Location</Label>
              <Input id="tm-loc" value={location} onChange={(e) => setLocation(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Team Lead</Label>
              <SearchableSelect
                options={[{ value: "", label: "Select lead (optional)" }, ...staffOptions]}
                value={leadId}
                onValueChange={setLeadId}
                placeholder="Select lead (optional)"
              />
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

      <Dialog open={Boolean(editingTeam)} onOpenChange={(o) => !o && setEditingTeam(null)}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Edit Team</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleEditSave} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="edit-tm-name">Team Name *</Label>
              <Input
                id="edit-tm-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-tm-loc">Location</Label>
              <Input
                id="edit-tm-loc"
                value={editLocation}
                onChange={(e) => setEditLocation(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditingTeam(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
