"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarDays, FileDown, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { TableExportButton } from "@/components/shared/TableExportButton";
import { fmtDate, fmtPKR } from "@/lib/format";
import { downloadFinalSettlementPdf } from "@/lib/final-settlement-pdf";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  createFinalSettlementAction,
  reviewLeaveRequestAction,
  submitLeaveRequestAction,
  updateFinalSettlementStatusAction,
  upsertLeavePolicyAction,
} from "@/actions/hrms-leaves-settlements.actions";

export interface LeavePolicyRow {
  id: string;
  leaveType: string;
  annualQuota: number;
  carryForwardMax: number;
  description: string | null;
}

export interface LeaveRequestRow {
  id: string;
  profileId: string;
  employeeName: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  days: string;
  reason: string | null;
  status: string;
  reviewedByName: string | null;
  createdAt: string;
}

export interface FinalSettlementRow {
  id: string;
  profileId: string;
  employeeName: string;
  employeeCode: string | null;
  department: string | null;
  resignationDate: string | null;
  lastWorkingDay: string;
  settlementMonth: number;
  settlementYear: number;
  pendingSalary: string;
  leaveEncashment: string;
  pfPayable: string;
  otherDues: string;
  loanRecovery: string;
  advanceRecovery: string;
  assetRecovery: string;
  otherDeductions: string;
  netSettlement: string;
  status: string;
  notes: string | null;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function LeavesSettlementsClient({
  role,
  currentUserId,
  policies,
  requests,
  settlements,
  employees,
}: {
  role: "admin" | "management" | "team_lead" | "do" | "operation" | "accounts";
  currentUserId: string;
  policies: LeavePolicyRow[];
  requests: LeaveRequestRow[];
  settlements: FinalSettlementRow[];
  employees: { id: string; fullName: string }[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const canReviewLeaves = role === "admin" || role === "management" || role === "team_lead";
  const canManageSettlements = role === "admin" || role === "management" || role === "accounts";
  const canManagePolicy = role === "admin" || role === "management";

  // Leave policy edit dialog
  const [policyEdit, setPolicyEdit] = useState<LeavePolicyRow | null>(null);
  const [polQuota, setPolQuota] = useState("0");
  const [polCarry, setPolCarry] = useState("0");
  const [polDesc, setPolDesc] = useState("");

  // Leave request form state
  const [leaveType, setLeaveType] = useState(policies[0]?.leaveType ?? "annual");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [days, setDays] = useState("1");
  const [reason, setReason] = useState("");

  // Final settlement form state
  const now = new Date();
  const [fsProfileId, setFsProfileId] = useState(employees[0]?.id ?? "");
  const [fsResignationDate, setFsResignationDate] = useState("");
  const [fsLastWorkingDay, setFsLastWorkingDay] = useState("");
  const [fsMonth, setFsMonth] = useState(String(now.getMonth() + 1));
  const [fsYear, setFsYear] = useState(String(now.getFullYear()));
  const [fsPendingSalary, setFsPendingSalary] = useState("0");
  const [fsLeaveEncashment, setFsLeaveEncashment] = useState("0");
  const [fsPfPayable, setFsPfPayable] = useState("0");
  const [fsLoanRecovery, setFsLoanRecovery] = useState("0");
  const [fsAdvanceRecovery, setFsAdvanceRecovery] = useState("0");
  const [fsAssetRecovery, setFsAssetRecovery] = useState("0");
  const [fsOtherDues, setFsOtherDues] = useState("0");
  const [fsOtherDeductions, setFsOtherDeductions] = useState("0");
  const [fsNotes, setFsNotes] = useState("");

  const handleSubmitLeave = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await submitLeaveRequestAction({
        leaveType,
        startDate,
        endDate,
        days: Number(days) || 1,
        reason,
      });
      if (res.error) {
        toast.error(res.error ?? "Failed to submit leave request");
        return;
      }
      toast.success("Leave request submitted.");
      setStartDate("");
      setEndDate("");
      setDays("1");
      setReason("");
      router.refresh();
    });
  };

  const handleReviewLeave = (requestId: string, status: "approved" | "rejected") => {
    startTransition(async () => {
      const res = await reviewLeaveRequestAction({ requestId, status });
      if (res.error) {
        toast.error(res.error ?? "Failed to update leave request");
        return;
      }
      toast.success(`Leave request ${status}.`);
      router.refresh();
    });
  };

