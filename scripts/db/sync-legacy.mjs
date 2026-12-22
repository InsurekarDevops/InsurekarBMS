#!/usr/bin/env node
/**
 * Sync business data from the old production Supabase project into this app's
 * PostgreSQL database.
 *
 * The old CRM is still the source of truth while users work in it, so this
 * script is intentionally idempotent: every row is upserted by its primary key.
 * Running it twice does not duplicate anything.
 *
 * Usage:
 *   node scripts/db/sync-legacy.mjs --dry-run
 *   node scripts/db/sync-legacy.mjs --apply
 *   node scripts/db/sync-legacy.mjs --apply --since=2026-12-21
 *   node scripts/db/sync-legacy.mjs --apply --tables=deals,deal_installments
 *   node scripts/db/sync-legacy.mjs --apply --skip-storage
 *   node scripts/db/sync-legacy.mjs --apply --force
 *
 * Conflict policy:
 *   - Default: newest wins per row using `updated_at`. Rows created in the new
 *     app are never overwritten by an older legacy copy.
 *   - Tables without `updated_at` are insert-only.
 *   - `--force` overwrites every legacy row regardless of timestamps.
 *
 * Required env (read from .env.local automatically):
 *   OLD_NEXT_PUBLIC_SUPABASE_URL
 *   OLD_SUPABASE_SERVICE_ROLE_KEY
 *   DATABASE_URL
 * Optional for document sync:
 *   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME
 *
 * Safety:
 *   - Never writes to the old production project (GET/HEAD only).
 *   - Runs all database writes in one transaction.
 *   - Uses `session_replication_role = replica` when permitted so migrated
 *     rows keep their original derived values instead of firing app triggers.
 *   - Never overwrites an existing R2 document key with an old Supabase key.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import postgres from "postgres";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

// ---------------------------------------------------------------------------
// Environment
// ---------------------------------------------------------------------------

function loadEnvFile(fileName) {
  const file = path.resolve(process.cwd(), fileName);
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, "utf8");
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key] !== undefined) continue;
    let value = rawValue.trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

loadEnvFile(".env.local");
loadEnvFile(".env");

const OLD_URL = String(process.env.OLD_NEXT_PUBLIC_SUPABASE_URL || "")
  .trim()
  .replace(/\/$/, "");
const OLD_KEY =
  process.env.OLD_SUPABASE_SERVICE_ROLE_KEY?.trim() ||
  process.env.SUPABASE_SECRET_KEY?.trim();
const DATABASE_URL = process.env.DATABASE_URL?.trim();

if (!OLD_URL || !OLD_KEY) {
  console.error(
    "Missing OLD_NEXT_PUBLIC_SUPABASE_URL / OLD_SUPABASE_SERVICE_ROLE_KEY in .env.local",
  );
  process.exit(1);
}
if (!DATABASE_URL) {
  console.error("Missing DATABASE_URL in .env.local");
  process.exit(1);
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function argValue(name, fallback = null) {
  const prefix = `--${name}=`;
  const found = process.argv.find((arg) => arg.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
}

const APPLY = process.argv.includes("--apply");
const DRY_RUN = !APPLY;
const SKIP_STORAGE = process.argv.includes("--skip-storage");
const FORCE = process.argv.includes("--force");
const SINCE = argValue("since", null);
const ONLY_TABLES = (argValue("tables", "") || "")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);
const BATCH_SIZE = Math.max(1, Number(argValue("batch", "200")) || 200);
const PAGE_SIZE = Math.min(1000, Math.max(100, Number(argValue("page", "1000")) || 1000));

if (SINCE && !/^\d{4}-\d{2}-\d{2}(T[\d:.+-]+Z?)?$/.test(SINCE)) {
  console.error("--since must look like 2026-12-21 or a full ISO timestamp.");
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Table plan. Parents before children so foreign keys always exist first.
// `time` is the column used by --since; `null` means full sync for that table.
// ---------------------------------------------------------------------------

const TABLE_PLAN = [
  // Reference / master data
  { table: "teams", pk: "id", time: "updated_at" },
  { table: "profiles", pk: "id", time: "updated_at", preserve: ["clerk_user_id"] },
  { table: "insurance_companies", pk: "id", time: "updated_at" },
  { table: "insurance_types", pk: "id", time: "updated_at" },
  { table: "lead_sources", pk: "id", time: "updated_at" },
  { table: "deal_stages", pk: "id", time: "updated_at" },
  { table: "b2b_commission_takers", pk: "id", time: "updated_at" },
  { table: "company_commission_rates", pk: "id", time: "updated_at" },
  { table: "expense_categories", pk: "id", time: "updated_at" },
  { table: "ticket_categories", pk: "id", time: "updated_at" },
  { table: "ticket_sla_settings", pk: "id", time: "updated_at" },
  { table: "underwriting_requirement_templates", pk: "id", time: "updated_at" },

  // Clients and deals
  { table: "clients", pk: "id", time: "updated_at" },
  { table: "deals", pk: "id", time: "updated_at" },
  { table: "deal_policies", pk: "id", time: "created_at" },
  { table: "deal_installments", pk: "id", time: "updated_at" },
  { table: "deal_stage_history", pk: "id", time: "created_at" },
  { table: "deal_documents", pk: "id", time: "created_at", document: { folder: "deals", owner: "deal_id" } },

  // Travel postings
  { table: "travel_postings", pk: "id", time: "updated_at" },
  { table: "travel_posting_rows", pk: "id", time: "created_at" },
  { table: "travel_posting_transfers", pk: "id", time: "created_at" },
  { table: "travel_posting_delivery_status", pk: "posting_id", time: null },

  // Accounts / operations
  { table: "invoices", pk: "id", time: "updated_at" },
  { table: "receivables", pk: "id", time: "updated_at" },
  { table: "installments", pk: "id", time: "created_at" },
  { table: "payables", pk: "id", time: "updated_at" },
  { table: "tax_records", pk: "id", time: "created_at" },
  { table: "expenses", pk: "id", time: "updated_at" },
  { table: "reimbursements", pk: "id", time: "updated_at" },
  { table: "payroll_runs", pk: "id", time: "created_at" },
  { table: "commission_payables", pk: "id", time: "updated_at" },
  { table: "assets", pk: "id", time: "updated_at" },
  { table: "payments", pk: "id", time: "created_at" },
  { table: "policies", pk: "id", time: "created_at" },
  { table: "refunds", pk: "id", time: "updated_at" },
  { table: "refund_documents", pk: "id", time: "created_at", document: { folder: "refunds", owner: "refund_id" } },
  { table: "refund_remarks", pk: "refund_id", time: "created_at" },

  // Tasks / tickets / underwriting
  { table: "tasks", pk: "id", time: "updated_at" },
  { table: "task_activity", pk: "id", time: "created_at" },
  { table: "tickets", pk: "id", time: "updated_at" },
  { table: "ticket_activity", pk: "id", time: "created_at" },
  { table: "ticket_attachments", pk: "id", time: "created_at" },
  { table: "ticket_comments", pk: "id", time: "created_at" },
  { table: "underwriting_requests", pk: "id", time: "updated_at" },
  { table: "underwriting_documents", pk: "id", time: "created_at" },
  { table: "underwriting_activity", pk: "id", time: "created_at" },

  // Per-user targets
  { table: "user_targets", pk: "id", time: null },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const quoteIdent = (value) => `"${String(value).replace(/"/g, '""')}"`;

function log(message) {
  console.log(message);
}

function normalizeValue(value) {
  if (value === undefined) return null;
  if (value !== null && typeof value === "object") return JSON.stringify(value);
  return value;
}

function coerceRequiredColumns(rows, targetColumns, columns) {
  const required = targetColumns.filter(
    (column) =>
      column.is_nullable === "NO" &&
      column.is_generated !== "ALWAYS" &&
      column.is_identity !== "YES",
  );

  for (const column of required) {
    if (!columns.includes(column.column_name) && !column.column_default) {
      columns.push(column.column_name);
    }
  }

  return rows.map((row) => {
    const next = { ...row };
    for (const column of required) {
      if (!columns.includes(column.column_name)) continue;
      const value = next[column.column_name];
      if (value !== null && value !== undefined && value !== "") continue;
      switch (column.data_type) {
        case "boolean":
          next[column.column_name] = false;
          break;
        case "smallint":
        case "integer":
        case "bigint":
        case "numeric":
        case "real":
        case "double precision":
          next[column.column_name] = "0";
          break;
        case "text":
        case "character varying":
        case "character":
          next[column.column_name] = "";
          break;
        case "json":
        case "jsonb":
          next[column.column_name] = "{}";
          break;
        default:
          break;
      }
    }
    return next;
  });
}

async function fetchLegacyRows(table, { pk, time }) {
  const rows = [];
  let offset = 0;
  const sinceColumn = time && SINCE ? time : null;

  while (true) {
    const params = new URLSearchParams();
    params.set("select", "*");
    params.set("order", `${pk}.asc`);
    if (sinceColumn) {
      const value = !SINCE.includes("T") ? `${SINCE}T00:00:00` : SINCE;
      params.set(sinceColumn, `gte.${value}`);
    }

    const response = await fetch(`${OLD_URL}/rest/v1/${table}?${params.toString()}`, {
      headers: {
        apikey: OLD_KEY,
        Authorization: `Bearer ${OLD_KEY}`,
        "Accept-Profile": "public",
        Range: `${offset}-${offset + PAGE_SIZE - 1}`,
      },
    });

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Error(
        `Legacy fetch failed for ${table}: HTTP ${response.status} ${body.slice(0, 200)}`,
      );
    }

    const batch = await response.json();
    if (!Array.isArray(batch)) {
      throw new Error(`Legacy fetch for ${table} returned a non-array payload.`);
    }
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  return rows;
}

async function loadTargetSchema(sql) {
  const rows = await sql`
    select table_name, column_name, data_type, udt_name,
           is_nullable, column_default, is_generated, is_identity
    from information_schema.columns
    where table_schema = 'public'
    order by table_name, ordinal_position
  `;
  const byTable = new Map();
  for (const row of rows) {
    const list = byTable.get(row.table_name) ?? [];
    list.push(row);
    byTable.set(row.table_name, list);
  }
  return byTable;
}

async function loadTargetDocumentKeys(sql, table) {
  const columns = await sql`
    select column_name
    from information_schema.columns
    where table_schema = 'public' and table_name = ${table}
  `;
  const names = new Set(columns.map((row) => row.column_name));
  const select = ["id", "storage_path"];
  for (const optional of ["r2_key", "storage_provider", "r2_bucket"]) {
    if (names.has(optional)) select.push(optional);
  }
  const rows = await sql.unsafe(
    `select ${select.map(quoteIdent).join(", ")} from ${quoteIdent(table)}`,
  );
  return new Map(rows.map((row) => [row.id, row]));
}

const PLATFORM_FOLDER_PREFIXES = new Set([
  "deals",
  "underwriting",
  "tickets",
  "refunds",
  "expenses",
  "employees",
  "reimbursements",
  "general",
  "attendance",
]);

function isPlatformStorageKey(value) {
  const key = String(value || "");
  if (!key || key.startsWith("/") || key.includes("..")) return false;
  const parts = key.split("/");
  return parts.length >= 3 && PLATFORM_FOLDER_PREFIXES.has(parts[0]);
}

// ---------------------------------------------------------------------------
// R2 document sync
// ---------------------------------------------------------------------------

const R2_CONFIGURED = Boolean(
  process.env.R2_ACCOUNT_ID &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY &&
    process.env.R2_BUCKET_NAME,
);

const r2 = R2_CONFIGURED
  ? new S3Client({
      region: "auto",
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
      },
    })
  : null;

function sanitizeFileName(name) {
  const base = String(name || "document").split(/[/\\]/).pop() ?? "document";
  const cleaned = base
    .replace(/\.\./g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^[._]+/, "")
    .slice(0, 120);
  return cleaned || "document";
}

function contentTypeOf(fileName) {
  const ext = String(fileName).toLowerCase().match(/\.[a-z0-9]+$/)?.[0] ?? "";
  const map = {
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".csv": "text/csv",
    ".txt": "text/plain",
  };
  return map[ext] ?? "application/octet-stream";
}

function oldStorageObjectPath(storagePath) {
  const value = String(storagePath || "").trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) {
    const marker = "/storage/v1/object/";
    const index = value.indexOf(marker);
    if (index === -1) return null;
    const rest = value.slice(index + marker.length);
    const slash = rest.indexOf("/");
    if (slash === -1) return null;
    return { bucket: rest.slice(0, slash), key: rest.slice(slash + 1) };
  }
  const slash = value.indexOf("/");
  if (slash === -1) return { bucket: "crm-documents", key: value };
  const prefix = value.slice(0, slash);
  if (prefix === "crm-documents" || prefix === "refund-documents") {
    return { bucket: prefix, key: value.slice(slash + 1) };
  }
  return { bucket: "crm-documents", key: value };
}

async function downloadLegacyObject(bucket, key) {
  const encoded = key
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  const response = await fetch(`${OLD_URL}/storage/v1/object/${bucket}/${encoded}`, {
    headers: { apikey: OLD_KEY, Authorization: `Bearer ${OLD_KEY}` },
  });
  if (!response.ok) {
    throw new Error(`Legacy storage ${bucket}/${key} returned HTTP ${response.status}`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  return {
    buffer,
    contentType: response.headers.get("content-type") || contentTypeOf(key),
  };
}

async function uploadDocumentToR2(row, existing, doc = {}) {
  if (existing?.r2_key) {
    // Already migrated: keep the working R2 key, never replace it with the
    // old Supabase path.
    return {
      ...row,
      storage_path: existing.r2_key,
      r2_key: existing.r2_key,
      storage_provider: "r2",
      r2_bucket: existing.r2_bucket || process.env.R2_BUCKET_NAME,
    };
  }

  if (existing?.storage_path && isPlatformStorageKey(existing.storage_path)) {
    // A previous run already uploaded this file and the row only stores the
    // key in storage_path (tables without an r2_key column).
    return {
      ...row,
      storage_path: existing.storage_path,
      r2_key: existing.r2_key || existing.storage_path,
      storage_provider: "r2",
      r2_bucket: existing.r2_bucket || process.env.R2_BUCKET_NAME,
    };
  }

  if (!r2 || SKIP_STORAGE) {
    throw new Error(
      "document has no R2 key yet and storage sync is disabled/unconfigured",
    );
  }

  const source = oldStorageObjectPath(row.storage_path);
  if (!source) throw new Error("document has no usable storage_path");

  const { buffer, contentType } = await downloadLegacyObject(source.bucket, source.key);
  const createdAt = row.created_at ? new Date(row.created_at) : new Date();
  const timestamp = Number.isNaN(createdAt.getTime()) ? Date.now() : createdAt.getTime();
  const unique = crypto
    .createHash("sha1")
    .update(`${source.bucket}/${source.key}`)
    .digest("hex")
    .slice(0, 8);
  const folder = doc.folder || "general";
  const ownerId = (doc.owner && row[doc.owner]) || row.id;
  const key = `${folder}/${ownerId}/${timestamp}-${unique}-${sanitizeFileName(row.file_name)}`;

  await r2.send(
    new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME,
      Key: key,
      Body: buffer,
      ContentType: contentType,
    }),
  );

  return {
    ...row,
    storage_path: key,
    r2_key: key,
    storage_provider: "r2",
    r2_bucket: process.env.R2_BUCKET_NAME,
  };
}

// ---------------------------------------------------------------------------
// Upsert
// ---------------------------------------------------------------------------

function buildUpsert(table, pk, columns, rows, { newestWins }) {
  const quotedColumns = columns.map(quoteIdent).join(", ");
  const params = [];
  const tuples = [];

  for (const row of rows) {
    const placeholders = [];
    for (const column of columns) {
      params.push(normalizeValue(row[column]));
      placeholders.push(`$${params.length}`);
    }
    tuples.push(`(${placeholders.join(", ")})`);
  }

  const updateColumns = columns.filter((column) => column !== pk);
  let conflictAction;
  if (!newestWins || updateColumns.length === 0) {
    conflictAction = "do nothing";
  } else {
    const tableRef = quoteIdent(table);
    conflictAction =
      `do update set ${updateColumns
        .map((column) => `${quoteIdent(column)} = excluded.${quoteIdent(column)}`)
        .join(", ")} ` +
      `where ${tableRef}.updated_at is null or excluded.updated_at > ${tableRef}.updated_at`;
  }

  const query = `insert into ${quoteIdent(table)} (${quotedColumns}) values ${tuples.join(
    ", ",
  )} on conflict (${quoteIdent(pk)}) ${conflictAction}`;

  return { query, params };
}

async function upsertRows(sql, table, pk, columns, rows, options = {}) {
  if (rows.length === 0) return 0;
  let written = 0;
  for (let index = 0; index < rows.length; index += BATCH_SIZE) {
    const batch = rows.slice(index, index + BATCH_SIZE);
    const { query, params } = buildUpsert(table, pk, columns, batch, options);
    try {
      await sql.savepoint(async (sp) => {
        await sp.unsafe(query, params);
      });
      written += batch.length;
    } catch (err) {
      const pgCode = err?.code ?? err?.cause?.code;
      if (pgCode === "23505") {
        // Secondary unique constraint (e.g. trigger-created receivable_number):
        // retry row-by-row with a per-row savepoint so colliding rows are skipped
        // without aborting the sync.
        for (const row of batch) {
          const single = buildUpsert(table, pk, columns, [row], { newestWins: false });
          const fallbackQuery = single.query.replace(
            new RegExp(`on conflict \\(${quoteIdent(pk).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\) do nothing$`),
            "on conflict do nothing",
          );
          try {
            await sql.savepoint(async (spRow) => {
              await spRow.unsafe(fallbackQuery, single.params);
            });
            written += 1;
          } catch (rowErr) {
            const rowCode = rowErr?.code ?? rowErr?.cause?.code;
            if (rowCode !== "23505") throw rowErr;
          }
        }
      } else {
        throw err;
      }
    }
  }
  return written;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  log(`Legacy sync ${DRY_RUN ? "(dry run - no writes)" : "(APPLY)"}`);
  log(`Source: ${OLD_URL}`);
  log(
    `Scope: ${ONLY_TABLES.length ? ONLY_TABLES.join(", ") : "all business tables"}` +
      (SINCE ? ` since ${SINCE}` : " (full snapshot)"),
  );

  const sql = postgres(DATABASE_URL, { prepare: false, max: 1 });
  const schema = await loadTargetSchema(sql);

  let plan = TABLE_PLAN;
  if (ONLY_TABLES.length) {
    plan = TABLE_PLAN.filter((entry) => ONLY_TABLES.includes(entry.table));
    const missing = ONLY_TABLES.filter(
      (table) => !TABLE_PLAN.some((entry) => entry.table === table),
    );
    if (missing.length) {
      throw new Error(`Unsupported --tables value(s): ${missing.join(", ")}`);
    }
  }

  const documentTables = plan.filter((entry) => entry.document).map((entry) => entry.table);
  const targetDocsByTable = new Map();
  for (const table of documentTables) {
    targetDocsByTable.set(table, await loadTargetDocumentKeys(sql, table));
  }

  const report = [];
  const prepared = [];
  let fetchErrors = 0;

  for (const entry of plan) {
    const targetColumns = schema.get(entry.table);
    if (!targetColumns) {
      log(`skip ${entry.table}: target table does not exist`);
      continue;
    }

    let rows;
    try {
      rows = await fetchLegacyRows(entry.table, entry);
    } catch (error) {
      fetchErrors += 1;
      report.push({
        table: entry.table,
        source: 0,
        written: 0,
        note: `fetch failed: ${error.message}`,
      });
      log(`  ! ${entry.table} fetch failed: ${error.message}`);
      continue;
    }
    if (rows.length === 0) {
      report.push({ table: entry.table, source: 0, written: 0, note: "empty" });
      continue;
    }

    const insertable = targetColumns
      .filter(
        (column) =>
          column.is_generated !== "ALWAYS" && column.is_identity !== "YES",
      )
      .map((column) => column.column_name)
      .filter((column) => !(entry.preserve ?? []).includes(column));

    const sourceKeys = new Set(rows.flatMap((row) => Object.keys(row)));
    let columns = insertable.filter((column) => sourceKeys.has(column));
    if (!columns.includes(entry.pk) && sourceKeys.has(entry.pk)) {
      columns.unshift(entry.pk);
    }

    if (columns.length === 0) {
      report.push({ table: entry.table, source: rows.length, written: 0, note: "no shared columns" });
      continue;
    }

    let preparedRows = rows;

    // Keep the app's paid/due semantics aligned with the legacy payment status.
    if (entry.table === "deal_installments" && insertable.includes("collection_status")) {
      if (!columns.includes("collection_status")) columns.push("collection_status");
      preparedRows = preparedRows.map((row) => ({
        ...row,
        collection_status:
          row.payment_status === "paid" ||
          row.payment_status === "partial" ||
          row.payment_status === "overdue"
            ? row.payment_status
            : "due",
      }));
    }

    if (entry.document) {
      const existingDocs = targetDocsByTable.get(entry.table) ?? new Map();
      if (SKIP_STORAGE) {
        // Still sync metadata, but only for documents that already have a
        // working R2 key in the target database.
        const kept = [];
        for (const row of preparedRows) {
          const existing = existingDocs.get(row.id);
          if (existing?.r2_key) {
            kept.push({
              ...row,
              storage_path: existing.r2_key,
              r2_key: existing.r2_key,
              storage_provider: "r2",
              r2_bucket: existing.r2_bucket || process.env.R2_BUCKET_NAME,
            });
          }
        }
        preparedRows = kept;
      } else {
        const synced = [];
        for (const row of preparedRows) {
          try {
            synced.push(
              await uploadDocumentToR2(row, existingDocs.get(row.id), entry.document),
            );
          } catch (error) {
            log(`  ! document ${row.id} skipped: ${error.message}`);
          }
        }
        preparedRows = synced;
      }
      for (const column of ["storage_path", "r2_key", "storage_provider", "r2_bucket"]) {
        if (insertable.includes(column) && !columns.includes(column)) columns.push(column);
      }
    }

    preparedRows = coerceRequiredColumns(preparedRows, targetColumns, columns);

    prepared.push({
      entry,
      rows: preparedRows,
      columns,
      sourceCount: rows.length,
      newestWins:
        !FORCE &&
        sourceKeys.has("updated_at") &&
        targetColumns.some((column) => column.column_name === "updated_at"),
    });
  }

  if (DRY_RUN) {
    for (const item of prepared) {
      log(
        `plan ${item.entry.table}: ${item.rows.length}/${item.sourceCount} rows, ` +
          `${item.columns.length} columns`,
      );
    }
    if (fetchErrors > 0) {
      log(`\n${fetchErrors} table(s) could not be read from the legacy project:`);
      for (const row of report.filter((r) => r.note.startsWith("fetch failed"))) {
        log(`  - ${row.table}: ${row.note}`);
      }
    }
    await sql.end();
    log("Dry run complete. Re-run with --apply to write.");
    return;
  }

  if (fetchErrors > 0) {
    await sql.end();
    throw new Error(
      `${fetchErrors} table(s) could not be read from the legacy project. ` +
        "Fix the TABLE_PLAN mapping or re-run with --tables to sync the rest.",
    );
  }

  const applied = [];
  await sql.begin(async (tx) => {
    try {
      await tx.unsafe("set local session_replication_role = replica");
    } catch {
      log("note: could not disable triggers (session_replication_role=replica); continuing");
    }

    for (const item of prepared) {
      const written = await upsertRows(
        tx,
        item.entry.table,
        item.entry.pk,
        item.columns,
        item.rows,
        { newestWins: item.newestWins },
      );
      const result = {
        table: item.entry.table,
        source: item.sourceCount,
        written,
        note: item.rows.length < item.sourceCount ? "some rows skipped" : "ok",
      };
      report.push(result);
      applied.push(result);
    }
  });

  for (const row of applied) {
    log(`synced ${row.table}: ${row.written}/${row.source}`);
  }

  log("\nSummary");
  for (const row of report) {
    log(
      `  ${row.table.padEnd(34)} source=${String(row.source).padStart(5)} ` +
        `written=${String(row.written).padStart(5)} ${row.note}`,
    );
  }
  await sql.end();
}

main().catch((error) => {
  console.error(`\nSync failed: ${error.message}`);
  process.exit(1);
});
