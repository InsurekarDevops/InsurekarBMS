"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  FileText,
  Plus,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import {
  addEmployeeDependentAction,
  deleteEmployeeDependentAction,
  deleteEmployeeDocumentAction,
  recordEmployeeDocumentAction,
  updateEmployeeProfileDetailsAction,
} from "@/actions/employee-profile.actions";
import { setYearlyTargetAction } from "@/actions/targets.actions";
import { MoneyInput } from "@/components/shared/MoneyInput";
import { DocumentPreviewDialog } from "@/components/shared/DocumentPreviewDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { exportToBrandedPdf } from "@/lib/export-utils";
import { downloadAssetHandoverPdf } from "@/lib/asset-handover-pdf";
import { fmtDate } from "@/lib/format";

const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_TOTAL_BYTES = 10 * 1024 * 1024; // 10 MB

export interface EmployeeProfileData {
  id: string;
  fullName: string;
  email: string;
  role: string;
  teamName: string | null;
  phone: string | null;
  department: string | null;
  designation: string | null;
  gender?: string | null;
  staffGrade?: string | null;
  employmentStatus: string | null;
  joiningDate: string | null;
  cnicNumber: string | null;
  cnicExpiryDate: string | null;
  dateOfBirth: string | null;
  address: string | null;
  emergencyContact: string | null;
  yearlyTarget: string | null;
  yearlyTargetYear: number | null;
}

export interface EmployeeDocItem {
  id: string;
  docType: string;
  fileName: string;
  fileSizeBytes: number;
  storagePath: string;
  createdAt: string;
}

export interface EmployeeDependentItem {
  id: string;
  fullName: string;
  relationship: string;
  cnicNumber: string | null;
  dateOfBirth: string | null;
  phone: string | null;
  emergencyPhone: string | null;
  isEmergencyContact: boolean;
  isNominee: boolean;
  nomineeSharePercentage: string;
}

export interface EmployeeAssetItem {
  id: string;
  name: string;
  category: string | null;
  assetCode: string | null;
  serialNumber: string | null;
  status: string;
  assignedAt: string | null;
}

export interface EmployeeMetaItem {
  station: string | null;
  bankName: string | null;
  bankAccountTitle: string | null;
  bankAccountNumber: string | null;
  bankIban: string | null;
  baseSalary: string;
  medicalAllowance: string;
  fuelAllowance: string;
  foodAccommodationAllowance: string;
  eobiDeduction: string;
  taxDeduction: string;
  pfDeduction: string;
}

