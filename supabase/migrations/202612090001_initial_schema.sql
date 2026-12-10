-- Siloka: Aplikasi Presensi Tour Guide Dharma Wanita
-- Initial Schema, RLS Policies, Triggers, RPCs, and Storage Buckets

-- 1. Private schema for SECURITY DEFINER helpers (not exposed via Data API)
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

-- 2. Tables
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text NOT NULL,
  guide_code text,
  phone text,
  specialization text DEFAULT 'Pemandu Wisata Umum',
  avatar_url text,
  role text NOT NULL DEFAULT 'anggota' CHECK (role IN ('admin', 'anggota')),
  is_active boolean NOT NULL DEFAULT true,
  face_descriptor double precision[],
  face_photo_url text,
  face_enrolled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.geofence_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  location_name text NOT NULL DEFAULT 'Sekretariat Dharma Wanita',
  address text NOT NULL DEFAULT 'Jl. Merdeka Selatan No. 1, Jakarta Pusat',
  latitude double precision NOT NULL DEFAULT -6.175392,
  longitude double precision NOT NULL DEFAULT 106.827153,
  radius_meters integer NOT NULL DEFAULT 100 CHECK (radius_meters BETWEEN 10 AND 10000),
  face_match_threshold double precision NOT NULL DEFAULT 0.52 CHECK (face_match_threshold BETWEEN 0.25 AND 0.85),
  work_start_time time NOT NULL DEFAULT '08:00:00',
  work_end_time time NOT NULL DEFAULT '16:00:00',
  late_tolerance_minutes integer NOT NULL DEFAULT 15 CHECK (late_tolerance_minutes BETWEEN 0 AND 240),
  require_face_match boolean NOT NULL DEFAULT true,
  require_geofence boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.activities (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title text NOT NULL,
  description text,
  category text NOT NULL DEFAULT 'Pemanduan Wisata' CHECK (
    category IN ('Pemanduan Wisata', 'Kunjungan Tamu', 'Rapat Dharma Wanita', 'Pelatihan', 'Lainnya')
  ),
  activity_date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  location_note text,
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'ongoing', 'completed', 'cancelled')),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.attendances (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  activity_id bigint REFERENCES public.activities(id) ON DELETE SET NULL,
  attendance_date date NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Jakarta')::date),
  status text NOT NULL DEFAULT 'hadir' CHECK (status IN ('hadir', 'terlambat', 'izin', 'sakit')),
  check_in_at timestamptz,
  check_in_photo_path text,
  check_in_lat double precision,
  check_in_lng double precision,
  check_in_distance_m double precision,
  check_in_face_similarity double precision,
  check_out_at timestamptz,
  check_out_photo_path text,
  check_out_lat double precision,
  check_out_lng double precision,
  check_out_distance_m double precision,
  check_out_face_similarity double precision,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Seed single-row geofence configuration
INSERT INTO public.geofence_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- 3. Indexes
CREATE INDEX IF NOT EXISTS profiles_role_idx ON public.profiles (role);
CREATE INDEX IF NOT EXISTS profiles_is_active_idx ON public.profiles (is_active);
CREATE INDEX IF NOT EXISTS geofence_settings_updated_by_idx ON public.geofence_settings (updated_by);
CREATE INDEX IF NOT EXISTS activities_date_idx ON public.activities (activity_date DESC, start_time);
CREATE INDEX IF NOT EXISTS activities_created_by_idx ON public.activities (created_by);
CREATE INDEX IF NOT EXISTS attendances_user_id_date_idx ON public.attendances (user_id, attendance_date DESC);
CREATE INDEX IF NOT EXISTS attendances_activity_id_idx ON public.attendances (activity_id);
CREATE INDEX IF NOT EXISTS attendances_date_idx ON public.attendances (attendance_date DESC);
CREATE UNIQUE INDEX IF NOT EXISTS attendances_user_date_activity_uidx
  ON public.attendances (user_id, attendance_date, COALESCE(activity_id, 0));

-- 4. Helper functions in private schema
CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND role = 'admin'
      AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION private.is_active_member()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION private.haversine_meters(
  lat1 double precision,
  lon1 double precision,
  lat2 double precision,
  lon2 double precision
)
RETURNS double precision
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT 6371000.0 * 2.0 * asin(
    sqrt(
      least(
        1.0,
        power(sin(radians(lat2 - lat1) / 2.0), 2)
        + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lon2 - lon1) / 2.0), 2)
      )
    )
  );
