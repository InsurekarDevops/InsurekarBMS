import { describe, expect, it } from "vitest";
import {
  computeAttendanceRecordHash,
  evaluateGeofence,
  haversineMeters,
  type BranchZone,
} from "./attendance.service";

const LAHORE: BranchZone = {
  id: "branch-lhr",
  name: "Lahore Branch",
  latitude: 31.5085891252755,
  longitude: 74.31512045771622,
  radiusMeters: 175,
};

describe("attendance.service", () => {
  it("computes ~0m for identical coordinates", () => {
    expect(
      haversineMeters(LAHORE.latitude, LAHORE.longitude, LAHORE.latitude, LAHORE.longitude),
    ).toBeLessThan(0.01);
  });

  it("verifies inside zone when accuracy <= 100m and distance <= radius", () => {
    const res = evaluateGeofence(31.5086, 74.3151, 25, [LAHORE]);
    expect(res.allowed).toBe(true);
    if (res.allowed) {
      expect(res.status).toBe("verified_in_zone");
      expect(res.branch?.name).toBe("Lahore Branch");
    }
  });

  it("blocks when accuracy <= 100m and distance > radius", () => {
    const res = evaluateGeofence(31.52, 74.32, 30, [LAHORE]);
    expect(res.allowed).toBe(false);
    if (!res.allowed) {
      expect(res.error).toContain("Lahore Branch");
    }
  });

  it("allows and flags weak GPS when accuracy > 100m", () => {
    const res = evaluateGeofence(31.52, 74.32, 250, [LAHORE]);
    expect(res.allowed).toBe(true);
    if (res.allowed) {
      expect(res.status).toBe("flagged_weak_gps");
    }
  });

  it("produces deterministic hash chain", () => {
    const h1 = computeAttendanceRecordHash({
      prevHash: "GENESIS",
      employeeId: "emp-1",
      attendanceDate: "2026-12-19",
      clockInIso: "2026-12-19T04:00:00.000Z",
      snapshotSha256: "abc123",
    });
    const h2 = computeAttendanceRecordHash({
      prevHash: "GENESIS",
      employeeId: "emp-1",
      attendanceDate: "2026-12-19",
      clockInIso: "2026-12-19T04:00:00.000Z",
      snapshotSha256: "abc123",
    });
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);
  });
});
