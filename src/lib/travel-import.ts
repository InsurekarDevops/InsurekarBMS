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
  agentName?: string;
  remarks?: string;
}

export type TravelPaymentDestination = "company" | "insurance_company";

export interface TravelImportTransfer {
  id: string;
  transferDate: string;
  bankName?: string;
  transferMode: TravelTransferMode;
  transferRef: string;
  amount: string;
  agent?: string;
  remarks: string;
  paymentDestination: TravelPaymentDestination;
}

type TravelPolicyRow = TravelImportRow;
type TravelTransferRow = TravelImportTransfer;

const normHeader = (value: unknown): string =>
  String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

function findCol(hdr: string[], candidates: string[], exclude: string[] = []): number {
  // Candidate-first so a specific header ("Policy No") wins over a broader one
  // that also contains a keyword ("Policy Issue Date").
  for (const c of candidates) {
    for (let i = 0; i < hdr.length; i++) {
      const h = hdr[i];
      if (!h) continue;
      if (exclude.some((e) => h.includes(e))) continue;
      if (h.includes(c)) return i;
    }
  }
  return -1;
}

function parseTransferMode(value: unknown): TravelTransferMode {
  const m = normHeader(value);
  if (m.includes("cheque") || m.includes("check")) return "cheque";
  if (m.includes("cash")) return "cash";
  if (m.includes("online") || m.includes("card") || m.includes("ibft")) return "online";
  if (m.includes("bank") || m.includes("transfer")) return "bank_transfer";
  if (!m) return "bank_transfer";
  if (m.includes("other")) return "other";
  return "bank_transfer";
}

function parsePaymentDestination(value: unknown): TravelPaymentDestination {
  const d = normHeader(value);
  if (
    d.includes("insurance") ||
    d.includes("insurer") ||
    d.includes("direct") ||
    d.includes("insco")
  ) {
    return "insurance_company";
  }
  return "company";
}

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
  const dmy = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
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
    const agent = parts[0] ?? "";
    const rawDate = parts[1] ?? "";
    const policyNumber = parts[2] ?? "";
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

interface ParsedSheetGrid {
  policies: TravelImportRow[];
  transfers: TravelImportTransfer[];
  errors: string[];
  sawPolicyHeader: boolean;
}

