"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CalendarDays,
  Camera,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  RefreshCw,
  ScanFace,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { GeofenceMiniMap } from "@/components/GeofenceMiniMap";
import { useGeofence } from "@/hooks/useGeofence";
import { formatDateID, formatDistance, formatTimeWIB, getJakartaDateString } from "@/lib/geo";
import { createClient } from "@/lib/supabase/client";
import type { Activity, Attendance, GeofenceSettings } from "@/lib/types";

function formatLiveClockWIB(): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date());
}

export default function DashboardPage() {
  const { user, profile } = useAuth();
  const [settings, setSettings] = useState<GeofenceSettings | null>(null);
  const [todayAttendances, setTodayAttendances] = useState<Attendance[]>([]);
  const [monthAttendances, setMonthAttendances] = useState<Attendance[]>([]);
  const [upcomingActivities, setUpcomingActivities] = useState<Activity[]>([]);
  const [monthEventsCount, setMonthEventsCount] = useState(0);
  const [facePhotoUrl, setFacePhotoUrl] = useState<string | null>(null);
  const [adminStats, setAdminStats] = useState<{
    totalMembers: number;
    enrolledFaces: number;
    todayPresent: number;
    todayActivitiesCount: number;
    totalActivities: number;
  } | null>(null);
  const [recentTodayAttendances, setRecentTodayAttendances] = useState<Attendance[]>([]);
  const [todayStr, setTodayStr] = useState("");
  const [liveClock, setLiveClock] = useState("--:--:--");
  const [loadingData, setLoadingData] = useState(true);

  useEffect(() => {
    const timer = setInterval(() => {
      setLiveClock(formatLiveClockWIB());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;

    async function loadDashboard() {
      const supabase = createClient();
      const today = getJakartaDateString();
      const monthStart = `${today.slice(0, 7)}-01`;

      const [geoRes, attTodayRes, attMonthRes, actRes, monthActCountRes] =
        await Promise.all([
          supabase.from("geofence_settings").select("*").eq("id", 1).maybeSingle(),
          supabase
            .from("attendances")
            .select("*, activities(id, title, category, activity_date, start_time, end_time)")
            .eq("user_id", user!.id)
            .eq("attendance_date", today)
            .order("created_at", { ascending: false }),
          supabase
            .from("attendances")
            .select("id, status, attendance_date")
            .eq("user_id", user!.id)
            .gte("attendance_date", monthStart)
            .lte("attendance_date", today),
          supabase
            .from("activities")
            .select("*")
            .gte("activity_date", today)
            .neq("status", "cancelled")
            .order("activity_date", { ascending: true })
            .order("start_time", { ascending: true })
            .limit(5),
          supabase
            .from("activities")
            .select("*", { count: "exact", head: true })
            .gte("activity_date", monthStart)
            .lte("activity_date", today)
            .neq("status", "cancelled"),
        ]);

      if (!active) return;

      setTodayStr(today);
      setLiveClock(formatLiveClockWIB());
      if (geoRes.data) setSettings(geoRes.data as GeofenceSettings);
      if (attTodayRes.data) setTodayAttendances(attTodayRes.data as Attendance[]);
      if (attMonthRes.data) setMonthAttendances(attMonthRes.data as Attendance[]);
      if (actRes.data) setUpcomingActivities(actRes.data as Activity[]);
      setMonthEventsCount(monthActCountRes.count ?? 0);

      if (profile?.face_photo_url) {
        const { data: signed } = await supabase.storage
          .from("face-references")
          .createSignedUrl(profile.face_photo_url, 600);
        if (active && signed?.signedUrl) {
          setFacePhotoUrl(signed.signedUrl);
        }
      }

      if (profile?.role === "admin") {
        const [
          { count: totalMembers },
          { count: enrolledFaces },
          { count: todayPresent },
          { count: todayActivitiesCount },
          { count: totalActivities },
          recentRes,
        ] = await Promise.all([
          supabase
            .from("profiles")
            .select("*", { count: "exact", head: true })
            .eq("role", "anggota")
            .eq("is_active", true),
          supabase
            .from("profiles")
            .select("*", { count: "exact", head: true })
            .eq("role", "anggota")
            .not("face_enrolled_at", "is", null),
          supabase
            .from("attendances")
            .select("*", { count: "exact", head: true })
            .eq("attendance_date", today),
          supabase
            .from("activities")
            .select("*", { count: "exact", head: true })
            .eq("activity_date", today)
            .neq("status", "cancelled"),
          supabase
            .from("activities")
            .select("*", { count: "exact", head: true })
            .neq("status", "cancelled"),
          supabase
            .from("attendances")
            .select("*, profiles(id, full_name, guide_code), activities(id, title)")
            .eq("attendance_date", today)
            .order("created_at", { ascending: false })
            .limit(10),
        ]);

        if (active) {
          setAdminStats({
            totalMembers: totalMembers ?? 0,
            enrolledFaces: enrolledFaces ?? 0,
            todayPresent: todayPresent ?? 0,
            todayActivitiesCount: todayActivitiesCount ?? 0,
            totalActivities: totalActivities ?? 0,
          });
          setRecentTodayAttendances((recentRes.data as Attendance[]) ?? []);
        }
      }

      if (active) setLoadingData(false);
    }

    loadDashboard();
    return () => {
      active = false;
    };
  }, [user, profile?.role, profile?.face_photo_url]);

  const activeTodayActivity = useMemo(
    () =>
      upcomingActivities.find(
        (a) =>
          a.activity_date === todayStr &&
          (a.status === "scheduled" || a.status === "ongoing")
      ) ?? null,
    [upcomingActivities, todayStr]
  );

  const activeMapTarget = useMemo(() => {
    if (activeTodayActivity) {
      return {
        location_name: activeTodayActivity.location_name || activeTodayActivity.title,
        latitude: activeTodayActivity.latitude ?? settings?.latitude ?? -6.175392,
        longitude: activeTodayActivity.longitude ?? settings?.longitude ?? 106.827153,
        radius_meters:
          activeTodayActivity.radius_meters ?? settings?.radius_meters ?? 100,
        require_geofence: settings?.require_geofence ?? true,
      };
    }
    if (settings) {
      return {
        location_name: settings.location_name,
        latitude: settings.latitude,
        longitude: settings.longitude,
        radius_meters: settings.radius_meters,
        require_geofence: settings.require_geofence,
      };
    }
    return null;
  }, [settings, activeTodayActivity]);

  const {
    coords,
    status: geoStatus,
    distanceMeters,
    isWithinRadius,
    refreshLocation,
  } = useGeofence(activeMapTarget);

  const hasFaceEnrolled = Boolean(
    profile?.face_descriptor && profile.face_descriptor.length > 0
  );
  const primaryToday = todayAttendances[0] ?? null;

  const monthlyStats = useMemo(() => {
    const total = monthAttendances.length;
    const denominator = Math.max(monthEventsCount, total);
    const rate = denominator > 0 ? Math.min(100, Math.round((total / denominator) * 100)) : 0;
    const absent = Math.max(0, monthEventsCount - total);
    return { total, denominator, rate, absent };
  }, [monthAttendances, monthEventsCount]);

  const adminTodayStats = useMemo(() => {
    const total = adminStats?.totalMembers ?? 0;
    const hadir = Math.min(total, adminStats?.todayPresent ?? 0);
    const absent = Math.max(0, total - hadir);
    const rate = total > 0 && activeTodayActivity ? Math.round((hadir / total) * 100) : 0;
    return { total, hadir, absent, rate };
  }, [adminStats, activeTodayActivity]);

  const isAdmin = profile?.role === "admin";

  return (
    <AppShell mobileTitle={isAdmin ? "Dashboard Monitoring" : undefined}>
      <div className="space-y-4">
        {/* SIAPEL Identity Card (Shown on Desktop or User mobile) */}
        <section
          className={`rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724] ${
            isAdmin ? "hidden md:block" : ""
          }`}
        >
          <div className="flex items-center gap-3.5">
            {facePhotoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={facePhotoUrl}
                alt="Foto profil"
                className="h-14 w-14 shrink-0 rounded-2xl border border-slate-200 object-cover dark:border-slate-700"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-cyan-500/30 bg-cyan-500/15 text-lg font-bold text-cyan-600 dark:text-cyan-400">
                {(profile?.full_name || "A").slice(0, 1).toUpperCase()}
              </div>
            )}

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <h1 className="truncate text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                  {profile?.full_name || "Anggota"}
                </h1>
                <span className="shrink-0 font-mono text-xs font-bold text-cyan-600 dark:text-cyan-400">
                  {liveClock} WIB
                </span>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    isAdmin
                      ? "border border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : "border border-cyan-500/30 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300"
                  }`}
                >
                  {isAdmin && <ShieldCheck className="h-3 w-3" />}
                  {isAdmin ? "Akun Admin / Ketua" : "Akun Anggota (User)"}
                </span>
              </div>
            </div>
          </div>

          <div className="my-3.5 h-px bg-slate-200 dark:bg-slate-800" />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-700 dark:text-cyan-300">
              <Calendar className="h-3.5 w-3.5" />
              {todayStr ? formatDateID(todayStr) : "Hari Ini"}
            </span>

            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <Clock className="h-3.5 w-3.5 text-cyan-500" />
              {isAdmin
                ? "Mode Pengelola Acara & Rekap"
                : activeTodayActivity
                ? `${activeTodayActivity.start_time.slice(0, 5)}–${activeTodayActivity.end_time.slice(0, 5)} WIB`
                : "Menunggu jadwal acara Admin"}
            </span>
          </div>
        </section>

        {isAdmin ? (
          /* ================= ADMIN MONITORING DASHBOARD (Matches Reference 6) ================= */
          <>
            <section className="grid grid-cols-2 gap-3">
              <Link
                href="/admin/rekap"
                className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs transition hover:border-cyan-300 dark:border-slate-800/90 dark:bg-[#0f1724]"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Presensi Hari Ini
                </p>
                <p className="mt-1.5 text-2xl font-extrabold text-slate-900 dark:text-white">
                  {adminStats ? adminTodayStats.hadir : "..."}
                </p>
                <span className="mt-2.5 inline-flex items-center rounded-full border border-cyan-200 bg-cyan-50 px-2.5 py-0.5 text-[11px] font-bold text-cyan-700 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300">
                  Semua Acara
                </span>
              </Link>

              <Link
                href="/admin/agenda"
                className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs transition hover:border-emerald-300 dark:border-slate-800/90 dark:bg-[#0f1724]"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Acara Hari Ini
                </p>
                <p className="mt-1.5 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
                  {adminStats ? adminStats.todayActivitiesCount : "..."}
                </p>
                <span className="mt-2.5 inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                  Jadwal Aktif
                </span>
              </Link>

              <Link
                href="/admin/agenda"
                className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs transition hover:border-amber-300 dark:border-slate-800/90 dark:bg-[#0f1724]"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Total Acara
                </p>
                <p className="mt-1.5 text-2xl font-extrabold text-amber-600 dark:text-amber-400">
                  {adminStats ? adminStats.totalActivities : "..."}
                </p>
                <span className="mt-2.5 inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                  Khusus Acara →
                </span>
              </Link>

              <Link
                href="/admin/anggota"
                className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs transition hover:border-cyan-300 dark:border-slate-800/90 dark:bg-[#0f1724]"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Anggota Aktif
                </p>
                <p className="mt-1.5 text-2xl font-extrabold text-slate-900 dark:text-white">
                  {adminStats ? adminStats.totalMembers : "..."}
                </p>
                <span className="mt-2.5 inline-flex items-center rounded-full border border-cyan-200 bg-cyan-50 px-2.5 py-0.5 text-[11px] font-bold text-cyan-700 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300">
                  Terdaftar →
                </span>
              </Link>

              <Link
                href="/admin/anggota"
                className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs transition hover:border-emerald-300 dark:border-slate-800/90 dark:bg-[#0f1724]"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Wajah Terdaftar
                </p>
                <p className="mt-1.5 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
                  {adminStats ? adminStats.enrolledFaces : "..."}
                </p>
                <span className="mt-2.5 inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                  Biometrik Aktif →
                </span>
              </Link>

              <Link
                href="/admin/rekap"
                className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs transition hover:border-indigo-300 dark:border-slate-800/90 dark:bg-[#0f1724]"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Belum Absen
                </p>
                <p className="mt-1.5 text-2xl font-extrabold text-indigo-600 dark:text-indigo-400">
                  {adminStats ? (activeTodayActivity ? adminTodayStats.absent : 0) : "..."}
                </p>
                <span className="mt-2.5 inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300">
                  Lihat Rekap →
                </span>
              </Link>
            </section>

            {/* Presensi Terbaru Hari Ini Card (Matches Reference 6) */}
            <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Presensi Terbaru Hari Ini
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    10 data kehadiran terakhir secara real-time
                  </p>
                </div>
                <Link
                  href="/admin/rekap"
                  className="shrink-0 text-xs font-bold text-cyan-600 hover:underline dark:text-cyan-400"
                >
                  Lihat Semua &gt;
                </Link>
              </div>

              {recentTodayAttendances.length === 0 ? (
                <div className="py-10 text-center">
                  <Clock className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-600" />
                  <p className="mt-2.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                    Belum ada aktivitas presensi hari ini.
                  </p>
                </div>
              ) : (
                <div className="mt-3.5 space-y-2">
                  {recentTodayAttendances.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0b121e]"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                          {att.profiles?.full_name || "Anggota"}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {att.activities?.title || "Presensi"} · Masuk{" "}
                          {formatTimeWIB(att.check_in_at)}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          att.status === "hadir"
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                            : "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                        }`}
                      >
                        {att.status === "hadir" ? "Hadir" : "Terlambat"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : (
          /* ================= USER (ANGGOTA) DASHBOARD (SIAPEL STYLE) ================= */
          <>
            {/* SIAPEL 2x2 Stat Grid */}
            <section className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800/90 dark:bg-[#0f1724]">
                <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  Tingkat Hadir
                </p>
                <p className="mt-1.5 text-2xl font-extrabold text-cyan-600 dark:text-cyan-400">
                  {loadingData ? "..." : `${monthlyStats.rate}%`}
                </p>
                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-cyan-500 dark:bg-cyan-400"
                    style={{ width: `${monthlyStats.rate}%` }}
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800/90 dark:bg-[#0f1724]">
                <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  Total Hadir
                </p>
                <p className="mt-1.5 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
                  {loadingData ? "..." : monthlyStats.total}{" "}
                  <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                    Acara
                  </span>
                </p>
                <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                  {monthlyStats.denominator === 0 ? "Belum ada acara" : "Presensi tercatat"}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800/90 dark:bg-[#0f1724]">
                <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  Tidak Hadir
                </p>
                <p className="mt-1.5 text-2xl font-extrabold text-rose-600 dark:text-rose-400">
                  {loadingData ? "..." : monthlyStats.absent}{" "}
                  <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                    Acara
                  </span>
                </p>
                <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                  Tanpa presensi
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800/90 dark:bg-[#0f1724]">
                <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  Total Acara
                </p>
                <p className="mt-1.5 text-2xl font-extrabold text-slate-900 dark:text-white">
                  {loadingData ? "..." : monthEventsCount}{" "}
                  <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                    Acara
                  </span>
                </p>
                <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                  Jadwal bulan ini
                </p>
              </div>
            </section>

            {/* Today's Check-in / Check-out Quick Status */}
            <section className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800/90 dark:bg-[#0f1724]">
              <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-[#0b121e]">
                <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  Absen Masuk Hari Ini
                </p>
                <p className="mt-1 font-mono text-base font-extrabold text-slate-900 dark:text-white">
                  {loadingData
                    ? "..."
                    : primaryToday?.check_in_at
                    ? formatTimeWIB(primaryToday.check_in_at)
                    : "--:-- WIB"}
                </p>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-[#0b121e]">
                <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  Absen Pulang Hari Ini
                </p>
                <p className="mt-1 font-mono text-base font-extrabold text-slate-900 dark:text-white">
                  {loadingData
                    ? "..."
                    : primaryToday?.check_out_at
                    ? formatTimeWIB(primaryToday.check_out_at)
                    : "--:-- WIB"}
                </p>
              </div>
            </section>

            {/* Face Enrollment Alert */}
            {profile && !hasFaceEnrolled && (
              <section className="flex flex-col gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400">
                    <ScanFace className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-amber-200">
                      Daftarkan Wajah Anda Terlebih Dahulu
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-amber-200/80">
                      Cukup 1 kali pendaftaran wajah agar absen kamera otomatis mengenali Anda.
                    </p>
                  </div>
                </div>
                <Link
                  href="/absen?mode=daftar-wajah"
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Daftar Wajah</span>
                </Link>
              </section>
            )}

            {/* SIAPEL Mini Map Card (Always displayed using today's event OR default Sekretariat location) */}
            {activeMapTarget && (
              <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800/90 dark:bg-[#0f1724]">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-cyan-500/30 bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
                    <MapPin className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold text-cyan-600 dark:text-cyan-400">
                      {activeTodayActivity
                        ? `Acara Hari Ini: ${activeTodayActivity.title}`
                        : "Lokasi Absen Utama (Menunggu Jadwal Acara)"}
                    </p>
                    <h2 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {activeMapTarget.location_name}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {coords
                        ? `${formatDistance(distanceMeters)} dari titik lokasi${
                            typeof coords.accuracy === "number" &&
                            Number.isFinite(coords.accuracy)
                              ? ` · akurasi ±${Math.round(coords.accuracy)} m`
                              : ""
                          }`
                        : "Mencari koordinat GPS..."}
                    </p>

                    <div className="mt-2">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          !coords
                            ? "border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            : isWithinRadius
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                        }`}
                      >
                        {!coords
                          ? "Menunggu GPS"
                          : isWithinRadius
                          ? "Dalam radius lokasi"
                          : "Di luar radius lokasi"}
                      </span>
                    </div>
                  </div>
                </div>

                <GeofenceMiniMap
                  targetLat={activeMapTarget.latitude}
                  targetLng={activeMapTarget.longitude}
                  radiusMeters={activeMapTarget.radius_meters}
                  locationName={activeMapTarget.location_name}
                  userLat={coords?.latitude ?? null}
                  userLng={coords?.longitude ?? null}
                  userAccuracy={coords?.accuracy ?? null}
                  isWithinRadius={isWithinRadius}
                  heightClass="h-52"
                  hideControls
                  onRefreshGPS={refreshLocation}
                />

                <button
                  type="button"
                  onClick={refreshLocation}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-[0.99] dark:border-slate-800 dark:bg-[#0b121e] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${geoStatus === "loading" ? "animate-spin" : ""}`} />
                  <span>Perbarui Lokasi GPS</span>
                </button>

                {activeTodayActivity ? (
                  <Link
                    href={`/absen?activity=${activeTodayActivity.id}`}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-cyan-400 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-cyan-300 active:scale-[0.99]"
                  >
                    <Camera className="h-4.5 w-4.5" />
                    <span>
                      {primaryToday && !primaryToday.check_out_at
                        ? "Buka Kamera Absen Pulang"
                        : "Buka Kamera Absen Masuk"}
                    </span>
                  </Link>
                ) : (
                  <div className="flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-100 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-[#0b121e] dark:text-slate-400">
                    <Lock className="h-4 w-4" />
                    <span>Tidak Ada Sesi Absensi Aktif</span>
                  </div>
                )}
              </section>
            )}
          </>
        )}

        {/* Upcoming Activities (Both Admin & User) */}
        {upcomingActivities.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800/90 dark:bg-[#0f1724]">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <CalendarDays className="h-4 w-4 text-cyan-500" />
              <span>Jadwal Acara Mendatang</span>
            </h2>
            <div className="space-y-2.5">
              {upcomingActivities.map((act) => (
                <div
                  key={act.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-[#0b121e]"
                >
                  <div>
                    <p className="text-xs font-semibold text-cyan-600 dark:text-cyan-400">
                      {formatDateID(act.activity_date)} · {act.start_time.slice(0, 5)}–{act.end_time.slice(0, 5)} WIB
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                      {act.title}
                    </p>
                    {act.location_name && (
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                        <MapPin className="h-3.5 w-3.5" />
                        <span>{act.location_name}</span>
                      </p>
                    )}
                  </div>
                  {!isAdmin && act.activity_date === todayStr && (
                    <Link
                      href={`/absen?activity=${act.id}`}
                      className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-cyan-400 px-3.5 text-xs font-bold text-slate-950 hover:bg-cyan-300"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Absen</span>
                    </Link>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
