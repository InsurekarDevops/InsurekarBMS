import * as XLSX from "xlsx";

export type TravelTransferMode =
  | "bank_transfer"
  | "cheque"
  | "cash"
  | "online"
  | "other";

export interface TravelImportRow {
  id: string;
  serialNumber: string;
  travelAgentName: string;
  policyIssueDate: string;
  policyNumber: string;
  premium: string;
  commissionPercentage: string;
}

export interface TravelImportTransfer {
  id: string;
  transferDate: string;
  transferMode: TravelTransferMode;
  transferRef: string;
  amount: string;
  remarks: string;
}

type TravelPolicyRow = TravelImportRow;
type TravelTransferRow = TravelImportTransfer;

function cleanNumber(val: unknown): string {
  if (val === null || val === undefined || val === "") return "0.00";
  if (typeof val === "number") return Number.isFinite(val) ? val.toFixed(2) : "0.00";
  let s = String(val).trim();
  const isNeg = s.startsWith("(") && s.endsWith(")");
  s = s.replace(/[(),%\s,PKRRs]/gi, "");
  const n = Number(s);
  if (!Number.isFinite(n)) return "0.00";
  return (isNeg ? -n : n).toFixed(2);
}

function cleanCommissionPct(val: unknown): string {
  if (val === null || val === undefined || val === "") return "0.00";
  const raw = typeof val === "number" ? val : Number(cleanNumber(val));
  if (!Number.isFinite(raw)) return "0.00";
  // Excel percentage cells often store 20% as 0.20
  const pct = raw > 0 && raw < 1 ? raw * 100 : raw;
  return (Math.round(pct * 100) / 100).toFixed(2);
}

function cleanDate(val: unknown): string {
  if (val === null || val === undefined || val === "") return "";
  if (typeof val === "number" && val > 20000 && val < 80000) {
    // Excel serial date
    const utcDays = Math.floor(val - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return "";
}

export interface TravelImportResult {
  policies: TravelPolicyRow[];
  transfers: TravelTransferRow[];
  error?: string;
}

export function normalizeImportDate(val: unknown): string {
  if (val === null || val === undefined || val === "") return "";
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, "0");
    const d = String(val.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof val === "number" && val > 20000 && val < 80000) {
    const utcDays = Math.floor(val - 25569);
    const dt = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = dmy[3].length === 2 ? 2000 + Number(dmy[3]) : Number(dmy[3]);
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (
      dt.getUTCFullYear() === year &&
      dt.getUTCMonth() === month - 1 &&
      dt.getUTCDate() === day
    ) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
    return "";
  }
  return "";
}

export function parseTravelImport(
  text: string,
  nextId: () => string = () => crypto.randomUUID(),
): { rows: TravelPolicyRow[]; errors: string[] } {
  const rows: TravelPolicyRow[] = [];
  const errors: string[] = [];
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const parts = (line.includes("\t") ? line.split("\t") : line.split(",")).map((p) =>
      p.trim(),
    );
    if (i === 0 && /policy/i.test(line) && /premium/i.test(line)) continue;
    let agent = parts[0] ?? "";
    let rawDate = parts[1] ?? "";
    let policyNumber = parts[2] ?? "";
    let rawPrem = parts[3] ?? "0";
    let rawComm = parts[4] ?? "0";
    if (!line.includes("\t") && parts.length > 5) {
      rawPrem = parts.slice(3, parts.length - 1).join("");
      rawComm = parts[parts.length - 1] ?? "0";
    }
    if (!policyNumber) {
      errors.push(`Line ${i + 1}: policy number is missing`);
      continue;
    }
    const issueDate = rawDate ? normalizeImportDate(rawDate) : "";
    if (rawDate && !issueDate) {
      errors.push(`Line ${i + 1}: "${rawDate}" is not a readable date`);
      continue;
    }
    rows.push({
      id: nextId(),
      serialNumber: String(rows.length + 1),
      travelAgentName: agent,
      policyIssueDate: issueDate,
      policyNumber,
      premium: cleanNumber(rawPrem),
      commissionPercentage: cleanCommissionPct(rawComm),
    });
  }
  return { rows, errors };
}