$$;

REVOKE ALL ON FUNCTION private.is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_active_member() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.haversine_meters(double precision, double precision, double precision, double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_active_member() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.haversine_meters(double precision, double precision, double precision, double precision) TO authenticated, service_role;

-- 5. Triggers
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_set_updated_at ON public.profiles;
CREATE TRIGGER profiles_set_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS geofence_settings_set_updated_at ON public.geofence_settings;
CREATE TRIGGER geofence_settings_set_updated_at
  BEFORE UPDATE ON public.geofence_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS activities_set_updated_at ON public.activities;
CREATE TRIGGER activities_set_updated_at
  BEFORE UPDATE ON public.activities
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS attendances_set_updated_at ON public.attendances;
CREATE TRIGGER attendances_set_updated_at
  BEFORE UPDATE ON public.attendances
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Auto-create profile on auth.users signup; first user becomes admin
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_count integer;
  v_full_name text;
  v_phone text;
  v_guide_code text;
BEGIN
  PERFORM pg_advisory_xact_lock(918273645);

  SELECT count(*) INTO v_count FROM public.profiles;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE role = 'admin') THEN
    v_role := 'admin';
  ELSE
    v_role := 'anggota';
  END IF;

  v_full_name := NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')), '');
  IF v_full_name IS NULL THEN
    v_full_name := split_part(COALESCE(NEW.email, 'Anggota'), '@', 1);
  END IF;

  v_phone := NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'phone', '')), '');
  v_guide_code := NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'guide_code', '')), '');
  IF v_guide_code IS NULL THEN
    v_guide_code := 'DW-' || lpad((v_count + 1)::text, 3, '0');
  END IF;

  INSERT INTO public.profiles (id, email, full_name, phone, guide_code, role)
  VALUES (NEW.id, COALESCE(NEW.email, ''), v_full_name, v_phone, v_guide_code, v_role)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Prevent non-admin users from changing their own role or active status
CREATE OR REPLACE FUNCTION public.guard_profile_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL AND NOT private.is_admin() THEN
    IF NEW.role IS DISTINCT FROM OLD.role OR NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      RAISE EXCEPTION 'Hanya Admin/Ketua yang dapat mengubah role atau status aktif anggota.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_guard_update ON public.profiles;
CREATE TRIGGER profiles_guard_update
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_update();

