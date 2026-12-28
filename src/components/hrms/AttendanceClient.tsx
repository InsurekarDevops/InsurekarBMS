"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CalendarDays,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Eye,
  MapPin,
  RefreshCw,
  ShieldCheck,
  UserX,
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
import { Input } from "@/components/ui/input";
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
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { TableExportButton } from "@/components/shared/TableExportButton";
import {
  addAttendanceCorrectionAction,
  clockInAttendanceAction,
  logAttendanceExportAction,
  markAttendanceAbsenceAction,
} from "@/actions/attendance.actions";
import { fmtDate } from "@/lib/format";

type CorrectionStatus = "present" | "absent" | "half_day" | "leave";
type AbsenceStatus = "absent" | "leave" | "half_day";

const CORRECTION_STATUS_LABELS: Record<CorrectionStatus, string> = {
  present: "Present",
  absent: "Absent",
  half_day: "Half Day",
  leave: "Leave",
};

const ABSENCE_STATUS_LABELS: Record<AbsenceStatus, string> = {
  absent: "Absent",
  leave: "Leave",
  half_day: "Half Day",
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

export interface AttendanceSheetDay {
  date: string;
  day: number;
  weekday: string;
}

export interface AttendanceSheetCell {
  status: string;
  clockInAt?: string;
  branchName?: string | null;
  verificationStatus?: string;
  reason?: string;
  markedByName?: string | null;
}

export interface AttendanceSheetEmployee {
  id: string;
  name: string;
  designation: string | null;
  cells: Record<string, AttendanceSheetCell>;
}

export interface AbsenceLogRow {
  id: string;
  employeeName: string;
  attendanceDate: string;
  status: string;
  reason: string;
  markedByName: string;
  createdAt: string;
}

interface AttendanceClientProps {
  role: string;
  todayMarked: boolean;
  todayClockInTime: string | null;
  adminRows: AdminAttendanceRow[];
  month: string;
  monthLabel: string;
  days: AttendanceSheetDay[];
  todayPkt: string;
  mySheet: Record<string, AttendanceSheetCell>;
  sheetEmployees: AttendanceSheetEmployee[];
  absenceLog: AbsenceLogRow[];
  employeeOptions: { value: string; label: string }[];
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

function shiftMonth(month: string, delta: number): string {
  const [year, mon] = month.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, (mon ?? 1) - 1 + delta, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
}

const SUBMIT_TIMEOUT_MS = 45_000;

/** Prevents a stalled server action from leaving the submit button stuck forever. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error(
          "Request timed out. Refresh the page to check whether it was saved before retrying.",
        ),
      );
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function statusBadgeVariant(
  status: string,
): "success" | "destructive" | "warning" | "neutral" | "outline" | "secondary" {
  switch (status) {
    case "present":
      return "success";
    case "absent":
      return "destructive";
    case "leave":
      return "warning";
    case "half_day":
      return "warning";
    case "not_marked":
      return "outline";
    default:
      return "neutral";
  }
}

function sheetStatusLabel(status: string): string {
  switch (status) {
    case "present":
      return "Present";
    case "absent":
      return "Absent";
    case "leave":
      return "Leave";
    case "half_day":
      return "Half Day";
    case "not_marked":
      return "Not Marked";
    case "future":
      return "—";
    default:
      return status;
  }
}

function matrixCellLabel(status: string): string {
  switch (status) {
    case "present":
      return "P";
    case "absent":
      return "A";
    case "leave":
      return "L";
    case "half_day":
      return "H";
    case "not_marked":
      return "·";
    default:
      return "";
  }
}

function matrixCellClass(status: string): string {
  switch (status) {
    case "present":
      return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-semibold";
    case "absent":
      return "bg-rose-500/15 text-rose-700 dark:text-rose-400 font-semibold";
    case "leave":
      return "bg-amber-500/15 text-amber-700 dark:text-amber-400 font-semibold";
    case "half_day":
      return "bg-sky-500/15 text-sky-700 dark:text-sky-400 font-semibold";
    case "not_marked":
      return "text-muted-foreground";
    default:
      return "bg-muted/30 text-muted-foreground";
  }
}

function cellTooltip(cell: AttendanceSheetCell): string {
  if (!cell) return "";
  const parts = [sheetStatusLabel(cell.status)];
  if (cell.clockInAt) parts.push(`Clock-in: ${formatPktTime(cell.clockInAt)}`);
  if (cell.branchName) parts.push(`Branch: ${cell.branchName}`);
  if (cell.reason) parts.push(`Note: ${cell.reason}`);
  if (cell.markedByName) parts.push(`Marked by: ${cell.markedByName}`);
  return parts.join(" · ");
}

export function AttendanceClient({
  role,
  todayMarked,
  todayClockInTime,
  adminRows,
  month,
  monthLabel,
  days,
  todayPkt,
  mySheet,
  sheetEmployees,
  absenceLog,
  employeeOptions,
}: AttendanceClientProps) {
  const router = useRouter();
  const isManager = role === "admin" || role === "management";
  const canViewAll = isManager || role === "accounts";
  const canViewSheet = canViewAll || role === "team_lead";
  const currentMonth = todayPkt.slice(0, 7);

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
  const flowTokenRef = useRef(0);

  // Admin detail & correction dialog state
  const [selectedRow, setSelectedRow] = useState<AdminAttendanceRow | null>(null);
  const [correctionStatus, setCorrectionStatus] = useState<CorrectionStatus>("present");
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionBusy, setCorrectionBusy] = useState(false);

  // Admin / Management absence marking state
  const [absenceEmpId, setAbsenceEmpId] = useState(employeeOptions[0]?.value ?? "");
  const [absenceDate, setAbsenceDate] = useState(todayPkt);
  const [absenceStatus, setAbsenceStatus] = useState<AbsenceStatus>("absent");
  const [absenceReason, setAbsenceReason] = useState("");
  const [absenceBusy, setAbsenceBusy] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      flowTokenRef.current += 1;
      stopCamera();
    };
  }, [stopCamera]);

  const goToMonth = (target: string) => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(target)) return;
    router.push(`/hrms/attendance?month=${target}`);
  };

  const startClockInFlow = async () => {
    const token = ++flowTokenRef.current;
    setModalOpen(true);
    setStep("init");
    setErrorKind(null);
    setErrorText("");
    setCoords(null);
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

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorKind("no_camera");
      setErrorText(
        "No camera detected on this device. Please mark your attendance using your mobile phone or a computer with an attached camera.",
      );
      setStep("error");
      return;
    }

    // 1. Request the live camera FIRST, before any await, so the call stays
    // inside the click's user activation. iOS Safari otherwise rejects
    // getUserMedia after the geolocation permission round-trip. (No file
    // upload allowed — the snapshot must come from the live camera.)
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
    } catch (camErr) {
      if (token !== flowTokenRef.current) return;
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
      return;
    }

    if (token !== flowTokenRef.current) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    streamRef.current = stream;

    // 2. Request GPS location while the camera preview is already available.
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 0,
        });
      });
      if (token !== flowTokenRef.current) return;
      setCoords({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
      });
    } catch (geoErr) {
      if (token !== flowTokenRef.current) return;
      stopCamera();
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

    if (token !== flowTokenRef.current) return;
    setStep("camera");
    requestAnimationFrame(() => {
      if (videoRef.current && streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
        void videoRef.current.play();
      }
    });
  };

  const closeClockInModal = () => {
    flowTokenRef.current += 1;
    stopCamera();
    setModalOpen(false);
  };

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video) return;
    const sourceWidth = video.videoWidth || 640;
    const sourceHeight = video.videoHeight || 480;
    // Cap the stored capture so high-resolution cameras cannot push the data
    // URL past the server action body limit. Normal webcams stay at native size.
    const MAX_CAPTURE_EDGE = 960;
    const scale = Math.min(1, MAX_CAPTURE_EDGE / Math.max(sourceWidth, sourceHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(sourceWidth * scale));
    canvas.height = Math.max(1, Math.round(sourceHeight * scale));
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
    try {
      const res = await withTimeout(
        clockInAttendanceAction({
          latitude: coords.lat,
          longitude: coords.lng,
          accuracyMeters: coords.accuracy,
          snapshotDataUrl: capturedDataUrl,
        }),
        SUBMIT_TIMEOUT_MS,
      );
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Attendance marked.");
      setModalOpen(false);
      setCapturedDataUrl(null);
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error && err.message
          ? err.message
          : "Could not submit attendance. Check your connection and try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRow || !correctionReason.trim() || correctionBusy) return;
    setCorrectionBusy(true);
    try {
      const res = await withTimeout(
        addAttendanceCorrectionAction({
          attendanceRecordId: selectedRow.id,
          newStatus: correctionStatus,
          reason: correctionReason.trim(),
        }),
        SUBMIT_TIMEOUT_MS,
      );
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Correction recorded.");
      setCorrectionReason("");
      setSelectedRow(null);
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error && err.message
          ? err.message
          : "Could not save the correction. Refresh and try again.",
      );
    } finally {
      setCorrectionBusy(false);
    }
  };

  const handleMarkAbsence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!absenceEmpId || !absenceDate || absenceBusy) return;
    if (absenceReason.trim().length < 5) {
      toast.error("Enter a reason (minimum 5 characters).");
      return;
    }
    if (absenceDate > todayPkt) {
      toast.error("Future dates cannot be marked absent.");
      return;
    }
    setAbsenceBusy(true);
    try {
      const res = await withTimeout(
        markAttendanceAbsenceAction({
          employeeId: absenceEmpId,
          attendanceDate: absenceDate,
          status: absenceStatus,
          reason: absenceReason.trim(),
        }),
        SUBMIT_TIMEOUT_MS,
      );
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Absence mark recorded.");
      setAbsenceReason("");
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error && err.message
          ? err.message
          : "Could not record the absence. Refresh and try again.",
      );
    } finally {
      setAbsenceBusy(false);
    }
  };

  const copyDiagnostics = () => {
    const info = `Browser: ${navigator.userAgent}\nError: ${errorKind} — ${errorText}\nSecure: ${window.isSecureContext}`;
    void navigator.clipboard.writeText(info);
    toast.success("Diagnostics copied.");
  };

  const prevMonth = shiftMonth(month, -1);
  const nextMonth = shiftMonth(month, 1);
  const canGoNext = nextMonth <= currentMonth;

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Attendance</h1>
          <p className="text-sm text-muted-foreground">
            Office clock-in with live camera &amp; location verification, plus your monthly
            attendance sheet.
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

      {/* Monthly sheet navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border bg-card p-3">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-primary" />
          <span className="font-semibold text-sm">{monthLabel}</span>
          <Badge variant="neutral" className="text-[10px] uppercase">
            {canViewAll ? "All Employees + My Attendance" : "My Attendance"}
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="h-8 w-8"
            onClick={() => goToMonth(prevMonth)}
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Input
            type="month"
            value={month}
            max={currentMonth}
            onChange={(e) => {
              if (e.target.value) goToMonth(e.target.value);
            }}
            className="h-8 w-[150px] text-xs"
            aria-label="Select month"
          />
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="h-8 w-8"
            disabled={!canGoNext}
            onClick={() => canGoNext && goToMonth(nextMonth)}
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Monthly Attendance Sheet on TOP (Admin/Management/Accounts = All, Team Lead = Own + Team) */}
      {canViewSheet && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              {canViewAll
                ? `All Employees Attendance Sheet — ${monthLabel}`
                : `Team Attendance Sheet — ${monthLabel}`}
            </CardTitle>
            <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-semibold">
                  P
                </span>
                Present
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-rose-500/15 text-rose-700 dark:text-rose-400 font-semibold">
                  A
                </span>
                Absent
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-amber-500/15 text-amber-700 dark:text-amber-400 font-semibold">
                  L
                </span>
                Leave
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-sky-500/15 text-sky-700 dark:text-sky-400 font-semibold">
                  H
                </span>
                Half Day
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-flex h-4 w-4 items-center justify-center rounded border text-muted-foreground">
                  ·
                </span>
                Not Marked
              </span>
            </div>
          </CardHeader>
          <CardContent className="p-0 max-h-[60vh] overflow-auto">
            <table className="w-full text-xs border-collapse min-w-max">
              <thead className="sticky top-0 z-20 bg-muted">
                <tr className="border-b">
                  <th className="sticky left-0 z-30 bg-muted border-r p-3 text-left min-w-[220px]">
                    Employee
                  </th>
                  {days.map((d) => (
                    <th
                      key={d.date}
                      className="p-1.5 text-center font-medium text-muted-foreground min-w-[34px]"
                      title={d.date}
                    >
                      <div>{d.day}</div>
                      <div className="text-[10px] font-normal">{d.weekday}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sheetEmployees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-muted/20">
                    <td className="sticky left-0 z-10 bg-card border-r p-3 min-w-[220px]">
                      <div className="font-medium">{emp.name}</div>
                      {emp.designation && (
                        <div className="text-[10px] text-muted-foreground">
                          {emp.designation}
                        </div>
                      )}
                    </td>
                    {days.map((d) => {
                      const cell = emp.cells[d.date] ?? { status: "not_marked" };
                      return (
                        <td
                          key={d.date}
                          className={`p-1.5 text-center ${matrixCellClass(cell.status)}`}
                          title={`${fmtDate(d.date)} — ${emp.name}: ${cellTooltip(cell)}`}
                        >
                          {matrixCellLabel(cell.status)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {sheetEmployees.length === 0 && (
                  <tr>
                    <td colSpan={days.length + 1} className="p-8 text-center text-muted-foreground">
                      No employees found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* My Monthly Attendance Sheet (All Employees) */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-primary" />
            My Attendance — {monthLabel}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-xs min-w-[760px]">
            <thead className="bg-muted/50 border-b uppercase text-muted-foreground">
              <tr>
                <th className="p-3 text-left w-24">Date</th>
                <th className="p-3 text-left w-14">Day</th>
                <th className="p-3 text-left w-32">Status</th>
                <th className="p-3 text-left w-28">Clock-In (PKT)</th>
                <th className="p-3 text-left">Branch</th>
                <th className="p-3 text-left">Note / Marked By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {days.map((d) => {
                const cell = mySheet[d.date] ?? { status: "not_marked" };
                const isFuture = cell.status === "future";
                return (
                  <tr
                    key={d.date}
                    className={isFuture ? "bg-muted/20 text-muted-foreground" : "hover:bg-muted/30"}
                  >
                    <td className="p-3 whitespace-nowrap tabular-nums">
                      {fmtDate(d.date)}
                    </td>
                    <td className="p-3 text-muted-foreground">{d.weekday}</td>
                    <td className="p-3">
                      {isFuture ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <Badge variant={statusBadgeVariant(cell.status)}>
                          {sheetStatusLabel(cell.status)}
                        </Badge>
                      )}
                    </td>
                    <td className="p-3 tabular-nums">
                      {cell.clockInAt ? formatPktTime(cell.clockInAt) : "—"}
                    </td>
                    <td className="p-3">{cell.branchName || "—"}</td>
                    <td className="p-3 text-muted-foreground">
                      {cell.reason
                        ? `${cell.reason}${cell.markedByName ? ` — ${cell.markedByName}` : ""}`
                        : cell.markedByName || "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Admin / Management: mark absence for days without a clock-in */}
      {isManager && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <UserX className="h-4 w-4 text-primary" />
              Mark Absence / Leave (Admin &amp; Management Only)
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Record absent, leave or half-day for a date with no clock-in. A clock-in
              record always takes precedence — use a correction on the record instead.
            </p>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleMarkAbsence} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
              <div className="space-y-1.5 lg:col-span-3">
                <Label className="text-xs">Employee *</Label>
                <SearchableSelect
                  options={employeeOptions}
                  value={absenceEmpId}
                  onValueChange={setAbsenceEmpId}
                  placeholder="Select employee"
                  searchPlaceholder="Search employee..."
                />
              </div>
              <div className="space-y-1.5 lg:col-span-2">
                <Label htmlFor="absence-date" className="text-xs">
                  Date *
                </Label>
                <Input
                  id="absence-date"
                  type="date"
                  max={todayPkt}
                  value={absenceDate}
                  onChange={(e) => setAbsenceDate(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5 lg:col-span-2">
                <Label className="text-xs">Status *</Label>
                <Select
                  value={absenceStatus}
                  onValueChange={(v) => setAbsenceStatus(v as AbsenceStatus)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="absent">Absent</SelectItem>
                    <SelectItem value="leave">Leave</SelectItem>
                    <SelectItem value="half_day">Half Day</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 lg:col-span-3">
                <Label htmlFor="absence-reason" className="text-xs">
                  Reason * (min 5 chars)
                </Label>
                <Input
                  id="absence-reason"
                  value={absenceReason}
                  onChange={(e) => setAbsenceReason(e.target.value)}
                  placeholder="e.g. Approved leave / no-show"
                  minLength={5}
                  required
                />
              </div>
              <div className="lg:col-span-2">
                <Button
                  type="submit"
                  className="w-full"
                  disabled={
                    absenceBusy ||
                    !absenceEmpId ||
                    !absenceDate ||
                    absenceReason.trim().length < 5
                  }
                >
                  {absenceBusy ? "Saving..." : "Mark Absence"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Absence / leave log (Admin/Management only) */}
      {isManager && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <UserX className="h-4 w-4 text-primary" />
              Absence &amp; Leave Marks — {monthLabel} ({absenceLog.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-xs min-w-[760px]">
              <thead className="bg-muted/50 border-b uppercase text-muted-foreground">
                <tr>
                  <th className="p-3 text-left">Date</th>
                  <th className="p-3 text-left">Employee</th>
                  <th className="p-3 text-left">Status</th>
                  <th className="p-3 text-left">Reason</th>
                  <th className="p-3 text-left">Marked By</th>
                  <th className="p-3 text-left">Recorded At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {absenceLog.map((m) => (
                  <tr key={m.id} className="hover:bg-muted/30">
                    <td className="p-3 whitespace-nowrap">{fmtDate(m.attendanceDate)}</td>
                    <td className="p-3 font-medium">{m.employeeName}</td>
                    <td className="p-3">
                      <Badge variant={statusBadgeVariant(m.status)}>
                        {sheetStatusLabel(m.status)}
                      </Badge>
                    </td>
                    <td className="p-3">{m.reason}</td>
                    <td className="p-3">{m.markedByName}</td>
                    <td className="p-3 text-muted-foreground whitespace-nowrap">
                      {formatPktTime(m.createdAt)}
                    </td>
                  </tr>
                ))}
                {absenceLog.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-muted-foreground">
                      No absence or leave marks recorded for {monthLabel}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* All-employee audit sheet (Admin/Management only) */}
      {isManager && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Attendance Records ({adminRows.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 max-h-[65vh] overflow-auto">
            <table className="w-full text-xs min-w-[980px]">
              <thead className="sticky top-0 z-20 bg-muted border-b uppercase text-muted-foreground">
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
            closeClockInModal();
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
              <p>Opening live camera and checking your office location...</p>
            </div>
          )}

          {step === "camera" && (
            <div className="space-y-4">
              <div className="overflow-hidden rounded-lg border bg-black aspect-video flex items-center justify-center">
                <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={closeClockInModal}>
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
                  <TabsList className="flex flex-wrap h-auto gap-1 w-full justify-start">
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
                  Retry Camera &amp; Location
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
                      onValueChange={(v) => setCorrectionStatus(v as CorrectionStatus)}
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