export function EmployeeProfileClient({
  profile,
  documents,
  dependents,
  assets = [],
  employeeMeta = null,
  canManage = false,
  backHref = "/hrms/employees",
  backLabel = "Back to Employees",
}: {
  profile: EmployeeProfileData;
  documents: EmployeeDocItem[];
  dependents: EmployeeDependentItem[];
  assets?: EmployeeAssetItem[];
  employeeMeta?: EmployeeMetaItem | null;
  canManage?: boolean;
  backHref?: string;
  backLabel?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [form, setForm] = useState({
    fullName: profile.fullName,
    phone: profile.phone ?? "",
    department: profile.department ?? "",
    designation: profile.designation ?? "",
    gender: profile.gender ?? "",
    staffGrade: profile.staffGrade ?? "",
    employmentStatus: profile.employmentStatus ?? "active",
    joiningDate: profile.joiningDate ?? "",
    cnicNumber: profile.cnicNumber ?? "",
    cnicExpiryDate: profile.cnicExpiryDate ?? "",
    dateOfBirth: profile.dateOfBirth ?? "",
    address: profile.address ?? "",
    emergencyContact: profile.emergencyContact ?? "",
  });

  const [metaForm, setMetaForm] = useState({
    station: employeeMeta?.station ?? "",
    bankName: employeeMeta?.bankName ?? "",
    bankAccountTitle: employeeMeta?.bankAccountTitle ?? "",
    bankAccountNumber: employeeMeta?.bankAccountNumber ?? "",
    bankIban: employeeMeta?.bankIban ?? "",
    baseSalary: employeeMeta?.baseSalary ?? "0",
    medicalAllowance: employeeMeta?.medicalAllowance ?? "0",
    fuelAllowance: employeeMeta?.fuelAllowance ?? "0",
    foodAccommodationAllowance: employeeMeta?.foodAccommodationAllowance ?? "0",
    eobiDeduction: employeeMeta?.eobiDeduction ?? "0",
    taxDeduction: employeeMeta?.taxDeduction ?? "0",
    pfDeduction: employeeMeta?.pfDeduction ?? "0",
  });

  const [yearlyTarget, setYearlyTarget] = useState(profile.yearlyTarget ?? "");
  const [yearlyTargetYear, setYearlyTargetYear] = useState(
    String(profile.yearlyTargetYear ?? new Date().getFullYear()),
  );

  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [uploadPercent, setUploadPercent] = useState<number>(0);
  const [previewDoc, setPreviewDoc] = useState<{ fileName: string; storagePath: string } | null>(
    null,
  );

  const DOC_SLOTS = [
    "Profile Picture",
    "CNIC",
    "Educational Document",
    "CV / Resume",
    "Experience Letter",
  ] as const;

  const [depName, setDepName] = useState("");
  const [depRel, setDepRel] = useState("");
  const [depCnic, setDepCnic] = useState("");
  const [depDob, setDepDob] = useState("");
  const [depPhone, setDepPhone] = useState("");
  const [depEmergencyPhone, setDepEmergencyPhone] = useState("");
  const [depEmergency, setDepEmergency] = useState(false);
  const [depNominee, setDepNominee] = useState(false);
  const [depShare, setDepShare] = useState("100");

  // CNIC Expiry 1-month alert calculation
  const cnicAlert = (() => {
    if (!form.cnicExpiryDate) return null;
    const expiry = new Date(form.cnicExpiryDate);
    if (Number.isNaN(expiry.getTime())) return null;
    const daysLeft = Math.ceil((expiry.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    if (daysLeft < 0) {
      return {
        expired: true,
        message: `CNIC expired ${Math.abs(daysLeft)} day(s) ago (${fmtDate(form.cnicExpiryDate)}). Please upload renewed CNIC.`,
      };
    }
    if (daysLeft <= 30) {
      return {
        expired: false,
        message: `CNIC expires in ${daysLeft} day(s) (${fmtDate(form.cnicExpiryDate)}). Renewal reminder triggered (within 1 month).`,
      };
    }
    return null;
  })();

  const usedBytes = documents.reduce((acc, d) => acc + d.fileSizeBytes, 0);
  const usedMb = (usedBytes / (1024 * 1024)).toFixed(2);
  const pctUsed = Math.min(100, Math.round((usedBytes / MAX_TOTAL_BYTES) * 100));

  const handleSaveProfile = () => {
    startTransition(async () => {
      const cleanedTarget = yearlyTarget.replace(/,/g, "").trim();
      const targetAmount = cleanedTarget ? Number(cleanedTarget) : 0;
      const targetYear = Number(yearlyTargetYear);
      if (!Number.isFinite(targetAmount) || targetAmount < 0) {
        toast.error("Enter a valid yearly target amount.");
        return;
      }
      if (targetAmount > 0 && (!Number.isInteger(targetYear) || targetYear < 2000 || targetYear > 2100)) {
        toast.error("Enter a valid target year.");
        return;
      }

      const res = await updateEmployeeProfileDetailsAction({
        profileId: profile.id,
        fullName: form.fullName,
        phone: form.phone || null,
        department: form.department || null,
        designation: form.designation || null,
        gender: (form.gender as "male" | "female" | "other") || null,
        staffGrade:
          (form.staffGrade as "management" | "middle_management" | "lower_staff") || null,
        employmentStatus: form.employmentStatus || null,
        joiningDate: form.joiningDate || null,
        cnicNumber: form.cnicNumber || null,
        cnicExpiryDate: form.cnicExpiryDate || null,
        dateOfBirth: form.dateOfBirth || null,
        address: form.address || null,
        emergencyContact: form.emergencyContact || null,
        station: metaForm.station || null,
        bankName: metaForm.bankName || null,
        bankAccountTitle: metaForm.bankAccountTitle || null,
        bankAccountNumber: metaForm.bankAccountNumber || null,
        bankIban: metaForm.bankIban || null,
        baseSalary: metaForm.baseSalary || "0",
        medicalAllowance: metaForm.medicalAllowance || "0",
        fuelAllowance: metaForm.fuelAllowance || "0",
        foodAccommodationAllowance: metaForm.foodAccommodationAllowance || "0",
        eobiDeduction: metaForm.eobiDeduction || "0",
        taxDeduction: metaForm.taxDeduction || "0",
        pfDeduction: metaForm.pfDeduction || "0",
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }

      if (canManage) {
        const savedTarget = Number(profile.yearlyTarget ?? 0);
        const savedYear = profile.yearlyTargetYear ?? new Date().getFullYear();
        const targetChanged =
          savedTarget !== targetAmount || (targetAmount > 0 && savedYear !== targetYear);
        if (targetChanged) {
          const targetRes = await setYearlyTargetAction({
            profileId: profile.id,
            year: targetAmount > 0 ? targetYear : savedYear,
            yearlyTarget: targetAmount,
          });
          if (targetRes.error) {
            toast.error(targetRes.error);
            router.refresh();
            return;
          }
        }
      }

      toast.success("Employee profile saved.");
      router.refresh();
    });
  };

  const handleSlotUpload = (
    slotType: (typeof DOC_SLOTS)[number],
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.size > MAX_FILE_BYTES) {
      toast.error("File exceeds the 2 MB per-file limit. Please compress and retry.");
      return;
    }
    if (usedBytes + file.size > MAX_TOTAL_BYTES) {
      toast.error("Employee storage quota (10 MB max) exceeded. Delete an old file first.");
      return;
    }

    setUploadingSlot(slotType);
    setUploadPercent(0);

    const fd = new FormData();
    fd.append("file", file);
    fd.append("folder", "employees");
    fd.append("entityId", profile.id);
    fd.append("docType", slotType);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/r2/upload");
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        setUploadPercent(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = async () => {
      try {
        const up = JSON.parse(xhr.responseText || "{}") as {
          storagePath?: string;
          key?: string;
          error?: string;
        };
        const storagePath = up.storagePath || up.key;
        if (xhr.status < 200 || xhr.status >= 300 || up.error || !storagePath) {
          toast.error(up.error ?? "Upload failed.");
          setUploadingSlot(null);
          return;
        }
        setUploadPercent(100);
        const rec = await recordEmployeeDocumentAction({
          profileId: profile.id,
          docType: slotType,
          fileName: file.name,
          fileSizeBytes: file.size,
          storagePath,
        });
        setUploadingSlot(null);
        if (rec.error) {
          toast.error(rec.error);
          return;
        }
        toast.success(`${slotType} uploaded.`);
        router.refresh();
      } catch {
        setUploadingSlot(null);
        toast.error("Upload failed.");
      }
    };
    xhr.onerror = () => {
      setUploadingSlot(null);
      toast.error("Network error during upload.");
    };
    xhr.send(fd);
  };

  const handleAddDependent = () => {
    if (!depName.trim() || !depRel.trim()) {
      toast.error("Dependent name and relationship are required.");
      return;
    }
    startTransition(async () => {
      const res = await addEmployeeDependentAction({
        profileId: profile.id,
        fullName: depName.trim(),
        relationship: depRel.trim(),
        cnicNumber: depCnic.trim() || null,
        dateOfBirth: depDob || null,
        phone: depPhone.trim() || null,
        emergencyPhone: depEmergencyPhone.trim() || null,
        isEmergencyContact: depEmergency,
        isNominee: depNominee,
        nomineeSharePercentage: depNominee ? depShare : "0",
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Dependent added.");
      setDepName("");
      setDepRel("");
      setDepCnic("");
      setDepDob("");
      setDepPhone("");
      setDepEmergencyPhone("");
      setDepEmergency(false);
      setDepNominee(false);
      setDepShare("100");
      router.refresh();
    });
  };

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            href={backHref}
            className="inline-flex items-center text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5 mr-1" /> {backLabel}
          </Link>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              {profile.fullName || profile.email}
            </h1>
            <Badge variant="secondary" className="capitalize">
              {profile.role.replace("_", " ")}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {profile.email} {profile.teamName ? `· ${profile.teamName}` : ""}
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            void exportToBrandedPdf({
              filename: `Employee-${profile.fullName.replace(/\s+/g, "_")}.pdf`,
              title: `Employee Profile — ${profile.fullName}`,
              subtitle: profile.designation || profile.role,
              orientation: "portrait",
              summaryPairs: [
                { label: "Full Name", value: form.fullName },
                { label: "Email", value: profile.email },
                { label: "Phone", value: form.phone || "—" },
                { label: "CNIC", value: form.cnicNumber || "—" },
                { label: "CNIC Expiry", value: form.cnicExpiryDate || "—" },
                { label: "Department", value: form.department || "—" },
                { label: "Designation", value: form.designation || "—" },
                { label: "Joining Date", value: form.joiningDate || "—" },
                { label: "Emergency Contact", value: form.emergencyContact || "—" },
                { label: "Address", value: form.address || "—" },
                {
                  label: "Uploaded Documents",
                  value:
                    documents.length > 0
                      ? documents.map((d) => `${d.docType} (${d.fileName})`).join(", ")
                      : "None",
                },
              ],
              columns:
                dependents.length > 0
                  ? [
                      { header: "Dependent Name", key: "fullName" },
                      { header: "Relationship", key: "relationship" },
                      { header: "CNIC", key: "cnicNumber" },
                      { header: "DOB", key: "dateOfBirth" },
                      { header: "Nominee", key: "nominee" },
                    ]
                  : undefined,
              rows:
                dependents.length > 0
                  ? dependents.map((d) => ({
                      fullName: d.fullName,
                      relationship: d.relationship,
                      cnicNumber: d.cnicNumber || "—",
                      dateOfBirth: d.dateOfBirth ? fmtDate(d.dateOfBirth) : "—",
                      nominee: d.isNominee ? `Yes (${d.nomineeSharePercentage}%)` : "No",
                    }))
                  : undefined,
            })
          }
        >
          <Download className="h-3.5 w-3.5 mr-1.5" />
          Download Profile PDF
        </Button>
      </div>

      {cnicAlert && (
        <div
          className={`flex items-center gap-2.5 rounded-lg border px-4 py-3 text-sm ${
            cnicAlert.expired
              ? "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300"
              : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300"
          }`}
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{cnicAlert.message}</span>
        </div>
      )}

      {/* General Info & Company Info */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <CardTitle className="text-base">General Information &amp; Company Details</CardTitle>
          {canManage && (
            <Button size="sm" disabled={isPending} onClick={handleSaveProfile}>
              <Save className="h-3.5 w-3.5 mr-1.5" />
              Save Profile
            </Button>
          )}
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="space-y-1">
            <Label className="text-xs">Full Name *</Label>
            <Input
              disabled={!canManage}
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Phone</Label>
            <Input
              disabled={!canManage}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">CNIC Number</Label>
            <Input
              disabled={!canManage}
              placeholder="XXXXX-XXXXXXX-X"
              value={form.cnicNumber}
              onChange={(e) => setForm({ ...form, cnicNumber: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">CNIC Expiry Date (1-month alert)</Label>
            <Input
              disabled={!canManage}
              type="date"
              value={form.cnicExpiryDate}
              onChange={(e) => setForm({ ...form, cnicExpiryDate: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Date of Birth</Label>
            <Input
              disabled={!canManage}
              type="date"
              value={form.dateOfBirth}
              onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Emergency Contact</Label>
            <Input
              disabled={!canManage}
              value={form.emergencyContact}
              onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Department</Label>
            <Input
              disabled={!canManage}
              value={form.department}
              onChange={(e) => setForm({ ...form, department: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Designation</Label>
            <Input
              disabled={!canManage}
              value={form.designation}
              onChange={(e) => setForm({ ...form, designation: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Gender</Label>
            <Select
              disabled={!canManage}
              value={form.gender || "none"}
              onValueChange={(v) => setForm({ ...form, gender: v === "none" ? "" : v })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select gender" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Not Set</SelectItem>
                <SelectItem value="male">Male</SelectItem>
                <SelectItem value="female">Female</SelectItem>
                <SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Staff Grade</Label>
            <Select
              disabled={!canManage}
              value={form.staffGrade || "none"}
              onValueChange={(v) => setForm({ ...form, staffGrade: v === "none" ? "" : v })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select grade" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Unassigned</SelectItem>
                <SelectItem value="management">Management</SelectItem>
                <SelectItem value="middle_management">Middle Management</SelectItem>
                <SelectItem value="lower_staff">Lower Staff</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Joining Date</Label>
            <Input
              disabled={!canManage}
              type="date"
              value={form.joiningDate}
              onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
            />
          </div>
          <div className="space-y-1 sm:col-span-2 lg:col-span-3">
            <Label className="text-xs">Residential Address</Label>
            <Input
              disabled={!canManage}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Yearly Target (PKR)</Label>
            <MoneyInput
              value={yearlyTarget}
              showInWords={false}
              disabled={!canManage}
              onChange={(e) => setYearlyTarget(e.target.value)}
              aria-label="Yearly Target"
            />
            <p className="text-[11px] text-muted-foreground">
              Split evenly over 12 monthly targets.
            </p>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Target Year</Label>
            <Input
              disabled={!canManage}
              type="number"
              min={2000}
              max={2100}
              value={yearlyTargetYear}
              onChange={(e) => setYearlyTargetYear(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      {/* HRMS, Bank & Salary Structure */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">HRMS, Bank &amp; Salary Structure</CardTitle>
          <p className="text-xs text-muted-foreground">
            Default monthly allowance and deduction heads applied automatically when payroll is
            generated. Monthly variable items (OT, arrears, bonus, extra income) are adjusted per
            payslip.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1">
              <Label className="text-xs">Station / Branch</Label>
              <Input
                disabled={!canManage}
                value={metaForm.station}
                onChange={(e) => setMetaForm({ ...metaForm, station: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Bank Name</Label>
              <Input
                disabled={!canManage}
                value={metaForm.bankName}
                onChange={(e) => setMetaForm({ ...metaForm, bankName: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Bank Account Title</Label>
              <Input
                disabled={!canManage}
                value={metaForm.bankAccountTitle}
                onChange={(e) => setMetaForm({ ...metaForm, bankAccountTitle: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Bank Account Number</Label>
              <Input
                disabled={!canManage}
                value={metaForm.bankAccountNumber}
                onChange={(e) => setMetaForm({ ...metaForm, bankAccountNumber: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">IBAN</Label>
              <Input
                disabled={!canManage}
                value={metaForm.bankIban}
                onChange={(e) => setMetaForm({ ...metaForm, bankIban: e.target.value })}
              />
            </div>
          </div>

          <div className="rounded-md border p-3 space-y-3">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Monthly Salary Structure (defaults)
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {(
                [
                  ["baseSalary", "Base / Monthly Salary"],
                  ["medicalAllowance", "Medical Allowance"],
                  ["fuelAllowance", "Fuel Allowance"],
                  ["foodAccommodationAllowance", "Food / Accommodation"],
                  ["eobiDeduction", "EOBI Deduction"],
                  ["taxDeduction", "Income Tax"],
                  ["pfDeduction", "Employee PF Share"],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="space-y-1">
                  <Label className="text-xs">{label}</Label>
                  <Input
                    type="text"
                    inputMode="decimal"
                    disabled={!canManage}
                    value={metaForm[key]}
                    onChange={(e) =>
                      setMetaForm({
                        ...metaForm,
                        [key]: e.target.value.replace(/[^0-9.]/g, ""),
                      })
                    }
                    className="h-9 tabular-nums text-xs"
                  />
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Employee Documents (5 Dedicated Slots, Quota-controlled R2) */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Employee Documents</CardTitle>
          <p className="text-xs text-muted-foreground">
            Max 2 MB per file · Storage used: {usedMb} MB / 10 MB ({pctUsed}%)
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
            <div
              className={`h-full ${pctUsed > 85 ? "bg-rose-500" : "bg-primary"}`}
              style={{ width: `${pctUsed}%` }}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {DOC_SLOTS.map((slot) => {
              const slotDoc = documents.find((d) => d.docType === slot);
              const isUploadingThis = uploadingSlot === slot;
              return (
                <div
                  key={slot}
                  className="rounded-lg border p-3.5 flex flex-col justify-between gap-3 bg-card"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-medium">{slot}</div>
                      <div className="text-xs text-muted-foreground">
                        {slotDoc
                          ? `${(slotDoc.fileSizeBytes / 1024).toFixed(0)} KB · ${fmtDate(slotDoc.createdAt)}`
                          : "Not uploaded yet"}
                      </div>
                    </div>
                    <Badge variant={slotDoc ? "default" : "outline"} className="text-xs">
                      {slotDoc ? "Uploaded" : "Pending"}
                    </Badge>
                  </div>

                  {/* View Placeholder */}
                  <div className="rounded-md border border-dashed bg-muted/70 p-2.5 text-xs flex items-center justify-between gap-2 min-h-[44px]">
                    {slotDoc ? (
                      <>
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="h-4 w-4 text-primary shrink-0" />
                          <span className="truncate font-medium">{slotDoc.fileName}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            onClick={() =>
                              setPreviewDoc({
                                fileName: slotDoc.fileName,
                                storagePath: slotDoc.storagePath,
                              })
                            }
                          >
                            View
                          </Button>
                          {canManage && (
                            <Button
                              size="icon"
                              aria-label="Delete document"
                              variant="ghost"
                              className="h-7 w-7 text-destructive"
                              disabled={isPending}
                              onClick={() =>
                                startTransition(async () => {
                                  const res = await deleteEmployeeDocumentAction({
                                    docId: slotDoc.id,
                                    profileId: profile.id,
                                  });
                                  if (res.error) {
                                    toast.error(res.error);
                                    return;
                                  }
                                  toast.success(`${slot} removed.`);
                                  router.refresh();
                                })
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </>
                    ) : (
                      <span className="text-muted-foreground">No file uploaded for {slot}</span>
                    )}
                  </div>

                  {/* Upload progress % */}
                  {isUploadingThis && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs font-medium text-primary">
                        <span>Uploading...</span>
                        <span>{uploadPercent}%</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full bg-primary transition-all"
                          style={{ width: `${uploadPercent}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {canManage && (
                    <Button
                      asChild
                      size="sm"
                      variant={slotDoc ? "outline" : "default"}
                      disabled={Boolean(uploadingSlot)}
                      className="w-full"
                    >
                      <label className="cursor-pointer">
                        <Upload className="h-3.5 w-3.5 mr-1.5" />
                        {isUploadingThis
                          ? `Uploading ${uploadPercent}%`
                          : slotDoc
                            ? `Replace ${slot}`
                            : `Upload ${slot}`}
                        <input
                          type="file"
                          className="hidden"
                          accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"
                          onChange={(e) => handleSlotUpload(slot, e)}
                        />
                      </label>
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Company Assets: handover / return forms attached to profile */}
      {assets.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Company Assets &amp; Handover / Return</CardTitle>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/50">
                <tr>
                  <th className="text-left p-2.5 font-semibold uppercase tracking-wide text-muted-foreground">Asset</th>
                  <th className="text-left p-2.5 font-semibold uppercase tracking-wide text-muted-foreground">Code / Serial</th>
                  <th className="text-left p-2.5 font-semibold uppercase tracking-wide text-muted-foreground">Assigned</th>
                  <th className="text-left p-2.5 font-semibold uppercase tracking-wide text-muted-foreground">Status</th>
                  <th className="p-2.5 text-right font-semibold uppercase tracking-wide text-muted-foreground">Forms</th>
                </tr>
              </thead>
              <tbody>
                {assets.map((a) => (
                  <tr key={a.id} className="border-t">
                    <td className="p-2.5 font-medium">
                      {a.name}
                      {a.category ? (
                        <span className="text-muted-foreground"> · {a.category}</span>
                      ) : null}
                    </td>
                    <td className="p-2.5">
                      {a.assetCode || "—"} {a.serialNumber ? `/ ${a.serialNumber}` : ""}
                    </td>
                    <td className="p-2.5">
                      {a.assignedAt ? fmtDate(a.assignedAt) : "—"}
                    </td>
                    <td className="p-2.5 capitalize">{a.status}</td>
                    <td className="p-2.5 text-right space-x-1.5 whitespace-nowrap">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() =>
                          downloadAssetHandoverPdf({
                            mode: "handover",
                            employeeName: profile.fullName,
                            phone: profile.phone,
                            department: profile.department,
                            designation: profile.designation,
                            cnicNumber: profile.cnicNumber,
                            assetName: a.name,
                            assetCategory: a.category,
                            assetCode: a.assetCode,
                            serialNumber: a.serialNumber,
                            dateIso: (a.assignedAt ?? new Date().toISOString()).slice(0, 10),
                          })
                        }
                      >
                        Handover PDF
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs"
                        onClick={() =>
                          downloadAssetHandoverPdf({
                            mode: "return",
                            employeeName: profile.fullName,
                            phone: profile.phone,
                            department: profile.department,
                            designation: profile.designation,
                            cnicNumber: profile.cnicNumber,
                            assetName: a.name,
                            assetCategory: a.category,
                            assetCode: a.assetCode,
                            serialNumber: a.serialNumber,
                          })
                        }
                      >
                        Return PDF
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Dependents & Nominees */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Dependents &amp; Nominees</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {canManage && (
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
              <Input
                disabled={!canManage}
                placeholder="Full Name *"
                value={depName}
                onChange={(e) => setDepName(e.target.value)}
              />
              <Input
                disabled={!canManage}
                placeholder="Relationship *"
                value={depRel}
                onChange={(e) => setDepRel(e.target.value)}
              />
              <Input
                disabled={!canManage}
                placeholder="CNIC"
                value={depCnic}
                onChange={(e) => setDepCnic(e.target.value)}
              />
              <Input
                disabled={!canManage}
                type="date"
                value={depDob}
                onChange={(e) => setDepDob(e.target.value)}
              />
              <Input
                disabled={!canManage}
                placeholder="Phone"
                value={depPhone}
                onChange={(e) => setDepPhone(e.target.value)}
              />
              <Input
                disabled={!canManage}
                placeholder="Emergency Phone"
                value={depEmergencyPhone}
                onChange={(e) => setDepEmergencyPhone(e.target.value)}
              />
              <div className="flex items-center gap-2 h-9 px-2 border rounded-md">
                <Checkbox
                  id="depEmergency"
                  checked={depEmergency}
                  onCheckedChange={(v) => setDepEmergency(Boolean(v))}
                />
                <Label htmlFor="depEmergency" className="text-xs cursor-pointer">
                  Emergency
                </Label>
              </div>
              <div className="flex items-center gap-2 h-9 px-2 border rounded-md">
                <Checkbox
                  id="depNominee"
                  checked={depNominee}
                  onCheckedChange={(v) => setDepNominee(Boolean(v))}
                />
                <Label htmlFor="depNominee" className="text-xs cursor-pointer">
                  Nominee
                </Label>
                {depNominee && (
                  <Input
                    disabled={!canManage}
                    className="h-7 w-16 text-xs"
                    placeholder="%"
                    value={depShare}
                    onChange={(e) => setDepShare(e.target.value)}
                  />
                )}
              </div>
              <Button size="sm" disabled={isPending} onClick={handleAddDependent}>
                <Plus className="h-3.5 w-3.5 mr-1" /> Add
              </Button>
            </div>
          )}

          {!canManage && dependents.length === 0 && (
            <p className="text-sm text-muted-foreground">No dependents on record.</p>
          )}

          {dependents.length > 0 && (
            <div className="border rounded-md overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="text-left p-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Name</th>
                    <th className="text-left p-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Relationship</th>
                    <th className="text-left p-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">CNIC</th>
                    <th className="text-left p-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">DOB</th>
                    <th className="text-left p-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Phone / Emergency</th>
                    <th className="text-left p-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Nominee</th>
                    <th className="p-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground" />
                  </tr>
                </thead>
                <tbody>
                  {dependents.map((d) => (
                    <tr key={d.id} className="border-t">
                      <td className="p-2.5 font-medium">{d.fullName}</td>
                      <td className="p-2.5">{d.relationship}</td>
                      <td className="p-2.5">{d.cnicNumber ?? "—"}</td>
                      <td className="p-2.5">{d.dateOfBirth ? fmtDate(d.dateOfBirth) : "—"}</td>
                      <td className="p-2.5">
                        {d.phone || "—"}
                        {d.isEmergencyContact && (
                          <div className="text-[11px] text-muted-foreground">
                            Emergency: {d.emergencyPhone || d.phone || "—"}
                          </div>
                        )}
                      </td>
                      <td className="p-2.5">
                        {d.isNominee ? (
                          <Badge variant="default">Nominee ({d.nomineeSharePercentage}%)</Badge>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="p-2.5 text-right">
                        {canManage && (
                          <Button
                            size="icon"
                            aria-label="Remove dependent"
                            variant="ghost"
                            className="h-6 w-6 text-destructive"
                            disabled={isPending}
                            onClick={() =>
                              startTransition(async () => {
                                const res = await deleteEmployeeDependentAction({
                                  dependentId: d.id,
                                  profileId: profile.id,
                                });
                                if (res.error) {
                                  toast.error(res.error);
                                  return;
                                }
                                toast.success("Dependent removed.");
                                router.refresh();
                              })
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {previewDoc && (
        <DocumentPreviewDialog
          open={Boolean(previewDoc)}
          onOpenChange={(open) => {
            if (!open) setPreviewDoc(null);
          }}
          fileName={previewDoc.fileName}
          docType="Employee Document"
          previewUrl={`/api/r2/preview?key=${encodeURIComponent(previewDoc.storagePath)}&name=${encodeURIComponent(previewDoc.fileName)}`}
          downloadUrl={`/api/r2/download?key=${encodeURIComponent(previewDoc.storagePath)}&name=${encodeURIComponent(previewDoc.fileName)}`}
        />
      )}
    </div>
  );
}
