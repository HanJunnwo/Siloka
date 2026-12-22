"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calendar,
  Camera,
  CheckCircle2,
  ChevronLeft,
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
  const [photoMap, setPhotoMap] = useState<Record<string, string>>({});
  const [records, setRecords] = useState<Attendance[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [chairpersonName, setChairpersonName] = useState("");
  const [loading, setLoading] = useState(true);

  const [photoModal, setPhotoModal] = useState<{
    title: string;
    subtitle: string;
    inUrl: string | null;
    outUrl: string | null;
    loading: boolean;
  } | null>(null);

  const resolveMemberPhotos = useCallback(async (list: Profile[]) => {
    const map: Record<string, string> = {};
    const paths: string[] = [];
    const pathToIds: Record<string, string[]> = {};

    for (const m of list) {
      if (m.face_enrolled_at && m.face_photo_url) {
        paths.push(m.face_photo_url);
        pathToIds[m.face_photo_url] = [
          ...(pathToIds[m.face_photo_url] || []),
          m.id,
        ];
      }
    }

    if (paths.length > 0) {
      const supabase = createClient();
      const { data: signedList } = await supabase.storage
        .from("face-references")
        .createSignedUrls(paths, 600);

      if (signedList) {
        for (const item of signedList) {
          if (item.path && item.signedUrl) {
            for (const id of pathToIds[item.path] || []) {
              map[id] = item.signedUrl;
            }
          }
        }
      }
    }

    return map;
  }, []);

  const fetchAllAttendances = useCallback(
    async (supabase: ReturnType<typeof createClient>) => {
      const pageSize = 1000;
      const all: Attendance[] = [];
      for (let from = 0; ; from += pageSize) {
        const { data, error } = await supabase
          .from("attendances")
          .select(
            "*, profiles(id, full_name, guide_code, email, phone, specialization), activities(id, title, category, activity_date, start_time, end_time)"
          )
          .order("attendance_date", { ascending: false })
          .order("check_in_at", { ascending: false })
          .range(from, from + pageSize - 1);
        if (error || !data || data.length === 0) break;
        all.push(...(data as Attendance[]));
        if (data.length < pageSize) break;
      }
      return all;
    },
    []
  );

  const loadData = useCallback(async () => {
    const supabase = createClient();
    const today = getJakartaDateString();

    const [allRecords, memRes, actRes, setRes] = await Promise.all([
      fetchAllAttendances(supabase),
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
      supabase
        .from("geofence_settings")
        .select("chairperson_name")
        .eq("id", 1)
        .maybeSingle(),
    ]);

    const memberList = (memRes.data as Profile[]) ?? [];
    setTodayLabel(today.split("-").reverse().join("/"));
    setRecords(allRecords);
    setMembers(memberList);
    setActivities((actRes.data as Activity[]) ?? []);
    setChairpersonName(
      (setRes.data as { chairperson_name?: string | null } | null)
        ?.chairperson_name?.trim() || ""
    );
    const photos = await resolveMemberPhotos(memberList);
    setPhotoMap(photos);
    setLoading(false);
  }, [fetchAllAttendances, resolveMemberPhotos]);

  useEffect(() => {
    let active = true;
    async function fetchAll() {
      const supabase = createClient();
      const today = getJakartaDateString();

      const [allRecords, memRes, actRes, setRes] = await Promise.all([
        fetchAllAttendances(supabase),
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
        supabase
          .from("geofence_settings")
          .select("chairperson_name")
          .eq("id", 1)
          .maybeSingle(),
      ]);

      if (!active) return;
      const memberList = (memRes.data as Profile[]) ?? [];
      setTodayLabel(today.split("-").reverse().join("/"));
      setRecords(allRecords);
      setMembers(memberList);
      setActivities((actRes.data as Activity[]) ?? []);
      setChairpersonName(
        (setRes.data as { chairperson_name?: string | null } | null)
          ?.chairperson_name?.trim() || ""
      );
      const photos = await resolveMemberPhotos(memberList);
      if (!active) return;
      setPhotoMap(photos);
      setLoading(false);
    }

    fetchAll();
    return () => {
      active = false;
    };
  }, [fetchAllAttendances, resolveMemberPhotos]);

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

  const exportEventCSV = () => {
    if (!selectedEventSummary) return;
    const act = selectedEventSummary.activity;
    const escapeCell = (val: string | number | null | undefined) => {
      const s = val === null || val === undefined ? "" : String(val);
      return `"${s.replace(/"/g, '""')}"`;
    };

    const headers = [
      "No",
      "Nama Acara",
      "Tanggal Acara",
      "Jam Presensi",
      "Lokasi Acara",
      "Nama Anggota",
      "Email",
      "Status Kehadiran",
      "Jam Kumpul (WIB)",
      "Jarak Lokasi (m)",
      "Kemiripan Wajah (%)",
    ];

    const timeRange =
      act.end_time && act.end_time > act.start_time
        ? `${act.start_time.slice(0, 5)} - ${act.end_time.slice(0, 5)} WIB`
        : `${act.start_time.slice(0, 5)} WIB`;

    const rows = selectedEventMemberRows.map(({ member, att, present }, idx) => [
      idx + 1,
      act.title,
      formatDateID(act.activity_date),
      timeRange,
      act.location_name || "Lokasi Dharma Wanita",
      member.full_name,
      member.email,
      present ? "Hadir" : "Tidak Hadir",
      att ? formatTimeWIB(att.check_in_at) : "-",
      att && typeof att.check_in_distance_m === "number"
        ? Math.round(att.check_in_distance_m)
        : "-",
      att && att.check_in_face_similarity !== null
        ? att.check_in_face_similarity.toFixed(0)
        : "-",
    ]);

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
    a.download = `rekap-${act.activity_date}-${act.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notifySuccess("File CSV berhasil diunduh.");
  };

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

        {/* Back Header when viewing a specific event */}
        {selectedEventSummary && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setActivityFilter("all");
                setSearchQuery("");
              }}
              aria-label="Kembali ke Rekapitulasi Presensi"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0f1724] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                {selectedEventSummary.activity.title}
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {formatDateID(selectedEventSummary.activity.activity_date)} ·{" "}
                {selectedEventSummary.activity.location_name || "Lokasi Dharma Wanita"}
              </p>
            </div>
          </div>
        )}

        {/* Search Card (+ Export CSV & PDF inside event detail) */}
        <section className="space-y-2.5 rounded-3xl border border-slate-200/80 bg-white p-3 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                selectedEventSummary
                  ? "Cari nama anggota..."
                  : "Cari nama acara atau lokasi..."
              }
              className="h-11 w-full rounded-2xl border border-slate-200 bg-slate-50 pr-4 pl-10 text-xs text-slate-900 outline-none transition focus:border-cyan-500 dark:border-slate-800 dark:bg-[#0b121e] dark:text-white"
            />
          </div>

          {selectedEventSummary && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={exportEventCSV}
                className="flex h-10 items-center justify-center gap-2 rounded-2xl bg-cyan-500 px-3.5 text-xs font-bold text-slate-950 shadow-xs transition hover:bg-cyan-400 active:scale-[0.99]"
              >
                <Download className="h-4 w-4" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex h-10 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 active:scale-[0.99] dark:border-slate-700 dark:bg-[#0b121e] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <FileText className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
                <span>Export PDF</span>
              </button>
            </div>
          )}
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
                {selectedEventMemberRows.map(({ member, att, present }) => {
                  const photoUrl = photoMap[member.id];
                  return (
                    <div
                      key={member.id}
                      className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          {member.face_enrolled_at && photoUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={photoUrl}
                              alt={member.full_name}
                              className="h-11 w-11 shrink-0 rounded-full border-2 border-cyan-500/40 object-cover"
                            />
                          ) : (
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-sm font-bold text-slate-600 dark:border-slate-700 dark:bg-[#162032] dark:text-slate-300">
                              {member.full_name.slice(0, 1).toUpperCase()}
                            </div>
                          )}

                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                              {member.full_name}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {member.email}
                            </p>
                          </div>
                        </div>

                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                            present
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                          }`}
                        >
                          {present ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5" />
                          )}
                          <span>{present ? "Hadir" : "Tidak Hadir"}</span>
                        </span>
                      </div>

                      {att && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800/80">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                            <span className="font-semibold text-cyan-700 dark:text-cyan-400">
                              {formatTimeWIB(att.check_in_at)}
                            </span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1 font-medium">
                              <MapPin className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
                              {formatDistance(att.check_in_distance_m)}
                            </span>
                            {att.check_in_face_similarity !== null && (
                              <>
                                <span>·</span>
                                <span className="inline-flex items-center gap-1 font-medium">
                                  <ScanFace className="h-3.5 w-3.5 text-cyan-500" />
                                  {att.check_in_face_similarity.toFixed(0)}%
                                </span>
                              </>
                            )}
                          </div>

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
                        </div>
                      )}
                    </div>
                  );
                })}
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
                  <span>Buka Presensi Acara</span>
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

      {/* Clean White A4 PDF Report for Selected Event */}
      {selectedEventSummary && (
        <div className="hidden bg-white text-slate-900 print:block">
          <div className="border-b-2 border-slate-900 pb-3">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-[11px] font-bold tracking-widest text-cyan-700 uppercase">
                  SILOKA · Dharma Wanita
                </p>
                <h1 className="mt-0.5 text-xl font-bold text-slate-900">
                  Laporan Kehadiran Acara
                </h1>
                <p className="text-xs font-semibold text-slate-700">
                  {selectedEventSummary.activity.title}
                </p>
              </div>
              <div className="text-right text-[11px] text-slate-600">
                <p>
                  Tanggal:{" "}
                  <strong className="text-slate-900">
                    {formatDateID(selectedEventSummary.activity.activity_date)}
                  </strong>
                </p>
                <p>
                  Lokasi:{" "}
                  <strong className="text-slate-900">
                    {selectedEventSummary.activity.location_name ||
                      "Lokasi Dharma Wanita"}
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
                Total Anggota
              </p>
              <p className="mt-0.5 text-base font-bold text-slate-900">
                {selectedEventSummary.totalAnggota} Orang
              </p>
            </div>
            <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2">
              <p className="text-[10px] font-semibold text-emerald-700 uppercase">
                Hadir
              </p>
              <p className="mt-0.5 text-base font-bold text-emerald-800">
                {selectedEventSummary.hadirCount} Orang
              </p>
            </div>
            <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2">
              <p className="text-[10px] font-semibold text-rose-700 uppercase">
                Tidak Hadir
              </p>
              <p className="mt-0.5 text-base font-bold text-rose-800">
                {selectedEventSummary.tidakHadirCount} Orang
              </p>
            </div>
          </div>

          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-y border-slate-400 bg-slate-100 text-[11px] font-bold text-slate-800">
                <th className="px-2.5 py-2">No</th>
                <th className="px-2.5 py-2">Nama Anggota</th>
                <th className="px-2.5 py-2">Email</th>
                <th className="px-2.5 py-2">Jam Kumpul</th>
                <th className="px-2.5 py-2">Jarak</th>
                <th className="px-2.5 py-2 text-center">Wajah</th>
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
                  <td className="px-2.5 py-2 text-center whitespace-nowrap">
                    {att && att.check_in_face_similarity !== null
                      ? `${att.check_in_face_similarity.toFixed(0)}%`
                      : "-"}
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

          <div className="mt-8 flex justify-end">
            <div className="w-56 text-center text-xs text-slate-700">
              <p>Mengetahui,</p>
              <p className="font-semibold text-slate-900">
                Ketua Dharma Wanita
              </p>
              <div className="h-14" />
              {chairpersonName && (
                <p className="font-bold text-slate-900">{chairpersonName}</p>
              )}
              <p className="mt-1 border-t border-slate-400 pt-1 text-[11px] text-slate-500">
                SILOKA · Sistem Presensi Digital
              </p>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
