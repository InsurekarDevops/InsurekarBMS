"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  MapPin,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TableExportButton } from "@/components/shared/TableExportButton";
import {
  addAttendanceCorrectionAction,
  clockInAttendanceAction,
  logAttendanceExportAction,
} from "@/actions/attendance.actions";
import { fmtDate } from "@/lib/format";

type CorrectionStatus = "present" | "absent" | "half_day" | "leave";

const CORRECTION_STATUS_LABELS: Record<CorrectionStatus, string> = {
  present: "Present",
  absent: "Absent",
  half_day: "Half Day",
  leave: "Leave",
};

function statusLabel(value: string): string {
  return CORRECTION_STATUS_LABELS[value as CorrectionStatus] ?? value;
}

export interface AdminAttendanceRow {
  id: string;
  employeeName: string;
  attendanceDate: string;
  clockInAt: string;
  branchName: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  distanceMeters: number | null;
  verificationStatus: string;
  effectiveStatus: CorrectionStatus;
  publicIp: string | null;
  userAgent: string | null;
  hasSnapshot: boolean;
  snapshotPurgedAt: string | null;
  corrections: Array<{
    id: string;
    correctedByName: string;
    reason: string;
    previousStatus: string;
    newStatus: string;
    createdAt: string;
  }>;
}

interface AttendanceClientProps {
  role: string;
  todayMarked: boolean;
  todayClockInTime: string | null;
  adminRows: AdminAttendanceRow[];
}

function formatPktTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Karachi",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function AttendanceClient({
  role,
  todayMarked,
  todayClockInTime,
  adminRows,
}: AttendanceClientProps) {
  const router = useRouter();
  const isManager = role === "admin" || role === "management";

  // Clock-In modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [step, setStep] = useState<"init" | "camera" | "preview" | "error">("init");
  const [errorKind, setErrorKind] = useState<"no_camera" | "permission" | "other" | null>(null);
  const [errorText, setErrorText] = useState<string>("");
  const [coords, setCoords] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [capturedDataUrl, setCapturedDataUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Admin detail & correction dialog state
  const [selectedRow, setSelectedRow] = useState<AdminAttendanceRow | null>(null);
  const [correctionStatus, setCorrectionStatus] = useState<CorrectionStatus>("present");
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionBusy, setCorrectionBusy] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const startClockInFlow = async () => {
    setModalOpen(true);
    setStep("init");
    setErrorKind(null);
    setErrorText("");
    setCapturedDataUrl(null);
    stopCamera();

    if (typeof window !== "undefined" && !window.isSecureContext) {
      setErrorKind("other");
      setErrorText("Location and camera require a secure HTTPS connection.");
      setStep("error");
      return;
    }

    if (!navigator.geolocation) {
      setErrorKind("permission");
      setErrorText("Location services are not available in this browser.");
      setStep("error");
      return;
    }

    // 1. Request GPS location
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 0,
        });
      });
      setCoords({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
      });
    } catch (geoErr) {
      const code = (geoErr as GeolocationPositionError)?.code;
      setErrorKind("permission");
      setErrorText(
        code === 1
          ? "Location permission was denied. Please allow location access to clock in."
          : "Could not determine your location. Check that Location Services are turned on.",
      );
      setStep("error");
      return;
    }

    // 2. Request live camera (no file upload allowed!)
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorKind("no_camera");
      setErrorText(
        "No camera detected on this device. Please mark your attendance using your mobile phone or a computer with an attached camera.",
      );
      setStep("error");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setStep("camera");
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch (camErr) {
      const name = (camErr as DOMException)?.name || "";
      if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setErrorKind("no_camera");
        setErrorText(
          "No camera detected on this device. Please mark your attendance using your mobile phone or a computer with an attached camera.",
        );
      } else {
        setErrorKind("permission");
        setErrorText(
          "Camera permission was denied or the camera is in use by another app. Please allow camera access and retry.",
        );
      }
      setStep("error");
    }
  };

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
    stopCamera();
    setCapturedDataUrl(dataUrl);
    setStep("preview");
  };

  const handleConfirmClockIn = async () => {
    if (!coords || !capturedDataUrl || submitting) return;
    setSubmitting(true);
    const res = await clockInAttendanceAction({
      latitude: coords.lat,
      longitude: coords.lng,
      accuracyMeters: coords.accuracy,
      snapshotDataUrl: capturedDataUrl,
    });
    setSubmitting(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Attendance marked.");
    setModalOpen(false);
    setCapturedDataUrl(null);
    router.refresh();
  };

  const handleAddCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRow || !correctionReason.trim() || correctionBusy) return;
    setCorrectionBusy(true);
    const res = await addAttendanceCorrectionAction({
      attendanceRecordId: selectedRow.id,
      newStatus: correctionStatus,
      reason: correctionReason.trim(),
    });
    setCorrectionBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Correction recorded.");
    setCorrectionReason("");
    setSelectedRow(null);
    router.refresh();
  };

  const copyDiagnostics = () => {
    const info = `Browser: ${navigator.userAgent}\nError: ${errorKind} — ${errorText}\nSecure: ${window.isSecureContext}`;
    void navigator.clipboard.writeText(info);
    toast.success("Diagnostics copied.");
  };

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Attendance</h1>
          <p className="text-sm text-muted-foreground">
            Office clock-in with live camera &amp; location verification.
          </p>
        </div>
        {isManager && (
          <TableExportButton
            title="Attendance Sheet"
            filename="attendance-sheet"
            onExport={async () => {
              await logAttendanceExportAction();
            }}
            columns={[
              { header: "Date", key: "attendanceDate", width: 14 },
              { header: "Employee", key: "employeeName", width: 22 },
              { header: "Clock-In (PKT)", key: "clockInPkt", width: 14 },
              { header: "Branch", key: "branchName", width: 18 },
              { header: "Distance (m)", key: "distanceMeters", width: 14 },
              { header: "Status", key: "verificationStatus", width: 18 },
              { header: "Effective Status", key: "effectiveStatus", width: 16 },
              { header: "Public IP", key: "publicIp", width: 16 },
            ]}
            rows={adminRows.map((r) => ({
              attendanceDate: r.attendanceDate,
              employeeName: r.employeeName,
              clockInPkt: formatPktTime(r.clockInAt),
              branchName: r.branchName || "—",
              distanceMeters: r.distanceMeters ?? "—",
              verificationStatus: r.verificationStatus,
              effectiveStatus: statusLabel(r.effectiveStatus),
              publicIp: r.publicIp || "—",
            }))}
          />
        )}
      </div>

      {/* Today's Clock-In Card (All Employees — shows ONLY "Marked" after submission) */}
      <Card>
        <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Today&apos;s Attendance
            </div>
            {todayMarked ? (
              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-5 w-5" />
                <span className="text-lg font-semibold">
                  Marked{todayClockInTime ? ` · ${formatPktTime(todayClockInTime)}` : ""}
                </span>
              </div>
            ) : (
              <div className="text-sm text-muted-foreground">
                Not marked yet. Use a device with a live camera inside the office zone.
              </div>
            )}
          </div>
          {!todayMarked && (
            <Button onClick={startClockInFlow}>
              <Camera className="mr-2 h-4 w-4" />
              Clock In
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Admin & Management Audit Sheet */}
      {isManager && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Attendance Records ({adminRows.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-xs min-w-[980px]">
              <thead className="bg-muted/50 border-b uppercase text-muted-foreground">
                <tr>
                  <th className="p-3 text-left">Date</th>
                  <th className="p-3 text-left">Employee</th>
                  <th className="p-3 text-left">Clock-In (PKT)</th>
                  <th className="p-3 text-left">Branch</th>
                  <th className="p-3 text-right">Distance / Acc.</th>
                  <th className="p-3 text-left">Verification</th>
                  <th className="p-3 text-left">IP Address</th>
                  <th className="p-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {adminRows.map((r) => (
                  <tr key={r.id} className="hover:bg-muted/30">
                    <td className="p-3 whitespace-nowrap">{fmtDate(r.attendanceDate)}</td>
                    <td className="p-3 font-medium">{r.employeeName}</td>
                    <td className="p-3 tabular-nums">{formatPktTime(r.clockInAt)}</td>
                    <td className="p-3">{r.branchName || "—"}</td>
                    <td className="p-3 text-right tabular-nums text-muted-foreground">
                      {r.distanceMeters !== null ? `${Math.round(r.distanceMeters)} m` : "—"}
                      {r.accuracyMeters !== null ? ` (±${Math.round(r.accuracyMeters)} m)` : ""}
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge
                          variant={
                            r.verificationStatus === "verified_in_zone" ? "success" : "warning"
                          }
                        >
                          {r.verificationStatus === "verified_in_zone"
                            ? "Verified"
                            : r.verificationStatus === "flagged_weak_gps"
                              ? "Weak GPS"
                              : "No Zone"}
                        </Badge>
                        {r.corrections.length > 0 && (
                          <Badge variant="neutral">
                            Corrected: {statusLabel(r.effectiveStatus)}
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="p-3 font-mono text-muted-foreground">{r.publicIp || "—"}</td>
                    <td className="p-3 text-right">
                      <Button size="sm" variant="ghost" onClick={() => setSelectedRow(r)}>
                        <Eye className="h-3.5 w-3.5 mr-1" />
                        View
                      </Button>
                    </td>
                  </tr>
                ))}
                {adminRows.length === 0 && (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-muted-foreground">
                      No attendance records yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Clock-In Live Camera Modal */}
      <Dialog
        open={modalOpen}
        onOpenChange={(v) => {
          if (!v && !submitting) {
            stopCamera();
            setModalOpen(false);
          }
        }}
      >
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Clock In — Live Verification</DialogTitle>
          </DialogHeader>

          {step === "init" && (
            <div className="py-10 text-center text-sm text-muted-foreground space-y-2">
              <MapPin className="h-6 w-6 mx-auto animate-pulse text-primary" />
              <p>Checking your office location and opening live camera...</p>
            </div>
          )}

          {step === "camera" && (
            <div className="space-y-4">
              <div className="overflow-hidden rounded-lg border bg-black aspect-video flex items-center justify-center">
                <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => { stopCamera(); setModalOpen(false); }}>
                  Cancel
                </Button>
                <Button type="button" onClick={handleCapture}>
                  <Camera className="mr-1.5 h-4 w-4" />
                  Capture Photo
                </Button>
              </div>
            </div>
          )}

          {step === "preview" && capturedDataUrl && (
            <div className="space-y-4">
              <div className="overflow-hidden rounded-lg border bg-black aspect-video flex items-center justify-center">
                <img src={capturedDataUrl} alt="Captured preview" className="h-full w-full object-cover" />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" disabled={submitting} onClick={startClockInFlow}>
                  <RefreshCw className="mr-1.5 h-4 w-4" />
                  Retake
                </Button>
                <Button type="button" disabled={submitting} onClick={handleConfirmClockIn}>
                  {submitting ? "Submitting..." : "Confirm & Clock In"}
                </Button>
              </div>
            </div>
          )}

          {step === "error" && (
            <div className="space-y-4">
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                <span>{errorText}</span>
              </div>

              {errorKind === "permission" && (
                <Tabs defaultValue="chrome" className="text-xs">
                  <TabsList className="grid grid-cols-5 w-full">
                    <TabsTrigger value="chrome">Chrome</TabsTrigger>
                    <TabsTrigger value="safari">Safari</TabsTrigger>
                    <TabsTrigger value="firefox">Firefox</TabsTrigger>
                    <TabsTrigger value="android">Android</TabsTrigger>
                    <TabsTrigger value="ios">iOS</TabsTrigger>
                  </TabsList>
                  <TabsContent value="chrome" className="p-2 text-muted-foreground">
                    Click the lock/tune icon in the address bar → Site settings → allow Location &amp; Camera → reload.
                  </TabsContent>
                  <TabsContent value="safari" className="p-2 text-muted-foreground">
                    Safari → Settings → Websites → allow Location &amp; Camera, and enable Location Services in System Settings.
                  </TabsContent>
                  <TabsContent value="firefox" className="p-2 text-muted-foreground">
                    Click the lock icon in the address bar → Clear blocked permissions for Location &amp; Camera → reload.
                  </TabsContent>
                  <TabsContent value="android" className="p-2 text-muted-foreground">
                    Tap the lock icon → Permissions → allow Location &amp; Camera; also ensure Android Location is ON.
                  </TabsContent>
                  <TabsContent value="ios" className="p-2 text-muted-foreground">
                    iPhone Settings → Safari → allow Location &amp; Camera, and Privacy &amp; Security → Location Services.
                  </TabsContent>
                </Tabs>
              )}

              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" size="sm" onClick={copyDiagnostics}>
                  <Copy className="mr-1.5 h-3.5 w-3.5" />
                  Copy Diagnostics
                </Button>
                <Button type="button" size="sm" onClick={startClockInFlow}>
                  Retry
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Admin/Management Detail & Reason-Gated Correction Dialog */}
      <Dialog open={Boolean(selectedRow)} onOpenChange={(v) => !v && setSelectedRow(null)}>
        <DialogContent className="sm:max-w-[560px] max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Attendance Verification — {selectedRow?.employeeName}</DialogTitle>
          </DialogHeader>
          {selectedRow && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-lg border p-3 bg-muted/20">
                <div>
                  <div className="text-muted-foreground">Date &amp; Time (PKT)</div>
                  <div className="font-medium">
                    {fmtDate(selectedRow.attendanceDate)} · {formatPktTime(selectedRow.clockInAt)}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">Branch / Distance</div>
                  <div className="font-medium">
                    {selectedRow.branchName || "—"}
                    {selectedRow.distanceMeters !== null
                      ? ` (${Math.round(selectedRow.distanceMeters)} m)`
                      : ""}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">Public IP</div>
                  <div className="font-mono">{selectedRow.publicIp || "—"}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">Location</div>
                  {selectedRow.latitude !== null && selectedRow.longitude !== null ? (
                    <a
                      href={`https://www.google.com/maps?q=${selectedRow.latitude},${selectedRow.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      View on Map <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : (
                    <span>—</span>
                  )}
                </div>
                <div className="col-span-2">
                  <div className="text-muted-foreground">Device / Browser</div>
                  <div className="break-all text-muted-foreground">{selectedRow.userAgent || "—"}</div>
                </div>
              </div>

              <div>
                <div className="font-semibold mb-1.5">Live Snapshot</div>
                {selectedRow.hasSnapshot ? (
                  <img
                    src={`/api/attendance/snapshot?id=${selectedRow.id}`}
                    alt="Attendance snapshot"
                    className="w-full max-h-64 object-contain rounded-lg border bg-black"
                  />
                ) : (
                  <div className="rounded-lg border p-4 text-center text-muted-foreground">
                    {selectedRow.snapshotPurgedAt
                      ? "Snapshot permanently purged per 45-day retention policy."
                      : "No snapshot available."}
                  </div>
                )}
              </div>

              {selectedRow.corrections.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold">Correction History (Original Preserved)</div>
                  {selectedRow.corrections.map((c) => (
                    <div key={c.id} className="rounded-md border p-2.5 bg-muted/20">
                      <div className="flex justify-between font-medium">
                        <span>
                          {c.correctedByName} → {statusLabel(c.newStatus)}
                        </span>
                        <span className="text-muted-foreground">{fmtDate(c.createdAt)}</span>
                      </div>
                      <div className="text-muted-foreground mt-1">Reason: {c.reason}</div>
                    </div>
                  ))}
                </div>
              )}

              {isManager && (
                <form onSubmit={handleAddCorrection} className="space-y-3 border-t pt-3">
                  <div className="font-semibold">Add Reason-Gated Correction (Admin / Management)</div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">New Status</Label>
                    <Select
                      value={correctionStatus}
                      onValueChange={(v) =>
                        setCorrectionStatus(v as CorrectionStatus)
                      }
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="present">{CORRECTION_STATUS_LABELS.present}</SelectItem>
                        <SelectItem value="absent">{CORRECTION_STATUS_LABELS.absent}</SelectItem>
                        <SelectItem value="half_day">{CORRECTION_STATUS_LABELS.half_day}</SelectItem>
                        <SelectItem value="leave">{CORRECTION_STATUS_LABELS.leave}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="corr-reason" className="text-xs">
                      Mandatory Note *
                    </Label>
                    <Textarea
                      id="corr-reason"
                      required
                      minLength={5}
                      value={correctionReason}
                      onChange={(e) => setCorrectionReason(e.target.value)}
                      placeholder="Explain why this correction is being recorded..."
                      rows={2}
                    />
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit" size="sm" disabled={correctionBusy || correctionReason.trim().length < 5}>
                      {correctionBusy ? "Saving..." : "Record Correction"}
                    </Button>
                  </div>
                </form>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
