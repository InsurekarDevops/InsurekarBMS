"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  createBranchAction,
  deleteBranchAction,
  updateBranchAction,
} from "@/actions/branches.actions";

export interface BranchItem {
  id: string;
  name: string;
  city: string | null;
  address: string | null;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  isActive: boolean;
}

export function BranchesClient({ branches }: { branches: BranchItem[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<BranchItem | null>(null);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [radiusMeters, setRadiusMeters] = useState("175");
  const [isActive, setIsActive] = useState(true);

  const openNew = () => {
    setEditing(null);
    setName("");
    setCity("");
    setAddress("");
    setLatitude("");
    setLongitude("");
    setRadiusMeters("175");
    setIsActive(true);
    setOpen(true);
  };

  const openEdit = (b: BranchItem) => {
    setEditing(b);
    setName(b.name);
    setCity(b.city ?? "");
    setAddress(b.address ?? "");
    setLatitude(String(b.latitude));
    setLongitude(String(b.longitude));
    setRadiusMeters(String(b.radiusMeters));
    setIsActive(b.isActive);
    setOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const payload = {
      name: name.trim(),
      city: city.trim() || null,
      address: address.trim() || null,
      latitude: Number(latitude),
      longitude: Number(longitude),
      radiusMeters: Number(radiusMeters) || 175,
      isActive,
    };
    const res = editing
      ? await updateBranchAction({ id: editing.id, ...payload })
      : await createBranchAction(payload);
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(editing ? "Branch updated." : "Branch added.");
    setOpen(false);
    router.refresh();
  };

  const handleDelete = async (b: BranchItem) => {
    if (busy) return;
    setBusy(true);
    const res = await deleteBranchAction(b.id);
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(`${b.name} deleted.`);
    router.refresh();
  };

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Branches</h1>
          <p className="text-sm text-muted-foreground">
            Manage office branches, GPS coordinates, and geofence radius.
          </p>
        </div>
        <Button size="sm" onClick={openNew}>
          <Plus className="mr-1.5 h-4 w-4" />
          Add Branch
        </Button>
      </div>

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 border-b text-xs uppercase text-muted-foreground">
              <tr>
                <th className="p-3 text-left">Branch Name</th>
                <th className="p-3 text-left">City</th>
                <th className="p-3 text-left">Latitude</th>
                <th className="p-3 text-left">Longitude</th>
                <th className="p-3 text-right">Radius</th>
                <th className="p-3 text-left">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {branches.map((b) => (
                <tr key={b.id} className="hover:bg-muted/30">
                  <td className="p-3 font-medium">
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-primary shrink-0" />
                      <span>{b.name}</span>
                    </div>
                    {b.address && (
                      <div className="text-xs text-muted-foreground mt-0.5">{b.address}</div>
                    )}
                  </td>
                  <td className="p-3 text-muted-foreground">{b.city || "—"}</td>
                  <td className="p-3 font-mono text-xs tabular-nums">{b.latitude}</td>
                  <td className="p-3 font-mono text-xs tabular-nums">{b.longitude}</td>
                  <td className="p-3 text-right tabular-nums">{b.radiusMeters} m</td>
                  <td className="p-3">
                    <Badge variant={b.isActive ? "success" : "neutral"}>
                      {b.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </td>
                  <td className="p-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <a
                        href={`https://www.google.com/maps?q=${b.latitude},${b.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Button size="icon" variant="ghost" title="Open in Google Maps">
                          <ExternalLink className="h-4 w-4" />
                        </Button>
                      </a>
                      <Button
                        size="icon"
                        variant="ghost"
                        title="Edit branch"
                        onClick={() => openEdit(b)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={busy}
                        title="Delete branch"
                        onClick={() => handleDelete(b)}
                      >
                        <Trash2 className="h-4 w-4 text-rose-500" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {branches.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-muted-foreground">
                    No branches configured yet. Click &quot;Add Branch&quot; to create one.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={(v) => !busy && setOpen(v)}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Branch" : "Add Branch"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="br-name">Branch Name *</Label>
                <Input
                  id="br-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Lahore Branch"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="br-city">City</Label>
                <Input
                  id="br-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Lahore"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="br-radius">Radius (meters) *</Label>
                <Input
                  id="br-radius"
                  type="number"
                  min={25}
                  max={5000}
                  required
                  value={radiusMeters}
                  onChange={(e) => setRadiusMeters(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="br-lat">Latitude *</Label>
                <Input
                  id="br-lat"
                  type="number"
                  step="any"
                  required
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                  placeholder="31.5085891252755"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="br-lng">Longitude *</Label>
                <Input
                  id="br-lng"
                  type="number"
                  step="any"
                  required
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                  placeholder="74.31512045771622"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="br-addr">Address</Label>
                <Input
                  id="br-addr"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Optional office address..."
                />
              </div>
              <div className="sm:col-span-2 flex items-center gap-2 pt-1">
                <input
                  id="br-active"
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-input"
                />
                <Label htmlFor="br-active" className="cursor-pointer">
                  Active branch
                </Label>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving..." : editing ? "Save Changes" : "Add Branch"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
