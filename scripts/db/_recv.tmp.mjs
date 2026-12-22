import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";

for (const raw of fs.readFileSync(path.resolve(".env.local"), "utf8").split(/\r?\n/)) {
  const line = raw.trim();
  if (!line || line.startsWith("#")) continue;
  const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
  if (!m || process.env[m[1]] !== undefined) continue;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  process.env[m[1]] = v;
}

const oldUrl = process.env.OLD_NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, "");
const key = process.env.OLD_SUPABASE_SERVICE_ROLE_KEY;
const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1 });

async function oldAll(t, select) {
  const res = await fetch(`${oldUrl}/rest/v1/${t}?select=${select}&order=id.asc`, {
    headers: { apikey: key, Authorization: `Bearer ${key}`, Range: "0-1999" },
  });
  if (!res.ok) throw new Error(`${t} ${res.status}`);
  return res.json();
}

const oldR = await oldAll("receivables", "id,receivable_number,deal_id,total_amount,created_at,updated_at");
const tR = await sql`select id, receivable_number, deal_id::text as deal_id, total_amount::text, created_at::text, updated_at::text from receivables`;
const tIds = new Set(tR.map((r) => r.id));
const oldIds = new Set(oldR.map((r) => r.id));
const tNums = new Map(tR.map((r) => [r.receivable_number, r]));
const tDeals = new Map(tR.map((r) => [r.deal_id, r]));
console.log("--- missing in target ---");
for (const r of oldR.filter((r) => !tIds.has(r.id))) {
  console.log({ ...r, numberTakenBy: tNums.get(r.receivable_number)?.id ?? null, dealTakenBy: tDeals.get(r.deal_id)?.id ?? null });
}
console.log("--- extra in target ---");
for (const r of tR.filter((r) => !oldIds.has(r.id))) console.log(r);

const oldI = await oldAll("invoices", "id,invoice_number,receivable_id,deal_id,created_at");
const tI = await sql`select id, invoice_number, receivable_id::text as receivable_id, deal_id::text as deal_id from invoices`;
const tIIds = new Set(tI.map((r) => r.id));
const oldIIds = new Set(oldI.map((r) => r.id));
console.log("--- missing invoices in target ---");
console.log(oldI.filter((r) => !tIIds.has(r.id)));
console.log("--- extra invoices in target ---");
console.log(tI.filter((r) => !oldIIds.has(r.id)));

await sql.end();
