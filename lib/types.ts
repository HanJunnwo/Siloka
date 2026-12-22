export type UserRole = "admin" | "anggota";

export type ActivityCategory =
  | "Pemanduan Wisata"
  | "Kunjungan Tamu"
  | "Rapat Dharma Wanita"
  | "Pelatihan"
  | "Lainnya";

export type ActivityStatus = "scheduled" | "ongoing" | "completed" | "cancelled";

export type AttendanceStatus = "hadir" | "terlambat" | "izin" | "sakit";

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  guide_code: string | null;
  phone: string | null;
  specialization: string | null;
  avatar_url: string | null;
  role: UserRole;
  is_active: boolean;
  face_descriptor: number[] | null;
  face_photo_url: string | null;
  face_enrolled_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface GeofenceSettings {
  id: number;
  location_name: string;
  address: string;
  latitude: number;
  longitude: number;
  radius_meters: number;
  face_match_threshold: number;
  work_start_time: string;
  work_end_time: string;
  late_tolerance_minutes: number;
  require_face_match: boolean;
  require_geofence: boolean;
  chairperson_name?: string | null;
  updated_by: string | null;
  updated_at: string;
}

export interface Activity {
  id: number;
  title: string;
  description: string | null;
  category: ActivityCategory;
  activity_date: string;
  start_time: string;
  end_time: string;
  location_note: string | null;
  location_name: string | null;
  latitude: number | null;
  longitude: number | null;
  radius_meters: number | null;
  status: ActivityStatus;
  reminder_h1_sent_at?: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Attendance {
  id: number;
  user_id: string;
  activity_id: number | null;
  attendance_date: string;
  status: AttendanceStatus;
  check_in_at: string | null;
  check_in_photo_path: string | null;
  check_in_lat: number | null;
  check_in_lng: number | null;
  check_in_distance_m: number | null;
  check_in_face_similarity: number | null;
  check_out_at: string | null;
  check_out_photo_path: string | null;
  check_out_lat: number | null;
  check_out_lng: number | null;
  check_out_distance_m: number | null;
  check_out_face_similarity: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  profiles?: Pick<Profile, "id" | "full_name" | "guide_code" | "email" | "phone" | "specialization"> | null;
  activities?: Pick<Activity, "id" | "title" | "category" | "activity_date" | "start_time" | "end_time"> | null;
}