export function parseTravelSheetRows(
  grid: unknown[][],
  nextId: () => string = () => crypto.randomUUID(),
): { policies: TravelImportRow[]; transfers: TravelImportTransfer[]; errors: string[] } {
  const policies: TravelImportRow[] = [];
  const transfers: TravelImportTransfer[] = [];
  const errors: string[] = [];

  let policyHeaderIdx = -1;
  let colPolicyNo = -1;
  let colPremium = -1;
  let colComm = -1;
  let colPayable = -1;
  let colAgent = -1;
  let colDate = -1;
  let colSr = -1;

  let transferHeaderIdx = -1;
  let tColDate = -1;
  let tColMode = -1;
  let tColRef = -1;
  let tColAmount = -1;
  let tColRemarks = -1;

  for (let r = 0; r < grid.length; r++) {
    const row = (grid[r] ?? []).map((c) => String(c ?? "").trim().toLowerCase());
    const hasPolicy = row.some((c) => c.includes("policy no") || c === "policy" || c.includes("policy #"));
    const hasPremium = row.some((c) => c.includes("premium"));
    if (policyHeaderIdx === -1 && hasPolicy && hasPremium) {
      policyHeaderIdx = r;
      colPolicyNo = row.findIndex((c) => c.includes("policy no") || c === "policy" || c.includes("policy #"));
      colPremium = row.findIndex((c) => c.includes("premium"));
      colComm = row.findIndex((c) => c.includes("comm"));
      colPayable = row.findIndex((c) => c.includes("payable"));
      colAgent = row.findIndex((c) => c.includes("agent"));
      colDate = row.findIndex((c) => c.includes("issue") || c.includes("date"));
      colSr = row.findIndex((c) => c.includes("sr") || c === "#");
      continue;
    }

    const hasTid = row.some((c) => c.includes("tid") || c.includes("bank") || c.includes("ref"));
    const hasAmt = row.some((c) => c.includes("amount"));
    if (transferHeaderIdx === -1 && hasTid && hasAmt && r > policyHeaderIdx) {
      transferHeaderIdx = r;
      tColDate = row.findIndex((c) => c.includes("date"));
      tColMode = row.findIndex((c) => c.includes("bank") || c.includes("mode"));
      tColRef = row.findIndex((c) => c.includes("tid") || c.includes("ref"));
      tColAmount = row.findIndex((c) => c.includes("amount"));
      tColRemarks = row.findIndex((c) => c.includes("remark") || c.includes("agent"));
      continue;
    }

    if (policyHeaderIdx !== -1 && transferHeaderIdx === -1) {
      const rawRow = grid[r] ?? [];
      const joined = row.join(" ");
      if (!joined || /\btotal\b/i.test(joined)) continue;
      const pNo = colPolicyNo >= 0 ? String(rawRow[colPolicyNo] ?? "").trim() : "";
      const prem = colPremium >= 0 ? cleanNumber(rawRow[colPremium]) : "0.00";
      if (!pNo && Number(prem) === 0) continue;
      if (!pNo) {
        errors.push(`Row ${r + 1}: policy number is missing`);
        continue;
      }
      let commPct = colComm >= 0 ? cleanCommissionPct(rawRow[colComm]) : "0.00";
      if (colComm < 0 && colPayable >= 0 && Number(prem) > 0) {
        const pay = Number(cleanNumber(rawRow[colPayable]));
        if (pay > 0 && pay <= Number(prem)) {
          commPct = (((Number(prem) - pay) / Number(prem)) * 100).toFixed(2);
        }
      }
      policies.push({
        id: nextId(),
        serialNumber:
          colSr >= 0 && rawRow[colSr] ? String(rawRow[colSr]).trim() : String(policies.length + 1),
        travelAgentName: colAgent >= 0 ? String(rawRow[colAgent] ?? "").trim() : "",
        policyIssueDate: colDate >= 0 ? normalizeImportDate(rawRow[colDate]) : "",
        policyNumber: pNo,
        premium: prem,
        commissionPercentage: commPct,
      });
    } else if (transferHeaderIdx !== -1) {
      const rawRow = grid[r] ?? [];
      const joined = row.join(" ");
      if (!joined || /\btotal\b/i.test(joined)) continue;
      const amt = tColAmount >= 0 ? cleanNumber(rawRow[tColAmount]) : "0";
      if (Number(amt) <= 0) continue;
      const rawMode = tColMode >= 0 ? String(rawRow[tColMode] ?? "").trim().toLowerCase() : "";
      const mode: TravelTransferMode = rawMode.includes("cheque")
        ? "cheque"
        : rawMode.includes("cash")
          ? "cash"
          : rawMode.includes("online")
            ? "online"
            : "bank_transfer";
      transfers.push({
        id: nextId(),
        transferDate: tColDate >= 0 ? normalizeImportDate(rawRow[tColDate]) : "",
        transferMode: mode,
        transferRef: tColRef >= 0 ? String(rawRow[tColRef] ?? "").trim() : "",
        amount: amt,
        remarks: tColRemarks >= 0 ? String(rawRow[tColRemarks] ?? "").trim() : "",
      });
    }
  }

  if (policyHeaderIdx === -1) {
    errors.push("No policy header row found (expected Policy No and Premium).");
  }

  return { policies, transfers, errors };
}

