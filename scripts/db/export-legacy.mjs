#!/usr/bin/env node
/**
 * Export the LEGACY Lovable production database (Supabase project
 * `mutfrjlfzledlnzfzexq`) through its REST + Storage APIs — no Postgres
 * password needed.
 *
 * Reads `.env.local` (or process.env):
 *   OLD_NEXT_PUBLIC_SUPABASE_URL / SUPABASE_URL
 *   OLD_SUPABASE_SERVICE_ROLE_KEY (legacy JWT) or SUPABASE_SECRET_KEY (new-style)
 *   OLD_NEXT_PUBLIC_SUPABASE_ANON_KEY (only used as the `apikey` header when the
 *   service key is a legacy JWT, which PostgREST requires in Authorization)
 *
 * Usage:
 *   node scripts/db/export-legacy.mjs                  # all public tables -> JSONL
 *   node scripts/db/export-legacy.mjs --storage        # also download crm-documents / refund-documents
 *   node scripts/db/export-legacy.mjs --tables deals,clients
 *   node scripts/db/export-legacy.mjs --out legacy-export
 *
 * Output (gitignored): legacy-export/data/<table>.jsonl, legacy-export/storage/<bucket>/<path>
 *
 * This script only performs read requests (GET + storage list). It never
 * writes to either Supabase project.
 */
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback = "") => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$/);
    if (!match) continue;
    const key = match[1];
    if (process.env[key] !== undefined) continue;
    process.env[key] = match[2].trim().replace(/^["']|["']$/g, "");
  }
}
loadEnvFile(".env.local");
loadEnvFile(".env");

const oldId = process.env.OLD_Project_id?.trim() || "mutfrjlfzledlnzfzexq";
const candidates = [
  process.env.OLD_NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_URL,
  process.env.OLD_SUPABASE_URL,
].filter(Boolean);
const baseUrl = candidates.find((url) => url.includes(oldId))?.replace(/\/+$/, "");
const serviceKey =
  process.env.OLD_SUPABASE_SERVICE_ROLE_KEY?.trim() || process.env.SUPABASE_SECRET_KEY?.trim();

if (!baseUrl) {
  console.error(`Missing legacy project URL (expected a URL containing "${oldId}").`);
  process.exit(1);
}
if (!serviceKey) {
  console.error("Missing legacy service key (OLD_SUPABASE_SERVICE_ROLE_KEY / SUPABASE_SECRET_KEY).");
  process.exit(1);
}

// Legacy service_role JWTs work with `apikey` + `Authorization: Bearer`; the
// new-style sb_secret key only works in `apikey`. The anon key is never used.
const isLegacyJwt = serviceKey.startsWith("eyJ");
const authHeaders = isLegacyJwt
  ? { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }
  : { apikey: serviceKey };

const outDir = path.resolve(option("--out", "legacy-export"));
const dataDir = path.join(outDir, "data");
const storageDir = path.join(outDir, "storage");
const PAGE = 1000;
const CONCURRENCY = 6;
const onlyTables = option("--tables", "")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);

const log = (...parts) => console.log(...parts);

async function fetchJson(url, init = {}, attempts = 3) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) });
      if (!response.ok) {
        const body = (await response.text()).slice(0, 200);
        throw new Error(`HTTP ${response.status}: ${body}`);
      }
      return response.json();
    } catch (error) {
      if (attempt >= attempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, 750 * attempt));
    }
  }
}

async function runPool(items, worker) {
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
      while (cursor < items.length) {
        const index = cursor++;
        await worker(items[index], index);
      }
    }),
  );
}

async function exportTable(table, hasId) {
  const file = path.join(dataDir, `${table}.jsonl`);
  const order = hasId ? "&order=id.asc" : "";
  let offset = 0;
  let count = 0;
  const stream = fs.createWriteStream(file);
  try {
    for (;;) {
      const url = `${baseUrl}/rest/v1/${encodeURIComponent(table)}?select=*&limit=${PAGE}&offset=${offset}${order}`;
      const rows = await fetchJson(url, { headers: authHeaders });
      if (!Array.isArray(rows)) throw new Error(`Unexpected response for ${table}`);
      for (const row of rows) stream.write(`${JSON.stringify(row)}\n`);
      count += rows.length;
      if (rows.length < PAGE) break;
      offset += PAGE;
    }
  } finally {
    await new Promise((resolve, reject) => {
      stream.end((error) => (error ? reject(error) : resolve()));
    });
  }
  return count;
}