function parseSheetGrid(
  grid: unknown[][],
  nextId: () => string,
): ParsedSheetGrid {
  const policies: TravelImportRow[] = [];
  const transfers: TravelImportTransfer[] = [];
  const errors: string[] = [];
  let sawPolicyHeader = false;

  let mode: "none" | "policy" | "transfer" = "none";
  let cols = {
    travelAgent: -1,
    date: -1,
    policy: -1,
    premium: -1,
    commission: -1,
    payable: -1,
    sr: -1,
  };
  let tCols = {
    date: -1,
    mode: -1,
    ref: -1,
    amount: -1,
    remarks: -1,
    destination: -1,
  };

  for (let r = 0; r < grid.length; r++) {
    const rawRow = grid[r] ?? [];
    const cells = rawRow.map((c) => String(c ?? "").trim());
    const hdr = cells.map(normHeader);
    const joined = hdr.join("|");
    if (cells.every((c) => c === "")) continue;

    const firstText = hdr.find((h) => h !== "") ?? "";
    if (firstText.startsWith("total") || firstText.startsWith("grandtotal")) {
      mode = "none";
      continue;
    }

    const hasPremium = hdr.some((h) => h.includes("premium"));
    const hasPolicy = hdr.some(
      (h) => h.startsWith("policy") || h.includes("policyno") || h.includes("policynumber"),
    );
    if (hasPremium && (hasPolicy || joined.includes("payable"))) {
      mode = "policy";
      sawPolicyHeader = true;
      cols = {
        travelAgent: findCol(hdr, [
          "travelagent",
          "travelagents",
          "travelagentname",
          "agency",
          "agentcompany",
          "agentname",
          "agent",
        ]),
        date: findCol(hdr, ["dateofissued", "dateissued", "issuedate", "issued", "date"]),
        policy: findCol(hdr, ["policyno", "policynumber", "policy"]),
        premium: findCol(hdr, ["premium"], ["net", "payable"]),
        commission: findCol(hdr, ["commission", "comm"], ["payable"]),
        payable: findCol(hdr, [
          "payabletouic",
          "payabletoinsurance",
          "payable",
          "netpayable",
          "uic",
        ]),
        sr: findCol(hdr, ["srno", "sr", "serial", "sno"]),
      };
      continue;
    }

    const hasAmount = hdr.some((h) => h.includes("amount"));
    const hasTid = hdr.some(
      (h) =>
        h.includes("tid") ||
        h.includes("tdid") ||
        h.includes("transactionid") ||
        h.includes("trxid") ||
        h.includes("reference") ||
        h.includes("transferref") ||
        h.includes("ref"),
    );
    const hasBank = hdr.some((h) => h.includes("bank"));
    const hasMode = hdr.some(
      (h) =>
        h.includes("transfermode") ||
        h.includes("paymentmode") ||
        h.includes("mode") ||
        h.includes("method"),
    );
    const hasDestination = hdr.some(
      (h) => h.includes("destination") || h.includes("paidto"),
    );
    if (hasAmount && (hasTid || hasBank || hasMode || hasDestination)) {
      mode = "transfer";
      tCols = {
        date: findCol(hdr, ["transferdate", "date"]),
        mode:
          findCol(hdr, ["transfermode", "paymentmode", "mode", "method", "bankname", "bank"]),
        ref: findCol(hdr, [
          "tid",
          "tdid",
          "transactionid",
          "trxid",
          "reference",
          "transferref",
          "ref",
        ]),
        amount: findCol(hdr, ["amount"]),
        remarks: findCol(hdr, ["remarks", "remark", "notes", "comment", "agent"]),
        destination: findCol(hdr, [
          "paymentdestination",
          "destination",
          "paiddestination",
          "paidto",
        ]),
      };
      continue;
    }

    if (mode === "policy") {
      const policy = cols.policy >= 0 ? cells[cols.policy] ?? "" : "";
      const premium = cols.premium >= 0 ? cleanNumber(rawRow[cols.premium]) : "0.00";
      const premiumNum = Number(premium);
      if (!policy && premiumNum === 0) continue;
      if (!policy) {
        errors.push(`Row ${r + 1}: policy number is missing`);
        continue;
      }
      let pct = 0;
      if (cols.commission >= 0) {
        pct = Number(cleanCommissionPct(rawRow[cols.commission]));
      }
      // Sheets sometimes carry only "Payable to UIC" (premium minus
      // commission). Derive the commission % whenever the cell is missing,
      // blank or zero and the payable is a sane deduction from the premium.
      if (!(pct > 0) && cols.payable >= 0 && premiumNum > 0) {
        const payable = Number(cleanNumber(rawRow[cols.payable]));
        if (payable > 0 && payable <= premiumNum) {
          pct = ((premiumNum - payable) / premiumNum) * 100;
        }
      }
      if (!Number.isFinite(pct) || pct < 0) pct = 0;
      policies.push({
        id: nextId(),
        serialNumber:
          cols.sr >= 0 && cells[cols.sr]
            ? cells[cols.sr]
            : String(policies.length + 1),
        travelAgentName: cols.travelAgent >= 0 ? cells[cols.travelAgent] ?? "" : "",
        policyIssueDate: cols.date >= 0 ? normalizeImportDate(rawRow[cols.date]) : "",
        policyNumber: policy,
        premium,
        commissionPercentage: (Math.round(pct * 100) / 100).toFixed(2),
      });
    } else if (mode === "transfer") {
      const amount = tCols.amount >= 0 ? cleanNumber(rawRow[tCols.amount]) : "0.00";
      if (Number(amount) <= 0) continue;
      transfers.push({
        id: nextId(),
        transferDate: tCols.date >= 0 ? normalizeImportDate(rawRow[tCols.date]) : "",
        transferMode: parseTransferMode(tCols.mode >= 0 ? cells[tCols.mode] : ""),
        transferRef: tCols.ref >= 0 ? cells[tCols.ref] ?? "" : "",
        amount,
        remarks: tCols.remarks >= 0 ? cells[tCols.remarks] ?? "" : "",
        paymentDestination:
          tCols.destination >= 0 ? parsePaymentDestination(cells[tCols.destination]) : "company",
      });
    }
  }

  return { policies, transfers, errors, sawPolicyHeader };
}

export function parseTravelSheetRows(
  grid: unknown[][],
  nextId: () => string = () => crypto.randomUUID(),
): { policies: TravelImportRow[]; transfers: TravelImportTransfer[]; errors: string[] } {
  const { policies, transfers, errors, sawPolicyHeader } = parseSheetGrid(grid, nextId);
  if (!sawPolicyHeader) {
    errors.push("No policy header row found (expected Policy No and Premium).");
  }
  return { policies, transfers, errors };
}

export function parseTravelWorkbook(
  buffer: ArrayBuffer,
  nextId: () => string = () => crypto.randomUUID(),
): TravelImportResult {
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
    const parsed = parseSheetGrid(grid, nextId);
    policies.push(...parsed.policies);
    transfers.push(...parsed.transfers);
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
