"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calendar,
  Camera,
  ChevronRight,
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
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useFeedback } from "@/components/FeedbackProvider";
import { formatDateID, formatDistance, formatTimeWIB, getJakartaDateString } from "@/lib/geo";
import { createClient } from "@/lib/supabase/client";
import type {
  Activity,
  Attendance,
  Profile,
} from "@/lib/types";

function shiftDateString(baseYmd: string, deltaDays: number): string {
  const d = new Date(`${baseYmd}T00:00:00+07:00`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return getJakartaDateString(d);
}

export default function AdminRekapPage() {
  const { confirmAction, notifySuccess, notifyError } = useFeedback();
  const [viewMode, setViewMode] = useState<"acara" | "akumulasi" | "detail">("acara");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [todayLabel, setTodayLabel] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [memberFilter, setMemberFilter] = useState<string>("all");
  const [activityFilter, setActivityFilter] = useState<number | "all">("all");

  const [members, setMembers] = useState<Profile[]>([]);
  const [records, setRecords] = useState<Attendance[]>([]);
  const [activitiesInRange, setActivitiesInRange] = useState<Activity[]>([]);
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
    const effectiveStart = startDate || shiftDateString(today, -29);
    const effectiveEnd = endDate || today;

    let query = supabase
      .from("attendances")
      .select(
        "*, profiles(id, full_name, guide_code, email, phone, specialization), activities(id, title, category, activity_date, start_time, end_time)"
      )
      .gte("attendance_date", effectiveStart)
      .lte("attendance_date", effectiveEnd)
      .order("attendance_date", { ascending: false })
      .order("check_in_at", { ascending: false });

    if (memberFilter !== "all") {
      query = query.eq("user_id", memberFilter);
    }

    const [recRes, memRes, actRes] = await Promise.all([
      query,
      supabase
        .from("profiles")
        .select("*")
        .order("full_name", { ascending: true }),
      supabase
        .from("activities")
        .select("*")
        .gte("activity_date", effectiveStart)
        .lte("activity_date", effectiveEnd)
        .neq("status", "cancelled")
        .order("activity_date", { ascending: false }),
    ]);

    setRecords((recRes.data as Attendance[]) ?? []);
    if (memRes.data) setMembers(memRes.data as Profile[]);
    setActivitiesInRange((actRes.data as Activity[]) ?? []);
    setLoading(false);
  }, [startDate, endDate, memberFilter]);

  useEffect(() => {
    let active = true;
    async function fetchAll() {
      const supabase = createClient();
      const today = getJakartaDateString();
      const effectiveStart = startDate || shiftDateString(today, -29);
      const effectiveEnd = endDate || today;

      let query = supabase
        .from("attendances")
        .select(
          "*, profiles(id, full_name, guide_code, email, phone, specialization), activities(id, title, category, activity_date, start_time, end_time)"
        )
        .gte("attendance_date", effectiveStart)
        .lte("attendance_date", effectiveEnd)
        .order("attendance_date", { ascending: false })
        .order("check_in_at", { ascending: false });

      if (memberFilter !== "all") {
        query = query.eq("user_id", memberFilter);
      }

      const [recRes, memRes, actRes] = await Promise.all([
        query,
        supabase
          .from("profiles")
          .select("*")
          .order("full_name", { ascending: true }),
        supabase
          .from("activities")
          .select("*")
          .gte("activity_date", effectiveStart)
          .lte("activity_date", effectiveEnd)
          .neq("status", "cancelled")
          .order("activity_date", { ascending: false }),
      ]);

      if (!active) return;
      if (!startDate) setStartDate(effectiveStart);
      if (!endDate) setEndDate(effectiveEnd);
      setTodayLabel(today.split("-").reverse().join("/"));
      setRecords((recRes.data as Attendance[]) ?? []);
      if (memRes.data) setMembers(memRes.data as Profile[]);
      setActivitiesInRange((actRes.data as Activity[]) ?? []);
      setLoading(false);
    }

    fetchAll();
    return () => {
      active = false;
    };
  }, [startDate, endDate, memberFilter]);

  // Per-member accumulation based on actual Admin-created events in range (members only; Admin never checks in)
  const memberAccumulations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const totalEvents = activitiesInRange.length;

    return members
      .filter((m) => m.role === "anggota")
      .filter((m) => {
        if (memberFilter !== "all" && m.id !== memberFilter) return false;
        if (!q) return true;
        return (
          m.full_name.toLowerCase().includes(q) ||
          m.email.toLowerCase().includes(q)
        );
      })
      .map((m) => {
        const userRecs = records.filter((r) => r.user_id === m.id);
        const hadir = userRecs.filter(
          (r) => r.status === "hadir" || r.status === "terlambat"
        ).length;
        const absent = Math.max(0, totalEvents - hadir);
        const denom = Math.max(totalEvents, hadir, 1);
        const pct = totalEvents === 0 && hadir === 0 ? 0 : Math.min(100, Math.round((hadir / denom) * 100));
        return {
          member: m,
          totalEvents,
          hadir,
          absent,
          pct,
        };
      });
  }, [members, records, activitiesInRange, searchQuery, memberFilter]);

  const filteredActivities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activitiesInRange.filter((act) => {
      if (!q) return true;
      return (
        act.title.toLowerCase().includes(q) ||
        (act.location_name || "").toLowerCase().includes(q)
      );
    });
  }, [activitiesInRange, searchQuery]);

  const filteredDetailRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (activityFilter !== "all" && r.activity_id !== activityFilter) {
        return false;
      }
      if (!q) return true;
      const name = (r.profiles?.full_name || "").toLowerCase();
      const code = (r.profiles?.guide_code || "").toLowerCase();
      const actTitle = (r.activities?.title || "").toLowerCase();
      return name.includes(q) || code.includes(q) || actTitle.includes(q);
    });
  }, [records, searchQuery, activityFilter]);

  const openPhotoModal = async (att: Attendance) => {
    setPhotoModal({
      title: att.profiles?.full_name || "Anggota",
      subtitle: `${formatDateID(att.attendance_date)} · ${att.activities?.title || "Presensi Harian"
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
      message: `Catatan hadir ${att.profiles?.full_name || "anggota"} pada ${formatDateID(att.attendance_date)} akan dihapus permanen.`,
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
    const headers = [
      "Tanggal",
      "Kode Guide",
      "Nama Lengkap",
      "Agenda",
      "Status",
      "Check-In (WIB)",
      "Jarak Masuk (m)",
      "Kemiripan Wajah Masuk (%)",
      "Koordinat Masuk",
      "Check-Out (WIB)",
      "Jarak Pulang (m)",
      "Kemiripan Wajah Pulang (%)",
      "Catatan",
    ];

    const escapeCell = (val: string | number | null | undefined) => {
      const s = val === null || val === undefined ? "" : String(val);
      return `"${s.replace(/"/g, '""')}"`;
    };

    const rows = filteredDetailRecords.map((r) => [
      r.attendance_date,
      r.profiles?.guide_code || "-",
      r.profiles?.full_name || "-",
      r.activities?.title || "Presensi Harian Reguler",
      r.status,
      formatTimeWIB(r.check_in_at),
      r.check_in_distance_m ?? "",
      r.check_in_face_similarity ?? "",
      r.check_in_lat && r.check_in_lng ? `${r.check_in_lat},${r.check_in_lng}` : "",
      r.check_out_at ? formatTimeWIB(r.check_out_at) : "-",
      r.check_out_distance_m ?? "",
      r.check_out_face_similarity ?? "",
      r.notes || "",
    ]);

    const csvContent =
      "\uFEFF" +
      [headers.map(escapeCell).join(","), ...rows.map((row) => row.map(escapeCell).join(","))].join(
        "\n"
      );

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rekap-presensi-siloka-${startDate}-sd-${endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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
              Pusat monitoring presensi acara dan kehadiran anggota Dharma Wanita
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-300">
            <span className="h-2 w-2 rounded-full bg-cyan-400" />
            <span>{todayLabel || "--/--/----"}</span>
          </div>
        </div>

        <div className="md:hidden">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pusat monitoring presensi acara dan kehadiran anggota Dharma Wanita
          </p>
        </div>

        {/* Search, Date Range & Export Card */}
        <section className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                viewMode === "acara"
                  ? "Cari nama acara atau lokasi..."
                  : "Cari nama anggota atau email..."
              }
              className="h-11 w-full rounded-2xl border border-slate-200 bg-slate-50 pr-4 pl-10 text-xs text-slate-900 outline-none transition focus:border-cyan-500 dark:border-slate-800 dark:bg-[#0b121e] dark:text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-[#0b121e]">
              <span className="shrink-0 text-[11px] font-medium text-slate-400">Dari:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full min-w-0 bg-transparent text-xs font-semibold text-slate-900 outline-none dark:text-white"
              />
            </div>
            <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-[#0b121e]">
              <span className="shrink-0 text-[11px] font-medium text-slate-400">Sampai:</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full min-w-0 bg-transparent text-xs font-semibold text-slate-900 outline-none dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={exportCSV}
              disabled={filteredDetailRecords.length === 0}
              className="flex h-10.5 items-center justify-center gap-2 rounded-2xl bg-cyan-500 px-3.5 text-xs font-bold text-slate-950 shadow-xs transition hover:bg-cyan-400 active:scale-[0.99] disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="flex h-10.5 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 active:scale-[0.99] dark:border-slate-700 dark:bg-[#0b121e] dark:text-slate-200 dark:hover:bg-slate-800"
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
        ) : activitiesInRange.length === 0 && records.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-800 dark:bg-[#0f1724]">
            <Calendar className="mx-auto h-10 w-10 text-cyan-500/70" />
            <h2 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
              Rekapitulasi Presensi Masih Kosong
            </h2>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Belum ada acara atau catatan presensi pada rentang tanggal ini. Buat acara terlebih dahulu agar rekap mulai terisi.
            </p>
            <Link
              href="/admin/agenda"
              className="mt-4 inline-flex h-10 items-center justify-center rounded-xl bg-cyan-400 px-4 text-xs font-bold text-slate-950 hover:bg-cyan-300"
            >
              + Buat Acara Baru
            </Link>
          </div>
        ) : viewMode === "acara" ? (
          /* Per-Acara Cards */
          <div className="space-y-3">
            {filteredActivities.map((act) => {
              const countHadir = records.filter((r) => r.activity_id === act.id).length;
              return (
                <div
                  key={act.id}
                  className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                        {act.title}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {act.description || act.location_name || "Agenda Dharma Wanita"}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                      {countHadir} Hadir
                    </span>
                  </div>

                  <div className="space-y-1.5 rounded-2xl border border-slate-200/70 bg-slate-50/70 p-3.5 text-xs dark:border-slate-800 dark:bg-[#0b121e]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">Tanggal Acara:</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {formatDateID(act.activity_date)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">Jam Mulai:</span>
                      <span className="font-mono font-bold text-cyan-700 dark:text-cyan-400">
                        {act.start_time.slice(0, 5)} WIB
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setActivityFilter(act.id);
                      setViewMode("detail");
                    }}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-cyan-600 text-xs font-bold text-white shadow-xs transition hover:bg-cyan-500 active:scale-[0.99]"
                  >
                    <Eye className="h-4 w-4" />
                    <span>Buka Presensi Acara</span>
                  </button>
                </div>
              );
            })}
          </div>
        ) : viewMode === "akumulasi" ? (
          /* Akumulasi Per-Member Cards */
          <div className="space-y-3">
            {memberAccumulations.map(({ member, totalEvents, hadir, absent, pct }) => (
              <div
                key={member.id}
                className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-cyan-500/20 bg-cyan-500/10 text-sm font-bold text-cyan-700 dark:text-cyan-300">
                      {member.full_name.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                        {member.full_name}
                      </h2>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {member.email}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <p
                      className={`text-base font-extrabold ${pct >= 75
                        ? "text-emerald-600 dark:text-emerald-400"
                        : pct > 0
                          ? "text-amber-500"
                          : "text-rose-500"
                        }`}
                    >
                      {pct}%
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      Kehadiran
                    </p>
                  </div>
                </div>

                <div className="my-3 h-px bg-slate-200/80 dark:bg-slate-800" />

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 px-2 py-2.5 dark:border-slate-800 dark:bg-[#0b121e]">
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      Total Acara
                    </p>
                    <p className="mt-0.5 text-xs font-bold text-slate-900 dark:text-white">
                      {totalEvents} Acara
                    </p>
                  </div>
                  <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-2 py-2.5">
                    <p className="text-[10px] text-emerald-700 dark:text-emerald-300">
                      Hadir
                    </p>
                    <p className="mt-0.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      {hadir} Sesi
                    </p>
                  </div>
                  <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-2 py-2.5">
                    <p className="text-[10px] text-rose-700 dark:text-rose-300">
                      Alpa / Belum
                    </p>
                    <p className="mt-0.5 text-xs font-bold text-rose-600 dark:text-rose-400">
                      {absent} Sesi
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setMemberFilter(member.id);
                    setViewMode("detail");
                  }}
                  className="mt-3 flex h-10 w-full items-center justify-center gap-1.5 rounded-2xl border border-cyan-500/30 bg-cyan-500/5 text-xs font-bold text-cyan-700 transition hover:bg-cyan-500/15 dark:text-cyan-400"
                >
                  <span>Lihat Log Presensi Personel</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        ) : filteredDetailRecords.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-[#0f1724]">
            Tidak ada data presensi pada rentang tanggal ini.
          </div>
        ) : (
          /* Log Detail View */
          <div className="space-y-3">
            {(memberFilter !== "all" || activityFilter !== "all") && (
              <div className="flex items-center justify-between rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3.5 py-2 text-xs text-cyan-700 dark:text-cyan-300">
                <span>
                  {activityFilter !== "all"
                    ? "Menampilkan presensi acara terpilih"
                    : "Menampilkan log personel terpilih"}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMemberFilter("all");
                    setActivityFilter("all");
                    setViewMode("acara");
                  }}
                  className="font-bold underline"
                >
                  Kembali ke Daftar Acara
                </button>
              </div>
            )}

            {filteredDetailRecords.map((att) => (
              <div
                key={att.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800/90 dark:bg-[#0f1724]"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {att.profiles?.full_name || "Anggota"}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${att.status === "hadir"
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                          : "bg-amber-500/15 text-amber-600 dark:text-amber-300"
                          }`}
                      >
                        {att.status}
                      </span>
                    </div>
                    {att.profiles?.email && (
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">
                        {att.profiles.email}
                      </p>
                    )}
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {formatDateID(att.attendance_date)} ·{" "}
                      {att.activities?.title || "Presensi Harian Reguler"}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 print:hidden">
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

                <div className="mt-3 grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-[#0b121e]">
                  <div>
                    <span className="text-[11px] text-slate-400">Jam Kumpul</span>
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {formatTimeWIB(att.check_in_at)}
                    </p>
                  </div>

                  <div>
                    <span className="text-[11px] text-slate-400">Lokasi &amp; Wajah</span>
                    <p className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                      <MapPin className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />{" "}
                      {formatDistance(att.check_in_distance_m)}
                      {att.check_in_face_similarity !== null && (
                        <>
                          <span>·</span>
                          <ScanFace className="h-3.5 w-3.5 text-cyan-500" />{" "}
                          {att.check_in_face_similarity.toFixed(0)}%
                        </>
                      )}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Photo Modal */}
      {photoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs">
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
            ) : photoModal.outUrl ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <p className="flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <Camera className="h-3.5 w-3.5" /> Foto Check-In
                  </p>
                  {photoModal.inUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={photoModal.inUrl}
                      alt="Foto Check-In"
                      className="aspect-[3/4] w-full rounded-2xl object-cover"
                    />
                  ) : (
                    <div className="flex aspect-[3/4] items-center justify-center rounded-2xl bg-slate-100 text-xs text-slate-400 dark:bg-slate-800">
                      Tidak ada foto
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <p className="flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <Camera className="h-3.5 w-3.5" /> Foto Check-Out
                  </p>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photoModal.outUrl}
                    alt="Foto Check-Out"
                    className="aspect-[3/4] w-full rounded-2xl object-cover"
                  />
                </div>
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

      {/* Clean A4 PDF / Print Report View */}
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
                {viewMode === "acara"
                  ? "Ringkasan Kehadiran Per Acara"
                  : viewMode === "akumulasi"
                  ? "Rekapitulasi Akumulasi Kehadiran Anggota"
                  : "Log Detail Presensi Anggota"}
              </p>
            </div>
            <div className="text-right text-[11px] text-slate-600">
              <p>
                Periode:{" "}
                <strong className="text-slate-900">
                  {startDate ? formatDateID(startDate) : "-"} s.d.{" "}
                  {endDate ? formatDateID(endDate) : "-"}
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
              Total Acara
            </p>
            <p className="mt-0.5 text-base font-bold text-slate-900">
              {filteredActivities.length}
            </p>
          </div>
          <div className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2">
            <p className="text-[10px] font-semibold text-slate-500 uppercase">
              Total Kehadiran
            </p>
            <p className="mt-0.5 text-base font-bold text-slate-900">
              {filteredDetailRecords.length}
            </p>
          </div>
          <div className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2">
            <p className="text-[10px] font-semibold text-slate-500 uppercase">
              Anggota Terdaftar
            </p>
            <p className="mt-0.5 text-base font-bold text-slate-900">
              {members.filter((m) => m.role === "anggota").length}
            </p>
          </div>
        </div>

        {viewMode === "acara" ? (
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-y border-slate-400 bg-slate-100 text-[11px] font-bold text-slate-800">
                <th className="px-2.5 py-2">No</th>
                <th className="px-2.5 py-2">Tanggal</th>
                <th className="px-2.5 py-2">Jam</th>
                <th className="px-2.5 py-2">Nama Acara</th>
                <th className="px-2.5 py-2">Lokasi</th>
                <th className="px-2.5 py-2 text-right">Hadir</th>
              </tr>
            </thead>
            <tbody>
              {filteredActivities.map((act, idx) => {
                const countHadir = records.filter(
                  (r) => r.activity_id === act.id
                ).length;
                return (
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
                    <td className="px-2.5 py-2 text-right font-bold">
                      {countHadir}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : viewMode === "akumulasi" ? (
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-y border-slate-400 bg-slate-100 text-[11px] font-bold text-slate-800">
                <th className="px-2.5 py-2">No</th>
                <th className="px-2.5 py-2">Nama Anggota</th>
                <th className="px-2.5 py-2">Email</th>
                <th className="px-2.5 py-2 text-center">Acara</th>
                <th className="px-2.5 py-2 text-center">Hadir</th>
                <th className="px-2.5 py-2 text-center">Alpa</th>
                <th className="px-2.5 py-2 text-right">Persentase</th>
              </tr>
            </thead>
            <tbody>
              {memberAccumulations.map(
                ({ member, totalEvents, hadir, absent, pct }, idx) => (
                  <tr
                    key={member.id}
                    className="border-b border-slate-200 odd:bg-white even:bg-slate-50/50"
                  >
                    <td className="px-2.5 py-2">{idx + 1}</td>
                    <td className="px-2.5 py-2 font-semibold">
                      {member.full_name}
                    </td>
                    <td className="px-2.5 py-2 text-slate-600">
                      {member.email}
                    </td>
                    <td className="px-2.5 py-2 text-center">{totalEvents}</td>
                    <td className="px-2.5 py-2 text-center font-semibold">
                      {hadir}
                    </td>
                    <td className="px-2.5 py-2 text-center">{absent}</td>
                    <td className="px-2.5 py-2 text-right font-bold">{pct}%</td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        ) : (
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-y border-slate-400 bg-slate-100 text-[11px] font-bold text-slate-800">
                <th className="px-2.5 py-2">No</th>
                <th className="px-2.5 py-2">Tanggal</th>
                <th className="px-2.5 py-2">Nama Anggota</th>
                <th className="px-2.5 py-2">Acara</th>
                <th className="px-2.5 py-2">Jam Kumpul</th>
                <th className="px-2.5 py-2">Jarak</th>
                <th className="px-2.5 py-2 text-right">Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredDetailRecords.map((att, idx) => (
                <tr
                  key={att.id}
                  className="border-b border-slate-200 odd:bg-white even:bg-slate-50/50"
                >
                  <td className="px-2.5 py-2">{idx + 1}</td>
                  <td className="px-2.5 py-2 whitespace-nowrap">
                    {formatDateID(att.attendance_date)}
                  </td>
                  <td className="px-2.5 py-2 font-semibold">
                    {att.profiles?.full_name || "Anggota"}
                  </td>
                  <td className="px-2.5 py-2">
                    {att.activities?.title || "Presensi Harian"}
                  </td>
                  <td className="px-2.5 py-2 whitespace-nowrap">
                    {formatTimeWIB(att.check_in_at)}
                  </td>
                  <td className="px-2.5 py-2 whitespace-nowrap">
                    {formatDistance(att.check_in_distance_m)}
                  </td>
                  <td className="px-2.5 py-2 text-right font-semibold capitalize">
                    {att.status}
                  </td>
                </tr>
              ))}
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
