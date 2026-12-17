# Production Data Migration → Next App (2026-12-17)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Next app database's test data with the real data from the old production Supabase project (`mutfrjlfzledlnzfzexq`), recreate all users in Clerk, and move production documents into R2 so every migrated deal/instalment/B2B document opens in the Next app.

**Architecture:** One-way, read-only export from old production over Supabase REST (service-role key) into local JSON in a temp folder; a single transactional wipe + load into the Next DB (`DATABASE_URL`); a Clerk Backend API reconcile (delete unwanted users, create/link the rest with temp passwords); a Storage→R2 mirror that rewrites document keys into the Next app's `deals/<dealId>/<file>` layout. No app feature code changes are expected — only operational scripts kept outside the repo in `C:\Users\M Nouman Attique\AppData\Local\Temp\insurekar-migration\`.

**Tech Stack:** Node 24 ESM scripts using existing repo deps (`postgres`, `@aws-sdk/client-s3`), Supabase REST/Storage + Clerk Backend API via `fetch`.

**Spec:** This conversation (2026-12-17). Source = **old production only** (`OLD_NEXT_PUBLIC_SUPABASE_URL` = `mutfrjlfzledlnzfzexq`, name `InsureKar-prod`); Lovable-updated project (`boyst…`) data is **not** migrated.

## Global Constraints

