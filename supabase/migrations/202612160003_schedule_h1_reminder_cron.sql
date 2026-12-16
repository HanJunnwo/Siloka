-- Siloka Migration 0005: Schedule daily H-1 email reminder via pg_cron + pg_net
-- Runs daily at 01:00 UTC (08:00 WIB) to remind members about tomorrow's agenda.

SELECT cron.unschedule('siloka-daily-h1-agenda-reminder')
WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'siloka-daily-h1-agenda-reminder'
);

SELECT cron.schedule(
  'siloka-daily-h1-agenda-reminder',
  '0 1 * * *',
  $$
  SELECT net.http_post(
    url := 'https://fmibdawmxnokcxyapped.supabase.co/functions/v1/send-agenda-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-pg-cron', 'siloka-daily-h1'
    ),
    body := '{}'::jsonb
  );
  $$
);
