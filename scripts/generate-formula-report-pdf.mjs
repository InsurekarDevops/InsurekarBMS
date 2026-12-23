import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const mdPath = resolve(root, "docs/CALCULATION_FORMULAS_OLD_VS_NEW.md");
const pdfPath = resolve(root, "docs/Calculation_Metrics_Old_vs_New_BMS.pdf");
const htmlPath = resolve(os.tmpdir(), "insurekar-formula-report.html");
const logoPath = resolve(root, "public/insurekar-logo.webp");

const md = readFileSync(mdPath, "utf8").replace(/\r\n/g, "\n");
const logoB64 = readFileSync(logoPath).toString("base64");

function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function inline(raw) {
  let s = escapeHtml(raw);
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (_, code) => {
    codes.push(`<code>${code}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[Number(i)]);
  return s;
}

const lines = md.split("\n");
const out = [];
let i = 0;

function isTableStart(idx) {
  return (
    lines[idx]?.trim().startsWith("|") &&
    /^\s*\|[\s:|-]+\|\s*$/.test(lines[idx + 1] ?? "")
  );
}

function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

let inList = null;
function closeList() {
  if (inList) {
    out.push(`</${inList}>`);
    inList = null;
  }
}

while (i < lines.length) {
  const line = lines[i];

  if (isTableStart(i)) {
    closeList();
    const headers = splitRow(line);
    i += 2;
    const rows = [];
    while (i < lines.length && lines[i].trim().startsWith("|")) {
      rows.push(splitRow(lines[i]));
      i++;
    }
    out.push(`<table><thead><tr>${headers.map((h) => `<th>${inline(h)}</th>`).join("")}</tr></thead><tbody>`);
    for (const row of rows) {
      out.push(`<tr>${row.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`);
    }
    out.push("</tbody></table>");
    continue;
  }

  const h = line.match(/^(#{1,4})\s+(.*)$/);
  if (h) {
    closeList();
    const level = h[1].length;
    const text = inline(h[2]);
    out.push(`<h${level}>${text}</h${level}>`);
    i++;
    continue;
  }

  if (/^\s*---+\s*$/.test(line)) {
    closeList();
    out.push("<hr />");
    i++;
    continue;
  }

  if (/^\s*>\s?/.test(line)) {
    closeList();
    out.push(`<blockquote>${inline(line.replace(/^\s*>\s?/, ""))}</blockquote>`);
    i++;
    continue;
  }

  const ol = line.match(/^\s*(\d+)\.\s+(.*)$/);
  if (ol) {
    if (inList !== "ol") {
      closeList();
      out.push("<ol>");
      inList = "ol";
    }
    out.push(`<li>${inline(ol[2])}</li>`);
    i++;
    continue;
  }

  const ul = line.match(/^\s*[-*]\s+(.*)$/);
  if (ul) {
    if (inList !== "ul") {
      closeList();
      out.push("<ul>");
      inList = "ul";
    }
    out.push(`<li>${inline(ul[1])}</li>`);
    i++;
    continue;
  }

  if (line.trim() === "") {
    closeList();
    i++;
    continue;
  }

  // Paragraph: gather until blank or block element.
  closeList();
  const para = [line];
  let j = i + 1;
  while (
    j < lines.length &&
    lines[j].trim() !== "" &&
    !/^(#{1,4})\s+/.test(lines[j]) &&
    !/^\s*---+\s*$/.test(lines[j]) &&
    !/^\s*>\s?/.test(lines[j]) &&
    !/^\s*\d+\.\s+/.test(lines[j]) &&
    !/^\s*[-*]\s+/.test(lines[j]) &&
    !lines[j].trim().startsWith("|")
  ) {
    para.push(lines[j]);
    j++;
  }
  const html = para
    .map((l) => inline(l.replace(/\s{2}$/, "")))
    .join("<br />");
  out.push(`<p>${html}</p>`);
  i = j;
}

const body = out.join("\n");

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Calculation Metrics — Old vs New BMS</title>
<style>
  @page {
    size: A4;
    margin: 18mm 14mm 20mm 14mm;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Arial, sans-serif;
    color: #172033;
    font-size: 10.5pt;
    line-height: 1.5;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .brand-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 14px 18px;
    border-radius: 12px;
    background: linear-gradient(135deg, #0b2545 0%, #123a6b 60%, #1d4ed8 100%);
    color: #ffffff;
    margin-bottom: 22px;
  }
  .brand-left { display: flex; align-items: center; gap: 14px; }
  .brand-logo {
    height: 42px;
    width: auto;
    background: #ffffff;
    border-radius: 8px;
    padding: 6px 10px;
    object-fit: contain;
  }
  .brand-title { font-size: 11pt; font-weight: 600; letter-spacing: .2px; }
  .brand-sub { font-size: 8pt; color: #cfe0ff; margin-top: 2px; }
  .confidential {
    font-size: 7.5pt;
    font-weight: 700;
    letter-spacing: 1.2px;
    text-transform: uppercase;
    color: #ffd166;
    white-space: nowrap;
  }
  .meta {
    display: grid;
    grid-template-columns: 1fr;
    gap: 2px;
    padding: 12px 16px;
    background: #f4f7ff;
    border-left: 4px solid #1d4ed8;
    border-radius: 6px;
    margin-bottom: 20px;
    font-size: 9.5pt;
  }
  .meta strong { color: #0b2545; }
  h1 {
    font-size: 20pt;
    line-height: 1.25;
    color: #0b2545;
    margin: 0 0 12px 0;
    letter-spacing: -.2px;
  }
  h2 {
    font-size: 13.5pt;
    color: #0b2545;
    margin: 22px 0 10px 0;
    padding-bottom: 6px;
    border-bottom: 2px solid #dbe6ff;
    page-break-after: avoid;
  }
  h3 {
    font-size: 11pt;
    color: #1d4ed8;
    margin: 16px 0 7px 0;
    page-break-after: avoid;
  }
  p { margin: 0 0 9px 0; }
  hr { border: none; border-top: 1px solid #e3e8f2; margin: 18px 0; }
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 8px 0 16px 0;
    font-size: 8.9pt;
    page-break-inside: auto;
  }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  th {
    background: #0b2545;
    color: #ffffff;
    text-align: left;
    font-weight: 600;
    padding: 7px 8px;
    border: 1px solid #0b2545;
  }
  td {
    padding: 6px 8px;
    border: 1px solid #d8e0ee;
    vertical-align: top;
  }
  tbody tr:nth-child(even) td { background: #f6f9ff; }
  code {
    font-family: Consolas, "Courier New", monospace;
    font-size: 8.6pt;
    background: #eef3ff;
    color: #123a6b;
    padding: 1px 4px;
    border-radius: 4px;
    white-space: nowrap;
  }
  strong { color: #0b2545; }
  ol, ul { margin: 4px 0 12px 0; padding-left: 20px; }
  li { margin-bottom: 5px; }
  blockquote {
    margin: 8px 0 12px 0;
    padding: 9px 12px;
    background: #fff8e6;
    border-left: 4px solid #f59e0b;
    border-radius: 4px;
    font-size: 9.6pt;
  }
  .no-break { page-break-inside: avoid; }
</style>
</head>
<body>
  <div class="brand-bar">
    <div class="brand-left">
      <img class="brand-logo" src="data:image/webp;base64,${logoB64}" alt="Insurekar" />
      <div>
        <div class="brand-title">Insurekar BMS</div>
        <div class="brand-sub">Business Management System</div>
      </div>
    </div>
  </div>

  ${body}
</body>
</html>`;

writeFileSync(htmlPath, html, "utf8");

const chromeCandidates = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];
let browser = null;
for (const candidate of chromeCandidates) {
  try {
    readFileSync(candidate);
    browser = candidate;
    break;
  } catch {}
}
if (!browser) {
  throw new Error("Chrome or Edge not found for PDF rendering.");
}

mkdirSync(dirname(pdfPath), { recursive: true });
const fileUrl = "file:///" + htmlPath.replace(/\\/g, "/");
execFileSync(
  browser,
  [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--no-pdf-header-footer",
    `--print-to-pdf=${pdfPath}`,
    fileUrl,
  ],
  { stdio: "pipe", timeout: 120000 },
);

console.log(`PDF generated: ${pdfPath}`);
