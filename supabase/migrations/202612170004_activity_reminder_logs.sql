-- Siloka Migration 0009: Track per-user H-1 reminder delivery to prevent duplicates
-- Enables automatic catch-up reminders for newly registered members or newly added WhatsApp numbers.

CREATE TABLE IF NOT EXISTS public.activity_reminder_logs (
  activity_id bigint NOT NULL REFERENCES public.activities(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (activity_id, user_id)
);

ALTER TABLE public.activity_reminder_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "activity_reminder_logs_admin_select"
  ON public.activity_reminder_logs
  FOR SELECT
  TO authenticated
  USING (private.is_admin());
