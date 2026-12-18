"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calendar,
  Camera,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Image as ImageIcon,
  Loader2,
  MapPin,
  ScanFace,
  Search,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useFeedback } from "@/components/FeedbackProvider";
import { formatDateID, formatDistance, formatTimeWIB, getJakartaDateString } from "@/lib/geo";
import { createClient } from "@/lib/supabase/client";
import type { Activity, Attendance, Profile } from "@/lib/types";

export default function AdminRekapPage() {
  const { confirmAction, notifySuccess, notifyError } = useFeedback();
  const [todayLabel, setTodayLabel] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [activityFilter, setActivityFilter] = useState<number | "all">("all");

  const [members, setMembers] = useState<Profile[]>([]);
  const [records, setRecords] = useState<Attendance[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);

  const [photoModal, setPhotoModal] = useState<{
    title: string;
    subtitle: string;
    inUrl: string | null;
    outUrl: string | null;
    loading: boolean;
  } | null>(null);

  const loadData = useCallback(async () => {
    const supabase = createClient();
    const today = getJakartaDateString();

    const [recRes, memRes, actRes] = await Promise.all([
      supabase
        .from("attendances")
        .select(
          "*, profiles(id, full_name, guide_code, email, phone, specialization), activities(id, title, category, activity_date, start_time, end_time)"
        )
        .order("attendance_date", { ascending: false })
        .order("check_in_at", { ascending: false }),
      supabase
        .from("profiles")
        .select("*")
        .eq("role", "anggota")
        .order("full_name", { ascending: true }),
      supabase
        .from("activities")
        .select("*")
        .neq("status", "cancelled")
        .order("activity_date", { ascending: false })
        .order("start_time", { ascending: false }),
    ]);

    setTodayLabel(today.split("-").reverse().join("/"));
    setRecords((recRes.data as Attendance[]) ?? []);
    setMembers((memRes.data as Profile[]) ?? []);
    setActivities((actRes.data as Activity[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    async function fetchAll() {
      const supabase = createClient();
      const today = getJakartaDateString();

      const [recRes, memRes, actRes] = await Promise.all([
        supabase
          .from("attendances")
          .select(
            "*, profiles(id, full_name, guide_code, email, phone, specialization), activities(id, title, category, activity_date, start_time, end_time)"
          )
          .order("attendance_date", { ascending: false })
          .order("check_in_at", { ascending: false }),
        supabase
          .from("profiles")
          .select("*")
          .eq("role", "anggota")
          .order("full_name", { ascending: true }),
        supabase
          .from("activities")
          .select("*")
          .neq("status", "cancelled")
          .order("activity_date", { ascending: false })
          .order("start_time", { ascending: false }),
      ]);

      if (!active) return;
      setTodayLabel(today.split("-").reverse().join("/"));
      setRecords((recRes.data as Attendance[]) ?? []);
      setMembers((memRes.data as Profile[]) ?? []);
      setActivities((actRes.data as Activity[]) ?? []);
      setLoading(false);
    }

    fetchAll();
    return () => {
      active = false;
    };
  }, []);

  const anggotaMembers = useMemo(
    () => members.filter((m) => m.role === "anggota"),
    [members]
  );

  const anggotaIds = useMemo(
    () => new Set(anggotaMembers.map((m) => m.id)),
    [anggotaMembers]
  );

  const eventSummaries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const totalAnggota = anggotaMembers.length;

    return activities
      .filter((act) => {
        if (activityFilter !== "all" && act.id !== activityFilter) return false;
        if (!q || activityFilter !== "all") return true;
        return (
          act.title.toLowerCase().includes(q) ||
          (act.location_name || "").toLowerCase().includes(q) ||
          act.activity_date.includes(q)
        );
      })
      .map((act) => {
        const eventRecords = records.filter(
          (r) => r.activity_id === act.id && anggotaIds.has(r.user_id)
        );
        const presentUserIds = new Set(eventRecords.map((r) => r.user_id));
        const hadirCount = presentUserIds.size;
        const tidakHadirCount = Math.max(0, totalAnggota - hadirCount);
        return {
          activity: act,
          hadirCount,
          tidakHadirCount,
          totalAnggota,
          eventRecords,
          presentUserIds,
        };
      });
  }, [activities, records, anggotaMembers, anggotaIds, activityFilter, searchQuery]);

  const selectedEventSummary = useMemo(() => {
    if (activityFilter === "all") return null;
    return eventSummaries.find((e) => e.activity.id === activityFilter) ?? null;
  }, [activityFilter, eventSummaries]);

  const selectedEventMemberRows = useMemo(() => {
    if (!selectedEventSummary) return [];
    const q = searchQuery.trim().toLowerCase();
    const recordByUser = new Map<string, Attendance>();
    for (const rec of selectedEventSummary.eventRecords) {
      if (!recordByUser.has(rec.user_id)) {
        recordByUser.set(rec.user_id, rec);
      }
    }

    return anggotaMembers
      .filter((m) => {
        if (!q) return true;
        return (
          m.full_name.toLowerCase().includes(q) ||
          m.email.toLowerCase().includes(q)
        );
      })
      .map((member) => {
        const att = recordByUser.get(member.id) ?? null;
        return {
          member,
          att,
          present: Boolean(att),
        };
      });
  }, [selectedEventSummary, anggotaMembers, searchQuery]);

  const openPhotoModal = async (att: Attendance) => {
    setPhotoModal({
      title: att.profiles?.full_name || "Anggota",
      subtitle: `${formatDateID(att.attendance_date)} · ${
        att.activities?.title || "Presensi Acara"
      }`,
      inUrl: null,
      outUrl: null,
      loading: true,
    });

    const supabase = createClient();
    const [inRes, outRes] = await Promise.all([
      att.check_in_photo_path
        ? supabase.storage
            .from("attendance-photos")
            .createSignedUrl(att.check_in_photo_path, 300)
        : Promise.resolve({ data: null }),
      att.check_out_photo_path
        ? supabase.storage
            .from("attendance-photos")
            .createSignedUrl(att.check_out_photo_path, 300)
        : Promise.resolve({ data: null }),
    ]);

    setPhotoModal((prev) =>
      prev
        ? {
            ...prev,
            inUrl: inRes.data?.signedUrl ?? null,
            outUrl: outRes.data?.signedUrl ?? null,
            loading: false,
          }
        : null
    );
  };

  const handleDelete = async (att: Attendance) => {
    const ok = await confirmAction({
      title: "Hapus Catatan Presensi?",
      message: `Catatan hadir ${
        att.profiles?.full_name || "anggota"
      } pada ${formatDateID(att.attendance_date)} akan dihapus permanen.`,
      confirmLabel: "Ya, Hapus",
      tone: "danger",
    });
    if (!ok) return;
    const supabase = createClient();
    const { error } = await supabase.from("attendances").delete().eq("id", att.id);
    if (error) {
      notifyError(`Gagal menghapus presensi: ${error.message}`);
      return;
    }
    notifySuccess("Catatan presensi berhasil dihapus.");
    await loadData();
  };

  const exportCSV = () => {
    const escapeCell = (val: string | number | null | undefined) => {
      const s = val === null || val === undefined ? "" : String(val);
      return `"${s.replace(/"/g, '""')}"`;
    };

    let headers: string[] = [];
    let rows: (string | number | null | undefined)[][] = [];
    let filename = "rekap-presensi-siloka.csv";

    if (selectedEventSummary) {
      const act = selectedEventSummary.activity;
      headers = [
        "No",
        "Nama Acara",
        "Tanggal",
        "Nama Anggota",
        "Email",
        "Status",
        "Jam Kumpul (WIB)",
        "Jarak (m)",
      ];
      rows = selectedEventMemberRows.map(({ member, att, present }, idx) => [
        idx + 1,
        act.title,
        formatDateID(act.activity_date),
        member.full_name,
        member.email,
        present ? "Hadir" : "Tidak Hadir",
        att ? formatTimeWIB(att.check_in_at) : "-",
        att && typeof att.check_in_distance_m === "number"
          ? Math.round(att.check_in_distance_m)
          : "-",
      ]);
      filename = `rekap-${act.activity_date}-${act.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")}.csv`;
    } else {
      headers = [
        "No",
        "Tanggal",
        "Jam Mulai (WIB)",
        "Nama Acara",
        "Lokasi",
        "Jumlah Hadir",
        "Jumlah Tidak Hadir",
        "Total Anggota",
      ];
      rows = eventSummaries.map((item, idx) => [
        idx + 1,
        formatDateID(item.activity.activity_date),
        item.activity.start_time.slice(0, 5),
        item.activity.title,
        item.activity.location_name || "-",
        item.hadirCount,
        item.tidakHadirCount,
        item.totalAnggota,
      ]);
      filename = "rekap-per-acara-siloka.csv";
    }

    const csvContent =
      "\uFEFF" +
      [
        headers.map(escapeCell).join(","),
        ...rows.map((row) => row.map(escapeCell).join(",")),
      ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalHadirAllEvents = useMemo(
    () => eventSummaries.reduce((acc, item) => acc + item.hadirCount, 0),
    [eventSummaries]
  );

  const totalTidakHadirAllEvents = useMemo(
    () => eventSummaries.reduce((acc, item) => acc + item.tidakHadirCount, 0),
    [eventSummaries]
  );

  return (
    <AppShell requireAdmin mobileTitle="Rekapitulasi Presensi">
      <div className="mx-auto max-w-2xl space-y-4 print:hidden">
        {/* Desktop Header Bar */}
        <div className="hidden items-center justify-between gap-2 md:flex">
          <div>
            <h1 className="text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
              Rekapitulasi Presensi
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Rekap kehadiran anggota per acara Dharma Wanita
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-300">
            <span className="h-2 w-2 rounded-full bg-cyan-400" />
            <span>{todayLabel || "--/--/----"}</span>
          </div>
        </div>

        <div className="md:hidden">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Rekap kehadiran anggota per acara Dharma Wanita
          </p>
        </div>

        {/* Search, Per-Acara Filter & Export Card */}
        <section className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                activityFilter === "all"
                  ? "Cari nama acara atau lokasi..."
                  : "Cari nama anggota atau email..."
              }
              className="h-11 w-full rounded-2xl border border-slate-200 bg-slate-50 pr-4 pl-10 text-xs text-slate-900 outline-none transition focus:border-cyan-500 dark:border-slate-800 dark:bg-[#0b121e] dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="rekap-activity-filter"
              className="mb-1.5 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
            >
              Filter Acara
            </label>
            <select
              id="rekap-activity-filter"
              value={activityFilter === "all" ? "all" : String(activityFilter)}
              onChange={(e) => {
                const val = e.target.value;
                setActivityFilter(val === "all" ? "all" : Number(val));
                setSearchQuery("");
              }}
              className="h-11 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-900 outline-none transition focus:border-cyan-500 dark:border-slate-800 dark:bg-[#0b121e] dark:text-white"
            >
              <option value="all">Semua Acara ({activities.length})</option>
              {activities.map((act) => (
                <option key={act.id} value={act.id}>
                  {act.title} — {formatDateID(act.activity_date)}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={exportCSV}
              disabled={eventSummaries.length === 0}
              className="flex h-10.5 items-center justify-center gap-2 rounded-2xl bg-cyan-500 px-3.5 text-xs font-bold text-slate-950 shadow-xs transition hover:bg-cyan-400 active:scale-[0.99] disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              disabled={eventSummaries.length === 0}
              className="flex h-10.5 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 active:scale-[0.99] disabled:opacity-50 dark:border-slate-700 dark:bg-[#0b121e] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FileText className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
              <span>Export PDF</span>
            </button>
          </div>
        </section>

        {/* Content */}
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-7 w-7 animate-spin text-cyan-500" />
          </div>
        ) : activities.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-800 dark:bg-[#0f1724]">
            <Calendar className="mx-auto h-10 w-10 text-cyan-500/70" />
            <h2 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
              Rekapitulasi Presensi Masih Kosong
            </h2>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Belum ada acara yang dibuat. Buat acara terlebih dahulu agar rekap mulai terisi.
            </p>
            <Link
              href="/admin/agenda"
              className="mt-4 inline-flex h-10 items-center justify-center rounded-xl bg-cyan-400 px-4 text-xs font-bold text-slate-950 hover:bg-cyan-300"
            >
              + Buat Acara Baru
            </Link>
          </div>
        ) : selectedEventSummary ? (
          /* Single Event Detail: Hadir & Tidak Hadir per Anggota */
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-2xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-2.5 text-xs text-cyan-800 dark:text-cyan-300">
              <span className="truncate font-semibold">
                {selectedEventSummary.activity.title} ·{" "}
                {formatDateID(selectedEventSummary.activity.activity_date)}
              </span>
              <button
                type="button"
                onClick={() => {
                  setActivityFilter("all");
                  setSearchQuery("");
                }}
                className="shrink-0 font-bold underline"
              >
                Semua Acara
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-center">
                <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  Hadir
                </p>
                <p className="mt-0.5 text-base font-extrabold text-emerald-700 dark:text-emerald-400">
                  {selectedEventSummary.hadirCount} Orang
                </p>
              </div>
              <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-center">
                <p className="text-[11px] font-medium text-rose-700 dark:text-rose-300">
                  Tidak Hadir
                </p>
                <p className="mt-0.5 text-base font-extrabold text-rose-700 dark:text-rose-400">
                  {selectedEventSummary.tidakHadirCount} Orang
                </p>
              </div>
            </div>

            {selectedEventMemberRows.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-[#0f1724]">
                Tidak ada anggota yang cocok dengan pencarian.
              </div>
            ) : (
              <div className="space-y-2.5">
                {selectedEventMemberRows.map(({ member, att, present }) => (
                  <div
                    key={member.id}
                    className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                            {member.full_name}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                              present
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                            }`}
                          >
                            {present ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : (
                              <XCircle className="h-3 w-3" />
                            )}
                            <span>{present ? "Hadir" : "Tidak Hadir"}</span>
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {member.email}
                        </p>
                      </div>

                      {att && (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openPhotoModal(att)}
                            className="inline-flex items-center gap-1 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-700 hover:bg-cyan-500/20 dark:text-cyan-300"
                          >
                            <ImageIcon className="h-3.5 w-3.5" />
                            <span>Foto</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(att)}
                            aria-label="Hapus catatan"
                            className="rounded-xl border border-rose-500/30 p-1.5 text-rose-500 hover:bg-rose-500/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {att && (
                      <div className="mt-3 grid grid-cols-2 gap-2.5 rounded-2xl border border-slate-200/70 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-[#0b121e]">
                        <div>
                          <span className="text-[11px] text-slate-400">Jam Kumpul</span>
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {formatTimeWIB(att.check_in_at)}
                          </p>
                        </div>
                        <div>
                          <span className="text-[11px] text-slate-400">Lokasi &amp; Wajah</span>
                          <p className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                            <MapPin className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
                            {formatDistance(att.check_in_distance_m)}
                            {att.check_in_face_similarity !== null && (
                              <>
                                <span>·</span>
                                <ScanFace className="h-3.5 w-3.5 text-cyan-500" />
                                {att.check_in_face_similarity.toFixed(0)}%
                              </>
                            )}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : eventSummaries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-[#0f1724]">
            Tidak ada acara yang cocok dengan pencarian.
          </div>
        ) : (
          /* Per-Acara Summary Cards */
          <div className="space-y-3">
            {eventSummaries.map(({ activity: act, hadirCount, tidakHadirCount }) => (
              <div
                key={act.id}
                className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      {act.title}
                    </h2>
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                      {act.location_name || "Lokasi Dharma Wanita"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                      {hadirCount} Hadir
                    </span>
                    <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
                      {tidakHadirCount} Tidak Hadir
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5 rounded-2xl border border-slate-200/70 bg-slate-50/70 p-3.5 text-xs dark:border-slate-800 dark:bg-[#0b121e]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Tanggal Acara:</span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {formatDateID(act.activity_date)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Jam Presensi:</span>
                    <span className="font-mono font-bold text-cyan-700 dark:text-cyan-400">
                      {act.end_time && act.end_time > act.start_time
                        ? `${act.start_time.slice(0, 5)} – ${act.end_time.slice(0, 5)} WIB`
                        : `${act.start_time.slice(0, 5)} WIB`}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setActivityFilter(act.id);
                    setSearchQuery("");
                  }}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-cyan-600 text-xs font-bold text-white shadow-xs transition hover:bg-cyan-500 active:scale-[0.99]"
                >
                  <Eye className="h-4 w-4" />
                  <span>Lihat Detail Kehadiran</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Photo Modal */}
      {photoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs print:hidden">
          <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-[#0f1724]">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {photoModal.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {photoModal.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPhotoModal(null)}
                className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {photoModal.loading ? (
              <div className="flex h-48 items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-cyan-500" />
              </div>
            ) : (
              <div className="space-y-1.5">
                <p className="flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <Camera className="h-3.5 w-3.5" /> Foto Bukti Presensi
                </p>
                {photoModal.inUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={photoModal.inUrl}
                    alt="Foto Presensi"
                    className="mx-auto aspect-[3/4] max-h-80 w-auto rounded-2xl object-cover"
                  />
                ) : (
                  <div className="flex aspect-[3/4] max-h-72 items-center justify-center rounded-2xl bg-slate-100 text-xs text-slate-400 dark:bg-slate-800">
                    Tidak ada foto
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Clean A4 PDF / Print Report View (Pure White Background) */}
      <div className="hidden bg-white text-slate-900 print:block">
        <div className="border-b-2 border-slate-900 pb-3">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold tracking-widest text-cyan-700 uppercase">
                SILOKA · Dharma Wanita
              </p>
              <h1 className="mt-0.5 text-xl font-bold text-slate-900">
                Laporan Rekapitulasi Presensi
              </h1>
              <p className="text-xs text-slate-600">
                {selectedEventSummary
                  ? `${selectedEventSummary.activity.title} · ${formatDateID(
                      selectedEventSummary.activity.activity_date
                    )}`
                  : "Ringkasan Kehadiran Per Acara"}
              </p>
            </div>
            <div className="text-right text-[11px] text-slate-600">
              <p>
                Total Anggota:{" "}
                <strong className="text-slate-900">
                  {anggotaMembers.length} Orang
                </strong>
              </p>
              <p>
                Dicetak:{" "}
                <strong className="text-slate-900">{todayLabel || "-"}</strong>
              </p>
            </div>
          </div>
        </div>

        <div className="my-4 grid grid-cols-3 gap-3 text-center">
          <div className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2">
            <p className="text-[10px] font-semibold text-slate-500 uppercase">
              {selectedEventSummary ? "Total Anggota" : "Total Acara"}
            </p>
            <p className="mt-0.5 text-base font-bold text-slate-900">
              {selectedEventSummary
                ? selectedEventSummary.totalAnggota
                : eventSummaries.length}
            </p>
          </div>
          <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2">
            <p className="text-[10px] font-semibold text-emerald-700 uppercase">
              Hadir
            </p>
            <p className="mt-0.5 text-base font-bold text-emerald-800">
              {selectedEventSummary
                ? selectedEventSummary.hadirCount
                : totalHadirAllEvents}
            </p>
          </div>
          <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2">
            <p className="text-[10px] font-semibold text-rose-700 uppercase">
              Tidak Hadir
            </p>
            <p className="mt-0.5 text-base font-bold text-rose-800">
              {selectedEventSummary
                ? selectedEventSummary.tidakHadirCount
                : totalTidakHadirAllEvents}
            </p>
          </div>
        </div>

        {selectedEventSummary ? (
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-y border-slate-400 bg-slate-100 text-[11px] font-bold text-slate-800">
                <th className="px-2.5 py-2">No</th>
                <th className="px-2.5 py-2">Nama Anggota</th>
                <th className="px-2.5 py-2">Email</th>
                <th className="px-2.5 py-2">Jam Kumpul</th>
                <th className="px-2.5 py-2">Jarak</th>
                <th className="px-2.5 py-2 text-right">Status</th>
              </tr>
            </thead>
            <tbody>
              {selectedEventMemberRows.map(({ member, att, present }, idx) => (
                <tr
                  key={member.id}
                  className="border-b border-slate-200 odd:bg-white even:bg-slate-50/50"
                >
                  <td className="px-2.5 py-2">{idx + 1}</td>
                  <td className="px-2.5 py-2 font-semibold">{member.full_name}</td>
                  <td className="px-2.5 py-2 text-slate-600">{member.email}</td>
                  <td className="px-2.5 py-2 whitespace-nowrap">
                    {att ? formatTimeWIB(att.check_in_at) : "-"}
                  </td>
                  <td className="px-2.5 py-2 whitespace-nowrap">
                    {att ? formatDistance(att.check_in_distance_m) : "-"}
                  </td>
                  <td
                    className={`px-2.5 py-2 text-right font-bold ${
                      present ? "text-emerald-700" : "text-rose-700"
                    }`}
                  >
                    {present ? "Hadir" : "Tidak Hadir"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-y border-slate-400 bg-slate-100 text-[11px] font-bold text-slate-800">
                <th className="px-2.5 py-2">No</th>
                <th className="px-2.5 py-2">Tanggal</th>
                <th className="px-2.5 py-2">Jam</th>
                <th className="px-2.5 py-2">Nama Acara</th>
                <th className="px-2.5 py-2">Lokasi</th>
                <th className="px-2.5 py-2 text-center">Hadir</th>
                <th className="px-2.5 py-2 text-right">Tidak Hadir</th>
              </tr>
            </thead>
            <tbody>
              {eventSummaries.map(
                ({ activity: act, hadirCount, tidakHadirCount }, idx) => (
                  <tr
                    key={act.id}
                    className="border-b border-slate-200 odd:bg-white even:bg-slate-50/50"
                  >
                    <td className="px-2.5 py-2">{idx + 1}</td>
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      {formatDateID(act.activity_date)}
                    </td>
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      {act.start_time.slice(0, 5)} WIB
                    </td>
                    <td className="px-2.5 py-2 font-semibold">{act.title}</td>
                    <td className="px-2.5 py-2">{act.location_name || "-"}</td>
                    <td className="px-2.5 py-2 text-center font-bold text-emerald-700">
                      {hadirCount}
                    </td>
                    <td className="px-2.5 py-2 text-right font-bold text-rose-700">
                      {tidakHadirCount}
                    </td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        )}

        <div className="mt-8 flex justify-end">
          <div className="w-52 text-center text-xs text-slate-700">
            <p>Mengetahui,</p>
            <p className="font-semibold text-slate-900">
              Admin / Ketua Dharma Wanita
            </p>
            <div className="h-14" />
            <p className="border-t border-slate-400 pt-1 text-[11px] text-slate-500">
              SILOKA · Sistem Presensi Digital
            </p>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