- **Never write to old production** — REST/Storage `GET`/`HEAD` only.
- **Source database:** `OLD_NEXT_PUBLIC_SUPABASE_URL` + `OLD_SUPABASE_SERVICE_ROLE_KEY` (service role, project `mutfrjlfzledlnzfzexq`).
- **Target database:** `DATABASE_URL` (project `tfpgxuivlrfjvnyyeoct`), single transaction loads with `SET LOCAL session_replication_role = replica` to preserve stored derived fields; no `drizzle-kit push`; one-off fixes are idempotent SQL in `drizzle/migrations/` even though none is expected.
- **Wipe rule:** delete ALL target business/test rows completely (no soft delete). Keep only `schema_migrations` and `app_settings` (preserve target's `company_commission_matrix`, verify the 3 prod values match).
- **Secrets:** never print keys/passwords to stdout, git, or chat; temp password list lives only in the temp dir.
- **No commits or pushes.** Keep repo clean (no diagnostic scripts left behind); the only repo change is this plan file.
- **History cutoff (last 30 days):** rows with `created_at >= now() - interval '30 days'` evaluated at runtime (on 2026-12-17 this is `2026-11-17`). Never include older rows.
- **Important activity filter:** last 30 days **and** (`module IN ('Deals','Policies','Accounts','Operations')` OR `action IN ('update','delete')`). Drops routine `Travel:insert`, `Documents:insert`, `Clients:insert`, `Tasks:insert` noise.
- **Audit logs:** `accounts_audit_log`, `permission_audit_log`, `task_activity` — last 30 days only.
- **Notifications:** migrate only last-30-day rows that map to the Next catalog (`reminder→renewal_reminder`, `approval→invoice_approval`, `manual→system`); generic `activity` bell noise is skipped (the Next catalog has no such type; 13,796 old rows).
- **Users/Clerk:** keep `nomiking0072012@gmail.com` (admin) and `operations@insurekar.pk` (admin). Delete every other existing Clerk user (includes `syedzainnn7860@gmail.com`, `haroon@insurekar.pk`, test DO/TL accounts). Import all 19 prod profiles keeping IDs; recreate Clerk accounts for all prod profile emails with generated temp passwords; link `profiles.clerk_user_id`. If the two explicitly deleted users should end up without a Clerk login, stop before recreating them.
- **R2:** delete old bucket objects, then upload production docs under Next layout keys `deals/<dealId>/<ts>-<8hex>-<safeName>` and rewrite `deal_documents.storage_path` / `r2_key` / `storage_provider='r2'` / `r2_bucket=<R2_BUCKET_NAME>` to match. Never keep old `payment-proofs/`/`b2b-receipts/` prefixes in DB rows: `isValidR2Key` rejects them (route would 400).
- **No money math changes** — rows are copied verbatim; only shape/keys/status columns are normalised.
- **Migration tooling location:** `%TEMP%\insurekar-migration\` (`scripts/`, `data\`, `backup\`, `clerk-passwords.csv`); delete scripts after verification, keep backups until user signs off.

---

## Recon Facts (as of 2026-12-17)

| Env | Project | Data |
|---|---|---|
| Next target | `tfpgxuivlrfjvnyyeoct` (`DATABASE_URL`) | Test only: 8 clients, 5 deals (`DEAL-001000…`, `IB-770559`), 7 profiles, 85 tables + 2 views, 4 `app_settings` rows |
| Old prod | `mutfrjlfzledlnzfzexq` (`OLD_*`) | 63 relations: 19 profiles/auth users, 6 teams, 7 lead sources, 19 insurers, 10 insurance types, 21 stages, 78 commission rates, 4 B2B takers, 275 clients, 294 deals, 43 deal policies, 24 deal instalments, 156 receivables + legacy installments, 157 invoices, 882 tax records, 225 payables, 727 deal docs, 3,029 travel rows / 93 postings / 579 transfers / 45 delivery statuses, 21 tasks, 22 task activity, 167 accounts audit, 45 permission audit, 7,273 activity log, 14,058 notifications, 53 expense categories, 2 expenses, 10 reimbursements, 1 payroll run, 340 user permissions, 10 user module permissions, 19 user roles, 32 underwriting templates, 31 ticket categories, 4 SLA settings |
| Storage | `crm-documents`, `refund-documents` buckets | `deal_documents.storage_path`: `payment-proofs/<userId>/<file>` ×708, `b2b-receipts/<userId>/<file>` ×19, zero full URLs; `doc_type`: `payment_receipt` 708, `b2b_commission_receipt` 19 |
| Schema diff | — | No prod-only tables. Only blocker column: `notifications` shape. Target-only cols are nullable/defaulted. Histories: activity ≥ cutoff 3,062 (important rule ≈1,331), audit 60/1/20, mappable notifications last-30d: reminder 3, approval 2 |
| Data quirks | — | Target `deal_installments.collection_status` default `'due'` (must mirror `payment_status`); old prod `installments` is legacy receivable schedule (target table exists, app ignores it — load for completeness, no mapping); `.env.local` has duplicate `SUPABASE_URL` (2nd = old prod); `DIRECT_URL` password is unencoded (use `DATABASE_URL` pooler); prod `deal_policies` count 43 |

**Key API facts**
- Next storage validator: `isValidR2Key(key)` requires prefix in `ALLOWED_FOLDERS` (`deals`, `underwriting`, `tickets`, `refunds`, `expenses`, `employees`…) and ≥3 path segments; Next deal docs use `deals/<dealId>/<timestamp>-<8hex>-<safeFileName>` with `storage_provider='r2'`, `r2_bucket=R2_BUCKET_NAME`.
- `/api/documents/file?dealDocumentId=<id>` loads `doc.r2Key || doc.storagePath` directly after deal-scope check, so rewritten `deals/<dealId>/…` keys work with no code change.
- Next notification catalog types: `renewal_reminder, renewal_due, deal_assigned, task_assigned, ticket_assigned, invoice_approval, sla_delay, system`; unique index `(user_id, type, entity_type, entity_id) WHERE entity_id IS NOT NULL`.
- Next profile link: `profiles.clerk_user_id` (unique index `idx_profiles_clerk_user_id`); `requireSession` resolves profile by Clerk user id; Clerk auth = `CLERK_SECRET_KEY` Backend API.

---

## Review Focus (most likely to bite a real user)

1. **Document 400s after migration** — legacy `payment-proofs/`/`b2b-receipts/` keys fail `isValidR2Key`; every loaded row must have `deals/<dealId>/…` in both `storage_path` and `r2_key` and an existing R2 object at that exact key.
2. **Paid instalments showing as due** — old rows lack `collection_status`; must mirror `payment_status` after load or Accounts totals will overstate pending.
3. **Inaccessible logins** — profiles without `clerk_user_id`, duplicate Clerk emails, wrong admin role, or missing two keep-admins locks everyone out.
4. **Orphaned/skipped business rows** — filtered logs must not break FKs; any nullable actor/assignee ID not present in profiles must be nulled and reported, never silently drop business rows.
5. **Leftover seed state / mixed ownership** — app_settings `company_commission_matrix` must survive wipe; target's test profiles (syed/haroon/test DO/TL) must not remain in DB or Clerk; old `.env.local` duplicate `SUPABASE_URL` must be resolved.

---

### Task 1: Pre-flight snapshot & backup

**Files (temp dir):**
- Create: `%TEMP%\insurekar-migration\scripts\00-snapshot.mjs`
- Output: `%TEMP%\insurekar-migration\backup\target-pre-wipe.json` (counts + app_settings + target profiles)

**Interfaces:**
- Produces: backup JSON with `appSettings` (all 4 rows), `targetProfiles` (keep `nomiking0072012@gmail.com` id/name and `operations@insurekar.pk` mapping), target table row counts; schema metadata for loader (`columns`, `generated`, `identity`, `fk` list).

- [ ] **Step 1: Write snapshot script** — connect `postgres(env.DATABASE_URL, { prepare:false })`; dump `app_settings`; dump target profiles/roles for both keep emails (redact keys/passwords); query `information_schema.columns` (all public tables → column names, is_generated, column_default, is_nullable, identity) and `pg_constraint` FKs; count every public base table (`pg_stat_user_tables` or `count(*)`); save JSON backup.
- [ ] **Step 2: Run** `node "%TEMP%\insurekar-migration\scripts\00-snapshot.mjs"` — expect: `tables=85`, `app_settings=4`, keep rows found for both admin emails, prod reachability `HEAD` counts OK for all tables.
- [ ] **Step 3: Preflight assertions** — verify target has NO real business data (clients=8, deals=5, profiles=7); capture `company_commission_matrix` value and confirm prod app_settings 3 values match target (`13/17/9`).

### Task 2: Export & filter production dataset

**Files:**
- Create: `%TEMP%\insurekar-migration\scripts\10-export.mjs`
- Output: `%TEMP%\insurekar-migration\data\*.json` + `manifest.json` (table → exported count, filters applied, computed cutoff string in PKT)

**Interfaces:**
- Consumes: REST service key; Task 1 schema metadata.
- Produces: JSON rows filtered/mapped per Global Constraints; `manifest.json` for post-load comparison.

- [ ] **Step 1: Define runtime cutoff** — `cutoff = new Date(Date.now() - 30*864e5)` as PKT date (`YYYY-MM-DD`) + ISO timestamp; all filters use `created_at >= cutoffIso` (or date column as available).
- [ ] **Step 2: Export full business tables** — every prod table with rows except those with filters below and `app_settings`/`notifications` special handling. Include legacy `installments` as-is; include `deal_stage_history`, `email_history` (0 skip), `tickets`/`ticket_attachments` (0), `underwriting_documents/requests/activity` (0), all reference tables (`teams`, `profiles`, `user_roles`, `user_permissions`, `user_module_permissions`, `user_targets`, `company_commission_rates`, `currency_rates`/etc.). Page via `Range`/offset 1000; retry on `ECONNRESET` (3×).
- [ ] **Step 3: Filter histories** — export:
  - `activity_log` where cutoff applies AND (`module IN ('Deals','Policies','Accounts','Operations')` OR `action IN ('update','delete')`) — use PostgREST `and=(created_at.gte.<cutoff>,or(module.in.(Deals,Policies,Accounts,Operations),action.in.(update,delete)))`.
  - `accounts_audit_log`, `permission_audit_log`, `task_activity`: `created_at >= cutoff`.
  - Log counts in manifest; assert last-30d subsets ≤ totals (activity ≤ 3,062, accounts ≤ 60, permission ≤1 at 12-17, task ≤20).
- [ ] **Step 4: Transform notifications** — query `kind IN (reminder,approval,manual)` + `created_at >= cutoff`; map: `reminder→renewal_reminder`, `approval→invoice_approval`, `manual→system`, keep `id,user_id,title`; `body=message`; `entity_type`, `entity_id`; `actor_id=created_by`; `notify_on=created_at::date PKT`; `read_at=is_read?created_at:null`; `created_at` same. Drop rows whose `user_id` not in prod profiles; dedupe in JS by `(user_id,type,entity_type,entity_id)` keeping latest when `entity_id` not null. Assert transformed count ≤ ~10 and every `type` is in `NOTIFICATION_TYPES` list.
- [ ] **Step 5: Profile/auth reconciliation check** — compare prod `profiles` emails (19) with old auth admin user emails (19) — report any mismatches/missing (if a profile email lacks a Clerk-source auth user, still create Clerk from profile email). Record prod roles for `operations@insurekar.pk` (assert admin or add admin in post-load step).
- [ ] **Step 6: Verify export** — manifest has every prod nonzero table (plus filtered ones with 0 allowed); check no authored UUID duplicates; confirm storage paths collected (727) for Task 6; run `node 10-export.mjs`, expect no errors and manifest printed.

### Task 3: Wipe target DB (keep schema + app_settings)

**Files:** `%TEMP%\insurekar-migration\scripts\20-wipe.mjs`

**Interfaces:**
- Consumes: Task 1 backup JSON.
- Produces: empty business tables + restored `app_settings`.

- [ ] **Step 1: Write wipe script** — one transaction: `SELECT` app_settings into memory (4 rows); `DO` block / dynamic SQL: `TRUNCATE TABLE <all public ordinary tables except schema_migrations and app_settings> RESTART IDENTITY CASCADE`; delete all app_settings then re-insert captured 4 rows (restores `company_commission_matrix`); commit.
- [ ] **Step 2: Run & verify** — query every public base table count: all 0 except `schema_migrations` (1) and `app_settings` (4); confirm `trg`/views/migrations untouched; confirm `app_settings.company_commission_matrix` byte-identical to Task 1 backup; tables still 85. On any error, transaction rolls back (target untouched).

### Task 4: Load production rows + reconcile

**Files:** `%TEMP%\insurekar-migration\scripts\30-load.mjs`

**Interfaces:**
- Consumes: Task 2 JSON + manifest + Task 1 schema metadata.
- Produces: populated Next DB + `%TEMP%\insurekar-migration\data\load-report.json` (loaded counts, reconciliations, orphan fixes).

- [ ] **Step 1: Build loader** — single transaction on `DATABASE_URL` (pooler, `prepare:false`):
  1. `SET LOCAL session_replication_role = replica;`
  2. Insert tables in `manifest` order (reference/auth tables first: teams → profiles → user_roles → user_permissions → user_module_permissions → insurance_companies/insurance_types/lead_sources/deal_stages/expense_categories/ticket_categories/etc. → clients → deals → deal_policies → deal_installments → deal_stage_history → travel_postings/rows/transfers/delivery → receivables → legacy installments → payables → invoices → tax_records → expenses → reimbursements → payroll_runs → tasks → task_activity → underwriting templates → deal_documents → accounts_audit_log → permission_audit_log → activity_log → notifications → user_targets).
  3. For each table, project each JSON row onto target columns only (skip generated/identity columns; omit absent keys so defaults apply). Batch inserts of 200 rows using parameterised `sql` fragments. Empty tables skipped.
  4. `SET LOCAL session_replication_role = default` before commit (local anyway).
  5. Row-by-row error reporting table/row id on failure; transaction rolls back.
- [ ] **Step 2: Post-load SQL normalisation (same tx or immediate next idempotent tx)**:
  - `UPDATE deal_installments SET collection_status = payment_status WHERE collection_status IS DISTINCT FROM payment_status;` (verify allowed enum values first — prod statuses `paid/partial/due/overdue`; if enum differs map `pending→due`).
  - Null out orphaned nullable actor/assignee IDs from filtered logs/tasks if any FK would fail (check before commit; report counts).
  - Verify `profiles` count = 20? No — 19 prod (+ nomiking added in Task 5).
- [ ] **Step 3: Integrity verification immediately after commit**:
  - Per-table `count(*)` = manifest count for every exported table (assert exact; print table).
  - FK orphan query over every FK in `pg_constraint` (`NOT EXISTS` check) = 0 for all; checks constraints intact; `ANALYZE`.
  - Spot totals compare prod REST sums vs target SQL: `clients=275`, `deals=294`, receivables sum `total_amount/paid_amount/outstanding_amount`, invoices total, deal_installments sum amount/paid, tax total, travel_posting_rows=3,029, deal_documents=727, profiles=19, teams=6. Any mismatch → roll back/stop.
- [ ] **Step 4: Legacy `installments`** loaded (156) even though app ignores it; no mapping to `deal_installments`; confirm `deal_installments` = 24 rows copied with `gross_premium/net_premium/...` intact (present in prod).

### Task 5: Clerk reconcile + admin keepers

**Files:** `%TEMP%\insurekar-migration\scripts\40-clerk.mjs` (output `%TEMP%\insurekar-migration\clerk-passwords.csv`)

**Interfaces:**
- Consumes: `CLERK_SECRET_KEY`, `profiles` table (19 prod), Task 1 backup (nomiking profile id + clerk_user_id), Clerk Backend API `GET/POST/DELETE /v1/users`, `POST /v1/users/{id}/...`.
- Produces: every profile has `clerk_user_id`; admins = nomiking + operations; passwords file (not in repo).

- [ ] **Step 1: Snapshot Clerk users** — list all Clerk users (paginate); write names/emails/ids to `%TEMP%\insurekar-migration\backup\clerk-before.json`. Keepers = emails `{nomiking0072012@gmail.com, operations@insurekar.pk}` (existing ids captured). Delete every other Clerk user via `DELETE /v1/users/{id}` (this removes syedzainnn7860@, haroon@, test DO/TL — confirm deletion one by one, log 200/ok).
- [ ] **Step 2: Restore keepers in DB**:
  - Re-insert `nomiking0072012@gmail.com` profile from backup with original id (`89784ee3-b271-4bdc-875e-d1ebd795d5fb`), full name `Muhammad Nouman Attique`, `clerk_user_id` = kept Clerk id, team null; insert `user_roles` admin (check existing column shape) and any permission rows needed (matching admin defaults).
  - Prod `operations@insurekar.pk` profile already loaded from prod (`68d4249a-…`); ensure `user_roles` role `admin`; link its `clerk_user_id` to kept operations Clerk user id.
- [ ] **Step 3: Create remaining Clerk users** — for each profile (19 prod + nomiking) with no `clerk_user_id`:
  - Split `full_name` into first/last; `POST https://api.clerk.com/v1/users` with `email_address: [email]`, `first_name`, `last_name`, `password` = generated 16-char temp (crypto: upper+lower+digit+symbol), `skip_password_checks` not needed; handle existing-email conflict by looking up & reusing clerk id; write `email,tempPassword` row to `clerk-passwords.csv` (never log values).
  - `UPDATE profiles SET clerk_user_id = $id WHERE id = $profileId`; handle unique conflict by stopping.
- [ ] **Step 4: Verify** — SQL: `count(*) WHERE clerk_user_id IS NULL` = 0; duplicate clerk ids = 0; profile-clerk email match check 100%; `user_roles` role admin count includes both keepers; delete temp users confirmation; print summary (counts only, not passwords) and file path for the user.
- [ ] **Step 5: Flagged decision** — if user confirms syed/haroon should NOT have Clerk logins, skip creating them in Step 3 and leave their imported profiles unlinked (default per this plan: all profiles get logins).

### Task 6: R2 replacement + document rewrite

**Files:** `%TEMP%\insurekar-migration\scripts\50-storage.mjs`

**Interfaces:**
- Consumes: env `R2_ACCOUNT_ID/ACCESS_KEY_ID/SECRET_ACCESS_KEY/BUCKET_NAME` + `@aws-sdk/client-s3`; Supabase Storage `GET /storage/v1/object/{bucket}/{key}` (service key); DB `deal_documents` rows; Task 2 exported rows.
- Produces: clean R2 bucket containing every prod document under new key; DB `deal_documents` rows updated to `deals/<dealId>/…`.

- [ ] **Step 1: Backup & clear existing R2** — `ListObjectsV2` (paginated) all objects in `R2_BUCKET_NAME` → save keys manifest in backup dir; `DeleteObjects` (batches of 1000) every object; verify bucket empty. (Delete existing test docs only — confirm `R2_BUCKET_NAME` matches `insurekarbms`.)
- [ ] **Step 2: Download & upload prod documents** — for each of 727 `deal_documents` where `storage_path` starts `payment-proofs/` or `b2b-receipts/`:
  - source bucket = `crm-documents` (verify object exists; for any `refund-documents` objects from `refund_documents` table or bucket listing, mirror similarly).
  - new key = `deals/${deal_id}/${Date.now()}-${randomBytes(4).hex}-${sanitize(file_name)}` — deterministic timestamp from original doc `created_at` epoch so reruns don't duplicate; ensure sanitized filename matches Next `sanitizeFileName` rules (no path separators/spaces valid; URL-safe).
  - GET object with `Authorization: Bearer <service key>` + `apikey`; infer content-type; PutObject to R2 with ContentType; on failure retry 3× and record.
  - update DB in the same loop or batch after uploads: `UPDATE deal_documents SET storage_path=$newKey, r2_key=$newKey, storage_provider='r2', r2_bucket=$bucket WHERE id=$id` (only for successfully uploaded rows).
  - Log progress count (no secrets).
- [ ] **Step 3: Verify** — SQL `deal_documents` live rows: `r2_key = storage_path`, prefix `deals/<dealId>/`, `storage_provider='r2'`; count=727; ListObjectsV2 count equals DB count + (any refund/other bucket files mirrored); `HeadObject` each DB key succeeds; sample-check 5 keys with matching byte sizes vs Supabase HEAD; validate `parseAttachmentKey(key)` yields `{folder:'deals', entityId: dealId}` and `isValidR2Key(key)` true (run node import of compiled TS via tsx? use `npx tsx -e` or verify regex manually; route test is optional smoke).
- [ ] **Step 4: Note refund bucket** — if `refund-documents` has objects but `refund_documents` table = 0, report count & mirror under `refunds/<refundId>/...` if recoverable, else list them for user.

### Task 7: End-to-end verification, env cleanup, report

**Files:** `%TEMP%\insurekar-migration\scripts\90-verify.mjs`; edit `.env.local` (single `SUPABASE_URL`).

- [ ] **Step 1: Full verification script** — re-run count parity + FK orphans + storage key check + Clerk link completeness; query smoke aggregates (dashboard totals: won gross/net/tagged, receivables outstanding, pending installments = sum(amount-paid)); print side-by-side prod REST vs target SQL for key sums (read-only, tolerance `0.01`).
- [ ] **Step 2: App sanity** — `npx tsc --noEmit`, `npx vitest run --dir src`, `npx eslint` on changed files (none expected); if version mismatch appeared (e.g., missing schema for a column), create `drizzle/migrations/0012_production_migration_fixes.sql` idempotent SQL (`ADD COLUMN IF NOT EXISTS`, backfill) and apply directly, never `drizzle-kit push`.
- [ ] **Step 3: `.env.local` cleanup** — remove duplicate old `SUPABASE_URL` entry (keep new-project URL; all prod paths are relative so legacy URL fallback unused); keep `OLD_*` keys for reference; validate app starts/builds with env (no secrets output).
- [ ] **Step 4: Cleanup** — delete `%TEMP%\insurekar-migration\scripts\`, keep `backup/`, `data/`, `clerk-passwords.csv`; confirm `git status` has only the plan file (untracked) and no migration scripts in repo.
- [ ] **Step 5: Report** — per-table counts imported vs skipped (filtered counts), Clerk users created/deleted, temp password file path (not contents), R2 uploaded/deleted counts, any orphans nulled, any unresolved items (e.g., refund bucket files), and next steps (sign in with temp passwords, reset from Clerk dashboard).

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-12-17-production-data-migration.md`. Please review the plan. Does it capture what you want, and which approach should we use?

- **Native** (recommended — the tasks are strictly sequential operations on the same DBs/Clerk/R2; fresh subagents would add handoff risk with no parallel gain): I execute each task in order myself, verifying counts after each.
- **Subagent-driven** — a fresh subagent per task + review before the next.

Also confirm one flagged item before I start: after deleting `syedzainnn7860@gmail.com` and `haroon@insurekar.pk` from Clerk, should their prod profiles get **new Clerk accounts with temp passwords like everyone else** (current plan default), or stay imported without Clerk login?
