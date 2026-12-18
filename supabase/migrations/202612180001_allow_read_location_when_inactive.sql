-- Siloka Migration 0010: Allow deactivated users to still read geofence_settings and activities
-- Prevents map coordinates from falling back to default Jakarta pin while keeping attendance writes blocked.

DROP POLICY IF EXISTS "geofence_settings_select_authenticated" ON public.geofence_settings;
DROP POLICY IF EXISTS "geofence_settings_select_active_members" ON public.geofence_settings;
CREATE POLICY "geofence_settings_select_all_authenticated"
  ON public.geofence_settings
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "activities_select_active_members" ON public.activities;
CREATE POLICY "activities_select_all_authenticated"
  ON public.activities
  FOR SELECT
  TO authenticated
  USING (true);
