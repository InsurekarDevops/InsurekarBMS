"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TableExportButton } from "@/components/shared/TableExportButton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { createClientAction, deleteClientAction } from "@/actions/clients.actions";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { SearchInput, SortableHead, type SortDirection } from "@/components/shared/TableControls";
import { fmtDate } from "@/lib/format";

export interface ClientListItem {
  id: string;
  clientType: string;
  companyName: string;
  fullName: string | null;
  phone: string | null;
  email: string | null;
  cnic: string | null;
  city: string | null;
  renewalDate: string | null;
  createdAt: string;
}

type SortKey = "name" | "createdAt";

export function ClientsClient({
  clients,
  isAdmin = false,
  pagination,
}: {
  clients: ClientListItem[];
  isAdmin?: boolean;
  /** Server-rendered pagination footer (page links + rows-per-page). */
  pagination?: React.ReactNode;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "corporate" | "individual">("all");
  const [sortKey, setSortKey] = useState<SortKey>("createdAt");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");

  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [clientType, setClientType] = useState<"corporate" | "individual">("corporate");
  const [companyName, setCompanyName] = useState("");
  const [fullName, setFullName] = useState("");
  const [industry, setIndustry] = useState("");
  const [city, setCity] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [ntn, setNtn] = useState("");
  const [cnic, setCnic] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [renewalDate, setRenewalDate] = useState("");

  const corporateCount = useMemo(
    () => clients.filter((c) => c.clientType === "corporate").length,
    [clients],
  );
  const individualCount = useMemo(
    () => clients.filter((c) => c.clientType === "individual").length,
    [clients],
  );

  const handleDeleteClient = async (c: ClientListItem) => {
    const label = c.companyName || c.fullName || "this client";
    if (!confirm(`Delete ${label}? This cannot be undone.`)) return;
    setBusy(true);
    const res = await deleteClientAction(c.id);
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(`Client "${label}" deleted.`);
    router.refresh();
  };

  const resetForm = () => {
    setCompanyName("");
    setFullName("");
    setIndustry("");
    setCity("");
    setPhone("");
    setEmail("");
    setNtn("");
    setCnic("");
    setAddress("");
    setNotes("");
    setRenewalDate("");
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const primaryName = clientType === "corporate" ? companyName.trim() : fullName.trim();
    if (!primaryName) {
      toast.error(
        clientType === "corporate" ? "Company Name is required." : "Full Name is required.",
      );
      return;
    }

    setBusy(true);
    const res = await createClientAction({
      clientType,
      companyName: primaryName,
      fullName: clientType === "individual" ? fullName.trim() : null,
      industry: clientType === "corporate" ? industry.trim() || null : null,
      ntn: clientType === "corporate" ? ntn.trim() || null : null,
      cnic: clientType === "individual" ? cnic.trim() || null : null,
      phone: phone.trim() || null,
      email: email.trim() || null,
      city: city.trim() || null,
      address: address.trim() || null,
      notes: notes.trim() || null,
      renewalDate: renewalDate || null,
    });
    setBusy(false);

    if (res.error) {
      toast.error(res.error);
      return;
    }

    toast.success("Client created successfully.");
    resetForm();
    setOpen(false);
    router.refresh();
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "name" ? "asc" : "desc");
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = clients.filter((c) => {
      if (typeFilter !== "all" && c.clientType !== typeFilter) return false;
      if (!q) return true;
      return (
        c.companyName.toLowerCase().includes(q) ||
        (c.fullName && c.fullName.toLowerCase().includes(q)) ||
        (c.phone && c.phone.toLowerCase().includes(q)) ||
        (c.cnic && c.cnic.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      const factor = sortDir === "asc" ? 1 : -1;
      if (sortKey === "name") {
        const aName = a.companyName || a.fullName || "";
        const bName = b.companyName || b.fullName || "";
        return aName.localeCompare(bName) * factor;
      }
      return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * factor;
    });
  }, [clients, search, typeFilter, sortKey, sortDir]);

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Clients</h1>
          <p className="text-sm text-muted-foreground">
            {filtered.length} client profiles in your authorized scope.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search client name, phone, or CNIC..."
          />
          <TableExportButton
            title="Clients"
            filename="clients-export"
            columns={[
              { header: "Name", key: "name", width: 24 },
              { header: "Type", key: "clientType", width: 14 },
              { header: "Phone", key: "phone", width: 18 },
              { header: "Email", key: "email", width: 24 },
              { header: "City", key: "city", width: 16 },
              { header: "Renewal Date", key: "renewalDate", width: 16 },
            ]}
            rows={filtered.map((c) => ({
              name: c.companyName || c.fullName || "—",
              clientType: c.clientType,
              phone: c.phone || "—",
              email: c.email || "—",
              city: c.city || "—",
              renewalDate: c.renewalDate ? fmtDate(c.renewalDate) : "—",
            }))}
          />
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" />
            New Client
          </Button>
        </div>
      </div>

      <Tabs
        value={typeFilter}
        onValueChange={(v) => setTypeFilter(v as "all" | "corporate" | "individual")}
      >
        <TabsList>
          <TabsTrigger value="all">All ({clients.length})</TabsTrigger>
          <TabsTrigger value="corporate">Corporate ({corporateCount})</TabsTrigger>
          <TabsTrigger value="individual">Individual ({individualCount})</TabsTrigger>
        </TabsList>
      </Tabs>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle>New Client</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Client Type</Label>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={clientType === "corporate" ? "default" : "outline"}
                  onClick={() => setClientType("corporate")}
                >
                  Corporate
                </Button>
                <Button
                  type="button"
                  variant={clientType === "individual" ? "default" : "outline"}
                  onClick={() => setClientType("individual")}
                >
                  Individual
                </Button>
              </div>
            </div>

            {clientType === "corporate" ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="c-company">Company Name *</Label>
                  <Input
                    id="c-company"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="c-industry">Industry</Label>
                  <Input
                    id="c-industry"
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="c-phone">Phone *</Label>
                  <Input
                    id="c-phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+92 3XX XXXXXXX"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="c-email">Email</Label>
                  <Input
                    id="c-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="c-city">City *</Label>
                  <Input id="c-city" value={city} onChange={(e) => setCity(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="c-ntn">NTN (Optional)</Label>
                  <Input id="c-ntn" value={ntn} onChange={(e) => setNtn(e.target.value)} />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="i-name">Full Name *</Label>
                  <Input
                    id="i-name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="i-cnic">CNIC (Optional)</Label>
                  <Input
                    id="i-cnic"
                    value={cnic}
                    onChange={(e) => setCnic(e.target.value)}
                    placeholder="12345-1234567-1"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="i-phone">Phone *</Label>
                  <Input
                    id="i-phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+92 3XX XXXXXXX"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="i-email">Email</Label>
                  <Input
                    id="i-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="i-city">City *</Label>
                  <Input id="i-city" value={city} onChange={(e) => setCity(e.target.value)} />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="cl-address">Address</Label>
              <Input id="cl-address" value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cl-renewal">Next-Year Renewal Date (45-Day Reminder)</Label>
              <Input
                id="cl-renewal"
                type="date"
                value={renewalDate}
                onChange={(e) => setRenewalDate(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cl-notes">Notes</Label>
              <Input id="cl-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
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

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <SortableHead
                  label="Company / Client"
                  active={sortKey === "name"}
                  direction={sortDir}
                  onSort={() => toggleSort("name")}
                />
                <TableHead>Type</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>CNIC</TableHead>
                <TableHead>City</TableHead>
                <TableHead>Renewal</TableHead>
                <SortableHead
                  label="Created"
                  active={sortKey === "createdAt"}
                  direction={sortDir}
                  onSort={() => toggleSort("createdAt")}
                />
                {isAdmin && <TableHead className="text-right">Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-semibold text-foreground">
                    {c.companyName || c.fullName || "—"}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={c.clientType} />
                  </TableCell>
                  <TableCell className="tabular-nums">{c.phone ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground tabular-nums">
                    {c.cnic ?? "—"}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{c.city ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground whitespace-nowrap">
                    {c.renewalDate ? fmtDate(c.renewalDate) : "—"}
                  </TableCell>
                  <TableCell className="text-muted-foreground whitespace-nowrap">
                    {fmtDate(c.createdAt)}
                  </TableCell>
                  {isAdmin && (
                    <TableCell className="text-right">
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={busy}
                        title="Delete client"
                        aria-label={`Delete ${c.companyName || c.fullName || "client"}`}
                        onClick={() => handleDeleteClient(c)}
                      >
                        <Trash2 className="h-4 w-4 text-rose-500" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
              {filtered.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={isAdmin ? 8 : 7} className="text-center py-12 text-muted-foreground">
                    No clients found.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          {pagination}
        </CardContent>
      </Card>
    </div>
  );
}
