-- 0039: Email history log for deals
--
-- Equivalent to the Supabase baseline (20260710_*.sql section 6). Drizzle-only
-- databases need the table created here; existing databases keep their data.

CREATE TABLE IF NOT EXISTS public.email_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  invoice_id uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  recipient text NOT NULL,
  subject text NOT NULL,
  body text,
  sent_by uuid,
  status text NOT NULL DEFAULT 'sent',
  attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_history_deal
  ON public.email_history(deal_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_history_created
  ON public.email_history(created_at DESC);

GRANT SELECT, INSERT ON public.email_history TO authenticated;
GRANT ALL ON public.email_history TO service_role;

COMMENT ON TABLE public.email_history IS 'Outbound and manually logged client emails';

-- The Supabase baseline owns its policies; add them only for fresh databases.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'has_role'
  ) THEN
    EXECUTE 'ALTER TABLE public.email_history ENABLE ROW LEVEL SECURITY';
    BEGIN
      EXECUTE 'CREATE POLICY email_history_read ON public.email_history
        FOR SELECT TO authenticated USING (true)';
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      EXECUTE 'CREATE POLICY email_history_insert ON public.email_history
        FOR INSERT TO authenticated WITH CHECK (sent_by = auth.uid())';
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
