import "server-only";
import mammoth from "mammoth";
import * as XLSX from "xlsx";

export const MAX_PREVIEW_BYTES = 15 * 1024 * 1024;
export const MAX_SHEET_ROWS = 500;
export const MAX_SHEET_COLS = 50;
export const MAX_TEXT_CHARS = 500_000;

export interface SpreadsheetSheet {
  name: string;
  rows: string[][];
  totalRows: number;
  truncated: boolean;
}

export type DocumentPreviewPayload =
  | { kind: "html"; html: string; fileName: string }
  | { kind: "spreadsheet"; sheets: SpreadsheetSheet[]; fileName: string }
  | { kind: "text"; text: string; note?: string; fileName: string }
  | { kind: "unsupported"; message: string; fileName: string };

const SPREADSHEET_EXTS = new Set(["xlsx", "xls", "ods", "csv"]);
const TEXT_EXTS = new Set(["txt", "md", "json", "xml", "log"]);

function getExtension(fileName: string): string {
  const parts = fileName.trim().toLowerCase().split(".");
  return parts.length > 1 ? (parts.pop() ?? "") : "";
}

function isZipContainer(buffer: Buffer): boolean {
  return buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b;
}

function stripScriptTags(html: string): string {
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
}

function wrapHtmlDocument(bodyHtml: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  body {
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    line-height: 1.6;
    color: #0f172a;
    max-width: 820px;
    margin: 0 auto;
    padding: 32px 28px;
    background: #ffffff;
    word-wrap: break-word;
  }
  h1, h2, h3, h4 {
    color: #0f172a;
    margin: 1.25em 0 0.5em;
    line-height: 1.3;
  }
  p { margin: 0.6em 0; }
  ul, ol { padding-left: 1.5em; margin: 0.6em 0; }
  table {
    border-collapse: collapse;
    width: 100%;
    margin: 1em 0;
    font-size: 13px;
  }
  th, td {
    border: 1px solid #cbd5e1;
    padding: 6px 10px;
    text-align: left;
    vertical-align: top;
  }
  th {
    background: #f8fafc;
    font-weight: 600;
  }
  img {
    max-width: 100%;
    height: auto;
  }
</style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

/** Converts an authorized document buffer into a safe inline preview payload. */
export async function convertBufferToPreview(
  buffer: Buffer,
  fileName: string,
): Promise<DocumentPreviewPayload> {
  if (buffer.byteLength > MAX_PREVIEW_BYTES) {
    return {
      kind: "unsupported",
      message:
        "File exceeds 15 MB inline preview limit. Please download it to view.",
      fileName,
    };
  }

  const ext = getExtension(fileName);

  if (ext === "docx" || (ext === "doc" && isZipContainer(buffer))) {
    const result = await mammoth.convertToHtml({ buffer });
    const sanitized = stripScriptTags(result.value);
    return {
      kind: "html",
      html: wrapHtmlDocument(sanitized),
      fileName,
    };
  }

  if (ext === "doc") {
    return {
      kind: "unsupported",
      message:
        "Legacy .doc (Word 97-2003) binary files cannot be rendered inline. Download the file or save it as .docx.",
      fileName,
    };
  }

  if (SPREADSHEET_EXTS.has(ext)) {
    const wb = XLSX.read(buffer, { type: "buffer" });
    const sheets: SpreadsheetSheet[] = wb.SheetNames.map((sheetName) => {
      const ws = wb.Sheets[sheetName];
      const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
        header: 1,
        defval: "",
      });
      const totalRows = rawRows.length;
      const truncated = totalRows > MAX_SHEET_ROWS;
      const rows = rawRows.slice(0, MAX_SHEET_ROWS).map((row) =>
        (Array.isArray(row) ? row : [])
          .slice(0, MAX_SHEET_COLS)
          .map((cell) => (cell === null || cell === undefined ? "" : String(cell))),
      );
      return { name: sheetName, rows, totalRows, truncated };
    });
    return { kind: "spreadsheet", sheets, fileName };
  }

  if (TEXT_EXTS.has(ext)) {
    const decoded = buffer.toString("utf8");
    const truncated = decoded.length > MAX_TEXT_CHARS;
    return {
      kind: "text",
      text: truncated ? decoded.slice(0, MAX_TEXT_CHARS) : decoded,
      ...(truncated
        ? { note: "Preview truncated to the first 500,000 characters." }
        : {}),
      fileName,
    };
  }

  return {
    kind: "unsupported",
    message: "Inline preview is not available for this file format.",
    fileName,
  };
}