async function listStorage(bucket, prefix = "", acc = []) {
  let offset = 0;
  for (;;) {
    const page = await fetchJson(`${baseUrl}/storage/v1/object/list/${encodeURIComponent(bucket)}`, {
      method: "POST",
      headers: { ...authHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({
        prefix,
        limit: 100,
        offset,
        sortBy: { column: "name", order: "asc" },
      }),
    });
    if (!Array.isArray(page) || page.length === 0) break;
    for (const item of page) {
      const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
      const isFolder = item.id === null && !item.metadata?.mimetype && item.metadata?.size === undefined;
      if (isFolder) await listStorage(bucket, fullPath, acc);
      else acc.push({ path: fullPath, size: Number(item.metadata?.size ?? 0) });
    }
    if (page.length < 100) break;
    offset += 100;
  }
  return acc;
}

async function downloadObject(bucket, objectPath, expectedSize) {
  const safeParts = objectPath.split("/").filter((part) => part && part !== "." && part !== "..");
  if (safeParts.length !== objectPath.split("/").length) {
    throw new Error(`Refusing suspicious storage path: ${bucket}/${objectPath}`);
  }
  const target = path.join(storageDir, bucket, ...safeParts);
  if (fs.existsSync(target) && fs.statSync(target).size === expectedSize) return { skipped: true, bytes: expectedSize };
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const url = `${baseUrl}/storage/v1/object/authenticated/${encodeURIComponent(bucket)}/${safeParts
    .map(encodeURIComponent)
    .join("/")}`;
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { headers: authHeaders, signal: AbortSignal.timeout(120_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const buffer = Buffer.from(await response.arrayBuffer());
      fs.writeFileSync(target, buffer);
      return { skipped: false, bytes: buffer.length };
    } catch (error) {
      if (attempt >= 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 750 * attempt));
    }
  }
}

async function main() {
  fs.mkdirSync(dataDir, { recursive: true });
  log(`Legacy project: ${baseUrl} (${oldId}) — key: ${isLegacyJwt ? "service_role JWT" : "sb_secret"}`);

  const spec = await fetchJson(`${baseUrl}/rest/v1/`, {
    headers: { ...authHeaders, Accept: "application/openapi+json" },
  });
  const definitions = spec.definitions ?? spec.components?.schemas ?? {};
  const tables = Object.keys(definitions)
    .filter((name) => onlyTables.length === 0 || onlyTables.includes(name))
    .sort();

  const counts = {};
  await runPool(tables, async (table) => {
    const hasId = Boolean(definitions[table]?.properties?.id);
    try {
      counts[table] = await exportTable(table, hasId);
      log(`  ${table}: ${counts[table]} rows`);
    } catch (error) {
      counts[table] = `ERROR ${error.message}`;
      console.error(`  ${table}: FAILED — ${error.message}`);
    }
  });

  const tableTotal = Object.values(counts).filter((value) => typeof value === "number").reduce((a, b) => a + b, 0);
  log(`\nData: ${tables.length} tables, ${tableTotal} rows -> ${dataDir}`);

  if (flag("--storage")) {
    fs.mkdirSync(storageDir, { recursive: true });
    const buckets = await fetchJson(`${baseUrl}/storage/v1/bucket`, { headers: authHeaders });
    for (const bucket of buckets) {
      const objects = await listStorage(bucket.name);
      let bytes = 0;
      let done = 0;
      await runPool(objects, async (object) => {
        const result = await downloadObject(bucket.name, object.path, object.size);
        bytes += result.bytes;
        done++;
        if (done % 100 === 0 || done === objects.length) {
          log(`  ${bucket.name}: ${done}/${objects.length} files (${(bytes / 1024 / 1024).toFixed(1)} MB)`);
        }
      });
      log(`Storage ${bucket.name}: ${objects.length} files, ${(bytes / 1024 / 1024).toFixed(1)} MB -> ${path.join(storageDir, bucket.name)}`);
    }
  } else {
    log("Storage not downloaded (pass --storage to fetch buckets).");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