-- Enforce geofence radius on direct table writes for non-admins as defense-in-depth
CREATE OR REPLACE FUNCTION public.guard_attendance_geofence()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_settings public.geofence_settings;
  v_dist double precision;
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL AND NOT private.is_admin() THEN
    SELECT * INTO v_settings FROM public.geofence_settings WHERE id = 1;

    IF TG_OP = 'INSERT' AND NEW.status IN ('hadir', 'terlambat') THEN
      IF NEW.check_in_lat IS NULL OR NEW.check_in_lng IS NULL THEN
        RAISE EXCEPTION 'Koordinat GPS check-in wajib diisi.';
      END IF;
      v_dist := private.haversine_meters(NEW.check_in_lat, NEW.check_in_lng, v_settings.latitude, v_settings.longitude);
      NEW.check_in_distance_m := round(v_dist::numeric, 2)::double precision;
      IF v_settings.require_geofence AND v_dist > v_settings.radius_meters THEN
        RAISE EXCEPTION 'Lokasi check-in berada di luar radius geofence (% m > % m).',
          round(v_dist)::text, v_settings.radius_meters::text;
      END IF;
    END IF;

    IF TG_OP = 'UPDATE' AND NEW.check_out_at IS NOT NULL AND OLD.check_out_at IS NULL THEN
      IF NEW.check_out_lat IS NULL OR NEW.check_out_lng IS NULL THEN
        RAISE EXCEPTION 'Koordinat GPS check-out wajib diisi.';
      END IF;
      v_dist := private.haversine_meters(NEW.check_out_lat, NEW.check_out_lng, v_settings.latitude, v_settings.longitude);
      NEW.check_out_distance_m := round(v_dist::numeric, 2)::double precision;
      IF v_settings.require_geofence AND v_dist > v_settings.radius_meters THEN
        RAISE EXCEPTION 'Lokasi check-out berada di luar radius geofence (% m > % m).',
          round(v_dist)::text, v_settings.radius_meters::text;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS attendances_guard_geofence ON public.attendances;
CREATE TRIGGER attendances_guard_geofence
  BEFORE INSERT OR UPDATE ON public.attendances
  FOR EACH ROW EXECUTE FUNCTION public.guard_attendance_geofence();

