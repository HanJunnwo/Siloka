-- Siloka Migration 0003: Simplify Agenda Acara, Daftar Anggota, and Pengaturan Sistem
-- Aligns database constraints & defaults with simplified Admin/User UI flows.

-- 1. Agenda Acara (activities):
--    end_time (Jam Selesai) is no longer required in the UI form.
ALTER TABLE public.activities
  ALTER COLUMN end_time DROP NOT NULL;

-- 2. Pengaturan Sistem (geofence_settings):
--    location_name, address, and work_end_time (Jam Pulang) were removed from UI forms.
ALTER TABLE public.geofence_settings
  ALTER COLUMN location_name DROP NOT NULL,
  ALTER COLUMN address DROP NOT NULL,
  ALTER COLUMN work_end_time DROP NOT NULL;

-- 3. Daftar Anggota (profiles):
--    Remove default 'Pemandu Wisata Umum' specialization and stop auto-generating DW-xxx guide_code.
ALTER TABLE public.profiles
  ALTER COLUMN specialization DROP DEFAULT;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_full_name text;
  v_phone text;
  v_guide_code text;
  v_avatar text;
BEGIN
  IF lower(COALESCE(NEW.email, '')) = 'siloka120@gmail.com' THEN
    v_role := 'admin';
  ELSE
    v_role := 'anggota';
  END IF;

  v_full_name := NULLIF(trim(COALESCE(
    NEW.raw_user_meta_data ->> 'full_name',
    NEW.raw_user_meta_data ->> 'name',
    ''
  )), '');
  IF v_full_name IS NULL THEN
    v_full_name := split_part(COALESCE(NEW.email, 'Anggota'), '@', 1);
  END IF;

  v_phone := NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'phone', '')), '');
  v_avatar := NULLIF(trim(COALESCE(
    NEW.raw_user_meta_data ->> 'avatar_url',
    NEW.raw_user_meta_data ->> 'picture',
    ''
  )), '');
  v_guide_code := NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'guide_code', '')), '');

  INSERT INTO public.profiles (id, email, full_name, phone, avatar_url, guide_code, role)
  VALUES (NEW.id, COALESCE(NEW.email, ''), v_full_name, v_phone, v_avatar, v_guide_code, v_role)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
