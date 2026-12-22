"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  CalendarCheck,
  Camera,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Loader2,
  Lock,
  MapPin,
  MapPinOff,
  RefreshCw,
  Save,
  ScanFace,
  Send,
  TriangleAlert,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { useFeedback } from "@/components/FeedbackProvider";
import { FaceCamera, type CapturedFacePayload } from "@/components/FaceCamera";
import { GeofenceMiniMap } from "@/components/GeofenceMiniMap";
import { useGeofence, type GeofenceTarget } from "@/hooks/useGeofence";
import { compressSelfieBlob } from "@/lib/face";
import {
  formatDateID,
  formatTimeWIB,
  getJakartaDateString,
} from "@/lib/geo";
import { createClient } from "@/lib/supabase/client";
import type { Activity, Attendance, GeofenceSettings } from "@/lib/types";

function getClockPartsWIB(): { hm: string; sec: string } {
  const formatted = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    hourCycle: "h23",
  }).format(new Date());
  const parts = formatted.split(/[.:]/);
  return {
    hm: `${parts[0] ?? "--"}.${parts[1] ?? "--"}`,
    sec: parts[2] ?? "--",
  };
}

function formatDateTimeShortWIB(iso: string): string {
  return `${formatDateID(iso)}, ${formatTimeWIB(iso)}`;
}

