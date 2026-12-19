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
export const MAX_SNAPSHOT_BYTES = 3 * 1024 * 1024; // 3 MB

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
 * Evaluates an employee's GPS coordinates against all active office branches.
 * Nearest active branch wins.
 */
export function evaluateGeofence(
  latitude: number,
  longitude: number,
  accuracyMeters: number,
  activeBranches: BranchZone[],
): GeofenceEvaluation {
  if (activeBranches.length === 0) {
    return {
      allowed: true,
      status: "flagged_no_zone",
      branch: null,
      distanceMeters: null,
    };
  }

  let nearest = activeBranches[0];
  let nearestDist = haversineMeters(latitude, longitude, nearest.latitude, nearest.longitude);
  for (let i = 1; i < activeBranches.length; i++) {
    const b = activeBranches[i];
    const dist = haversineMeters(latitude, longitude, b.latitude, b.longitude);
    if (dist < nearestDist) {
      nearest = b;
      nearestDist = dist;
    }
  }

  const roundedDist = Math.round(nearestDist);

  if (accuracyMeters > GPS_ACCURACY_THRESHOLD_M) {
    return {
      allowed: true,
      status: "flagged_weak_gps",
      branch: nearest,
      distanceMeters: roundedDist,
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

/** Computes a tamper-evident hash chain linking each attendance event to the previous one. */
export function computeAttendanceRecordHash(params: {
  prevHash: string;
  employeeId: string;
  attendanceDate: string;
  clockInIso: string;
  snapshotSha256: string;
}): string {
  return createHash("sha256")
    .update(
      [
        params.prevHash,
        params.employeeId,
        params.attendanceDate,
        params.clockInIso,
        params.snapshotSha256,
      ].join("|"),
    )
    .digest("hex");
}
