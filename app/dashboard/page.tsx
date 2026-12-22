"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ChevronRight,
  Clock,
  ScanFace,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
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
    hourCycle: "h23",
  }).format(new Date());
}

function getGreetingWIB(): string {
  const hourStr = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    hour12: false,
    hourCycle: "h23",
  }).format(new Date());
  const hour = Number(hourStr);
  if (hour < 11) return "Selamat Pagi";
  if (hour < 15) return "Selamat Siang";
  if (hour < 18) return "Selamat Sore";
  return "Selamat Malam";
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
  const [greeting, setGreeting] = useState("Halo");
  const [loadingData, setLoadingData] = useState(true);

  useEffect(() => {
    const timer = setInterval(() => {
      setLiveClock(formatLiveClockWIB());
      setGreeting(getGreetingWIB());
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
      const joinedDate = profile?.created_at
        ? getJakartaDateString(new Date(profile.created_at))
        : today;
      const effectiveMonthStart =
        joinedDate > monthStart ? joinedDate : monthStart;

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
            .gte("activity_date", effectiveMonthStart)
            .lte("activity_date", today)
            .neq("status", "cancelled"),
        ]);

      if (!active) return;

      setTodayStr(today);
      setLiveClock(formatLiveClockWIB());
      setGreeting(getGreetingWIB());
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
          todayAttUsersRes,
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
            .select("user_id, profiles!inner(role)")
            .eq("attendance_date", today)
            .eq("profiles.role", "anggota"),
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

        const uniqueTodayPresent = new Set(
          ((todayAttUsersRes.data as { user_id: string }[]) ?? []).map(
            (row) => row.user_id
          )
        ).size;

        if (active) {
          setAdminStats({
            totalMembers: totalMembers ?? 0,
            enrolledFaces: enrolledFaces ?? 0,
            todayPresent: uniqueTodayPresent,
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
  }, [user, profile?.role, profile?.face_photo_url, profile?.created_at]);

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

  const { coords, distanceMeters } = useGeofence(activeMapTarget);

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
    <AppShell
      mobileTitle={isAdmin ? "Dashboard Monitoring" : undefined}
      hideMobileHeader={!isAdmin}
    >
      <div className="space-y-4">
        {/* Top Greeting Header for User (Matches Reference: Avatar + Sapaan Nama + No Telpon) */}
        {!isAdmin ? (
          <header className="flex items-center gap-3.5 pt-1">
            {facePhotoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={facePhotoUrl}
                alt="Foto profil"
                className="h-12 w-12 shrink-0 rounded-full border-2 border-cyan-400 object-cover shadow-2xs"
              />
            ) : (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-cyan-400 bg-cyan-50 text-base font-bold text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300">
                {(profile?.full_name || "A").slice(0, 1).toUpperCase()}
              </div>
            )}

            <div className="min-w-0 flex-1">
              <h1 className="truncate text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                {greeting}, {profile?.full_name || "Anggota"}
              </h1>
            </div>
          </header>
        ) : (
          <section className="hidden rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs md:block dark:border-slate-800/90 dark:bg-[#0f1724]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                  {profile?.full_name || "Admin"}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {todayStr ? formatDateID(todayStr) : "Hari Ini"} · Mode Pengelola Acara &amp; Rekap
                </p>
              </div>
              <span className="font-mono text-xs font-bold text-cyan-600 dark:text-cyan-400">
                {liveClock} WIB
              </span>
            </div>
          </section>
        )}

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
                className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs transition hover:border-cyan-300 dark:border-slate-800/90 dark:bg-[#0f1724]"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Acara Hari Ini
                </p>
                <p className="mt-1.5 text-2xl font-extrabold text-cyan-600 dark:text-cyan-400">
                  {adminStats ? adminStats.todayActivitiesCount : "..."}
                </p>
                <span className="mt-2.5 inline-flex items-center rounded-full border border-cyan-200 bg-cyan-50 px-2.5 py-0.5 text-[11px] font-bold text-cyan-700 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300">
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
                className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs transition hover:border-cyan-300 dark:border-slate-800/90 dark:bg-[#0f1724]"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Wajah Terdaftar
                </p>
                <p className="mt-1.5 text-2xl font-extrabold text-cyan-600 dark:text-cyan-400">
                  {adminStats ? adminStats.enrolledFaces : "..."}
                </p>
                <span className="mt-2.5 inline-flex items-center rounded-full border border-cyan-200 bg-cyan-50 px-2.5 py-0.5 text-[11px] font-bold text-cyan-700 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300">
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
                            ? "bg-cyan-50 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300"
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
          /* ================= USER (ANGGOTA) BERANDA (Matches Reference Photo) ================= */
          <div className="mx-auto max-w-2xl space-y-5">
            {/* Hero Status Card */}
            <section className="space-y-4 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]">
              <div>
                <h2 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                  {!hasFaceEnrolled
                    ? "Daftarkan Wajah Terlebih Dahulu"
                    : primaryToday
                    ? "Kehadiran Hari Ini Tercatat"
                    : activeTodayActivity
                    ? "Sesi Presensi Siap Digunakan"
                    : "Menunggu Jadwal Acara Admin"}
                </h2>

                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {!hasFaceEnrolled
                    ? "Lengkapi nomor WhatsApp dan daftarkan wajah sekali saja sebelum absen."
                    : activeTodayActivity
                    ? `Verifikasi wajah & GPS untuk ${activeTodayActivity.title} di ${activeMapTarget?.location_name || "lokasi acara"}.`
                    : "Absen kumpul dibuka setelah Admin menambahkan acara dan titik lokasi untuk hari ini."}
                </p>
              </div>

              <div>
                {profile?.is_active === false ? (
                  <button
                    type="button"
                    disabled
                    className="inline-flex h-11.5 cursor-not-allowed items-center justify-center gap-2 rounded-2xl bg-slate-200 px-5 text-sm font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                  >
                    <ScanFace className="h-4.5 w-4.5" />
                    <span>Akun Dinonaktifkan</span>
                  </button>
                ) : (
                  <Link
                    href={!hasFaceEnrolled ? "/absen?mode=daftar-wajah" : "/absen"}
                    className="inline-flex h-11.5 items-center justify-center gap-2 rounded-2xl bg-cyan-600 px-5 text-sm font-bold text-white shadow-xs transition hover:bg-cyan-500 active:scale-[0.98]"
                  >
                    <ScanFace className="h-4.5 w-4.5" />
                    <span>
                      {!hasFaceEnrolled
                        ? "Daftar Wajah Sekarang"
                        : primaryToday
                        ? "Lihat Status Absen"
                        : "Absen Sekarang"}
                    </span>
                  </Link>
                )}
              </div>

              <div className="h-px bg-slate-100 dark:bg-slate-800" />

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400">
                  Kehadiran bulan ini:{" "}
                  <strong className="font-bold text-slate-900 dark:text-white">
                    {loadingData ? "..." : `${monthlyStats.total} Kali Hadir`}
                  </strong>
                </span>
                <Link
                  href="/riwayat"
                  className="inline-flex items-center gap-0.5 font-bold text-cyan-600 hover:underline dark:text-cyan-400"
                >
                  <span>Rincian Absen</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </section>

            {/* Section Header */}
            <div className="px-1">
              <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                Informasi &amp; Jadwal Siloka
              </p>
            </div>

            {/* Info Card 1: Proteksi Sistem / Biometrik & Lokasi */}
            <section className="space-y-2.5 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]">
              <p className="text-[11px] font-bold tracking-wider text-cyan-600 uppercase dark:text-cyan-400">
                Proteksi &amp; Lokasi
              </p>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Biometrik Wajah &amp; Radius {activeMapTarget?.radius_meters ?? 100}m
              </h3>
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Presensi memakai pencocokan wajah otomatis dan GPS{" "}
                {coords
                  ? `(posisi Anda saat ini ${formatDistance(distanceMeters)} dari titik lokasi).`
                  : "untuk memastikan kehadiran di lokasi acara."}
              </p>
              <p className="pt-0.5 text-xs font-bold text-cyan-600 dark:text-cyan-400">
                {!hasFaceEnrolled ? (
                  <Link href="/absen?mode=daftar-wajah" className="text-amber-600 hover:underline dark:text-amber-400">
                    Wajah Belum Terdaftar · Daftar Sekarang →
                  </Link>
                ) : !profile?.phone?.trim() ? (
                  <Link href="/profil" className="text-amber-600 hover:underline dark:text-amber-400">
                    Lengkapi Nomor WhatsApp Pengingat →
                  </Link>
                ) : (
                  "Aktif & Terintegrasi"
                )}
              </p>
            </section>

            {/* Info Card 2: Jadwal Acara Terdekat */}
            <section className="space-y-2.5 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]">
              <p className="text-[11px] font-bold tracking-wider text-amber-600 uppercase dark:text-amber-400">
                {upcomingActivities[0]?.activity_date === todayStr
                  ? "Acara Hari Ini"
                  : "Jadwal Acara Mendatang"}
              </p>
              {upcomingActivities.length > 0 ? (
                <>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {upcomingActivities[0].title}
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {formatDateID(upcomingActivities[0].activity_date)} · Jam kumpul{" "}
                    {upcomingActivities[0].start_time.slice(0, 5)} WIB di{" "}
                    {upcomingActivities[0].location_name ||
                      activeMapTarget?.location_name ||
                      "Lokasi Acara"}
                    .
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
                    <span className="font-bold text-amber-600 dark:text-amber-400">
                      {formatDateID(upcomingActivities[0].activity_date)} ·{" "}
                      {upcomingActivities[0].start_time.slice(0, 5)} WIB
                    </span>
                    <Link
                      href="/agenda"
                      className="font-bold text-cyan-600 hover:underline dark:text-cyan-400"
                    >
                      Lihat Agenda →
                    </Link>
                  </div>
                </>
              ) : (
                <>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Belum Ada Acara Terjadwal
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Acara dan jam kumpul baru yang dibuat oleh Admin akan otomatis tampil di sini dan di halaman Agenda.
                  </p>
                  <Link
                    href="/agenda"
                    className="inline-block pt-0.5 text-xs font-bold text-cyan-600 hover:underline dark:text-cyan-400"
                  >
                    Buka Halaman Agenda →
                  </Link>
                </>
              )}
            </section>
          </div>
        )}
      </div>
    </AppShell>
  );
}
