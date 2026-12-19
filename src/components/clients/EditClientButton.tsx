"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  updateClientDeltaAction,
  type ClientDeltaChanges,
} from "@/actions/clients.actions";

export interface EditableClientData {
  id: string;
  clientType: "corporate" | "individual";
  companyName: string | null;
  fullName: string | null;
  phone: string | null;
  email: string | null;
  cnic: string | null;
  city: string | null;
  address: string | null;
  renewalDate: string | null;
  pocName: string | null;
  pocNumber: string | null;
  pocEmail: string | null;
  pocDesignation: string | null;
  pocDepartment: string | null;
  pocAddress: string | null;
}

export function EditClientButton({ client }: { client: EditableClientData }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const [companyName, setCompanyName] = useState(client.companyName ?? "");
  const [fullName, setFullName] = useState(client.fullName ?? "");
  const [phone, setPhone] = useState(client.phone ?? "");
  const [email, setEmail] = useState(client.email ?? "");
  const [cnic, setCnic] = useState(client.cnic ?? "");
  const [city, setCity] = useState(client.city ?? "");
  const [address, setAddress] = useState(client.address ?? "");
  const [renewalDate, setRenewalDate] = useState(client.renewalDate?.slice(0, 10) ?? "");
  const [pocName, setPocName] = useState(client.pocName ?? "");
  const [pocNumber, setPocNumber] = useState(client.pocNumber ?? "");
  const [pocEmail, setPocEmail] = useState(client.pocEmail ?? "");
  const [pocDesignation, setPocDesignation] = useState(client.pocDesignation ?? "");
  const [pocDepartment, setPocDepartment] = useState(client.pocDepartment ?? "");
  const [pocAddress, setPocAddress] = useState(client.pocAddress ?? "");

  const handleOpen = () => {
    setCompanyName(client.companyName ?? "");
    setFullName(client.fullName ?? "");
    setPhone(client.phone ?? "");
    setEmail(client.email ?? "");
    setCnic(client.cnic ?? "");
    setCity(client.city ?? "");
    setAddress(client.address ?? "");
    setRenewalDate(client.renewalDate?.slice(0, 10) ?? "");
    setPocName(client.pocName ?? "");
    setPocNumber(client.pocNumber ?? "");
    setPocEmail(client.pocEmail ?? "");
    setPocDesignation(client.pocDesignation ?? "");
    setPocDepartment(client.pocDepartment ?? "");
    setPocAddress(client.pocAddress ?? "");
    setOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;

    const changes: ClientDeltaChanges = {};
    const diff = (
      key: keyof ClientDeltaChanges,
      nextVal: string,
      origVal: string | null,
    ) => {
      const trimmed = nextVal.trim();
      const orig = (origVal ?? "").trim();
      if (trimmed !== orig) {
        (changes as Record<string, string | null>)[key] = trimmed || null;
      }
    };

    diff("companyName", companyName, client.companyName);
    diff("fullName", fullName, client.fullName);
    diff("phone", phone, client.phone);
    diff("email", email, client.email);
    diff("cnic", cnic, client.cnic);
    diff("city", city, client.city);
    diff("address", address, client.address);
    diff("renewalDate", renewalDate, client.renewalDate?.slice(0, 10) ?? null);
    diff("pocName", pocName, client.pocName);
    diff("pocNumber", pocNumber, client.pocNumber);
    diff("pocEmail", pocEmail, client.pocEmail);
    diff("pocDesignation", pocDesignation, client.pocDesignation);
    diff("pocDepartment", pocDepartment, client.pocDepartment);
    diff("pocAddress", pocAddress, client.pocAddress);

    if (Object.keys(changes).length === 0) {
      setOpen(false);
      return;
    }

    setBusy(true);
    const res = await updateClientDeltaAction({ id: client.id, changes });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Client updated.");
    setOpen(false);
    router.refresh();
  };

  return (
    <>
      <Button size="sm" onClick={handleOpen}>
        <Pencil className="mr-1.5 h-4 w-4" />
        Edit Client
      </Button>

      <Dialog open={open} onOpenChange={(v) => !busy && setOpen(v)}>
        <DialogContent className="sm:max-w-[620px] max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Client</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {client.clientType === "corporate" ? (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="ec-company">Company Name</Label>
                  <Input
                    id="ec-company"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                  />
                </div>
              ) : (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="ec-full">Full Name</Label>
                  <Input
                    id="ec-full"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="ec-phone">Phone</Label>
                <Input id="ec-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ec-email">Email</Label>
                <Input
                  id="ec-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ec-cnic">CNIC</Label>
                <Input id="ec-cnic" value={cnic} onChange={(e) => setCnic(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ec-city">City</Label>
                <Input id="ec-city" value={city} onChange={(e) => setCity(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ec-renewal">Renewal Date</Label>
                <Input
                  id="ec-renewal"
                  type="date"
                  value={renewalDate}
                  onChange={(e) => setRenewalDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ec-address">Address</Label>
                <Input
                  id="ec-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </div>
            </div>

            <div className="rounded-md border border-border/60 p-3 space-y-3">
              <div className="text-sm font-medium">Point of Contact</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ec-poc-name">POC Name</Label>
                  <Input
                    id="ec-poc-name"
                    value={pocName}
                    onChange={(e) => setPocName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ec-poc-phone">POC Phone</Label>
                  <Input
                    id="ec-poc-phone"
                    value={pocNumber}
                    onChange={(e) => setPocNumber(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ec-poc-email">POC Email</Label>
                  <Input
                    id="ec-poc-email"
                    type="email"
                    value={pocEmail}
                    onChange={(e) => setPocEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ec-poc-desig">POC Designation</Label>
                  <Input
                    id="ec-poc-desig"
                    value={pocDesignation}
                    onChange={(e) => setPocDesignation(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ec-poc-dept">POC Department</Label>
                  <Input
                    id="ec-poc-dept"
                    value={pocDepartment}
                    onChange={(e) => setPocDepartment(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ec-poc-addr">POC Address</Label>
                  <Input
                    id="ec-poc-addr"
                    value={pocAddress}
                    onChange={(e) => setPocAddress(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
