"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import * as XLSX from "xlsx";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { fmtDate, fmtPKR } from "@/lib/format";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { SearchInput, SortableHead, type SortDirection } from "@/components/shared/TableControls";
import {
  assignLeadsToDoAction,
  assignLeadsToTeamLeadAction,
  convertReferralLeadToClientAction,
  uploadReferralLeadsBatchAction,
} from "@/actions/leads.actions";
import { allotReferralCommissionAction, createReferralPartnerAction } from "@/actions/hrms.actions";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { ArrowRightCircle, Coins, Download, Plus, Upload, UserCheck, X } from "lucide-react";
import type { UserRole } from "@/lib/rbac";

export interface ReferralLeadItem {
  id: string;
  referralPartnerName: string;
  referralCommissionAmount: string;
  clientName: string;
  phone: string;
  email: string | null;
  nationalIdCnic: string | null;
  estimatedPremium: string | null;
  status: string;
  assignedTeamLeadId: string | null;
  teamLeadName: string;
  assignedDoId: string | null;
  doName: string;
  createdAt: string;
}

type SortKey = "partner" | "estimatedPremium" | "createdAt";

interface ReferralLeadsClientProps {
  role: UserRole;
  leads: ReferralLeadItem[];
  partnerOptions: SearchableOption[];
  teamLeadOptions: SearchableOption[];
  doOptions: SearchableOption[];
}

