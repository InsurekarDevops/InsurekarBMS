-- Add 'operation' and 'accounts' roles to public.app_role enum.
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'operation';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'accounts';
