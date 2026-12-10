"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  CalendarDays,
  Crosshair,
  Edit3,
  Loader2,
  MapPin,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { GeofenceMiniMap } from "@/components/GeofenceMiniMap";
import { formatDateID, getJakartaDateString } from "@/lib/geo";
import { createClient } from "@/lib/supabase/client";
import type {
  Activity,
  ActivityCategory,
  ActivityStatus,
  GeofenceSettings,
} from "@/lib/types";

const CATEGORIES: ActivityCategory[] = [
  "Pemanduan Wisata",
  "Kunjungan Tamu",
  "Rapat Dharma Wanita",
  "Pelatihan",
  "Lainnya",
];

const STATUS_LABELS: Record<ActivityStatus, string> = {
  scheduled: "Terjadwal",
  ongoing: "Berlangsung",
  completed: "Selesai",
  cancelled: "Dibatalkan",
};

export default function AdminAgendaPage() {
  const { user } = useAuth();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [defaultGeo, setDefaultGeo] = useState<GeofenceSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);

  const [form, setForm] = useState({
    title: "",
    category: "Pemanduan Wisata" as ActivityCategory,
    activity_date: "",
    start_time: "08:00",
    end_time: "12:00",
    location_name: "Sekretariat Dharma Wanita",
    latitude: -6.175392,
    longitude: 106.827153,
    radius_meters: 100,
    location_note: "",
    description: "",
    status: "scheduled" as ActivityStatus,
  });

  const loadActivities = useCallback(async () => {
    const supabase = createClient();
    const [actRes, geoRes] = await Promise.all([
      supabase
        .from("activities")
        .select("*")
        .order("activity_date", { ascending: false })
        .order("start_time", { ascending: true }),
      supabase.from("geofence_settings").select("*").eq("id", 1).maybeSingle(),
    ]);

    setActivities((actRes.data as Activity[]) ?? []);
    if (geoRes.data) setDefaultGeo(geoRes.data as GeofenceSettings);
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      const supabase = createClient();
      const [actRes, geoRes] = await Promise.all([
        supabase
          .from("activities")
          .select("*")
          .order("activity_date", { ascending: false })
          .order("start_time", { ascending: true }),
        supabase.from("geofence_settings").select("*").eq("id", 1).maybeSingle(),
      ]);

      if (!active) return;
      setActivities((actRes.data as Activity[]) ?? []);
      if (geoRes.data) setDefaultGeo(geoRes.data as GeofenceSettings);
      setLoading(false);
    }
    init();
    return () => {
      active = false;
    };
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm({
      title: "",
      category: "Pemanduan Wisata",
      activity_date: getJakartaDateString(),
      start_time: "08:00",
      end_time: "12:00",
      location_name: defaultGeo?.location_name || "Lokasi Acara Dharma Wanita",
      latitude: defaultGeo?.latitude ?? -6.175392,
      longitude: defaultGeo?.longitude ?? 106.827153,
      radius_meters: defaultGeo?.radius_meters ?? 100,
      location_note: "",
      description: "",
      status: "scheduled",
    });
    setModalOpen(true);
  };

  const openEdit = (act: Activity) => {
    setEditingId(act.id);
    setForm({
      title: act.title,
      category: act.category,
      activity_date: act.activity_date,
      start_time: act.start_time.slice(0, 5),
      end_time: act.end_time.slice(0, 5),
      location_name:
        act.location_name || defaultGeo?.location_name || "Lokasi Acara",
      latitude: act.latitude ?? defaultGeo?.latitude ?? -6.175392,
      longitude: act.longitude ?? defaultGeo?.longitude ?? 106.827153,
      radius_meters: act.radius_meters ?? defaultGeo?.radius_meters ?? 100,
      location_note: act.location_note || "",
      description: act.description || "",
      status: act.status,
    });
    setModalOpen(true);
  };

  const handleUseCurrentGPS = () => {
    if (!("geolocation" in navigator)) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((f) => ({
          ...f,
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
        }));
        setLocating(false);
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 12000 }
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const supabase = createClient();

    const payload = {
      title: form.title.trim(),
      category: form.category,
      activity_date: form.activity_date,
      start_time: `${form.start_time}:00`,
      end_time: `${form.end_time}:00`,
      location_name: form.location_name.trim() || null,
      latitude: Number(form.latitude),
      longitude: Number(form.longitude),
      radius_meters: Number(form.radius_meters),
      location_note: form.location_note.trim() || null,
      description: form.description.trim() || null,
      status: form.status,
    };

    if (editingId) {
      await supabase.from("activities").update(payload).eq("id", editingId);
    } else {
      await supabase.from("activities").insert({
        ...payload,
        created_by: user?.id ?? null,
      });
    }

    setSaving(false);
    setModalOpen(false);
    await loadActivities();
  };

  const handleDelete = async (act: Activity) => {
    if (!confirm(`Hapus acara "${act.title}"?`)) return;
    const supabase = createClient();
    await supabase.from("activities").delete().eq("id", act.id);
    await loadActivities();
  };

  return (
    <AppShell requireAdmin>
      <div className="space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
              Acara & Titik Lokasi Absen
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Admin menentukan kapan acara berlangsung dan titik lokasi GPS tempat anggota wajib absen.
            </p>
          </div>

          <button
            type="button"
            onClick={openCreate}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 text-xs font-bold text-slate-950 transition hover:bg-cyan-300"
          >
            <Plus className="h-4 w-4" />
            <span>Buat Acara Baru</span>
          </button>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-7 w-7 animate-spin text-cyan-500" />
          </div>
        ) : activities.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-800 dark:bg-[#0f1724]">
            <CalendarDays className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
              Belum ada acara Dharma Wanita yang dijadwalkan
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Klik &ldquo;Buat Acara Baru&rdquo; untuk menentukan jadwal & titik lokasi absennya.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {activities.map((act) => (
              <div
                key={act.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center dark:border-slate-800/90 dark:bg-[#0f1724]"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-cyan-700 dark:text-cyan-300">
                      {act.category}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                        act.status === "completed"
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : act.status === "cancelled"
                          ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                          : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      }`}
                    >
                      {STATUS_LABELS[act.status]}
                    </span>
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {formatDateID(act.activity_date)} · {act.start_time.slice(0, 5)}–{act.end_time.slice(0, 5)} WIB
                    </span>
                  </div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    {act.title}
                  </h2>
                  <p className="flex items-center gap-1.5 text-xs text-cyan-700 dark:text-cyan-400">
                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {act.location_name || defaultGeo?.location_name || "Lokasi Default"} · Radius{" "}
                      {act.radius_meters ?? defaultGeo?.radius_meters ?? 100} m
                    </span>
                  </p>
                  {act.description && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {act.description}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEdit(act)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(act)}
                    aria-label="Hapus acara"
                    className="inline-flex items-center justify-center rounded-xl border border-rose-500/30 p-2 text-rose-500 hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create/Edit Modal with Interactive Location Map */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs">
          <div className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-[#0f1724]">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingId ? "Edit Acara & Lokasi" : "Buat Acara & Lokasi Absen"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Judul Acara / Kegiatan
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Contoh: Pemanduan Wisata Museum"
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Kategori
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        category: e.target.value as ActivityCategory,
                      }))
                    }
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Status Acara
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        status: e.target.value as ActivityStatus,
                      }))
                    }
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
                  >
                    {Object.entries(STATUS_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Tanggal
                  </label>
                  <input
                    type="date"
                    required
                    value={form.activity_date}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, activity_date: e.target.value }))
                    }
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-2 text-xs dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Mulai
                  </label>
                  <input
                    type="time"
                    required
                    value={form.start_time}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, start_time: e.target.value }))
                    }
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-2 text-xs dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Selesai
                  </label>
                  <input
                    type="time"
                    required
                    value={form.end_time}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, end_time: e.target.value }))
                    }
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-2 text-xs dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
                  />
                </div>
              </div>

              {/* Per-Activity Geofence Location Picker */}
              <div className="space-y-2.5 rounded-2xl border border-cyan-500/30 bg-cyan-500/5 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-cyan-700 dark:text-cyan-300">
                    <MapPin className="h-4 w-4" />
                    <span>Titik Lokasi Absen Acara</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleUseCurrentGPS}
                    disabled={locating}
                    className="inline-flex items-center gap-1 rounded-lg bg-cyan-400 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-cyan-300"
                  >
                    {locating ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Crosshair className="h-3 w-3" />
                    )}
                    <span>Pakai GPS Saya</span>
                  </button>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Nama Tempat / Lokasi Acara
                  </label>
                  <input
                    type="text"
                    required
                    value={form.location_name}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, location_name: e.target.value }))
                    }
                    placeholder="Contoh: Museum Nasional / Balai Kota"
                    className="h-10.5 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold text-slate-500">
                      Latitude
                    </label>
                    <input
                      type="number"
                      step="any"
                      required
                      value={form.latitude}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          latitude: parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-2 font-mono text-[11px] dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold text-slate-500">
                      Longitude
                    </label>
                    <input
                      type="number"
                      step="any"
                      required
                      value={form.longitude}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          longitude: parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-2 font-mono text-[11px] dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold text-slate-500">
                      Radius (m)
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={10000}
                      required
                      value={form.radius_meters}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          radius_meters: Number(e.target.value) || 100,
                        }))
                      }
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-2 text-center text-xs font-bold dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
                    />
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Klik langsung pada peta untuk menentukan lokasi acara:
                </p>
                <GeofenceMiniMap
                  targetLat={form.latitude}
                  targetLng={form.longitude}
                  radiusMeters={form.radius_meters}
                  locationName={form.location_name || "Lokasi Acara"}
                  heightClass="h-44"
                  interactivePick
                  onPickLocation={(lat, lng) =>
                    setForm((f) => ({ ...f, latitude: lat, longitude: lng }))
                  }
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Deskripsi / Catatan Acara (opsional)
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, description: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-11 flex-1 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-11 flex-1 rounded-xl bg-cyan-400 text-xs font-bold text-slate-950 hover:bg-cyan-300 disabled:opacity-60"
                >
                  {saving ? "Menyimpan..." : "Simpan Acara"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