-- 6. Server-validated Check-In & Check-Out RPCs
CREATE OR REPLACE FUNCTION public.submit_check_in(
  p_activity_id bigint DEFAULT NULL,
  p_lat double precision DEFAULT NULL,
  p_lng double precision DEFAULT NULL,
  p_photo_path text DEFAULT NULL,
  p_face_similarity double precision DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS public.attendances
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_profile public.profiles;
  v_settings public.geofence_settings;
  v_activity public.activities;
  v_distance double precision;
  v_today date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_now_time time := (now() AT TIME ZONE 'Asia/Jakarta')::time;
  v_ref_start time;
  v_status text := 'hadir';
  v_result public.attendances;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sesi login tidak valid. Silakan masuk kembali.';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
  IF NOT FOUND OR NOT v_profile.is_active THEN
    RAISE EXCEPTION 'Akun Anda belum aktif. Hubungi Admin/Ketua Dharma Wanita.';
  END IF;

  SELECT * INTO v_settings FROM public.geofence_settings WHERE id = 1;

  IF v_settings.require_face_match THEN
    IF v_profile.face_descriptor IS NULL OR array_length(v_profile.face_descriptor, 1) IS NULL THEN
      RAISE EXCEPTION 'Wajah biometrik belum terdaftar. Silakan daftarkan wajah di menu Daftar Wajah.';
    END IF;
    IF p_face_similarity IS NULL OR p_face_similarity <= 0 THEN
      RAISE EXCEPTION 'Verifikasi wajah diperlukan untuk melakukan presensi.';
    END IF;
  END IF;

  IF p_lat IS NULL OR p_lng IS NULL THEN
    RAISE EXCEPTION 'Koordinat GPS tidak ditemukan. Pastikan izin lokasi aktif.';
  END IF;

  v_distance := private.haversine_meters(p_lat, p_lng, v_settings.latitude, v_settings.longitude);

  IF v_settings.require_geofence AND v_distance > v_settings.radius_meters THEN
    RAISE EXCEPTION 'Anda berada di luar radius lokasi (% m dari maksimal % m).',
      round(v_distance)::text, v_settings.radius_meters::text;
  END IF;

  IF p_photo_path IS NULL OR length(trim(p_photo_path)) = 0 THEN
    RAISE EXCEPTION 'Foto selfie presensi wajib diambil.';
  END IF;

  v_ref_start := v_settings.work_start_time;
  IF p_activity_id IS NOT NULL THEN
    SELECT * INTO v_activity FROM public.activities WHERE id = p_activity_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Agenda kegiatan tidak ditemukan.';
    END IF;
    v_ref_start := v_activity.start_time;
  END IF;

  IF v_now_time > (v_ref_start + (v_settings.late_tolerance_minutes || ' minutes')::interval) THEN
    v_status := 'terlambat';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.attendances
    WHERE user_id = v_uid
      AND attendance_date = v_today
      AND COALESCE(activity_id, 0) = COALESCE(p_activity_id, 0)
  ) THEN
    RAISE EXCEPTION 'Anda sudah melakukan check-in untuk agenda/hari ini.';
  END IF;

  INSERT INTO public.attendances (
    user_id,
    activity_id,
    attendance_date,
    status,
    check_in_at,
    check_in_photo_path,
    check_in_lat,
    check_in_lng,
    check_in_distance_m,
    check_in_face_similarity,
    notes
  )
  VALUES (
    v_uid,
    p_activity_id,
    v_today,
    v_status,
    now(),
    p_photo_path,
    p_lat,
    p_lng,
    round(v_distance::numeric, 2)::double precision,
    p_face_similarity,
    NULLIF(trim(COALESCE(p_notes, '')), '')
  )
  RETURNING * INTO v_result;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_check_out(
  p_attendance_id bigint,
  p_lat double precision DEFAULT NULL,
  p_lng double precision DEFAULT NULL,
  p_photo_path text DEFAULT NULL,
  p_face_similarity double precision DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS public.attendances
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_profile public.profiles;
  v_settings public.geofence_settings;
  v_att public.attendances;
  v_distance double precision;
  v_result public.attendances;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sesi login tidak valid. Silakan masuk kembali.';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
  IF NOT FOUND OR NOT v_profile.is_active THEN
    RAISE EXCEPTION 'Akun Anda belum aktif.';
  END IF;

  SELECT * INTO v_att FROM public.attendances WHERE id = p_attendance_id AND user_id = v_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data check-in tidak ditemukan.';
  END IF;
  IF v_att.check_out_at IS NOT NULL THEN
    RAISE EXCEPTION 'Anda sudah melakukan check-out untuk presensi ini.';
  END IF;

  SELECT * INTO v_settings FROM public.geofence_settings WHERE id = 1;

  IF v_settings.require_face_match THEN
    IF v_profile.face_descriptor IS NULL OR array_length(v_profile.face_descriptor, 1) IS NULL THEN
      RAISE EXCEPTION 'Wajah biometrik belum terdaftar.';
    END IF;
    IF p_face_similarity IS NULL OR p_face_similarity <= 0 THEN
      RAISE EXCEPTION 'Verifikasi wajah diperlukan untuk check-out.';
    END IF;
  END IF;

  IF p_lat IS NULL OR p_lng IS NULL THEN
    RAISE EXCEPTION 'Koordinat GPS tidak ditemukan.';
  END IF;

  v_distance := private.haversine_meters(p_lat, p_lng, v_settings.latitude, v_settings.longitude);

  IF v_settings.require_geofence AND v_distance > v_settings.radius_meters THEN
    RAISE EXCEPTION 'Anda berada di luar radius lokasi (% m dari maksimal % m).',
      round(v_distance)::text, v_settings.radius_meters::text;
  END IF;

  IF p_photo_path IS NULL OR length(trim(p_photo_path)) = 0 THEN
    RAISE EXCEPTION 'Foto selfie check-out wajib diambil.';
  END IF;

  UPDATE public.attendances
  SET
    check_out_at = now(),
    check_out_photo_path = p_photo_path,
    check_out_lat = p_lat,
    check_out_lng = p_lng,
    check_out_distance_m = round(v_distance::numeric, 2)::double precision,
    check_out_face_similarity = p_face_similarity,
    notes = COALESCE(NULLIF(trim(COALESCE(p_notes, '')), ''), notes)
  WHERE id = p_attendance_id AND user_id = v_uid
  RETURNING * INTO v_result;

  RETURN v_result;
END;
$$;

-- 7. Explicit Grants (Required by Supabase 2026 default privilege rules)
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.geofence_settings TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.activities TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.attendances TO authenticated, service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.guard_profile_update() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.guard_attendance_geofence() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_check_in(bigint, double precision, double precision, text, double precision, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_check_out(bigint, double precision, double precision, text, double precision, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_check_in(bigint, double precision, double precision, text, double precision, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.submit_check_out(bigint, double precision, double precision, text, double precision, text) TO authenticated, service_role;

-- 8. Row Level Security Policies
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.geofence_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendances ENABLE ROW LEVEL SECURITY;

-- Profiles RLS
CREATE POLICY "profiles_select_self_or_admin"
  ON public.profiles FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = id OR (SELECT private.is_admin()));

CREATE POLICY "profiles_insert_self"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = id);

CREATE POLICY "profiles_update_self_or_admin"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = id OR (SELECT private.is_admin()))
  WITH CHECK ((SELECT auth.uid()) = id OR (SELECT private.is_admin()));

CREATE POLICY "profiles_delete_admin"
  ON public.profiles FOR DELETE
  TO authenticated
  USING ((SELECT private.is_admin()));

-- Geofence Settings RLS
CREATE POLICY "geofence_select_active_members"
  ON public.geofence_settings FOR SELECT
  TO authenticated
  USING ((SELECT private.is_active_member()) OR (SELECT private.is_admin()));

CREATE POLICY "geofence_insert_admin"
  ON public.geofence_settings FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.is_admin()));

