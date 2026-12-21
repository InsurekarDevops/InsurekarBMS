import { createHash } from "crypto";

export interface BranchZone {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

export type GeofenceEvaluation =
  | {
      allowed: true;
      status: "verified_in_zone" | "flagged_weak_gps" | "flagged_no_zone";
      branch: BranchZone | null;
      distanceMeters: number | null;
    }
  | {
      allowed: false;
      branch: BranchZone;
      distanceMeters: number;
      error: string;
    };

const EARTH_RADIUS_M = 6_371_000;
export const GPS_ACCURACY_THRESHOLD_M = 100;
/** Weak-accuracy fixes are accepted only within this multiple of the branch radius. */
export const WEAK_GPS_RADIUS_MULTIPLIER = 2;
export const MAX_SNAPSHOT_BYTES = 3 * 1024 * 1024; // 3 MB

export const ATTENDANCE_CORRECTION_STATUSES = ["present", "absent", "half_day", "leave"] as const;
export type AttendanceCorrectionStatus = (typeof ATTENDANCE_CORRECTION_STATUSES)[number];

export function isAttendanceCorrectionStatus(value: string): value is AttendanceCorrectionStatus {
  return (ATTENDANCE_CORRECTION_STATUSES as readonly string[]).includes(value);
}

export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

/**
 * Evaluates an employee's GPS coordinates against the active office branches.
 * When the employee is assigned to an active branch (`preferredBranchId`), only
 * that branch is evaluated; otherwise (unassigned, or the assigned branch was
 * deactivated/removed) the nearest active branch wins. Newly added active
 * branches are picked up automatically because the caller loads them fresh on
 * every clock-in. A weak fix (accuracy > 100 m) is never a free pass: it is
 * accepted only within `WEAK_GPS_RADIUS_MULTIPLIER` × the branch radius, and is
 * flagged for management review.
 */
export function evaluateGeofence(
  latitude: number,
  longitude: number,
  accuracyMeters: number,
  activeBranches: BranchZone[],
  preferredBranchId?: string | null,
): GeofenceEvaluation {
  if (activeBranches.length === 0) {
    return {
      allowed: true,
      status: "flagged_no_zone",
      branch: null,
      distanceMeters: null,
    };
  }

  const preferred = preferredBranchId
    ? activeBranches.find((b) => b.id === preferredBranchId)
    : undefined;

  let nearest = preferred ?? activeBranches[0];
  let nearestDist = haversineMeters(latitude, longitude, nearest.latitude, nearest.longitude);
  if (!preferred) {
    for (let i = 1; i < activeBranches.length; i++) {
      const b = activeBranches[i];
      const dist = haversineMeters(latitude, longitude, b.latitude, b.longitude);
      if (dist < nearestDist) {
        nearest = b;
        nearestDist = dist;
      }
    }
  }

  const roundedDist = Math.round(nearestDist);

  if (accuracyMeters > GPS_ACCURACY_THRESHOLD_M) {
    const weakLimit = nearest.radiusMeters * WEAK_GPS_RADIUS_MULTIPLIER;
    if (nearestDist <= weakLimit) {
      return {
        allowed: true,
        status: "flagged_weak_gps",
        branch: nearest,
        distanceMeters: roundedDist,
      };
    }
    return {
      allowed: false,
      branch: nearest,
      distanceMeters: roundedDist,
      error: `Validation: Location accuracy is too low (${Math.round(accuracyMeters)} m) and you are ${roundedDist} m from ${nearest.name}. Move within ${Math.round(weakLimit)} m of the office or enable precise location, then retry.`,
    };
  }

  if (nearestDist <= nearest.radiusMeters) {
    return {
      allowed: true,
      status: "verified_in_zone",
      branch: nearest,
      distanceMeters: roundedDist,
    };
  }

  return {
    allowed: false,
    branch: nearest,
    distanceMeters: roundedDist,
    error: `Validation: You are ${roundedDist} m away from ${nearest.name} (allowed radius: ${nearest.radiusMeters} m). Move closer to the office to clock in.`,
  };
}

/** Validates raw JPEG or PNG magic bytes and size cap. */
export function decodeAndValidateSnapshot(dataUrl: string): {
  buffer: Buffer;
  contentType: "image/jpeg" | "image/png";
  ext: "jpg" | "png";
  sha256: string;
} {
  const match = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) {
    throw new Error("Validation: Live camera snapshot must be a valid JPEG or PNG capture.");
  }
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.length === 0 || buffer.length > MAX_SNAPSHOT_BYTES) {
    throw new Error("Validation: Snapshot exceeds the 3 MB size limit.");
  }

  const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;

  if (!isJpeg && !isPng) {
    throw new Error("Validation: Invalid image data detected.");
  }

  const sha256 = createHash("sha256").update(buffer).digest("hex");
  return {
    buffer,
    contentType: isJpeg ? "image/jpeg" : "image/png",
    ext: isJpeg ? "jpg" : "png",
    sha256,
  };
}