export function ReferralLeadsClient({
  role,
  leads,
  partnerOptions,
  teamLeadOptions,
  doOptions,
}: ReferralLeadsClientProps) {
  const router = useRouter();
  const isAdminOrMgmt = role === "admin" || role === "management";
  const isTeamLead = role === "team_lead";

  const [search, setSearch] = useState("");
  const [partnerFilter, setPartnerFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortKey, setSortKey] = useState<SortKey>("createdAt");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [targetTlId, setTargetTlId] = useState("");
  const [targetDoId, setTargetDoId] = useState("");
  const [busy, setBusy] = useState(false);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "partner" ? "asc" : "desc");
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = leads.filter((l) => {
      if (isAdminOrMgmt && partnerFilter !== "all" && l.referralPartnerName !== partnerFilter) {
        return false;
      }
      if (statusFilter !== "all" && l.status !== statusFilter) return false;
      if (
        q &&
        !l.clientName.toLowerCase().includes(q) &&
        !l.phone.toLowerCase().includes(q) &&
        !l.referralPartnerName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const factor = sortDir === "asc" ? 1 : -1;
      if (sortKey === "partner") {
        return a.referralPartnerName.localeCompare(b.referralPartnerName) * factor;
      }
      if (sortKey === "estimatedPremium") {
        return (Number(a.estimatedPremium ?? 0) - Number(b.estimatedPremium ?? 0)) * factor;
      }
      return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * factor;
    });
  }, [leads, isAdminOrMgmt, partnerFilter, statusFilter, search, sortKey, sortDir]);

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((l) => selectedIds.includes(l.id));

  const toggleAll = () => {
    if (allFilteredSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filtered.map((l) => l.id));
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleAssignToTeamLead = async () => {
    if (!targetTlId || selectedIds.length === 0) return;
    setBusy(true);
    const res = await assignLeadsToTeamLeadAction({
      leadIds: selectedIds,
      teamLeadId: targetTlId,
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(
      `Assigned ${res.data?.assignedCount} leads to Team Lead ${res.data?.teamLeadName}.`,
    );
    setSelectedIds([]);
    router.refresh();
  };

  const handleAssignToDo = async () => {
    if (!targetDoId || selectedIds.length === 0) return;
    setBusy(true);
    const res = await assignLeadsToDoAction({
      leadIds: selectedIds,
      doId: targetDoId,
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(`Assigned ${res.data?.assignedCount} leads to DO ${res.data?.doName}.`);
    setSelectedIds([]);
    router.refresh();
  };

  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [uploadFileName, setUploadFileName] = useState("");
  const [uploadRows, setUploadRows] = useState<Array<Record<string, unknown>>>([]);
  const [commLead, setCommLead] = useState<ReferralLeadItem | null>(null);
  const [commAmount, setCommAmount] = useState("");

  const handleBulkFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadFileName(file.name);
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: "array" });
    const firstSheet = workbook.SheetNames[0];
    const parsed = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[firstSheet], {
      defval: "",
    });
    setUploadRows(parsed);
  };

  const handleDownloadTemplate = () => {
    const sample = [
      {
        "Referral Partner": "Bank Alfalah",
        "Client Name": "Ahmed Raza",
        Phone: "0300-1234567",
        Email: "ahmed@example.com",
        CNIC: "42101-1234567-1",
        "Estimated Premium": "125000",
        Notes: "Motor comprehensive quote",
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "ReferralLeads");
    XLSX.writeFile(wb, "referral-leads-template.xlsx");
  };

  const handleBulkUploadSubmit = async () => {
    if (uploadRows.length === 0) return;
    setBusy(true);
    const res = await uploadReferralLeadsBatchAction({
      fileName: uploadFileName || "upload.xlsx",
      rows: uploadRows,
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(`Batch ${res.data?.batchNumber}: imported ${res.data?.insertedCount} leads.`);
    setUploadRows([]);
    setUploadFileName("");
    setBulkModalOpen(false);
    router.refresh();
  };

  const handleAllotCommission = async () => {
    if (!commLead) return;
    setBusy(true);
    const res = await allotReferralCommissionAction({
      leadId: commLead.id,
      commissionAmount: commAmount || "0",
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(
      `Allotted PKR ${commAmount || "0"} commission to ${commLead.referralPartnerName}.`,
    );
    setCommLead(null);
    setCommAmount("");
    router.refresh();
  };
  const [partnerName, setPartnerName] = useState("");
  const [partnerPhone, setPartnerPhone] = useState("");
  const [partnerEmail, setPartnerEmail] = useState("");
  const [partnerCommType, setPartnerCommType] = useState<"fixed" | "percentage">("fixed");
  const [partnerCommVal, setPartnerCommVal] = useState("0");

  const handleCreatePartner = async () => {
    setBusy(true);
    const res = await createReferralPartnerAction({
      name: partnerName,
      phone: partnerPhone || undefined,
      email: partnerEmail || undefined,
      defaultCommissionType: partnerCommType,
      defaultCommissionValue: partnerCommVal || "0",
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(`Referral partner "${partnerName}" created.`);
    setPartnerName("");
    setPartnerPhone("");
    setPartnerEmail("");
    setPartnerCommVal("0");
    setPartnerModalOpen(false);
    router.refresh();
  };

  const handleConvert = async (leadId: string) => {
    setBusy(true);
    const res = await convertReferralLeadToClientAction(leadId);
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Lead converted to Client profile.");
    router.refresh();
  };

  return (
    <TooltipProvider delayDuration={150}>
      <div className="p-6 max-w-[1440px] mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Referral Leads</h1>
            <p className="text-sm text-muted-foreground">
              {isAdminOrMgmt
                ? "Filter by referral partner and assign leads to Team Leads."
                : isTeamLead
                  ? "Assign your team's referral leads to subordinate DOs."
                  : "Your assigned referral leads ready for conversion."}
            </p>
          </div>
          {isAdminOrMgmt && (
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setPartnerModalOpen(true)}>
                <Plus className="w-4 h-4 mr-1.5" /> Add Referral Partner
              </Button>
              <Button size="sm" onClick={() => setBulkModalOpen(true)}>
                <Upload className="w-4 h-4 mr-1.5" /> Bulk Upload Leads
              </Button>
            </div>
          )}
        </div>

        {/* Filters Row */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search client, phone, or partner..."
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-xl">
            {isAdminOrMgmt && (
              <SearchableSelect
                options={[{ value: "all", label: "All Referral Partners" }, ...partnerOptions]}
                value={partnerFilter}
                onValueChange={setPartnerFilter}
                placeholder="Filter by Referral Partner"
                searchPlaceholder="Search partner name..."
              />
            )}

            <SearchableSelect
              options={[
                { value: "all", label: "All Statuses" },
                { value: "unassigned", label: "Unassigned" },
                { value: "assigned_to_team", label: "Assigned to Team Lead" },
                { value: "assigned_to_do", label: "Assigned to DO" },
                { value: "converted", label: "Converted" },
              ]}
              value={statusFilter}
              onValueChange={setStatusFilter}
              placeholder="Filter by Status"
            />
          </div>
        </div>

        {/* Bulk Assignment Bar (Admin/Management -> TL, or TL -> DO) */}
        {(isAdminOrMgmt || isTeamLead) && selectedIds.length > 0 && (
          <Card className="border-primary/40 bg-primary/5">
            <CardContent className="py-3 px-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-medium tabular-nums">
                <span>{selectedIds.length} lead(s) selected</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 rounded-full"
                  onClick={() => setSelectedIds([])}
                  aria-label="Clear selected leads"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isAdminOrMgmt && (
                  <>
                    <div className="w-64">
                      <SearchableSelect
                        options={teamLeadOptions}
                        value={targetTlId}
                        onValueChange={setTargetTlId}
                        placeholder="Select Team Lead..."
                        searchPlaceholder="Search Team Lead..."
                      />
                    </div>
                    <Button
                      size="sm"
                      className="rounded-full"
                      disabled={!targetTlId || busy}
                      onClick={handleAssignToTeamLead}
                    >
                      <UserCheck className="w-4 h-4 mr-1.5" /> Assign to Team Lead
                    </Button>
                  </>
                )}

                {(isTeamLead || isAdminOrMgmt) && doOptions.length > 0 && (
                  <>
                    <div className="w-64">
                      <SearchableSelect
                        options={doOptions}
                        value={targetDoId}
                        onValueChange={setTargetDoId}
                        placeholder="Select Subordinate DO..."
                        searchPlaceholder="Search DO..."
                      />
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-full"
                      disabled={!targetDoId || busy}
                      onClick={handleAssignToDo}
                    >
                      <UserCheck className="w-4 h-4 mr-1.5" /> Assign to DO
                    </Button>
                  </>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Leads Table */}
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  {(isAdminOrMgmt || isTeamLead) && (
                    <TableHead className="w-10">
                      <Checkbox
                        checked={allFilteredSelected}
                        onCheckedChange={toggleAll}
                        aria-label="Select all visible leads"
                      />
                    </TableHead>
                  )}
                  <SortableHead
                    label="Referral Partner"
                    active={sortKey === "partner"}
                    direction={sortDir}
                    onSort={() => toggleSort("partner")}
                  />
                  <TableHead>Client Name</TableHead>
                  <TableHead>Phone</TableHead>
                  <SortableHead
                    label="Est. Premium"
                    align="right"
                    active={sortKey === "estimatedPremium"}
                    direction={sortDir}
                    onSort={() => toggleSort("estimatedPremium")}
                  />
                  {isAdminOrMgmt && <TableHead className="text-right">Commission</TableHead>}
                  <TableHead>Status</TableHead>
                  <TableHead>Team Lead</TableHead>
                  <TableHead>Assigned DO</TableHead>
                  <SortableHead
                    label="Uploaded"
                    active={sortKey === "createdAt"}
                    direction={sortDir}
                    onSort={() => toggleSort("createdAt")}
                  />
                  <TableHead className="text-right w-16">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((l) => {
                  const isSelected = selectedIds.includes(l.id);
                  return (
                    <TableRow key={l.id} data-state={isSelected ? "selected" : undefined}>
                      {(isAdminOrMgmt || isTeamLead) && (
                        <TableCell>
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={() => toggleOne(l.id)}
                            aria-label={`Select lead ${l.clientName}`}
                          />
                        </TableCell>
                      )}
                      <TableCell className="font-semibold text-foreground">
                        {l.referralPartnerName}
                      </TableCell>
                      <TableCell className="font-medium">{l.clientName}</TableCell>
                      <TableCell className="tabular-nums">{l.phone}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {l.estimatedPremium ? fmtPKR(Number(l.estimatedPremium)) : "—"}
                      </TableCell>
                      {isAdminOrMgmt && (
                        <TableCell className="text-right tabular-nums text-amber-700 dark:text-amber-400">
                          {Number(l.referralCommissionAmount || 0) > 0
                            ? fmtPKR(Number(l.referralCommissionAmount))
                            : "—"}
                        </TableCell>
                      )}
                      <TableCell>
                        <StatusBadge status={l.status} />
                      </TableCell>
                      <TableCell className="text-muted-foreground">{l.teamLeadName}</TableCell>
                      <TableCell className="text-muted-foreground">{l.doName}</TableCell>
                      <TableCell className="text-muted-foreground whitespace-nowrap">
                        {fmtDate(l.createdAt)}
                      </TableCell>
                      <TableCell className="text-right">
                        {l.status !== "converted" ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8"
                                disabled={busy}
                                onClick={() => handleConvert(l.id)}
                                aria-label={`Convert ${l.clientName} to client`}
                              >
                                <ArrowRightCircle className="w-4 h-4 text-primary" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Convert to Client</TooltipContent>
                          </Tooltip>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <StatusBadge status="converted" />
                            {isAdminOrMgmt && (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-8 w-8"
                                    onClick={() => {
                                      setCommLead(l);
                                      setCommAmount(
                                        Number(l.referralCommissionAmount || 0) > 0
                                          ? l.referralCommissionAmount
                                          : "",
                                      );
                                    }}
                                    aria-label={`Allot commission to ${l.referralPartnerName}`}
                                  >
                                    <Coins className="w-4 h-4 text-amber-600" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>Allot Partner Commission</TooltipContent>
                              </Tooltip>
                            )}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
                {filtered.length === 0 && (
                  <TableRow className="hover:bg-transparent">
                    <TableCell
                      colSpan={isAdminOrMgmt ? 11 : isTeamLead ? 10 : 9}
                      className="text-center py-12 text-muted-foreground"
                    >
                      No referral leads found.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <Dialog open={partnerModalOpen} onOpenChange={setPartnerModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Create Referral Partner Profile</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label>Partner Name *</Label>
              <Input
                value={partnerName}
                onChange={(e) => setPartnerName(e.target.value)}
                placeholder="e.g. Ahmed Enterprises"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Phone</Label>
                <Input
                  value={partnerPhone}
                  onChange={(e) => setPartnerPhone(e.target.value)}
                  placeholder="03xx-xxxxxxx"
                />
              </div>
              <div className="space-y-1">
                <Label>Email</Label>
                <Input
                  value={partnerEmail}
                  onChange={(e) => setPartnerEmail(e.target.value)}
                  placeholder="partner@email.com"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Commission Type</Label>
                <SearchableSelect
                  options={[
                    { value: "fixed", label: "Fixed (PKR)" },
                    { value: "percentage", label: "Percentage (%)" },
                  ]}
                  value={partnerCommType}
                  onValueChange={(v) => setPartnerCommType(v as "fixed" | "percentage")}
                />
              </div>
              <div className="space-y-1">
                <Label>Default Commission</Label>
                <Input
                  value={partnerCommVal}
                  onChange={(e) => setPartnerCommVal(e.target.value)}
                  placeholder="0"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setPartnerModalOpen(false)}>
                Cancel
              </Button>
              <Button disabled={busy} onClick={handleCreatePartner}>
                Create Partner
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Merged Bulk Upload Modal */}
      <Dialog open={bulkModalOpen} onOpenChange={setBulkModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Bulk Upload Referral Leads</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="flex items-center justify-between rounded-lg border p-3 bg-muted/30">
              <div className="text-xs">
                <div className="font-medium">Excel / CSV Template</div>
                <div className="text-muted-foreground">
                  Download the standard referral columns sheet.
                </div>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={handleDownloadTemplate}>
                <Download className="h-3.5 w-3.5 mr-1.5" />
                Template
              </Button>
            </div>
            <div className="space-y-1.5">
              <Label>Select Excel / CSV File</Label>
              <Input type="file" accept=".xlsx,.xls,.csv" onChange={handleBulkFileChange} />
              {uploadRows.length > 0 && (
                <p className="text-xs text-emerald-600 font-medium">
                  {uploadRows.length} rows ready to import from {uploadFileName}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="outline" onClick={() => setBulkModalOpen(false)}>
                Cancel
              </Button>
              <Button disabled={busy || uploadRows.length === 0} onClick={handleBulkUploadSubmit}>
                {busy ? "Importing..." : `Import ${uploadRows.length || ""} Leads`}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Allot Referral Partner Commission Modal */}
      <Dialog open={Boolean(commLead)} onOpenChange={(o) => !o && setCommLead(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Allot Referral Partner Commission</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="rounded-lg border p-3 bg-muted/30 text-xs space-y-1">
              <div>
                <span className="text-muted-foreground">Referral Partner:</span>{" "}
                <span className="font-semibold">{commLead?.referralPartnerName}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Closed Client:</span>{" "}
                <span className="font-medium">{commLead?.clientName}</span>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Commission Amount (PKR)</Label>
              <Input
                type="text"
                inputMode="decimal"
                value={commAmount}
                onChange={(e) => setCommAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                placeholder="0"
                className="h-10 tabular-nums"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="outline" onClick={() => setCommLead(null)}>
                Cancel
              </Button>
              <Button disabled={busy || !commAmount} onClick={handleAllotCommission}>
                {busy ? "Saving..." : "Allot Commission"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
}
