#!/usr/bin/env node
/**
 * Migration runner with a ledger.
 *
 * Why this exists: `drizzle/migrations/` had no `schema_migrations` table, two
 * files share the `0031_` prefix, and there was no way to tell which migrations
 * a database already had — so "works locally, feature missing on prod" was
 * unavoidable. This applies authored SQL in filename order, records each file
 * once, and refuses to guess.
 *
 * It never calls `drizzle-kit push`. Only the SQL files you wrote are executed.
 *
 * Usage:
 *   node scripts/db/migrate.mjs --dry-run            # list pending files
 *   node scripts/db/migrate.mjs                      # apply pending files
 *   node scripts/db/migrate.mjs --mark-applied 0032_crm_hrms_completion.sql
 *                                                    # record a file you applied
 *                                                    # by hand, without running it
 *   node scripts/db/migrate.mjs --mark-applied-through 0036_....sql
 *                                                    # backfill the ledger: mark
 *                                                    # every file up to and
 *                                                    # including this one as
 *                                                    # applied (no SQL executed);
 *                                                    # add --except a.sql,b.sql to
 *                                                    # leave known-pending files out
 *   node scripts/db/migrate.mjs --only 0037_x.sql    # apply just one file
 *
 * Edit `.env.local`, `.env` or the shell environment to point DATABASE_URL at a
 * direct (port 5432) connection when possible; the pooler works too, but DDL
 * through Supavisor is slower and more prone to timeouts.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";

const MIGRATIONS_DIR = path.join(process.cwd(), "drizzle", "migrations");
const DRY_RUN = process.argv.includes("--dry-run");
const markIndex = process.argv.indexOf("--mark-applied");
const MARK_APPLIED = markIndex >= 0 ? process.argv[markIndex + 1] : null;
const throughIndex = process.argv.indexOf("--mark-applied-through");
const MARK_THROUGH = throughIndex >= 0 ? process.argv[throughIndex + 1] : null;
const exceptIndex = process.argv.indexOf("--except");
const EXCEPT = new Set(
  exceptIndex >= 0 ? (process.argv[exceptIndex + 1] ?? "").split(",").map((s) => s.trim()) : [],
);
const onlyIndex = process.argv.indexOf("--only");
const ONLY = onlyIndex >= 0 ? process.argv[onlyIndex + 1] : null;

function readEnvFile(file) {
  if (!fs.existsSync(file)) return {};
  const out = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    out[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

const env = {
  ...readEnvFile(path.join(process.cwd(), ".env")),
  ...readEnvFile(path.join(process.cwd(), ".env.local")),
  ...process.env,
};

const databaseUrl = env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set (checked .env, .env.local and the environment).");
  process.exit(1);
}

const files = fs
  .readdirSync(MIGRATIONS_DIR)
  .filter((file) => file.endsWith(".sql"))
  .sort();

if (files.length === 0) {
  console.log("No .sql files in drizzle/migrations.");
  process.exit(0);
}

// Validate the selector flags before touching the database so a typo cannot
// silently fall through to "apply every pending file".
const throughLimit = MARK_THROUGH ? files.indexOf(MARK_THROUGH) : -1;
if (MARK_THROUGH && throughLimit < 0) {
  console.error(`--mark-applied-through: no such migration file: ${MARK_THROUGH}`);
  process.exit(1);
}
if (ONLY && !files.includes(ONLY)) {
  console.error(`--only: no such migration file: ${ONLY}`);
  process.exit(1);
}

// Duplicate numeric prefixes are legal but must be visible: two `0031_` files
// apply in alphabetical order, which is not necessarily the author's intent.
const prefixes = new Map();
for (const file of files) {
  const prefix = file.match(/^(\d+)/)?.[1];
  if (!prefix) continue;
  const list = prefixes.get(prefix) ?? [];
  list.push(file);
  prefixes.set(prefix, list);
}
for (const [prefix, list] of prefixes) {
  if (list.length > 1) {
    console.warn(`⚠ duplicate prefix ${prefix}: ${list.join(", ")}`);
  }
}

const sql = postgres(databaseUrl, {
  prepare: false,
  max: 1,
  onnotice: () => undefined,
});

try {
  await sql.unsafe(`
    create table if not exists schema_migrations (
      name text primary key,
      checksum text not null,
      applied_at timestamptz not null default now()
    )
  `);

  const applied = new Map(
    (await sql.unsafe("select name, checksum from schema_migrations")).map((row) => [
      row.name,
      row.checksum,
    ]),
  );

  let appliedCount = 0;
  let pendingCount = 0;

  for (const [fileIndex, file] of files.entries()) {
    const fullPath = path.join(MIGRATIONS_DIR, file);
    const body = fs.readFileSync(fullPath, "utf8");
    const checksum = crypto.createHash("sha256").update(body).digest("hex");

    if (applied.has(file)) {
      if (applied.get(file) !== checksum) {
        console.warn(`⚠ ${file} was applied but has changed since (checksum mismatch).`);
      }
      continue;
    }

    // `--only` applies exactly one named file and leaves the rest pending.
    if (ONLY && file !== ONLY) continue;

    if (MARK_APPLIED === file) {
      await sql.unsafe(
        "insert into schema_migrations (name, checksum) values ($1, $2) on conflict (name) do update set checksum = excluded.checksum",
        [file, checksum],
      );
      console.log(`marked applied (not executed): ${file}`);
      appliedCount += 1;
      continue;
    }

    // Historical catch-up: everything up to the cutoff was applied by hand
    // before the ledger existed. Only record it — never execute it.
    if (throughLimit >= 0 && fileIndex <= throughLimit && !EXCEPT.has(file)) {
      if (DRY_RUN) {
        console.log(`would mark applied: ${file}`);
        appliedCount += 1;
        continue;
      }
      await sql.unsafe(
        "insert into schema_migrations (name, checksum) values ($1, $2) on conflict (name) do update set checksum = excluded.checksum",
        [file, checksum],
      );
      console.log(`marked applied (not executed): ${file}`);
      appliedCount += 1;
      continue;
    }

    if (DRY_RUN) {
      console.log(`pending: ${file}`);
      pendingCount += 1;
      continue;
    }

    process.stdout.write(`applying ${file} ... `);
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx.unsafe("insert into schema_migrations (name, checksum) values ($1, $2)", [
        file,
        checksum,
      ]);
    });
    console.log("ok");
    appliedCount += 1;
  }

  if (MARK_APPLIED && !files.includes(MARK_APPLIED)) {
    console.error(`--mark-applied: no such migration file: ${MARK_APPLIED}`);
    process.exitCode = 1;
  }

  if (DRY_RUN) {
    console.log(`\n${pendingCount} pending, ${applied.size} already recorded.`);
  } else {
    console.log(`\n${appliedCount} applied, ${applied.size} previously recorded.`);
  }
} catch (err) {
  console.error("\nMigration failed:", err.message);
  console.error("Nothing after the failing file was applied. Fix the SQL and re-run.");
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
