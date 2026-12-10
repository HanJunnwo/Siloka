"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Crosshair,
  ExternalLink,
  Loader2,
  MapPin,
  Save,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { GeofenceMiniMap } from "@/components/GeofenceMiniMap";
import { createClient } from "@/lib/supabase/client";
import type { GeofenceSettings } from "@/lib/types";

export default function AdminLokasiPage() {
  const { user } = useAuth();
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
    latitude: -6.175392,
    longitude: 106.827153,
    radius_meters: 100,
    face_match_threshold: 0.52,
    work_start_time: "08:00",
    work_end_time: "16:00",
    late_tolerance_minutes: 15,
    require_geofence: true,
    require_face_match: true,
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
          location_name: s.location_name,
          address: s.address,
          latitude: s.latitude,
          longitude: s.longitude,
          radius_meters: s.radius_meters,
          face_match_threshold: s.face_match_threshold,
          work_start_time: s.work_start_time.slice(0, 5),
          work_end_time: s.work_end_time.slice(0, 5),
          late_tolerance_minutes: s.late_tolerance_minutes,
          require_geofence: s.require_geofence,
          require_face_match: s.require_face_match,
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
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
        }));
        setLocating(false);
        setFeedback({
          type: "success",
          text: `Koordinat berhasil diambil dari GPS perangkat (akurasi ±${Math.round(
            pos.coords.accuracy
          )} m). Jangan lupa klik Simpan.`,
        });
      },
      (err) => {
        setLocating(false);
        setFeedback({ type: "error", text: `Gagal mengambil GPS: ${err.message}` });
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("geofence_settings")
        .update({
          location_name: form.location_name.trim(),
          address: form.address.trim(),
          latitude: Number(form.latitude),
          longitude: Number(form.longitude),
          radius_meters: Number(form.radius_meters),
          face_match_threshold: Number(form.face_match_threshold),
          work_start_time: `${form.work_start_time}:00`,
          work_end_time: `${form.work_end_time}:00`,
          late_tolerance_minutes: Number(form.late_tolerance_minutes),
          require_geofence: form.require_geofence,
          require_face_match: form.require_face_match,
          updated_by: user?.id ?? null,
        })
        .eq("id", 1);

      if (error) throw new Error(error.message);
      setFeedback({
        type: "success",
        text: "Pengaturan titik lokasi geofence dan aturan presensi berhasil disimpan.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal menyimpan pengaturan.",
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <AppShell requireAdmin>
        <div className="flex min-h-[50vh] items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-teal-600" />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell requireAdmin>
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
            Pengaturan Lokasi & Geofence
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Atur 1 titik koordinat lokasi tetap, radius GPS (meter), jam kerja, dan sensitivitas wajah.
          </p>
        </div>

        {feedback && (
          <div
            className={`flex items-start gap-2 rounded-2xl border p-3.5 text-xs font-medium ${
              feedback.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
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
          {/* Location Card */}
          <section className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <MapPin className="h-4.5 w-4.5 text-teal-600 dark:text-teal-400" />
                <span>Titik Koordinat Tetap</span>
              </h2>
              <button
                type="button"
                onClick={handleUseCurrentGPS}
                disabled={locating}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-700 transition hover:bg-teal-100 dark:bg-teal-950 dark:text-teal-300"
              >
                {locating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Crosshair className="h-3.5 w-3.5" />
                )}
                <span>Gunakan GPS Lokasi Saya</span>
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Nama Titik Lokasi
              </label>
              <input
                type="text"
                required
                value={form.location_name}
                onChange={(e) => setForm((f) => ({ ...f, location_name: e.target.value }))}
                className="h-11.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Alamat Lengkap
              </label>
              <input
                type="text"
                required
                value={form.address}
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                className="h-11.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Latitude
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={form.latitude}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, latitude: parseFloat(e.target.value) || 0 }))
                  }
                  className="h-11.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Longitude
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={form.longitude}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, longitude: parseFloat(e.target.value) || 0 }))
                  }
                  className="h-11.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span>Radius Geofence (Meter)</span>
                <span className="font-bold text-teal-700 dark:text-teal-400">
                  {form.radius_meters} m
                </span>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={15}
                  max={1000}
                  step={5}
                  value={Math.min(1000, form.radius_meters)}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, radius_meters: Number(e.target.value) }))
                  }
                  className="flex-1 accent-teal-600"
                />
                <input
                  type="number"
                  min={10}
                  max={10000}
                  value={form.radius_meters}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, radius_meters: Number(e.target.value) || 50 }))
                  }
                  className="h-10 w-24 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-center text-sm font-semibold dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Klik langsung pada peta untuk memindahkan titik lokasi koordinat:
              </p>
              <GeofenceMiniMap
                targetLat={form.latitude}
                targetLng={form.longitude}
                radiusMeters={form.radius_meters}
                locationName={form.location_name || "Titik Lokasi"}
                heightClass="h-56 sm:h-64"
                interactivePick
                onPickLocation={(lat, lng) =>
                  setForm((f) => ({ ...f, latitude: lat, longitude: lng }))
                }
              />
            </div>

            <a
              href={`https://www.google.com/maps?q=${form.latitude},${form.longitude}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400"
            >
              <span>Pratinjau Koordinat di Google Maps</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </section>

          {/* Schedule & Security Rules */}
          <section className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/70">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <ShieldCheck className="h-4.5 w-4.5 text-teal-600 dark:text-teal-400" />
              <span>Jam Operasional & Validasi Biometrik</span>
            </h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Jam Masuk Default
                </label>
                <input
                  type="time"
                  required
                  value={form.work_start_time}
                  onChange={(e) => setForm((f) => ({ ...f, work_start_time: e.target.value }))}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Jam Pulang Default
                </label>
                <input
                  type="time"
                  required
                  value={form.work_end_time}
                  onChange={(e) => setForm((f) => ({ ...f, work_end_time: e.target.value }))}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Toleransi Telat (menit)
                </label>
                <input
                  type="number"
                  min={0}
                  max={240}
                  value={form.late_tolerance_minutes}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      late_tolerance_minutes: Number(e.target.value) || 0,
                    }))
                  }
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span>Batas Jarak Kemiripan Wajah (Threshold Face-API)</span>
                <span className="font-mono font-bold text-teal-700 dark:text-teal-400">
                  {form.face_match_threshold} (
                  {form.face_match_threshold <= 0.45
                    ? "Ketat"
                    : form.face_match_threshold <= 0.56
                    ? "Seimbang"
                    : "Longgar"}
                  )
                </span>
              </div>
              <input
                type="range"
                min={0.35}
                max={0.7}
                step={0.01}
                value={form.face_match_threshold}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    face_match_threshold: Number(e.target.value),
                  }))
                }
                className="w-full accent-teal-600"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Nilai lebih kecil = pencocokan wajah lebih ketat. Rekomendasi: 0.50 – 0.55.
              </p>
            </div>

            <div className="space-y-2.5 pt-1">
              <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={form.require_geofence}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, require_geofence: e.target.checked }))
                  }
                  className="h-4 w-4 rounded accent-teal-600"
                />
                <span>Wajibkan berada di dalam radius GPS untuk presensi</span>
              </label>

              <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={form.require_face_match}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, require_face_match: e.target.checked }))
                  }
                  className="h-4 w-4 rounded accent-teal-600"
                />
                <span>Wajibkan pencocokan wajah biometrik (Face Recognition)</span>
              </label>
            </div>
          </section>

          <button
            type="submit"
            disabled={saving}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-teal-600 text-sm font-bold text-white shadow-sm transition hover:bg-teal-700 disabled:opacity-60 sm:w-auto sm:px-8 dark:bg-teal-500 dark:text-slate-950"
          >
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Menyimpan Pengaturan...</span>
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                <span>Simpan Pengaturan Lokasi</span>
              </>
            )}
          </button>
        </form>
      </div>
    </AppShell>
  );
}
