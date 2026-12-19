"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Eye, Pencil, Plus, Trash2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TableExportButton } from "@/components/shared/TableExportButton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  createClientAction,
  deleteClientAction,
  updateClientDeltaAction,
  type ClientDeltaChanges,
} from "@/actions/clients.actions";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { SearchInput, SortableHead, type SortDirection } from "@/components/shared/TableControls";
import { fmtDate } from "@/lib/format";
import { nextListHref, type ClientSortKey, type ClientTypeFilter } from "@/lib/table-filters";

export interface ClientListItem {
  id: string;
  clientType: string;
  companyName: string;
  fullName: string | null;
  phone: string | null;
  email: string | null;
  cnic: string | null;
  ntn: string | null;
  industry: string | null;
  address: string | null;
  notes: string | null;
  pocName: string | null;
  pocNumber: string | null;
  pocEmail: string | null;
  pocDesignation: string | null;
  pocDepartment: string | null;
  pocAddress: string | null;
  city: string | null;
  renewalDate: string | null;
  createdAt: string;
}

type SortKey = "name" | "createdAt";

/** Fields the profile editor can change. Ownership stays untouched. */
type EditableKey =
  | "phone"
  | "email"
  | "city"
  | "ntn"
  | "cnic"
  | "industry"
  | "renewalDate"
  | "address"
  | "notes"
  | "pocName"
  | "pocNumber"
  | "pocEmail"
  | "pocDesignation"
  | "pocDepartment"
  | "pocAddress";

const EDITABLE_FIELDS: {
  key: EditableKey;
  label: string;
  type?: string;
  placeholder?: string;
  wide?: boolean;
}[] = [
  { key: "phone", label: "Phone", placeholder: "+92 3XX XXXXXXX" },
  { key: "email", label: "Email", type: "email" },
  { key: "city", label: "City" },
  { key: "ntn", label: "NTN" },
  { key: "cnic", label: "CNIC", placeholder: "12345-1234567-1" },
  { key: "industry", label: "Industry" },
  { key: "renewalDate", label: "Next-Year Renewal Date", type: "date" },
  { key: "address", label: "Address", wide: true },
  { key: "notes", label: "Notes", wide: true },
  { key: "pocName", label: "POC Name", placeholder: "Person we call" },
  { key: "pocNumber", label: "POC Phone", placeholder: "+92 3XX XXXXXXX" },
  { key: "pocEmail", label: "POC Email", type: "email" },
  { key: "pocDesignation", label: "POC Designation" },
  { key: "pocDepartment", label: "POC Department" },
  { key: "pocAddress", label: "POC Address", wide: true },
];