function AbsenContent() {
  const { user, profile, refreshProfile } = useAuth();
  const { notifySuccess, notifyError } = useFeedback();
  const searchParams = useSearchParams();
  const initialActivityParam = searchParams.get("activity");
  const initialModeParam = searchParams.get("mode");

  const [cameraModal, setCameraModal] = useState<"verify" | "enroll" | null>(
    initialModeParam === "daftar-wajah" ? "enroll" : null
  );
  const [settings, setSettings] = useState<GeofenceSettings | null>(null);
  const [todayActivities, setTodayActivities] = useState<Activity[]>([]);
  const [todayAttendances, setTodayAttendances] = useState<Attendance[]>([]);
  const [selectedActivityId, setSelectedActivityId] = useState<number | null>(
    initialActivityParam ? Number(initialActivityParam) : null
  );

  const [captured, setCaptured] = useState<CapturedFacePayload | null>(null);
  const [enrolledPhotoUrl, setEnrolledPhotoUrl] = useState<string | null>(null);
  const [photoRefreshNonce, setPhotoRefreshNonce] = useState(0);
  const [clockParts, setClockParts] = useState<{ hm: string; sec: string }>({
    hm: "--.--",
    sec: "--",
  });
  const [loadingPage, setLoadingPage] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [savingFace, setSavingFace] = useState(false);
  const [savingBiodata, setSavingBiodata] = useState(false);
  const [bioFullName, setBioFullName] = useState<string | null>(null);
  const [bioPhone, setBioPhone] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [enrollSuccessMessage, setEnrollSuccessMessage] = useState<string | null>(
    null
  );
  const [submitSuccess, setSubmitSuccess] = useState<{
    type: "in" | "out";
    record: Attendance;
  } | null>(null);

  const hasFaceEnrolled = Boolean(
    profile?.face_descriptor && profile.face_descriptor.length > 0
  );
  const hasCompletedBiodata = Boolean(
    profile?.full_name?.trim() && profile?.phone?.trim()
  );

  // Live running clock updating every second (08.27 .49 format)
  useEffect(() => {
    const timer = setInterval(() => {
      setClockParts(getClockPartsWIB());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Load reference face photo signed URL
  useEffect(() => {
    let active = true;
    async function loadReferencePhoto() {
      if (!profile?.face_photo_url) {
        if (active) setEnrolledPhotoUrl(null);
        return;
      }
      const supabase = createClient();
      const { data } = await supabase.storage
        .from("face-references")
        .createSignedUrl(profile.face_photo_url, 60 * 10);
      if (active && data?.signedUrl) {
        setEnrolledPhotoUrl(data.signedUrl);
      }
    }
    loadReferencePhoto();
    return () => {
      active = false;
    };
  }, [profile?.face_photo_url, photoRefreshNonce]);

  const selectedActivity = useMemo(
    () => todayActivities.find((a) => a.id === selectedActivityId) ?? null,
    [todayActivities, selectedActivityId]
  );

  const timeWindowStatus = useMemo(() => {
    if (!selectedActivity || clockParts.hm === "--.--") {
      return { state: "open" as const, label: "" };
    }
    const nowHmSec = `${clockParts.hm.replace(".", ":")}:${clockParts.sec}`;
    const start = selectedActivity.start_time.slice(0, 8);
    const end = selectedActivity.end_time?.slice(0, 8);

    if (nowHmSec < start) {
      return {
        state: "before" as const,
        label: `Presensi Belum Dibuka (Mulai ${selectedActivity.start_time.slice(0, 5)} WIB)`,
      };
    }
    if (end && end > start && nowHmSec > end) {
      return {
        state: "after" as const,
        label: `Batas Presensi Berakhir (${selectedActivity.end_time.slice(0, 5)} WIB)`,
      };
    }
    return { state: "open" as const, label: "" };
  }, [selectedActivity, clockParts]);

  const activeTarget = useMemo<GeofenceTarget & { location_name: string }>(() => {
    if (
      selectedActivity &&
      selectedActivity.latitude !== null &&
      selectedActivity.longitude !== null
    ) {
      return {
        location_name: selectedActivity.location_name || selectedActivity.title,
        latitude: selectedActivity.latitude,
        longitude: selectedActivity.longitude,
        radius_meters:
          selectedActivity.radius_meters ?? settings?.radius_meters ?? 100,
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
    return {
      location_name: "Titik Lokasi Dharma Wanita",
      latitude: -6.175392,
      longitude: 106.827153,
      radius_meters: 100,
      require_geofence: true,
    };
  }, [settings, selectedActivity]);

  const {
    coords,
    status: geoStatus,
    errorMessage: geoError,
    distanceMeters,
    isWithinRadius,
    refreshLocation,
  } = useGeofence(activeTarget);

  const isOutOfRadius = Boolean(
    activeTarget.require_geofence && coords && !isWithinRadius
  );
  const roundedDistance =
    distanceMeters !== null ? Math.round(distanceMeters) : null;

  // Sync dynamic center FAB state ("Di Luar" vs "Absen") in mobile bottom bar
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("siloka-absen-fab", { detail: { outside: isOutOfRadius } })
    );
    return () => {
      window.dispatchEvent(
        new CustomEvent("siloka-absen-fab", { detail: { outside: false } })
      );
    };
  }, [isOutOfRadius]);

  const loadData = useCallback(async () => {
    if (!user) return;
    const supabase = createClient();
    const today = getJakartaDateString();

    const [geoRes, actRes, attRes] = await Promise.all([
      supabase.from("geofence_settings").select("*").eq("id", 1).maybeSingle(),
      supabase
        .from("activities")
        .select("*")
        .eq("activity_date", today)
        .in("status", ["scheduled", "ongoing"])
        .order("start_time", { ascending: true }),
      supabase
        .from("attendances")
        .select("*, activities(id, title, category, activity_date, start_time, end_time)")
        .eq("user_id", user.id)
        .eq("attendance_date", today),
    ]);

    setClockParts(getClockPartsWIB());
    if (geoRes.data) setSettings(geoRes.data as GeofenceSettings);
    if (actRes.data) {
      const list = actRes.data as Activity[];
      setTodayActivities(list);
      if (!initialActivityParam && list.length > 0 && selectedActivityId === null) {
        setSelectedActivityId(list[0].id);
      }
    }
    if (attRes.data) setTodayAttendances(attRes.data as Attendance[]);
    setLoadingPage(false);
  }, [user, initialActivityParam, selectedActivityId]);

  useEffect(() => {
    let active = true;
    if (!user) return;
    const supabase = createClient();
    const today = getJakartaDateString();

    Promise.all([
      supabase.from("geofence_settings").select("*").eq("id", 1).maybeSingle(),
      supabase
        .from("activities")
        .select("*")
        .eq("activity_date", today)
        .in("status", ["scheduled", "ongoing"])
        .order("start_time", { ascending: true }),
      supabase
        .from("attendances")
        .select("*, activities(id, title, category, activity_date, start_time, end_time)")
        .eq("user_id", user.id)
        .eq("attendance_date", today),
    ]).then(([geoRes, actRes, attRes]) => {
      if (!active) return;
      setClockParts(getClockPartsWIB());
      if (geoRes.data) setSettings(geoRes.data as GeofenceSettings);
      if (actRes.data) {
        const list = actRes.data as Activity[];
        setTodayActivities(list);
        if (!initialActivityParam && list.length > 0) {
          setSelectedActivityId(list[0].id);
        }
      }
      if (attRes.data) setTodayAttendances(attRes.data as Attendance[]);
      setLoadingPage(false);
    });

    return () => {
      active = false;
    };
  }, [user, initialActivityParam]);

  const activeAttendance = useMemo(() => {
    return (
      todayAttendances.find(
        (a) => (a.activity_id ?? null) === (selectedActivityId ?? null)
      ) ?? null
    );
  }, [todayAttendances, selectedActivityId]);

  const modeAction: "checkin" | "completed" = useMemo(() => {
    if (!activeAttendance) return "checkin";
    return "completed";
  }, [activeAttendance]);

  const handleResetCapture = useCallback(() => {
    if (captured?.previewUrl) {
      URL.revokeObjectURL(captured.previewUrl);
    }
    setCaptured(null);
    setSubmitError(null);
  }, [captured]);

  const openEnrollFlow = () => {
    if (profile?.is_active === false) return;
    handleResetCapture();
    setEnrollSuccessMessage(null);
    setBioFullName(profile?.full_name ?? "");
    setBioPhone(profile?.phone ?? "");
    setCameraModal("enroll");
  };

  const openVerifyFlow = () => {
    if (profile?.is_active === false) return;
    handleResetCapture();
    setSubmitError(null);
    setBioFullName(profile?.full_name ?? "");
    setBioPhone(profile?.phone ?? "");
    setCameraModal("verify");
  };

  const closeCameraModal = () => {
    handleResetCapture();
    setCameraModal(null);
  };

  const handleSaveBiodata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const cleanName = (bioFullName ?? profile?.full_name ?? "").trim();
    const cleanPhone = (bioPhone ?? profile?.phone ?? "").trim();
    if (!cleanName || cleanPhone.length < 9) {
      setSubmitError("Mohon isi Nama Lengkap dan Nomor WhatsApp aktif (minimal 9 digit).");
      return;
    }

    setSavingBiodata(true);
    setSubmitError(null);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("profiles")
        .update({
          full_name: cleanName,
          phone: cleanPhone,
        })
        .eq("id", user.id);

      if (error) {
        const msg = error.message.toLowerCase();
        if (msg.includes("profiles_phone_unique_idx") || msg.includes("duplicate key")) {
          throw new Error("Nomor WhatsApp ini sudah terdaftar di akun lain. Gunakan nomor WhatsApp Anda sendiri.");
        }
        throw new Error(error.message);
      }
      await refreshProfile();
      notifySuccess("Biodata berhasil disimpan.");
      void supabase.functions.invoke("send-agenda-reminders", {
        body: { targetUserId: user.id },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan biodata.";
      notifyError(msg);
      setSubmitError(msg);
    } finally {
      setSavingBiodata(false);
    }
  };

  const handleSaveFace = async () => {
    if (!user || !captured) return;
    setSavingFace(true);
    setSubmitError(null);
    setEnrollSuccessMessage(null);

    try {
      const supabase = createClient();
      const compressed = await compressSelfieBlob(captured.blob);
      const path = `${user.id}/reference.jpg`;

      const { error: uploadError } = await supabase.storage
        .from("face-references")
        .upload(path, compressed, {
          contentType: "image/jpeg",
          upsert: true,
        });

      if (uploadError) {
        throw new Error("Gagal mengunggah foto wajah. Coba lagi.");
      }

      const { error: updateError } = await supabase
        .from("profiles")
        .update({
          face_descriptor: captured.descriptor,
          face_photo_url: path,
          face_enrolled_at: new Date().toISOString(),
        })
        .eq("id", user.id);

      if (updateError) {
        throw new Error("Gagal menyimpan data biometrik wajah.");
      }

      await refreshProfile();
      setPhotoRefreshNonce((n) => n + 1);
      handleResetCapture();
      setCameraModal(null);
      notifySuccess("Wajah biometrik berhasil didaftarkan.");
      setEnrollSuccessMessage(
        "Data wajah berhasil disimpan! Sekarang wajah Anda siap diverifikasi saat absen."
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan wajah.";
      notifyError(msg);
      setSubmitError(msg);
    } finally {
      setSavingFace(false);
    }
  };

  const handleSubmitAttendance = async () => {
    if (!user || !settings || !activeTarget || !captured || !coords) return;
    if (settings.require_face_match && !captured.matched) {
      setSubmitError(
        `Verifikasi wajah gagal (kemiripan ${captured.similarity.toFixed(0)}%). Silakan klik Foto Ulang.`
      );
      return;
    }
    if (activeTarget.require_geofence && !isWithinRadius) {
      setSubmitError(
        `Anda masih berada di luar area lokasi (${roundedDistance ?? "-"} m).`
      );
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    try {
      const supabase = createClient();
      const compressed = await compressSelfieBlob(captured.blob);
      const today = getJakartaDateString();
      const filePath = `${user.id}/${today}/kumpul-${Date.now()}.jpg`;

      const { error: uploadError } = await supabase.storage
        .from("attendance-photos")
        .upload(filePath, compressed, {
          contentType: "image/jpeg",
          upsert: false,
        });

      if (uploadError) {
        throw new Error("Gagal mengirim foto. Coba lagi.");
      }

      const { data, error } = await supabase.rpc("submit_check_in", {
        p_activity_id: selectedActivityId,
        p_lat: coords.latitude,
        p_lng: coords.longitude,
        p_photo_path: filePath,
        p_face_similarity: captured.similarity,
        p_notes: null,
      });

      if (error) throw new Error(error.message);
      setSubmitSuccess({ type: "in", record: data as Attendance });

      handleResetCapture();
      setCameraModal(null);
      notifySuccess("Presensi kehadiran berhasil dicatat.");
      await loadData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan absen.";
      notifyError(msg);
      setSubmitError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingPage) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-cyan-500" />
      </div>
    );
  }

  const clockSubStatus =
    todayActivities.length === 0
      ? "Menunggu jadwal acara Admin"
      : modeAction === "checkin"
      ? "Belum absen kumpul"
      : "Absen kumpul sudah tercatat";

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {/* Header matching Agenda & Profil (Judul besar + keterangan singkat) */}
      <header className="flex items-center gap-3 pt-1">
        <Link
          href="/dashboard"
          aria-label="Kembali ke Beranda"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0f1724] dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <ChevronLeft className="h-5 w-5" />
        </Link>

        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            Presensi &amp; Wajah
          </h1>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            Lokasi GPS, daftar wajah, dan absen kamera otomatis
          </p>
        </div>
      </header>

      {enrollSuccessMessage && (
        <section className="flex items-start gap-2.5 rounded-2xl border border-cyan-200 bg-cyan-50 p-3.5 text-xs font-semibold text-cyan-800 dark:border-cyan-500/40 dark:bg-cyan-500/10 dark:text-cyan-200">
          <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-cyan-600 dark:text-cyan-400" />
          <span>{enrollSuccessMessage}</span>
        </section>
      )}

      {submitSuccess && (
        <section className="flex items-center gap-3 rounded-2xl border border-cyan-200 bg-cyan-50 p-4 dark:border-cyan-500/40 dark:bg-cyan-500/10">
          <CheckCircle2 className="h-7 w-7 shrink-0 text-cyan-600 dark:text-cyan-400" />
          <div>
            <p className="text-sm font-bold text-cyan-900 dark:text-cyan-200">
              Absen Kumpul Berhasil Dicatat!
            </p>
            <p className="mt-0.5 text-xs text-cyan-700 dark:text-cyan-300">
              Jam kumpul tercatat:{" "}
              <strong>{formatTimeWIB(submitSuccess.record.check_in_at)}</strong>
            </p>
          </div>
        </section>
      )}

      {/* MAIN PRESENSI CARD (Clock + 2-Step Pills + Alert + Mini Map + Primary Button / Camera) */}
      <section className="space-y-3.5 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]">
        {/* Large Digital Running Clock (08.27 .49) */}
        <div>
          <div className="flex items-baseline gap-0.5 font-mono">
            <span className="text-[2.35rem] leading-none font-extrabold tracking-tight text-slate-900 tabular-nums dark:text-white">
              {clockParts.hm}
            </span>
            <span className="text-lg leading-none font-bold text-slate-400 tabular-nums dark:text-slate-500">
              .{clockParts.sec}
            </span>
          </div>
          <p className="mt-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            {clockSubStatus} · WIB
          </p>
        </div>

        {/* 2-Step Status Pills: [1] Radius + [2] Verifikasi Wajah */}
        <div className="grid grid-cols-2 gap-2">
          <div
            className={`flex h-9.5 items-center justify-center gap-2 rounded-full border px-3 text-xs font-semibold ${
              !coords
                ? "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-[#0b121e] dark:text-slate-300"
                : isWithinRadius
                ? "border-emerald-200 bg-emerald-50/80 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300"
                : "border-rose-200 bg-rose-50/80 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300"
            }`}
          >
            <span
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                !coords
                  ? "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  : isWithinRadius
                  ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                  : "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300"
              }`}
            >
              1
            </span>
            <span className="truncate">
              {!coords
                ? "Cek GPS..."
                : isWithinRadius
                ? "Dalam radius"
                : "Di luar radius"}
            </span>
          </div>

          <div
            className={`flex h-9.5 items-center justify-center gap-2 rounded-full border px-3 text-xs font-semibold ${
              captured?.matched
                ? "border-emerald-200 bg-emerald-50/80 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300"
                : !hasFaceEnrolled
                ? "border-amber-200 bg-amber-50/80 text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300"
                : "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-[#0b121e] dark:text-slate-300"
            }`}
          >
            <span
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                captured?.matched
                  ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                  : !hasFaceEnrolled
                  ? "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300"
                  : "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              2
            </span>
            <span className="truncate">
              {captured?.matched
                ? "Wajah terverifikasi"
                : hasFaceEnrolled
                ? "Verifikasi wajah"
                : "Daftar wajah"}
            </span>
          </div>
        </div>

        {/* Soft Amber Callout Box matching Screenshot 1 */}
        {isOutOfRadius ? (
          <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 px-3.5 py-3 text-xs leading-relaxed text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <p>
              Anda terdeteksi{" "}
              <strong className="font-bold">{roundedDistance ?? "-"} m</strong> dari
              titik lokasi. Batas radius absen{" "}
              <strong className="font-bold">{activeTarget.radius_meters} m</strong>.
              Absensi akan ditolak di luar radius ini.
            </p>
          </div>
        ) : todayActivities.length === 0 ? (
          <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 px-3.5 py-3 text-xs leading-relaxed text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <p>
              Belum ada acara Dharma Wanita yang dijadwalkan Admin untuk hari ini. Anda
              tetap bisa memeriksa GPS atau mendaftarkan wajah di bawah.
            </p>
          </div>
        ) : !hasFaceEnrolled ? (
          <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 px-3.5 py-3 text-xs leading-relaxed text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <p>
              Anda berada di dalam area lokasi, namun wajah Anda belum terdaftar. Tekan{" "}
              <strong>Daftar Wajah Sekarang</strong> pada kartu Status Biometrik di bawah.
            </p>
          </div>
        ) : null}

        {/* Nested Mini Map Card (Header + Edge-to-edge Map + Perbarui Lokasi GPS footer) */}
        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-[#0b121e]">
          <div className="flex items-center gap-3 p-3.5">
            <div
              className={`flex h-9.5 w-9.5 shrink-0 items-center justify-center rounded-full ${
                isOutOfRadius
                  ? "bg-rose-50 text-rose-500 dark:bg-rose-500/15 dark:text-rose-400"
                  : isWithinRadius && coords
                  ? "bg-cyan-50 text-cyan-600 dark:bg-cyan-500/15 dark:text-cyan-400"
                  : "bg-cyan-50 text-cyan-600 dark:bg-cyan-500/15 dark:text-cyan-400"
              }`}
            >
              <MapPin className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                {activeTarget.location_name}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {coords && roundedDistance !== null
                  ? `${roundedDistance} m dari titik lokasi${
                      typeof coords.accuracy === "number" &&
                      Number.isFinite(coords.accuracy)
                        ? ` · akurasi ±${Math.round(coords.accuracy)} m`
                        : ""
                    }`
                  : "Mencari koordinat GPS Anda..."}
              </p>
            </div>
          </div>

          <GeofenceMiniMap
            targetLat={activeTarget.latitude}
            targetLng={activeTarget.longitude}
            radiusMeters={activeTarget.radius_meters}
            locationName={activeTarget.location_name}
            userLat={coords?.latitude ?? null}
            userLng={coords?.longitude ?? null}
            userAccuracy={coords?.accuracy ?? null}
            isWithinRadius={isWithinRadius}
            heightClass="h-56"
            borderless
            hideControls
            onRefreshGPS={refreshLocation}
          />

          <button
            type="button"
            onClick={refreshLocation}
            className="flex h-11 w-full items-center justify-center gap-2 border-t border-slate-200/80 bg-cyan-50/75 text-xs font-bold text-cyan-700 transition hover:bg-cyan-100/70 active:scale-[0.99] dark:border-slate-800 dark:bg-[#101c2e] dark:text-cyan-300 dark:hover:bg-[#15243b]"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${geoStatus === "loading" ? "animate-spin" : ""}`}
            />
            <span>Perbarui Lokasi GPS</span>
          </button>
        </div>

        {geoError && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{geoError}</span>
          </div>
        )}

        {/* Primary Action Bar / Camera Flow inside Main Card */}
        {profile?.is_active === false ? (
          <div className="flex h-12.5 items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 text-xs font-bold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            <Lock className="h-4 w-4 shrink-0" />
            <span>Akun Dinonaktifkan — Tidak Dapat Melakukan Presensi</span>
          </div>
        ) : todayActivities.length === 0 ? (
          <div className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-100 text-xs font-bold text-slate-500 dark:border-slate-800 dark:bg-[#0b121e] dark:text-slate-400">
            <Lock className="h-4 w-4" />
            <span>Belum Ada Sesi Acara Aktif</span>
          </div>
        ) : modeAction === "completed" ? (
          <div className="rounded-2xl border border-cyan-200 bg-cyan-50 p-4 text-center dark:border-cyan-500/30 dark:bg-cyan-500/10">
            <p className="text-sm font-bold text-cyan-800 dark:text-cyan-200">
              Absen Kumpul Sesi Ini Sudah Tercatat
            </p>
            <p className="mt-1 text-xs text-cyan-700 dark:text-cyan-300">
              Jam Kumpul: <strong>{formatTimeWIB(activeAttendance?.check_in_at)}</strong>
            </p>
          </div>
        ) : timeWindowStatus.state !== "open" ? (
          <div className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 text-xs font-bold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
            <Clock className="h-4 w-4 shrink-0" />
            <span>{timeWindowStatus.label}</span>
          </div>
        ) : activeTarget.require_geofence && (!coords || !isWithinRadius) ? (
          /* Crimson Pill Button matching Screenshot 2 */
          <div className="flex h-12.5 w-full items-center justify-center gap-2.5 rounded-2xl bg-rose-600 px-4 text-sm font-bold text-white shadow-sm">
            <MapPinOff className="h-4.5 w-4.5 shrink-0" />
            <span>
              {coords ? "Di Luar Radius Lokasi" : "Menunggu Lokasi GPS"}
            </span>
            {coords && roundedDistance !== null && (
              <span className="rounded-full border border-white/40 bg-white/15 px-2.5 py-0.5 text-[11px] font-extrabold">
                {roundedDistance} m
              </span>
            )}
          </div>
        ) : !hasFaceEnrolled ? (
          <button
            type="button"
            onClick={openEnrollFlow}
            className="flex h-12.5 w-full items-center justify-center gap-2 rounded-2xl bg-amber-500 px-4 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-amber-400 active:scale-[0.98]"
          >
            <ScanFace className="h-5 w-5" />
            <span>Daftar Wajah Sekarang untuk Absen</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={openVerifyFlow}
            disabled={!profile?.is_active}
            className="flex h-12.5 w-full items-center justify-center gap-2 rounded-2xl bg-cyan-600 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-cyan-500 active:scale-[0.98] disabled:opacity-50"
          >
            <Camera className="h-5 w-5" />
            <span>Mulai Absen Kumpul (Scan Wajah)</span>
          </button>
        )}
      </section>

      {/* FLOATING MODAL CARD FOR BIODATA CHECK + ABSEN & DAFTAR WAJAH */}
      {cameraModal && profile?.is_active !== false && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs">
          <div className="max-h-[92dvh] w-full max-w-md space-y-3.5 overflow-y-auto rounded-3xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-slate-800 dark:bg-[#0f1724]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <ScanFace
                    className={`h-4.5 w-4.5 ${
                      !hasCompletedBiodata || cameraModal === "enroll"
                        ? "text-amber-500"
                        : "text-cyan-500"
                    }`}
                  />
                  <span>
                    {!hasCompletedBiodata
                      ? "Lengkapi Biodata Anggota"
                      : cameraModal === "enroll"
                      ? hasFaceEnrolled
                        ? "Perbarui Data Wajah"
                        : "Daftar Wajah Biometrik"
                      : "Absen Kumpul · Scan Wajah"}
                  </span>
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {!hasCompletedBiodata
                    ? "Isi nomor WhatsApp aktif untuk pengingat absen sebelum melanjutkan."
                    : "Arahkan wajah ke tengah lingkaran, foto akan tertangkap otomatis."}
                </p>
              </div>
              <button
                type="button"
                onClick={closeCameraModal}
                aria-label="Tutup kamera"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!hasCompletedBiodata ? (
              <form onSubmit={handleSaveBiodata} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    value={bioFullName ?? profile?.full_name ?? ""}
                    onChange={(e) => setBioFullName(e.target.value)}
                    placeholder="Masukkan nama lengkap Anda"
                    className="h-11.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Email Terdaftar
                  </label>
                  <input
                    type="email"
                    disabled
                    value={profile?.email ?? user?.email ?? ""}
                    className="h-11.5 w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-500 dark:border-slate-800 dark:bg-[#0b121e]/70 dark:text-slate-400"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Nomor WhatsApp / HP Aktif
                  </label>
                  <input
                    type="tel"
                    required
                    value={bioPhone ?? profile?.phone ?? ""}
                    onChange={(e) => setBioPhone(e.target.value)}
                    placeholder="Masukkan nomor WhatsApp"
                    className="h-11.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Digunakan untuk mengirim pengingat jadwal absen lewat WhatsApp.
                  </p>
                </div>

                {submitError && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                    <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{submitError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={savingBiodata}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-cyan-600 text-sm font-bold text-white shadow-sm transition hover:bg-cyan-500 active:scale-[0.98] disabled:opacity-50"
                >
                  {savingBiodata ? (
                    <>
                      <Loader2 className="h-4.5 w-4.5 animate-spin" />
                      <span>Menyimpan Biodata...</span>
                    </>
                  ) : (
                    <span>Simpan &amp; Lanjut ke Kamera</span>
                  )}
                </button>
              </form>
            ) : cameraModal === "enroll" ? (
              <FaceCamera
                mode="enroll"
                capturedPreviewUrl={captured?.previewUrl}
                onCapture={(payload) => {
                  setCaptured(payload);
                  setSubmitError(null);
                }}
                onResetCapture={handleResetCapture}
              />
            ) : (
              <FaceCamera
                mode="verify"
                enrolledDescriptor={profile?.face_descriptor}
                threshold={settings?.face_match_threshold ?? 0.52}
                requireFaceMatch={settings?.require_face_match ?? true}
                capturedPreviewUrl={captured?.previewUrl}
                capturedMeta={
                  captured
                    ? { similarity: captured.similarity, matched: captured.matched }
                    : null
                }
                onCapture={(payload) => {
                  setCaptured(payload);
                  setSubmitError(null);
                }}
                onResetCapture={handleResetCapture}
                disabled={!profile?.is_active}
              />
            )}

            {hasCompletedBiodata && submitError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            {hasCompletedBiodata &&
              captured &&
              (cameraModal === "enroll" ||
                !(settings?.require_face_match ?? true) ||
                captured.matched) && (
              <button
                type="button"
                onClick={
                  cameraModal === "enroll" ? handleSaveFace : handleSubmitAttendance
                }
                disabled={
                  cameraModal === "enroll"
                    ? savingFace
                    : submitting || !coords
                }
                className="flex h-12.5 w-full items-center justify-center gap-2 rounded-2xl bg-cyan-600 text-sm font-bold text-white shadow-sm transition hover:bg-cyan-500 active:scale-[0.98] disabled:opacity-50"
              >
                {cameraModal === "enroll" ? (
                  savingFace ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" />
                      <span>Menyimpan Data Wajah...</span>
                    </>
                  ) : (
                    <>
                      <Save className="h-4.5 w-4.5" />
                      <span>Simpan Data Wajah</span>
                    </>
                  )
                ) : submitting ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span>Mengirim Absen...</span>
                  </>
                ) : (
                  <>
                    <Send className="h-4.5 w-4.5" />
                    <span>Kirim Absen Kumpul</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      )}

      {/* CARD 2: STATUS BIOMETRIK WAJAH (Matches Screenshot 2) */}
      <section className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]">
        <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
          Status Biometrik Wajah
        </p>

        <div className="flex items-center gap-3">
          {enrolledPhotoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={enrolledPhotoUrl}
              alt="Foto wajah terdaftar"
              className="h-13 w-13 shrink-0 rounded-2xl border border-slate-200 object-cover dark:border-slate-700"
            />
          ) : (
            <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 text-slate-400 dark:border-slate-700 dark:bg-[#0b121e]">
              <ScanFace className="h-6 w-6" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  hasFaceEnrolled ? "bg-cyan-500" : "bg-amber-500"
                }`}
              />
              <p
                className={`text-sm font-bold ${
                  hasFaceEnrolled
                    ? "text-cyan-700 dark:text-cyan-400"
                    : "text-amber-700 dark:text-amber-400"
                }`}
              >
                {hasFaceEnrolled ? "Wajah Terdaftar" : "Wajah Belum Terdaftar"}
              </p>
            </div>
            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
              {profile?.face_enrolled_at
                ? `Terdaftar: ${formatDateTimeShortWIB(profile.face_enrolled_at)}`
                : "Daftar sekali saja dengan scan kamera otomatis"}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={profile?.is_active === false}
          onClick={openEnrollFlow}
          className="flex h-11 w-full items-center justify-center rounded-xl border border-amber-300 bg-amber-50/90 text-xs font-bold text-amber-800 transition hover:bg-amber-100 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20"
        >
          {hasFaceEnrolled ? "Perbarui Data Wajah" : "Daftar Wajah Sekarang"}
        </button>
      </section>

      {/* CARD 3: SESI ACARA HARI INI (Matches Screenshot 2) */}
      <section className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
            Sesi Acara Hari Ini
          </p>
          <Link
            href="/agenda"
            className="text-xs font-bold text-cyan-600 hover:underline dark:text-cyan-400"
          >
            Lihat Agenda →
          </Link>
        </div>

        {todayActivities.length === 0 ? (
          <div className="flex items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#0b121e]">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-200/70 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              <CalendarCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Belum Ada Acara Hari Ini
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Admin akan menambahkan jadwal &amp; lokasi sebelum acara dimulai.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {todayActivities.map((act) => {
              const isSelected = act.id === selectedActivityId;
              return (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => {
                    setSelectedActivityId(act.id);
                    handleResetCapture();
                    setSubmitSuccess(null);
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-2xl border-2 p-3.5 text-left transition ${
                    isSelected
                      ? "border-cyan-400 bg-cyan-50/50 dark:bg-cyan-500/10"
                      : "border-slate-200 bg-slate-50/70 hover:border-cyan-300 dark:border-slate-800 dark:bg-[#0b121e]"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-cyan-100 dark:bg-cyan-500/20">
                      <span className="h-3 w-3 rounded-full bg-cyan-400" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                        {act.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {act.start_time.slice(0, 5)} - {act.end_time.slice(0, 5)} WIB
                      </p>
                    </div>
                  </div>

                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                      isSelected
                        ? "border-cyan-300 bg-cyan-100/80 text-cyan-700 dark:border-cyan-500/40 dark:bg-cyan-500/20 dark:text-cyan-300"
                        : "border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {isSelected ? "Aktif" : "Pilih"}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export default function AbsenPage() {
  return (
    <AppShell requireUserOnly hideMobileHeader>
      <Suspense
        fallback={
          <div className="flex min-h-[50vh] items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-cyan-500" />
          </div>
        }
      >
        <AbsenContent />
      </Suspense>
    </AppShell>
  );
}
