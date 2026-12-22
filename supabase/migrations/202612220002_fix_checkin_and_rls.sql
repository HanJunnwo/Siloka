-- Fix 1: Drop the actual legacy geofence policy name from initial schema
DROP POLICY IF EXISTS "geofence_select_active_members" ON public.geofence_settings;

-- Fix 2: Restrict direct INSERT on attendances to admins only (members must use submit_check_in RPC)
DROP POLICY IF EXISTS "attendances_insert_own_or_admin" ON public.attendances;
CREATE POLICY "attendances_insert_admin_only"
  ON public.attendances
  FOR INSERT
  TO authenticated
  WITH CHECK (private.is_admin());

-- Fix 3: Enforce activity_date = today (WIB) inside submit_check_in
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
  IF v_activity.activity_date <> v_today THEN
    RAISE EXCEPTION 'Presensi hanya dapat dilakukan pada tanggal pelaksanaan acara (%).',
      to_char(v_activity.activity_date, 'DD-MM-YYYY');
  END IF;

  -- Enforce attendance time window (start_time to end_time WIB)
  IF v_now_time < v_activity.start_time THEN
    RAISE EXCEPTION 'Presensi acara ini belum dibuka (dibuka pukul % WIB).',
      to_char(v_activity.start_time, 'HH24:MI');
  END IF;
  IF v_activity.end_time IS NOT NULL
     AND v_activity.end_time > v_activity.start_time
     AND v_now_time > v_activity.end_time THEN
    RAISE EXCEPTION 'Batas waktu presensi acara ini telah berakhir pada pukul % WIB.',
      to_char(v_activity.end_time, 'HH24:MI');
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

  IF v_now_time > (v_ref_start + make_interval(mins => v_settings.late_tolerance_minutes)) THEN
    v_status := 'terlambat';
  END IF;

  INSERT INTO public.attendances (
    user_id,
    activity_id,
    attendance_date,
    check_in_at,
    check_in_lat,
    check_in_lng,
    check_in_distance_m,
    check_in_photo_path,
    check_in_face_similarity,
    status,
    notes
  ) VALUES (
    v_uid,
    p_activity_id,
    v_today,
    now(),
    p_lat,
    p_lng,
    round(v_distance::numeric, 2),
    p_photo_path,
    p_face_similarity,
    v_status,
    p_notes
  )
  ON CONFLICT (user_id, attendance_date, activity_id)
  DO UPDATE SET
    check_in_at = COALESCE(public.attendances.check_in_at, EXCLUDED.check_in_at),
    check_in_lat = COALESCE(public.attendances.check_in_lat, EXCLUDED.check_in_lat),
    check_in_lng = COALESCE(public.attendances.check_in_lng, EXCLUDED.check_in_lng),
    check_in_distance_m = COALESCE(public.attendances.check_in_distance_m, EXCLUDED.check_in_distance_m),
    check_in_photo_path = COALESCE(public.attendances.check_in_photo_path, EXCLUDED.check_in_photo_path),
    check_in_face_similarity = COALESCE(public.attendances.check_in_face_similarity, EXCLUDED.check_in_face_similarity),
    status = COALESCE(public.attendances.status, EXCLUDED.status)
  RETURNING * INTO v_result;

  RETURN v_result;
END;
$$;
