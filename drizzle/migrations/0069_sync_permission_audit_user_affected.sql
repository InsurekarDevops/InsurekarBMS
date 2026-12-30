-- Bridge legacy permission_audit_log.user_affected and Drizzle target_user_id
ALTER TABLE public.permission_audit_log ADD COLUMN IF NOT EXISTS target_user_id UUID;
ALTER TABLE public.permission_audit_log ADD COLUMN IF NOT EXISTS details JSONB;
ALTER TABLE public.permission_audit_log ADD COLUMN IF NOT EXISTS user_affected UUID;

UPDATE public.permission_audit_log
SET user_affected = target_user_id
WHERE user_affected IS NULL AND target_user_id IS NOT NULL;

UPDATE public.permission_audit_log
SET target_user_id = user_affected
WHERE target_user_id IS NULL AND user_affected IS NOT NULL;

ALTER TABLE public.permission_audit_log ALTER COLUMN user_affected SET NOT NULL;
