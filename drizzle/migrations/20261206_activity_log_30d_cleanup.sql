-- Idempotent 30-day rolling retention cleanup for permission_audit_log
CREATE OR REPLACE FUNCTION public.purge_old_activity_logs()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  DELETE FROM public.permission_audit_log
  WHERE created_at < NOW() - INTERVAL '30 days';
END;
$$;

-- Schedule daily cleanup at 02:00 UTC if pg_cron is installed
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('purge_old_activity_logs_daily')
    WHERE EXISTS (
      SELECT 1 FROM cron.job WHERE jobname = 'purge_old_activity_logs_daily'
    );
    PERFORM cron.schedule(
      'purge_old_activity_logs_daily',
      '0 2 * * *',
      'SELECT public.purge_old_activity_logs();'
    );
  END IF;
END;
$$;