CREATE POLICY "geofence_update_admin"
  ON public.geofence_settings FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

-- Activities RLS
CREATE POLICY "activities_select_active_members"
  ON public.activities FOR SELECT
  TO authenticated
  USING ((SELECT private.is_active_member()) OR (SELECT private.is_admin()));

CREATE POLICY "activities_insert_admin"
  ON public.activities FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.is_admin()));

CREATE POLICY "activities_update_admin"
  ON public.activities FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

CREATE POLICY "activities_delete_admin"
  ON public.activities FOR DELETE
  TO authenticated
  USING ((SELECT private.is_admin()));

-- Attendances RLS
CREATE POLICY "attendances_select_own_or_admin"
  ON public.attendances FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id OR (SELECT private.is_admin()));

CREATE POLICY "attendances_insert_own_or_admin"
  ON public.attendances FOR INSERT
  TO authenticated
  WITH CHECK (
    ((SELECT auth.uid()) = user_id AND (SELECT private.is_active_member()))
    OR (SELECT private.is_admin())
  );

CREATE POLICY "attendances_update_own_or_admin"
  ON public.attendances FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id OR (SELECT private.is_admin()))
  WITH CHECK ((SELECT auth.uid()) = user_id OR (SELECT private.is_admin()));

CREATE POLICY "attendances_delete_admin"
  ON public.attendances FOR DELETE
  TO authenticated
  USING ((SELECT private.is_admin()));

-- 9. Storage Buckets & RLS
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('attendance-photos', 'attendance-photos', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('face-references', 'face-references', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY "attendance_photos_select"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'attendance-photos'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR (SELECT private.is_admin())
    )
  );

CREATE POLICY "attendance_photos_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'attendance-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

CREATE POLICY "attendance_photos_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'attendance-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  )
  WITH CHECK (
    bucket_id = 'attendance-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

CREATE POLICY "attendance_photos_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'attendance-photos'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR (SELECT private.is_admin())
    )
  );

CREATE POLICY "face_references_select"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'face-references'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR (SELECT private.is_admin())
    )
  );

CREATE POLICY "face_references_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'face-references'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

CREATE POLICY "face_references_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'face-references'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  )
  WITH CHECK (
    bucket_id = 'face-references'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

CREATE POLICY "face_references_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'face-references'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR (SELECT private.is_admin())
    )
  );