  const openPolicyEdit = (p: LeavePolicyRow) => {
    setPolicyEdit(p);
    setPolQuota(String(p.annualQuota));
    setPolCarry(String(p.carryForwardMax));
    setPolDesc(p.description ?? "");
  };

  const handleSavePolicy = () => {
    if (!policyEdit) return;
    startTransition(async () => {
      const res = await upsertLeavePolicyAction({
        leaveType: policyEdit.leaveType,
        annualQuota: Number(polQuota) || 0,
        carryForwardMax: Number(polCarry) || 0,
        description: polDesc,
      });
      if (res.error) {
        toast.error(res.error ?? "Failed to update leave policy");
        return;
      }
      toast.success("Leave policy updated.");
      setPolicyEdit(null);
      router.refresh();
    });
  };

  const handleCreateSettlement = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await createFinalSettlementAction({
        profileId: fsProfileId,
        resignationDate: fsResignationDate || undefined,
        lastWorkingDay: fsLastWorkingDay,
        settlementMonth: Number(fsMonth),
        settlementYear: Number(fsYear),
        pendingSalary: fsPendingSalary,
        leaveEncashment: fsLeaveEncashment,
        pfPayable: fsPfPayable,
        loanRecovery: fsLoanRecovery,
        advanceRecovery: fsAdvanceRecovery,
        assetRecovery: fsAssetRecovery,
        otherDues: fsOtherDues,
        otherDeductions: fsOtherDeductions,
        notes: fsNotes,
      });
      if (res.error) {
        toast.error(res.error ?? "Failed to create final settlement");
        return;
      }
      toast.success("Final settlement created.");
      setFsNotes("");
      router.refresh();
    });
  };

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-primary" />
            Leaves &amp; Final Settlements
          </h1>
          <p className="text-sm text-muted-foreground">
            Leave policy quotas, team leave approvals, and month-wise employee final settlements.
          </p>
        </div>
        <TableExportButton
          title="Employee Leave Requests"
          filename="hrms-leave-requests"
          columns={[
            { header: "Employee", key: "employeeName", width: 22 },
            { header: "Type", key: "leaveType", width: 12 },
            { header: "Start", key: "startDate", width: 14 },
            { header: "End", key: "endDate", width: 14 },
            { header: "Days", key: "days", width: 10 },
            { header: "Status", key: "status", width: 14 },
            { header: "Reason", key: "reason", width: 28 },
          ]}
          rows={requests as unknown as Record<string, string | number | null | undefined>[]}
        />
      </div>

      {/* Leave Policy Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {policies.map((p) => (
          <Card key={p.id}>
            <CardContent className="p-4 flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {p.leaveType} Leave
                </p>
                <p className="text-xl font-semibold tabular-nums mt-0.5">{p.annualQuota} days / yr</p>
              </div>
              <div className="text-right space-y-1">
                <span className="text-xs text-muted-foreground block">
                  Carry fwd: {p.carryForwardMax}d
                </span>
                {canManagePolicy && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => openPolicyEdit(p)}
                  >
                    Edit Policy
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Tabs defaultValue="leaves" className="space-y-4">
        <TabsList>
          <TabsTrigger value="leaves">Leave Requests ({requests.length})</TabsTrigger>
          {canManageSettlements && (
            <TabsTrigger value="settlements">Final Settlements ({settlements.length})</TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="leaves" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Apply for Leave</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmitLeave} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
                <div className="space-y-1">
                  <Label className="text-xs">Leave Type</Label>
                  <Select value={leaveType} onValueChange={setLeaveType}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {policies.map((p) => (
                        <SelectItem key={p.id} value={p.leaveType} className="capitalize">
                          {p.leaveType}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Start Date</Label>
                  <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required className="h-9 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">End Date</Label>
                  <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required className="h-9 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Days</Label>
                  <Input type="number" step="0.5" min="0.5" value={days} onChange={(e) => setDays(e.target.value)} required className="h-9 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Reason</Label>
                  <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Optional..." className="h-9 text-xs" />
                </div>
                <Button type="submit" disabled={isPending} className="h-9 text-xs">
                  <Plus className="h-3.5 w-3.5 mr-1" /> Submit Leave
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0 max-h-[60vh] overflow-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 z-20 bg-muted border-b text-muted-foreground">
                  <tr>
                    <th className="p-3 text-left">Employee</th>
                    <th className="p-3 text-left">Type</th>
                    <th className="p-3 text-left">Dates</th>
                    <th className="p-3 text-right">Days</th>
                    <th className="p-3 text-left">Reason</th>
                    <th className="p-3 text-left">Status</th>
                    {canReviewLeaves && <th className="p-3 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {requests.map((r) => (
                    <tr key={r.id} className="hover:bg-muted/30">
                      <td className="p-3 font-medium">{r.employeeName}</td>
                      <td className="p-3 capitalize">{r.leaveType}</td>
                      <td className="p-3 whitespace-nowrap">
                        {fmtDate(r.startDate)} → {fmtDate(r.endDate)}
                      </td>
                      <td className="p-3 text-right tabular-nums">{r.days}</td>
                      <td className="p-3 text-muted-foreground">{r.reason || "—"}</td>
                      <td className="p-3 capitalize font-medium">{r.status}</td>
                      {canReviewLeaves && (
                        <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                          {r.status === "pending" && r.profileId !== currentUserId ? (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                disabled={isPending}
                                onClick={() => handleReviewLeave(r.id, "approved")}
                              >
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs text-destructive"
                                disabled={isPending}
                                onClick={() => handleReviewLeave(r.id, "rejected")}
                              >
                                Reject
                              </Button>
                            </>
                          ) : (
                            <span className="text-muted-foreground">{r.reviewedByName || "—"}</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                  {requests.length === 0 && (
                    <tr>
                      <td colSpan={canReviewLeaves ? 7 : 6} className="p-8 text-center text-muted-foreground">
                        No leave requests yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        {canManageSettlements && (
          <TabsContent value="settlements" className="space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">New Employee Final Settlement</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateSettlement} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                  <div className="space-y-1">
                    <Label className="text-xs">Employee</Label>
                    <SearchableSelect
                      options={employees.map((e) => ({ value: e.id, label: e.fullName }))}
                      value={fsProfileId}
                      onValueChange={setFsProfileId}
                      placeholder="Select employee"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Resignation Date</Label>
                    <Input type="date" value={fsResignationDate} onChange={(e) => setFsResignationDate(e.target.value)} className="h-9 text-xs" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Last Working Day *</Label>
                    <Input type="date" value={fsLastWorkingDay} onChange={(e) => setFsLastWorkingDay(e.target.value)} required className="h-9 text-xs" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Month</Label>
                      <Select value={fsMonth} onValueChange={setFsMonth}>
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {MONTH_NAMES.map((m, idx) => (
                            <SelectItem key={m} value={String(idx + 1)}>
                              {m}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Year</Label>
                      <Input type="number" value={fsYear} onChange={(e) => setFsYear(e.target.value)} className="h-9 text-xs" />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Pending Salary</Label>
                    <Input type="number" value={fsPendingSalary} onChange={(e) => setFsPendingSalary(e.target.value)} className="h-9 text-xs" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Leave Encashment</Label>
                    <Input type="number" value={fsLeaveEncashment} onChange={(e) => setFsLeaveEncashment(e.target.value)} className="h-9 text-xs" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">PF Payable</Label>
                    <Input type="number" value={fsPfPayable} onChange={(e) => setFsPfPayable(e.target.value)} className="h-9 text-xs" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Loan Recovery</Label>
                    <Input type="number" value={fsLoanRecovery} onChange={(e) => setFsLoanRecovery(e.target.value)} className="h-9 text-xs" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Advance Recovery</Label>
                    <Input type="number" value={fsAdvanceRecovery} onChange={(e) => setFsAdvanceRecovery(e.target.value)} className="h-9 text-xs" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Asset Recovery</Label>
                    <Input type="number" value={fsAssetRecovery} onChange={(e) => setFsAssetRecovery(e.target.value)} className="h-9 text-xs" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Other Dues (Payable to Employee)</Label>
                    <Input type="number" value={fsOtherDues} onChange={(e) => setFsOtherDues(e.target.value)} className="h-9 text-xs" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Other Deductions (Owed to Company)</Label>
                    <Input type="number" value={fsOtherDeductions} onChange={(e) => setFsOtherDeductions(e.target.value)} className="h-9 text-xs" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Notes</Label>
                    <Input value={fsNotes} onChange={(e) => setFsNotes(e.target.value)} placeholder="Clearance remarks..." className="h-9 text-xs" />
                  </div>
                  <Button type="submit" disabled={isPending} className="h-9 text-xs">
                    <Plus className="h-3.5 w-3.5 mr-1" /> Create Settlement
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-0 max-h-[60vh] overflow-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 z-20 bg-muted border-b text-muted-foreground">
                    <tr>
                      <th className="p-3 text-left">Employee</th>
                      <th className="p-3 text-left">Period</th>
                      <th className="p-3 text-left">Last Day</th>
                      <th className="p-3 text-right">Net Settlement</th>
                      <th className="p-3 text-left">Status</th>
                      <th className="p-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {settlements.map((s) => (
                      <tr key={s.id} className="hover:bg-muted/30">
                        <td className="p-3 font-medium">{s.employeeName}</td>
                        <td className="p-3">
                          {MONTH_NAMES[s.settlementMonth - 1]} {s.settlementYear}
                        </td>
                        <td className="p-3 whitespace-nowrap">{fmtDate(s.lastWorkingDay)}</td>
                        <td className="p-3 text-right tabular-nums font-semibold">
                          {fmtPKR(Number(s.netSettlement))}
                        </td>
                        <td className="p-3 capitalize">{s.status}</td>
                        <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            onClick={() =>
                              downloadFinalSettlementPdf({
                                employeeName: s.employeeName,
                                employeeCode: s.employeeCode,
                                department: s.department,
                                resignationDate: s.resignationDate,
                                lastWorkingDay: s.lastWorkingDay,
                                settlementMonthLabel: MONTH_NAMES[s.settlementMonth - 1],
                                settlementYear: s.settlementYear,
                                status: s.status,
                                pendingSalary: Number(s.pendingSalary),
                                leaveEncashment: Number(s.leaveEncashment),
                                pfPayable: Number(s.pfPayable),
                                otherDues: Number(s.otherDues),
                                loanRecovery: Number(s.loanRecovery),
                                advanceRecovery: Number(s.advanceRecovery),
                                assetRecovery: Number(s.assetRecovery),
                                otherDeductions: Number(s.otherDeductions),
                                netSettlement: Number(s.netSettlement),
                                notes: s.notes,
                              })
                            }
                          >
                            <FileDown className="h-3.5 w-3.5 mr-1" /> PDF
                          </Button>
                          {s.status !== "settled" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              disabled={isPending}
                              onClick={() =>
                                startTransition(async () => {
                                  const res = await updateFinalSettlementStatusAction({
                                    settlementId: s.id,
                                    status: "settled",
                                  });
                                  if (res.error) {
                                    toast.error(res.error ?? "Failed to mark settled");
                                    return;
                                  }
                                  toast.success("Marked as settled & cleared.");
                                  router.refresh();
                                })
                              }
                            >
                              Mark Settled
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {settlements.length === 0 && (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-muted-foreground">
                          No final settlements recorded yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>

      <Dialog open={Boolean(policyEdit)} onOpenChange={(o) => !o && setPolicyEdit(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="capitalize">
              Edit {policyEdit?.leaveType ?? "Leave"} Policy
            </DialogTitle>
            <DialogDescription>
              Update the annual quota, carry-forward cap and description for this leave type.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Annual Quota (days)</Label>
                <Input
                  type="number"
                  min="0"
                  value={polQuota}
                  onChange={(e) => setPolQuota(e.target.value)}
                  className="h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Carry Forward Max (days)</Label>
                <Input
                  type="number"
                  min="0"
                  value={polCarry}
                  onChange={(e) => setPolCarry(e.target.value)}
                  className="h-10"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Description</Label>
              <Input
                value={polDesc}
                onChange={(e) => setPolDesc(e.target.value)}
                placeholder="Policy notes..."
                className="h-10"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="outline" onClick={() => setPolicyEdit(null)}>
                Cancel
              </Button>
              <Button disabled={isPending} onClick={handleSavePolicy}>
                {isPending ? "Saving..." : "Save Policy"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
