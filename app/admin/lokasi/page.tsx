"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Crosshair,
  Loader2,
  LogOut,
  MapPin,
  Moon,
  Palette,
  Save,
  Sun,
  TriangleAlert,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { useFeedback } from "@/components/FeedbackProvider";
import { GeofenceMiniMap } from "@/components/GeofenceMiniMap";
import { useTheme } from "@/components/ThemeProvider";
import { createClient } from "@/lib/supabase/client";
import type { GeofenceSettings } from "@/lib/types";

export default function AdminLokasiPage() {
  const { user, signOut } = useAuth();
  const { confirmAction, notifySuccess, notifyError, notifyInfo } = useFeedback();
  const { theme, setTheme } = useTheme();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [form, setForm] = useState({
    location_name: "",
    address: "",
    latitude: "-6.175392",
    longitude: "106.827153",
    radius_meters: "100",
    face_match_threshold: 0.52,
    work_start_time: "08:00",
    work_end_time: "16:00",
    late_tolerance_minutes: 15,
    require_geofence: true,
    require_face_match: true,
    chairperson_name: "",
  });

  useEffect(() => {
    let active = true;
    async function loadSettings() {
      const supabase = createClient();
      const { data } = await supabase
        .from("geofence_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle();

      if (active && data) {
        const s = data as GeofenceSettings;
        setForm({
          location_name: s.location_name ?? "",
          address: s.address ?? "",
          latitude: String(s.latitude),
          longitude: String(s.longitude),
          radius_meters: String(s.radius_meters),
          face_match_threshold: s.face_match_threshold,
          work_start_time: s.work_start_time ? s.work_start_time.slice(0, 5) : "08:00",
          work_end_time: s.work_end_time ? s.work_end_time.slice(0, 5) : "16:00",
          late_tolerance_minutes: s.late_tolerance_minutes,
          require_geofence: s.require_geofence,
          require_face_match: s.require_face_match,
          chairperson_name: s.chairperson_name ?? "",
        });
      }
      if (active) setLoading(false);
    }
    loadSettings();
    return () => {
      active = false;
    };
  }, []);

  const handleUseCurrentGPS = () => {
    if (!("geolocation" in navigator)) {
      setFeedback({ type: "error", text: "Browser tidak mendukung GPS." });
      return;
    }
    setLocating(true);
    setFeedback(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((f) => ({
          ...f,
          latitude: String(Number(pos.coords.latitude.toFixed(6))),
          longitude: String(Number(pos.coords.longitude.toFixed(6))),
        }));
        setLocating(false);
        notifySuccess(
          `Koordinat GPS diambil (±${Math.round(pos.coords.accuracy)} m).`
        );
      },
      (err) => {
        setLocating(false);
        notifyError(`Gagal mengambil GPS: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const latNum = Number(form.latitude);
    const lngNum = Number(form.longitude);
    const radiusNum = Number(form.radius_meters);
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
      notifyError("Latitude dan Longitude harus berupa angka yang valid.");
      return;
    }
    if (!Number.isFinite(radiusNum) || radiusNum < 10) {
      notifyError("Batas radius presensi minimal 10 meter.");
      return;
    }

    const ok = await confirmAction({
      title: "Simpan Pengaturan Sistem?",
      message: "Perubahan lokasi, radius, dan aturan presensi akan langsung berlaku untuk seluruh anggota.",
      confirmLabel: "Ya, Simpan",
      tone: "primary",
    });
    if (!ok) return;

    setSaving(true);
    setFeedback(null);

    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("geofence_settings")
        .update({
          location_name: (form.location_name ?? "").trim(),
          address: (form.address ?? "").trim(),
          latitude: latNum,
          longitude: lngNum,
          radius_meters: Math.round(radiusNum),
          face_match_threshold: Number(form.face_match_threshold),
          work_start_time: `${form.work_start_time}:00`,
          work_end_time: `${form.work_end_time}:00`,
          late_tolerance_minutes: Number(form.late_tolerance_minutes),
          require_geofence: form.require_geofence,
          require_face_match: form.require_face_match,
          chairperson_name: form.chairperson_name.trim(),
          updated_by: user?.id ?? null,
        })
        .eq("id", 1);

      if (error) throw new Error(error.message);
      notifySuccess("Pengaturan sistem berhasil disimpan.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan pengaturan.";
      notifyError(msg);
      setFeedback({ type: "error", text: msg });
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    const ok = await confirmAction({
      title: "Keluar dari Siloka?",
      message: "Anda harus masuk kembali untuk mengakses Panel Admin.",
      confirmLabel: "Ya, Keluar",
      tone: "danger",
    });
    if (!ok) return;
    await signOut();
    notifyInfo("Anda telah keluar dari akun Admin.");
  };

  if (loading) {
    return (
      <AppShell requireAdmin mobileTitle="Pengaturan Sistem">
        <div className="flex min-h-[50vh] items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-cyan-600" />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell requireAdmin mobileTitle="Pengaturan Sistem">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="hidden md:block">
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
            Pengaturan Sistem
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Atur titik koordinat utama, radius GPS (meter), jam default, dan verifikasi wajah.
          </p>
        </div>

        {feedback && (
          <div
            className={`flex items-start gap-2 rounded-2xl border p-3.5 text-xs font-medium ${
              feedback.type === "success"
                ? "border-cyan-200 bg-cyan-50 text-cyan-800 dark:border-cyan-900/60 dark:bg-cyan-950/40 dark:text-cyan-300"
                : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          {/* Location Card (Matches Screenshots 1 & 2) */}
          <section className="space-y-4 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <MapPin className="h-4.5 w-4.5 text-cyan-600 dark:text-cyan-400" />
                <span>Titik Lokasi Utama &amp; Geofence</span>
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Pusat absensi utama Dharma Wanita (digunakan sebagai lokasi default acara).
              </p>
            </div>

            <button
              type="button"
              onClick={handleUseCurrentGPS}
              disabled={locating}
              className="flex h-11.5 w-full items-center justify-center gap-2 rounded-2xl border border-cyan-500/60 bg-white text-xs font-bold text-cyan-700 transition hover:bg-cyan-50 active:scale-[0.99] dark:border-cyan-500/40 dark:bg-[#0b121e] dark:text-cyan-300 dark:hover:bg-cyan-500/10"
            >
              {locating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Crosshair className="h-4 w-4" />
              )}
              <span>Ambil Lokasi Saat Ini</span>
            </button>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
                  <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" />
                  <span>Peta Geofence Presensi</span>
                </span>
                <span className="font-mono text-xs font-semibold text-cyan-600 dark:text-cyan-400">
                  Jangkauan: {form.radius_meters} meter
                </span>
              </div>

              <GeofenceMiniMap
                targetLat={Number(form.latitude) || 0}
                targetLng={Number(form.longitude) || 0}
                radiusMeters={Number(form.radius_meters) || 50}
                locationName={form.location_name || "Titik Lokasi"}
                heightClass="h-60 sm:h-64"
                interactivePick
                onPickLocation={(lat, lng) =>
                  setForm((f) => ({
                    ...f,
                    latitude: String(lat),
                    longitude: String(lng),
                  }))
                }
              />
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Latitude Lokasi
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={form.latitude}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, latitude: e.target.value }))
                  }
                  className="h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm font-medium text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Longitude Lokasi
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={form.longitude}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, longitude: e.target.value }))
                  }
                  className="h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm font-medium text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Batas Radius Presensi (Meter)
                </label>
                <div className="flex h-12 items-center rounded-xl border border-slate-200 bg-white px-3.5 focus-within:border-cyan-500 dark:border-slate-700 dark:bg-[#0b121e]">
                  <input
                    type="number"
                    min={10}
                    max={10000}
                    required
                    value={form.radius_meters}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, radius_meters: e.target.value }))
                    }
                    className="w-full bg-transparent text-sm font-semibold text-slate-900 outline-none dark:text-white"
                  />
                  <span className="shrink-0 text-xs font-medium text-slate-400">
                    Meter
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Presensi di luar radius ini otomatis ditolak oleh validasi sistem.
                </p>
              </div>
            </div>
          </section>

          {/* Chairperson Name Card for PDF Export */}
          <section className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Penandatangan Laporan PDF
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Nama Ketua Dharma Wanita akan ditampilkan pada bagian tanda tangan saat ekspor laporan PDF.
              </p>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
                Nama Ketua Dharma Wanita
              </label>
              <input
                type="text"
                value={form.chairperson_name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, chairperson_name: e.target.value }))
                }
                placeholder="Masukkan nama Ketua Dharma Wanita"
                className="h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
              />
            </div>
          </section>

          <button
            type="submit"
            disabled={saving}
            className="flex h-12.5 w-full items-center justify-center gap-2 rounded-2xl bg-cyan-600 text-sm font-bold text-white shadow-sm transition hover:bg-cyan-500 active:scale-[0.99] disabled:opacity-60"
          >
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Menyimpan Pengaturan...</span>
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                <span>Simpan Pengaturan Sistem</span>
              </>
            )}
          </button>
        </form>

        {/* Tema Tampilan Sistem Card (Admin Setelan) */}
        <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]">
          <div className="flex items-start gap-2.5">
            <Palette className="mt-0.5 h-4.5 w-4.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Tema Tampilan Sistem
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Pilih mode tampilan antarmuka (Light Mode atau Dark Mode)
              </p>
            </div>
          </div>

          <div className="my-4 h-px bg-slate-100 dark:bg-slate-800" />

          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setTheme("light")}
              className={`flex w-full items-start gap-3.5 rounded-2xl border p-4 text-left transition ${
                theme === "light"
                  ? "border-cyan-500 bg-cyan-50/40 ring-1 ring-cyan-500/30 dark:bg-cyan-500/10"
                  : "border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0b121e] dark:hover:bg-slate-800/50"
              }`}
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100/80 text-amber-500 dark:bg-amber-500/15 dark:text-amber-300">
                <Sun className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    Mode Terang
                  </span>
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                      theme === "light"
                        ? "border-cyan-600 bg-cyan-600 text-white"
                        : "border-slate-300 dark:border-slate-600"
                    }`}
                  >
                    {theme === "light" && (
                      <span className="h-2 w-2 rounded-full bg-white" />
                    )}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Latar belakang putih bersih dengan kontras tinggi, ideal untuk suasana siang hari.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setTheme("dark")}
              className={`flex w-full items-start gap-3.5 rounded-2xl border p-4 text-left transition ${
                theme === "dark"
                  ? "border-cyan-500 bg-cyan-50/40 ring-1 ring-cyan-500/30 dark:bg-cyan-500/10"
                  : "border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0b121e] dark:hover:bg-slate-800/50"
              }`}
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-cyan-300">
                <Moon className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    Mode Gelap
                  </span>
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                      theme === "dark"
                        ? "border-cyan-400 bg-cyan-400 text-slate-950"
                        : "border-slate-300 dark:border-slate-600"
                    }`}
                  >
                    {theme === "dark" && (
                      <span className="h-2 w-2 rounded-full bg-slate-950" />
                    )}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Tampilan gelap modern Siloka Dharma Wanita, nyaman di mata dan hemat daya perangkat.
                </p>
              </div>
            </button>
          </div>
        </section>

        {/* Logout Button */}
        <button
          type="button"
          onClick={handleLogout}
          className="flex h-12.5 w-full items-center justify-center gap-2 rounded-2xl border border-rose-300 bg-rose-50/80 text-sm font-bold text-rose-600 transition hover:bg-rose-100 active:scale-[0.99] dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
        >
          <LogOut className="h-4 w-4" />
          <span>Keluar dari Akun (Logout)</span>
        </button>
      </div>
    </AppShell>
  );
}
