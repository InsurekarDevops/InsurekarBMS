import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/db/queries/deals.queries", () => ({ buildDealScopeWhere: () => undefined }));

import { isLegacyStorageUrl, parseAttachmentKey } from "./attachment-access";

describe("attachment access", () => {
  it("rejects absolute URLs, traversal and unknown folders", () => {
    // An attacker-supplied URL must never be parsed as a storage key.
    expect(parseAttachmentKey("http://169.254.169.254/latest/meta-data")).toBeNull();
    expect(parseAttachmentKey("deals/../secrets/file.pdf")).toBeNull();
    expect(parseAttachmentKey("unknown/abc/file.pdf")).toBeNull();
    expect(parseAttachmentKey("/deals/abc/file.pdf")).toBeNull();
    expect(parseAttachmentKey("deals/abc")).toBeNull();
  });

  it("parses a real key into folder and owning record", () => {
    expect(
      parseAttachmentKey("tickets/11111111-1111-4111-8111-111111111111/1712-abcd-file.pdf"),
    ).toEqual({
      folder: "tickets",
      entityId: "11111111-1111-4111-8111-111111111111",
    });
  });

  describe("legacy storage urls", () => {
    const original = process.env.SUPABASE_URL;

    afterEach(() => {
      process.env.SUPABASE_URL = original;
    });

    it("only trusts the configured Supabase origin", () => {
      process.env.SUPABASE_URL = "https://demo.supabase.co";

      expect(isLegacyStorageUrl("https://demo.supabase.co/storage/v1/object/sign/x.pdf")).toBe(
        true,
      );
      expect(isLegacyStorageUrl("http://169.254.169.254/latest/meta-data")).toBe(false);
      expect(isLegacyStorageUrl("http://localhost:3000/api/secret")).toBe(false);
      expect(isLegacyStorageUrl("https://demo.supabase.co.evil.com/x.pdf")).toBe(false);
    });

    it("refuses everything when no legacy origin is configured", () => {
      delete process.env.SUPABASE_URL;
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;

      expect(isLegacyStorageUrl("https://demo.supabase.co/x.pdf")).toBe(false);
    });
  });
});
