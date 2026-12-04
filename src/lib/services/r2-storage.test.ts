import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  buildR2ObjectKey,
  inferInlineContentType,
  isAllowedContentType,
  isValidR2Key,
  sanitizeFileName,
} from "./r2-storage.service";

describe("r2-storage.service helpers", () => {
  it("sanitizes filenames against traversal and special characters", () => {
    expect(sanitizeFileName("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFileName("C:\\Users\\test\\Receipt (1).pdf")).toBe(
      "Receipt_1_.pdf",
    );
    expect(sanitizeFileName("...")).toBe("document");
  });

  it("builds scoped R2 keys without traversal", () => {
    const key = buildR2ObjectKey("deals", "abc-123_def", "../policy copy.pdf");
    expect(key).toMatch(/^deals\/abc-123_def\/\d+-[a-f0-9]{8}-policy_copy\.pdf$/);
    expect(isValidR2Key(key)).toBe(true);
  });

  it("rejects invalid or traversing R2 keys", () => {
    expect(isValidR2Key("../deals/id/file.pdf")).toBe(false);
    expect(isValidR2Key("unknown/id/file.pdf")).toBe(false);
    expect(isValidR2Key("deals/only-two-parts")).toBe(false);
    expect(isValidR2Key("/deals/id/file.pdf")).toBe(false);
  });

  it("validates allowed document and image types", () => {
    expect(isAllowedContentType("application/pdf", "policy.pdf")).toBe(true);
    expect(isAllowedContentType("image/jpeg", "receipt.jpg")).toBe(true);
    expect(
      isAllowedContentType("application/octet-stream", "statement.xlsx"),
    ).toBe(true);
    expect(
      isAllowedContentType("application/x-msdownload", "malware.exe"),
    ).toBe(false);
    expect(isAllowedContentType("text/html", "payload.html")).toBe(false);
  });

  it("infers inline browser content types from filenames", () => {
    expect(inferInlineContentType("policy.pdf")).toBe("application/pdf");
    expect(inferInlineContentType("scan.PNG")).toBe("image/png");
    expect(inferInlineContentType("photo.jpg")).toBe("image/jpeg");
    expect(inferInlineContentType("export.csv")).toBe(
      "text/csv; charset=utf-8",
    );
    expect(inferInlineContentType("notes.txt")).toBe(
      "text/plain; charset=utf-8",
    );
    expect(inferInlineContentType("word.docx")).toBeUndefined();
    expect(inferInlineContentType(undefined)).toBeUndefined();
  });
});
