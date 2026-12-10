-- Siloka Migration 0002: Per-Activity Location & Geofence
-- Allows Admin to set specific date, time, coordinates, and radius for each Dharma Wanita event.

ALTER TABLE public.activities
  ADD COLUMN IF NOT EXISTS location_name text,
  ADD COLUMN IF NOT EXISTS latitude double precision,
  ADD COLUMN IF NOT EXISTS longitude double precision,
  ADD COLUMN IF NOT EXISTS radius_meters integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'activities_radius_meters_check'
      AND conrelid = 'public.activities'::regclass
  ) THEN
    ALTER TABLE public.activities
      ADD CONSTRAINT activities_radius_meters_check
      CHECK (radius_meters IS NULL OR (radius_meters BETWEEN 10 AND 10000));
  END IF;
END $$;

-- Update geofence trigger to validate against activity location when present
CREATE OR REPLACE FUNCTION public.guard_attendance_geofence()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_settings public.geofence_settings;
  v_activity public.activities;
  v_target_lat double precision;
  v_target_lng double precision;
  v_target_radius integer;
  v_dist double precision;
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL AND NOT private.is_admin() THEN
    SELECT * INTO v_settings FROM public.geofence_settings WHERE id = 1;

    v_target_lat := v_settings.latitude;
    v_target_lng := v_settings.longitude;
    v_target_radius := v_settings.radius_meters;

    IF NEW.activity_id IS NOT NULL THEN
      SELECT * INTO v_activity FROM public.activities WHERE id = NEW.activity_id;
      IF FOUND THEN
        IF v_activity.latitude IS NOT NULL AND v_activity.longitude IS NOT NULL THEN
          v_target_lat := v_activity.latitude;
          v_target_lng := v_activity.longitude;
        END IF;
        IF v_activity.radius_meters IS NOT NULL THEN
          v_target_radius := v_activity.radius_meters;
        END IF;
      END IF;
    END IF;

    IF TG_OP = 'INSERT' AND NEW.status IN ('hadir', 'terlambat') THEN
      IF NEW.check_in_lat IS NULL OR NEW.check_in_lng IS NULL THEN
        RAISE EXCEPTION 'Koordinat GPS check-in wajib diisi.';
      END IF;
      v_dist := private.haversine_meters(NEW.check_in_lat, NEW.check_in_lng, v_target_lat, v_target_lng);
      NEW.check_in_distance_m := round(v_dist::numeric, 2)::double precision;
      IF v_settings.require_geofence AND v_dist > v_target_radius THEN
        RAISE EXCEPTION 'Lokasi check-in berada di luar radius acara (% m > % m).',
          round(v_dist)::text, v_target_radius::text;
      END IF;
    END IF;

    IF TG_OP = 'UPDATE' AND NEW.check_out_at IS NOT NULL AND OLD.check_out_at IS NULL THEN
      IF NEW.check_out_lat IS NULL OR NEW.check_out_lng IS NULL THEN
        RAISE EXCEPTION 'Koordinat GPS check-out wajib diisi.';
      END IF;
      v_dist := private.haversine_meters(NEW.check_out_lat, NEW.check_out_lng, v_target_lat, v_target_lng);
      NEW.check_out_distance_m := round(v_dist::numeric, 2)::double precision;
      IF v_settings.require_geofence AND v_dist > v_target_radius THEN
        RAISE EXCEPTION 'Lokasi check-out berada di luar radius acara (% m > % m).',
          round(v_dist)::text, v_target_radius::text;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Update submit_check_in to use activity-specific coordinates & radius when set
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
  v_target_lat double precision;
  v_target_lng double precision;
  v_target_radius integer;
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
  v_target_lat := v_settings.latitude;
  v_target_lng := v_settings.longitude;
  v_target_radius := v_settings.radius_meters;
  v_ref_start := v_settings.work_start_time;

  IF p_activity_id IS NULL THEN
    RAISE EXCEPTION 'Silakan pilih acara yang telah dibuat Admin untuk melakukan absen.';
  END IF;

  SELECT * INTO v_activity FROM public.activities WHERE id = p_activity_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Acara kegiatan tidak ditemukan.';
  END IF;
  IF v_activity.status = 'cancelled' THEN
    RAISE EXCEPTION 'Acara ini telah dibatalkan oleh Admin.';
  END IF;
  v_ref_start := v_activity.start_time;
  IF v_activity.latitude IS NOT NULL AND v_activity.longitude IS NOT NULL THEN
    v_target_lat := v_activity.latitude;
    v_target_lng := v_activity.longitude;
  END IF;
  IF v_activity.radius_meters IS NOT NULL THEN
    v_target_radius := v_activity.radius_meters;
  END IF;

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

  v_distance := private.haversine_meters(p_lat, p_lng, v_target_lat, v_target_lng);

  IF v_settings.require_geofence AND v_distance > v_target_radius THEN
    RAISE EXCEPTION 'Anda berada di luar radius lokasi (% m dari maksimal % m).',
      round(v_distance)::text, v_target_radius::text;
  END IF;

  IF p_photo_path IS NULL OR length(trim(p_photo_path)) = 0 THEN
    RAISE EXCEPTION 'Foto selfie presensi wajib diambil.';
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
    RAISE EXCEPTION 'Anda sudah melakukan check-in untuk acara/hari ini.';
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

-- Update submit_check_out to use activity-specific coordinates & radius when set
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
  v_activity public.activities;
  v_att public.attendances;
  v_target_lat double precision;
  v_target_lng double precision;
  v_target_radius integer;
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
  v_target_lat := v_settings.latitude;
  v_target_lng := v_settings.longitude;
  v_target_radius := v_settings.radius_meters;

  IF v_att.activity_id IS NOT NULL THEN
    SELECT * INTO v_activity FROM public.activities WHERE id = v_att.activity_id;
    IF FOUND THEN
      IF v_activity.latitude IS NOT NULL AND v_activity.longitude IS NOT NULL THEN
        v_target_lat := v_activity.latitude;
        v_target_lng := v_activity.longitude;
      END IF;
      IF v_activity.radius_meters IS NOT NULL THEN
        v_target_radius := v_activity.radius_meters;
      END IF;
    END IF;
  END IF;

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

  v_distance := private.haversine_meters(p_lat, p_lng, v_target_lat, v_target_lng);

  IF v_settings.require_geofence AND v_distance > v_target_radius THEN
    RAISE EXCEPTION 'Anda berada di luar radius lokasi (% m dari maksimal % m).',
      round(v_distance)::text, v_target_radius::text;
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

-- Support Google OAuth metadata (full_name / name & avatar_url / picture) on signup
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
  v_avatar text;
BEGIN
  PERFORM pg_advisory_xact_lock(918273645);

  SELECT count(*) INTO v_count FROM public.profiles;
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
  IF v_guide_code IS NULL THEN
    v_guide_code := 'DW-' || lpad((v_count + 1)::text, 3, '0');
  END IF;

  INSERT INTO public.profiles (id, email, full_name, phone, avatar_url, guide_code, role)
  VALUES (NEW.id, COALESCE(NEW.email, ''), v_full_name, v_phone, v_avatar, v_guide_code, v_role)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
