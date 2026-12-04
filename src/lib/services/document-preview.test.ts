import { describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";

vi.mock("server-only", () => ({}));

import {
  MAX_PREVIEW_BYTES,
  convertBufferToPreview,
} from "./document-preview.service";

describe("document-preview.service", () => {
  it("converts CSV buffers into spreadsheet sheets", async () => {
    const buf = Buffer.from("Name,Amount\nPolicy A,1500\nPolicy B,2500\n", "utf8");
    const res = await convertBufferToPreview(buf, "report.csv");
    expect(res.kind).toBe("spreadsheet");
    if (res.kind === "spreadsheet") {
      expect(res.sheets.length).toBeGreaterThan(0);
      expect(res.sheets[0].rows[0]).toEqual(["Name", "Amount"]);
      expect(res.sheets[0].rows[1]).toEqual(["Policy A", "1500"]);
      expect(res.sheets[0].truncated).toBe(false);
    }
  });

  it("converts XLSX buffers into multi-sheet previews", async () => {
    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.aoa_to_sheet([
      ["Deal #", "Premium"],
      ["DEAL-001001", 820000],
    ]);
    const ws2 = XLSX.utils.aoa_to_sheet([["Summary", "OK"]]);
    XLSX.utils.book_append_sheet(wb, ws1, "Deals");
    XLSX.utils.book_append_sheet(wb, ws2, "Notes");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;

    const res = await convertBufferToPreview(buf, "schedule.xlsx");
    expect(res.kind).toBe("spreadsheet");
    if (res.kind === "spreadsheet") {
      expect(res.sheets.map((s) => s.name)).toEqual(["Deals", "Notes"]);
      expect(res.sheets[0].rows[1]).toEqual(["DEAL-001001", "820000"]);
    }
  });

  it("converts plain text and JSON files into text previews", async () => {
    const buf = Buffer.from('{"ok":true}', "utf8");
    const res = await convertBufferToPreview(buf, "payload.json");
    expect(res).toEqual({
      kind: "text",
      text: '{"ok":true}',
      fileName: "payload.json",
    });
  });

  it("returns unsupported notice for legacy binary .doc files", async () => {
    const oleHeader = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0x00, 0x00]);
    const res = await convertBufferToPreview(oleHeader, "legacy.doc");
    expect(res.kind).toBe("unsupported");
    if (res.kind === "unsupported") {
      expect(res.message).toContain("Legacy .doc");
    }
  });

  it("rejects files exceeding MAX_PREVIEW_BYTES", async () => {
    const oversized = Buffer.alloc(MAX_PREVIEW_BYTES + 1);
    const res = await convertBufferToPreview(oversized, "huge.txt");
    expect(res.kind).toBe("unsupported");
    if (res.kind === "unsupported") {
      expect(res.message).toContain("15 MB");
    }
  });
});
