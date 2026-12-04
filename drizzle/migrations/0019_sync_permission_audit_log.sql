-- Sync permission_audit_log columns with Drizzle schema (src/db/schema/support.ts)
ALTER TABLE public.permission_audit_log ADD COLUMN IF NOT EXISTS target_user_id UUID;
ALTER TABLE public.permission_audit_log ADD COLUMN IF NOT EXISTS details JSONB;
