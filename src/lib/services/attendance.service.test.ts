import { describe, expect, it } from "vitest";
import {
  absentDayWeight,
  computeAttendanceRecordHash,
  evaluateGeofence,
  haversineMeters,
  resolveEffectiveAttendanceStatus,
  verifyAttendanceChain,
  type AttendanceHashPayload,
  type BranchZone,
} from "./attendance.service";

const LAHORE: BranchZone = {
  id: "branch-lhr",
  name: "Lahore Branch",
  latitude: 31.5085891252755,
  longitude: 74.31512045771622,
  radiusMeters: 175,
};

function basePayload(overrides: Partial<AttendanceHashPayload> = {}): AttendanceHashPayload {
  return {
    id: "rec-1",
    prevHash: "GENESIS",
    employeeId: "emp-1",
    attendanceDate: "2026-12-19",
    clockInIso: "2026-12-19T04:00:00.000Z",
    branchId: "branch-lhr",
    branchName: "Lahore Branch",
    latitude: 31.5086,
    longitude: 74.3151,
    accuracyMeters: 15,
    distanceMeters: 3,
    verificationStatus: "verified_in_zone",
    publicIp: "203.0.113.9",
    userAgent: "Mozilla/5.0",
    snapshotSha256: "abc123",
    snapshotR2Key: "attendance/2026-12/rec-1.jpg",
    ...overrides,
  };
}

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

  it("allows and flags weak GPS only within the bounded weak radius", () => {
    const res = evaluateGeofence(31.51, 74.3155, 250, [LAHORE]);
    expect(res.allowed).toBe(true);
    if (res.allowed) {
      expect(res.status).toBe("flagged_weak_gps");
    }
  });

  it("blocks a weak GPS fix far outside the branch radius (no accuracy-based free pass)", () => {
    // ~1 km north of the branch with poor accuracy must be rejected.
    const res = evaluateGeofence(31.5176, 74.31512045771622, 101, [LAHORE]);
    expect(res.allowed).toBe(false);
    if (!res.allowed) {
      expect(res.error).toContain("accuracy is too low");
    }
  });

  it("evaluates the employee's assigned branch when it is active instead of the nearest one", () => {
    const karachi: BranchZone = {
      id: "branch-khi",
      name: "Karachi Branch",
      latitude: 24.8607,
      longitude: 67.0011,
      radiusMeters: 175,
    };
    // Employee stands inside the Lahore geofence but is assigned to Karachi.
    const assigned = evaluateGeofence(31.5086, 74.3151, 20, [LAHORE, karachi], karachi.id);
    expect(assigned.allowed).toBe(false);
    if (!assigned.allowed) {
      expect(assigned.branch.name).toBe("Karachi Branch");
      expect(assigned.error).toContain("Karachi Branch");
    }
    // A newly added active branch works for employees assigned to it.
    const atKarachi = evaluateGeofence(24.8607, 67.0011, 20, [LAHORE, karachi], karachi.id);
    expect(atKarachi.allowed).toBe(true);
    if (atKarachi.allowed) {
      expect(atKarachi.status).toBe("verified_in_zone");
      expect(atKarachi.branch?.name).toBe("Karachi Branch");
    }
  });

  it("falls back to the nearest active branch when the assigned branch is inactive or missing", () => {
    const fallback = evaluateGeofence(31.5086, 74.3151, 20, [LAHORE], "inactive-or-deleted-id");
    expect(fallback.allowed).toBe(true);
    if (fallback.allowed) {
      expect(fallback.branch?.name).toBe("Lahore Branch");
      expect(fallback.status).toBe("verified_in_zone");
    }
  });

  it("produces deterministic hashes and changes when any covered field changes", () => {
    const h1 = computeAttendanceRecordHash(basePayload());
    const h2 = computeAttendanceRecordHash(basePayload());
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);

    const tamperedIp = computeAttendanceRecordHash(basePayload({ publicIp: "198.51.100.7" }));
    const tamperedLocation = computeAttendanceRecordHash(basePayload({ latitude: 31.51 }));
    const tamperedDevice = computeAttendanceRecordHash(basePayload({ userAgent: "Other" }));
    expect(tamperedIp).not.toBe(h1);
    expect(tamperedLocation).not.toBe(h1);
    expect(tamperedDevice).not.toBe(h1);
  });

  it("verifies a valid chain and detects a broken link or tampered field", () => {
    type Chained = AttendanceHashPayload & { recordHash: string };
    const firstBase = basePayload();
    const first: Chained = {
      ...firstBase,
      recordHash: computeAttendanceRecordHash(firstBase),
    };
    const secondBase = basePayload({ id: "rec-2", prevHash: first.recordHash });
    const second: Chained = {
      ...secondBase,
      recordHash: computeAttendanceRecordHash(secondBase),
    };
    const thirdBase = basePayload({ id: "rec-3", prevHash: second.recordHash });
    const third: Chained = {
      ...thirdBase,
      recordHash: computeAttendanceRecordHash(thirdBase),
    };

    expect(verifyAttendanceChain([first, second, third])).toEqual({
      valid: true,
      brokenRecordId: null,
    });

    const tampered: Chained = { ...second, publicIp: "1.2.3.4" };
    expect(verifyAttendanceChain([first, tampered, third])).toEqual({
      valid: false,
      brokenRecordId: "rec-2",
    });

    const forked: Chained = { ...third, prevHash: first.recordHash };
    expect(verifyAttendanceChain([first, second, forked])).toEqual({
      valid: false,
      brokenRecordId: "rec-3",
    });
  });
});

describe("attendance correction status", () => {
  it("defaults to present when no correction exists or statuses are unknown", () => {
    expect(resolveEffectiveAttendanceStatus([])).toBe("present");
    expect(resolveEffectiveAttendanceStatus([{ newStatus: "legacy_value", createdAt: "2026-12-19T04:00:00Z" }])).toBe("present");
  });

  it("uses the most recent valid correction", () => {
    expect(
      resolveEffectiveAttendanceStatus([
        { newStatus: "absent", createdAt: "2026-12-19T05:00:00Z" },
        { newStatus: "half_day", createdAt: "2026-12-19T06:00:00Z" },
        { newStatus: "leave", createdAt: "2026-12-19T04:00:00Z" },
      ]),
    ).toBe("half_day");
  });

  it("maps effective statuses to payroll absent-day weights", () => {
    expect(absentDayWeight("absent")).toBe(1);
    expect(absentDayWeight("half_day")).toBe(0.5);
    expect(absentDayWeight("present")).toBe(0);
    expect(absentDayWeight("leave")).toBe(0);
  });
});
