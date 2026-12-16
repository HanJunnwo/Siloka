-- Siloka Migration 0004: H-1 Email Reminder tracking for Agenda Acara
-- Tracks when H-1 reminder emails were sent and enables pg_cron + pg_net for daily scheduling.

ALTER TABLE public.activities
  ADD COLUMN IF NOT EXISTS reminder_h1_sent_at timestamptz;

CREATE INDEX IF NOT EXISTS activities_h1_reminder_idx
  ON public.activities (activity_date, reminder_h1_sent_at)
  WHERE status <> 'cancelled';

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