export function ClientsClient({
  clients,
  totalCount,
  typeCounts,
  initialSearch = "",
  initialType = "all",
  sort = "createdAt",
  direction = "desc",
  isAdmin = false,
  canEdit,
  pagination,
}: {
  clients: ClientListItem[];
  /** Rows matching the current search across the whole scope (not this page). */
  totalCount?: number;
  /** Corporate/Individual totals for the tabs (search applied, tab not). */
  typeCounts?: { corporate: number; individual: number };
  initialSearch?: string;
  initialType?: "all" | ClientTypeFilter;
  sort?: ClientSortKey;
  direction?: SortDirection;
  isAdmin?: boolean;
  /** Admin/Management can open the client profile and edit its fields. */
  canEdit?: boolean;
  /** Server-rendered pagination footer (page links + rows-per-page). */
  pagination?: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isFiltering, startFilterTransition] = useTransition();
  const [search, setSearch] = useState(initialSearch);
  const pendingQuery = useRef<string | null>(null);
  const typeFilter = initialType;
  const sortKey: SortKey = sort;
  const sortDir = direction;

  // Search now runs in SQL across the whole scope; the input is debounced so a
  // burst of keystrokes produces one round-trip, not one per letter.
  useEffect(() => {
    if (search === initialSearch) return;
    const timer = setTimeout(() => {
      const next = search.trim();
      pendingQuery.current = next;
      startFilterTransition(() => {
        router.push(
          nextListHref(
            pathname,
            new URLSearchParams(searchParams.toString()),
            { q: next },
            { q: "" },
          ),
          { scroll: false },
        );
      });
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  useEffect(() => {
    const pending = pendingQuery.current;
    pendingQuery.current = null;
    if (pending !== null && initialSearch === pending) return;
    setSearch(initialSearch);
  }, [initialSearch]);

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
  const [pocName, setPocName] = useState("");
  const [pocNumber, setPocNumber] = useState("");
  const [pocEmail, setPocEmail] = useState("");
  const [pocDesignation, setPocDesignation] = useState("");
  const [pocDepartment, setPocDepartment] = useState("");
  const [pocAddress, setPocAddress] = useState("");

  const corporateCount = typeCounts?.corporate ?? 0;
  const individualCount = typeCounts?.individual ?? 0;
  const allCount = corporateCount + individualCount;

  const [deleteTarget, setDeleteTarget] = useState<ClientListItem | null>(null);

  // Admin/Management profile editor: shows every stored field (including the
  // point of contact) and submits only what actually changed.
  const [editTarget, setEditTarget] = useState<ClientListItem | null>(null);
  const [editForm, setEditForm] = useState<Record<string, string>>({});
  const [editOriginal, setEditOriginal] = useState<Record<string, string>>({});
  const [editBusy, setEditBusy] = useState(false);

  const toFormValues = (c: ClientListItem) => {
    const values: Record<string, string> = { primary: c.companyName || c.fullName || "" };
    for (const field of EDITABLE_FIELDS) values[field.key] = c[field.key] ?? "";
    return values;
  };

  const openEdit = (c: ClientListItem) => {
    const values = toFormValues(c);
    setEditTarget(c);
    setEditForm(values);
    setEditOriginal(values);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const c = editTarget;
    if (!c || editBusy) return;

    const primary = (editForm.primary ?? "").trim();
    if (!primary) {
      toast.error(
        c.clientType === "individual" ? "Full Name is required." : "Company Name is required.",
      );
      return;
    }

    const changes: ClientDeltaChanges = {};
    for (const field of EDITABLE_FIELDS) {
      const next = (editForm[field.key] ?? "").trim();
      const prev = (editOriginal[field.key] ?? "").trim();
      if (next !== prev) changes[field.key] = next || null;
    }
    if (primary !== (editOriginal.primary ?? "").trim()) {
      changes.companyName = primary;
      if (c.clientType === "individual") changes.fullName = primary;
    }
    if (Object.keys(changes).length === 0) {
      toast.info("No changes to save.");
      setEditTarget(null);
      return;
    }

    setEditBusy(true);
    const res = await updateClientDeltaAction({ id: c.id, changes });
    setEditBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Client details updated.");
    setEditTarget(null);
    router.refresh();
  };

  const handleDeleteClient = async () => {
    const c = deleteTarget;
    if (!c) return;
    const label = c.companyName || c.fullName || "this client";
    const res = await deleteClientAction(c.id);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(`Client "${label}" deleted.`);
    setDeleteTarget(null);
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
    setPocName("");
    setPocNumber("");
    setPocEmail("");
    setPocDesignation("");
    setPocDepartment("");
    setPocAddress("");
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
      pocName: pocName.trim() || null,
      pocNumber: pocNumber.trim() || null,
      pocEmail: pocEmail.trim() || null,
      pocDesignation: pocDesignation.trim() || null,
      pocDepartment: pocDepartment.trim() || null,
      pocAddress: pocAddress.trim() || null,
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
    const nextDir: SortDirection =
      sortKey === key ? (sortDir === "asc" ? "desc" : "asc") : key === "name" ? "asc" : "desc";
    startFilterTransition(() => {
      router.push(
        nextListHref(
          pathname,
          new URLSearchParams(searchParams.toString()),
          { sort: key, dir: nextDir },
          { sort: "createdAt", dir: "desc" },
        ),
        { scroll: false },
      );
    });
  };

  const setType = (value: string) => {
    startFilterTransition(() => {
      router.push(
        nextListHref(
          pathname,
          new URLSearchParams(searchParams.toString()),
          { type: value === "all" ? "" : value },
          { type: "" },
        ),
        { scroll: false },
      );
    });
  };

  const filtered = clients;
  const showActions = isAdmin || Boolean(canEdit);

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Clients</h1>
          <p className="text-sm text-muted-foreground">
            {totalCount ?? clients.length}{" "}
            {initialSearch || typeFilter !== "all"
              ? "client profiles match your filters."
              : "client profiles in your authorized scope."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search client name, phone, or CNIC..."
          />
          <TableExportButton
            title="Clients"
            filename="clients-export"
            dateKey="createdAt"
            columns={[
              { header: "Company / Name", key: "name", width: 26 },
              { header: "Full Name", key: "fullName", width: 22 },
              { header: "Client Type", key: "clientType", width: 14 },
              { header: "Phone", key: "phone", width: 18 },
              { header: "Email", key: "email", width: 24 },
              { header: "CNIC", key: "cnic", width: 18 },
              { header: "NTN", key: "ntn", width: 16 },
              { header: "Industry", key: "industry", width: 18 },
              { header: "City", key: "city", width: 16 },
              { header: "Address", key: "address", width: 28 },
              { header: "POC Name", key: "pocName", width: 20 },
              { header: "POC Phone", key: "pocNumber", width: 18 },
              { header: "POC Email", key: "pocEmail", width: 24 },
              { header: "POC Designation", key: "pocDesignation", width: 20 },
              { header: "POC Department", key: "pocDepartment", width: 18 },
              { header: "POC Address", key: "pocAddress", width: 24 },
              { header: "Renewal Date", key: "renewalDate", width: 16 },
              { header: "Notes", key: "notes", width: 28 },
              { header: "Created At", key: "createdAt", width: 14 },
            ]}
            rows={filtered.map((c) => ({
              name: c.companyName || c.fullName || "—",
              fullName: c.fullName || "—",
              clientType: c.clientType,
              phone: c.phone || "—",
              email: c.email || "—",
              cnic: c.cnic || "—",
              ntn: c.ntn || "—",
              industry: c.industry || "—",
              city: c.city || "—",
              address: c.address || "—",
              pocName: c.pocName || "—",
              pocNumber: c.pocNumber || "—",
              pocEmail: c.pocEmail || "—",
              pocDesignation: c.pocDesignation || "—",
              pocDepartment: c.pocDepartment || "—",
              pocAddress: c.pocAddress || "—",
              renewalDate: c.renewalDate ? fmtDate(c.renewalDate) : "—",
              notes: c.notes || "—",
              createdAt: String(c.createdAt).slice(0, 10),
            }))}
          />
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" />
            New Client
          </Button>
        </div>
      </div>

      <Tabs value={typeFilter} onValueChange={setType}>
        <TabsList>
          <TabsTrigger value="all">All ({allCount})</TabsTrigger>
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

            <div className="rounded-md border border-border/60 p-3 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Point of Contact</span>
                <span className="text-xs text-muted-foreground">Optional</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="c-poc-name">POC Name</Label>
                  <Input
                    id="c-poc-name"
                    value={pocName}
                    onChange={(e) => setPocName(e.target.value)}
                    placeholder="Person we call"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="c-poc-number">POC Phone</Label>
                  <Input
                    id="c-poc-number"
                    value={pocNumber}
                    onChange={(e) => setPocNumber(e.target.value)}
                    placeholder="+92 3XX XXXXXXX"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="c-poc-email">POC Email</Label>
                  <Input
                    id="c-poc-email"
                    type="email"
                    value={pocEmail}
                    onChange={(e) => setPocEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="c-poc-designation">POC Designation</Label>
                  <Input
                    id="c-poc-designation"
                    value={pocDesignation}
                    onChange={(e) => setPocDesignation(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="c-poc-department">POC Department</Label>
                  <Input
                    id="c-poc-department"
                    value={pocDepartment}
                    onChange={(e) => setPocDepartment(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="c-poc-address">POC Address</Label>
                  <Input
                    id="c-poc-address"
                    value={pocAddress}
                    onChange={(e) => setPocAddress(e.target.value)}
                    placeholder="Where to reach the contact"
                  />
                </div>
              </div>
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

      <Dialog open={editTarget !== null} onOpenChange={(next) => !next && setEditTarget(null)}>
        <DialogContent className="sm:max-w-[640px] max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Client Details</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="e-primary">
                {editTarget?.clientType === "individual" ? "Full Name *" : "Company Name *"}
              </Label>
              <Input
                id="e-primary"
                value={editForm.primary ?? ""}
                onChange={(e) => setEditForm((prev) => ({ ...prev, primary: e.target.value }))}
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {EDITABLE_FIELDS.filter((f) => !f.key.startsWith("poc")).map((field) => (
                <div
                  key={field.key}
                  className={field.wide ? "space-y-1.5 sm:col-span-2" : "space-y-1.5"}
                >
                  <Label htmlFor={`e-${field.key}`}>{field.label}</Label>
                  <Input
                    id={`e-${field.key}`}
                    type={field.type ?? "text"}
                    placeholder={field.placeholder}
                    value={editForm[field.key] ?? ""}
                    onChange={(e) =>
                      setEditForm((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                  />
                </div>
              ))}
            </div>

            <div className="rounded-md border border-border/60 p-3 space-y-3">
              <span className="text-sm font-medium">Point of Contact</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {EDITABLE_FIELDS.filter((f) => f.key.startsWith("poc")).map((field) => (
                  <div
                    key={field.key}
                    className={field.wide ? "space-y-1.5 sm:col-span-2" : "space-y-1.5"}
                  >
                    <Label htmlFor={`e-${field.key}`}>{field.label}</Label>
                    <Input
                      id={`e-${field.key}`}
                      type={field.type ?? "text"}
                      placeholder={field.placeholder}
                      value={editForm[field.key] ?? ""}
                      onChange={(e) =>
                        setEditForm((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={editBusy}>
                {editBusy ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Card aria-busy={isFiltering}>
        <CardContent className={`p-0 transition-opacity ${isFiltering ? "opacity-60" : ""}`}>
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
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-semibold text-foreground">
                    <Link
                      href={`/clients/${c.id}`}
                      className="hover:text-primary hover:underline transition-colors"
                    >
                      {c.companyName || c.fullName || "—"}
                    </Link>
                    {(c.pocName || c.pocDesignation) && (
                      <div className="text-xs font-normal text-muted-foreground truncate max-w-[220px]">
                        {c.pocName}
                        {c.pocName && c.pocDesignation ? " · " : ""}
                        {c.pocDesignation}
                      </div>
                    )}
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
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Link href={`/clients/${c.id}`}>
                        <Button
                          size="icon"
                          variant="ghost"
                          title="View client"
                          aria-label={`View ${c.companyName || c.fullName || "client"}`}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      </Link>
                      {canEdit && (
                        <Button
                          size="icon"
                          variant="ghost"
                          title="Edit client"
                          aria-label={`Edit ${c.companyName || c.fullName || "client"}`}
                          onClick={() => openEdit(c)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                      )}
                      {isAdmin && (
                        <Button
                          size="icon"
                          variant="ghost"
                          disabled={busy}
                          title="Delete client"
                          aria-label={`Delete ${c.companyName || c.fullName || "client"}`}
                          onClick={() => setDeleteTarget(c)}
                        >
                          <Trash2 className="h-4 w-4 text-rose-500" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {filtered.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell
                    colSpan={8}
                    className="text-center py-12 text-muted-foreground"
                  >
                    {initialSearch || typeFilter !== "all"
                      ? "No clients match your filters."
                      : "No clients yet — create the first one."}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          {pagination}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(next) => !next && setDeleteTarget(null)}
        title="Delete client?"
        description={
          <>
            <span className="font-medium text-foreground">
              {deleteTarget?.companyName || deleteTarget?.fullName || "This client"}
            </span>{" "}
            and its linked deals stay in the audit trail, but the profile is removed from active
            lists. This cannot be undone from the app.
          </>
        }
        confirmLabel="Delete client"
        destructive
        onConfirm={handleDeleteClient}
      />
    </div>
  );
}
