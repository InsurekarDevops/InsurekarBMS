import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockSelect, mockUpdate, mockDelete, mockPushNotifications, mockResolveBatch } =
  vi.hoisted(() => ({
    mockSelect: vi.fn(),
    mockUpdate: vi.fn(),
    mockDelete: vi.fn(),
    mockPushNotifications: vi.fn(),
    mockResolveBatch: vi.fn(),
  }));

vi.mock("@/db", () => ({
  db: {
    select: mockSelect,
    update: mockUpdate,
    delete: mockDelete,
  },
}));

vi.mock("@/lib/services/notifications.service", () => ({
  pushNotifications: mockPushNotifications,
  resolveCreatorAndLeadIdsBatch: mockResolveBatch,
}));

import { GET } from "./route";

describe("GET /api/cron/daily-notifications", () => {
  const originalSecret = process.env.CRON_SECRET;

  beforeEach(() => {
    vi.clearAllMocks();
    mockResolveBatch.mockResolvedValue([]);
    mockPushNotifications.mockResolvedValue(0);

    // Mock db.select().from().leftJoin().where().limit() -> []
    mockSelect.mockReturnValue({
      from: vi.fn().mockReturnValue({
        leftJoin: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([]),
          }),
        }),
        where: vi.fn().mockResolvedValue([]),
      }),
    });

    // Mock db.delete().where().returning() -> []
    mockDelete.mockReturnValue({
      where: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([]),
      }),
    });
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.CRON_SECRET;
    } else {
      process.env.CRON_SECRET = originalSecret;
    }
  });

  it("returns 503 when CRON_SECRET is not configured", async () => {
    delete process.env.CRON_SECRET;
    const req = new Request("http://localhost/api/cron/daily-notifications");
    const res = await GET(req);
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toMatch(/CRON_SECRET/i);
  });

  it("returns 401 when Authorization header is missing or invalid", async () => {
    process.env.CRON_SECRET = "test-cron-secret";
    const req = new Request("http://localhost/api/cron/daily-notifications", {
      headers: { authorization: "Bearer wrong-secret" },
    });
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it("returns 200 and runs maintenance when authorized with Bearer CRON_SECRET", async () => {
    process.env.CRON_SECRET = "test-cron-secret";
    const req = new Request("http://localhost/api/cron/daily-notifications", {
      headers: { authorization: "Bearer test-cron-secret" },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(mockSelect).toHaveBeenCalled();
    expect(mockDelete).toHaveBeenCalled();
  });
});
