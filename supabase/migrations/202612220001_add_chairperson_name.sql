-- Add chairperson_name column to geofence_settings for PDF export signature
alter table public.geofence_settings
  add column if not exists chairperson_name text not null default '';