/**
 * Every field that identifies a clock-in is covered by the record hash, so any
 * direct database edit to IP / location / device / verification / snapshot
 * pointer breaks the chain (on top of the immutability trigger).
 */
export interface AttendanceHashPayload {
  id: string;
  prevHash: string;
  employeeId: string;
  attendanceDate: string;
  clockInIso: string;
  branchId: string | null;
  branchName: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  distanceMeters: number | null;
  verificationStatus: string;
  publicIp: string | null;
  userAgent: string | null;
  snapshotSha256: string | null;
  snapshotR2Key: string | null;
}

export interface ChainedAttendanceRecord extends AttendanceHashPayload {
  recordHash: string;
}

/** Computes a tamper-evident hash linking a clock-in record to the previous one. */
export function computeAttendanceRecordHash(params: AttendanceHashPayload): string {
  const canonical = [
    params.prevHash,
    params.id,
    params.employeeId,
    params.attendanceDate,
    params.clockInIso,
    params.branchId ?? "",
    params.branchName ?? "",
    params.latitude === null ? "" : String(params.latitude),
    params.longitude === null ? "" : String(params.longitude),
    params.accuracyMeters === null ? "" : String(params.accuracyMeters),
    params.distanceMeters === null ? "" : String(params.distanceMeters),
    params.verificationStatus,
    params.publicIp ?? "",
    params.userAgent ?? "",
    params.snapshotSha256 ?? "",
    params.snapshotR2Key ?? "",
  ];
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

/**
 * Verifies a chronologically ordered attendance ledger: each record must point
 * at the previous record's hash and recompute to its stored hash.
 */
export function verifyAttendanceChain(records: readonly ChainedAttendanceRecord[]): {
  valid: boolean;
  brokenRecordId: string | null;
} {
  let prev = "GENESIS";
  for (const record of records) {
    if (record.prevHash !== prev) {
      return { valid: false, brokenRecordId: record.id };
    }
    if (computeAttendanceRecordHash(record) !== record.recordHash) {
      return { valid: false, brokenRecordId: record.id };
    }
    prev = record.recordHash;
  }
  return { valid: true, brokenRecordId: null };
}

export interface AttendanceCorrectionLike {
  newStatus: string;
  createdAt: Date | string;
}

/**
 * Effective status = the most recent valid correction, otherwise "present"
 * (the employee did clock in). Ordering is by correction timestamp.
 */
export function resolveEffectiveAttendanceStatus(
  corrections: readonly AttendanceCorrectionLike[],
): AttendanceCorrectionStatus {
  let latest: AttendanceCorrectionStatus | null = null;
  let latestTime = -Infinity;
  for (const correction of corrections) {
    if (!isAttendanceCorrectionStatus(correction.newStatus)) continue;
    const time = new Date(correction.createdAt).getTime();
    if (latest === null || time >= latestTime) {
      latest = correction.newStatus;
      latestTime = time;
    }
  }
  return latest ?? "present";
}

/** Days deducted from pay for an effective attendance status (1 = absent). */
export function absentDayWeight(status: AttendanceCorrectionStatus): number {
  if (status === "absent") return 1;
  if (status === "half_day") return 0.5;
  return 0;
}