export function parseTravelWorkbook(buffer: ArrayBuffer): TravelImportResult {
  const wb = XLSX.read(buffer, { type: "array" });
  const policies: TravelPolicyRow[] = [];
  const transfers: TravelTransferRow[] = [];

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) continue;
    const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: "",
    });

    let policyHeaderIdx = -1;
    let colPolicyNo = -1;
    let colPremium = -1;
    let colComm = -1;
    let colAgent = -1;
    let colDate = -1;
    let colSr = -1;

    let transferHeaderIdx = -1;
    let tColDate = -1;
    let tColMode = -1;
    let tColRef = -1;
    let tColAmount = -1;
    let tColRemarks = -1;

    for (let r = 0; r < grid.length; r++) {
      const row = (grid[r] ?? []).map((c) => String(c ?? "").trim().toLowerCase());
      const hasPolicy = row.some((c) => c.includes("policy no") || c === "policy" || c.includes("policy #"));
      const hasPremium = row.some((c) => c.includes("premium"));
      if (policyHeaderIdx === -1 && hasPolicy && hasPremium) {
        policyHeaderIdx = r;
        colPolicyNo = row.findIndex((c) => c.includes("policy no") || c === "policy" || c.includes("policy #"));
        colPremium = row.findIndex((c) => c.includes("premium"));
        colComm = row.findIndex((c) => c.includes("comm"));
        colAgent = row.findIndex((c) => c.includes("agent"));
        colDate = row.findIndex((c) => c.includes("issue") || c.includes("date"));
        colSr = row.findIndex((c) => c.includes("sr") || c === "#");
        continue;
      }

      const hasTid = row.some((c) => c.includes("tid") || c.includes("bank") || c.includes("ref"));
      const hasAmt = row.some((c) => c.includes("amount"));
      if (transferHeaderIdx === -1 && hasTid && hasAmt && r > policyHeaderIdx) {
        transferHeaderIdx = r;
        tColDate = row.findIndex((c) => c.includes("date"));
        tColMode = row.findIndex((c) => c.includes("bank") || c.includes("mode"));
        tColRef = row.findIndex((c) => c.includes("tid") || c.includes("ref"));
        tColAmount = row.findIndex((c) => c.includes("amount"));
        tColRemarks = row.findIndex((c) => c.includes("remark") || c.includes("agent"));
        continue;
      }

      if (policyHeaderIdx !== -1 && transferHeaderIdx === -1) {
        const rawRow = grid[r] ?? [];
        const joined = row.join(" ");
        if (!joined || /\btotal\b/i.test(joined)) continue;
        const pNo = colPolicyNo >= 0 ? String(rawRow[colPolicyNo] ?? "").trim() : "";
        const prem = colPremium >= 0 ? cleanNumber(rawRow[colPremium]) : "0";
        if (!pNo && Number(prem) === 0) continue;
        policies.push({
          id: crypto.randomUUID(),
          serialNumber:
            colSr >= 0 && rawRow[colSr] ? String(rawRow[colSr]).trim() : String(policies.length + 1),
          travelAgentName: colAgent >= 0 ? String(rawRow[colAgent] ?? "").trim() : "",
          policyIssueDate: colDate >= 0 ? cleanDate(rawRow[colDate]) : "",
          policyNumber: pNo,
          premium: prem,
          commissionPercentage: colComm >= 0 ? cleanCommissionPct(rawRow[colComm]) : "0",
        });
      } else if (transferHeaderIdx !== -1) {
        const rawRow = grid[r] ?? [];
        const joined = row.join(" ");
        if (!joined || /\btotal\b/i.test(joined)) continue;
        const amt = tColAmount >= 0 ? cleanNumber(rawRow[tColAmount]) : "0";
        if (Number(amt) <= 0) continue;
        transfers.push({
          id: crypto.randomUUID(),
          transferDate: tColDate >= 0 ? cleanDate(rawRow[tColDate]) : "",
          transferMode: "bank_transfer",
          transferRef: tColRef >= 0 ? String(rawRow[tColRef] ?? "").trim() : "",
          amount: amt,
          remarks: tColRemarks >= 0 ? String(rawRow[tColRemarks] ?? "").trim() : "",
        });
      }
    }
  }

  if (policies.length === 0) {
    return {
      policies: [],
      transfers: [],
      error: "No travel policy rows found. Ensure headers include Policy No and Premium.",
    };
  }
  return { policies, transfers };
}
