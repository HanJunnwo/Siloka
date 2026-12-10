"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Calendar,
  CalendarCheck,
  Camera,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  Loader2,
  MapPin,
  X,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { formatDateID, formatTimeWIB, getJakartaDateString } from "@/lib/geo";
import { createClient } from "@/lib/supabase/client";
import type { Activity, Attendance } from "@/lib/types";

function RiwayatContent() {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab: "absen" | "acara" =
    searchParams.get("tab") === "acara" ? "acara" : "absen";
  const [monthFilter, setMonthFilter] = useState<string>("");
  const [records, setRecords] = useState<Attendance[]>([]);
  const [pastActivities, setPastActivities] = useState<Activity[]>([]);
  const [allUserAttendances, setAllUserAttendances] = useState<Attendance[]>([]);
  const [loading, setLoading] = useState(true);
  const [photoModal, setPhotoModal] = useState<{
    title: string;
    inUrl: string | null;
    outUrl: string | null;
    loading: boolean;
  } | null>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const currentUserId = user.id;

    async function fetchHistory() {
      const supabase = createClient();
      const today = getJakartaDateString();
      const effectiveMonth = monthFilter || today.slice(0, 7);
      const [year, month] = effectiveMonth.split("-").map(Number);
      const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
      const lastDay = new Date(year, month, 0).getDate();
      const endDate = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

      const [monthlyRes, pastActRes, userAllAttRes] = await Promise.all([
        supabase
          .from("attendances")
          .select("*, activities(id, title, category, activity_date, start_time, end_time)")
          .eq("user_id", currentUserId)
          .gte("attendance_date", startDate)
          .lte("attendance_date", endDate)
          .order("attendance_date", { ascending: false })
          .order("created_at", { ascending: false }),
        supabase
          .from("activities")
          .select("*")
          .lte("activity_date", today)
          .neq("status", "cancelled")
          .order("activity_date", { ascending: false })
          .order("start_time", { ascending: false })
          .limit(50),
        supabase
          .from("attendances")
          .select("id, activity_id, status, check_in_at, check_out_at, attendance_date")
          .eq("user_id", currentUserId)
          .not("activity_id", "is", null),
      ]);

      if (!active) return;
      if (!monthFilter) setMonthFilter(effectiveMonth);
      setRecords((monthlyRes.data as Attendance[]) ?? []);
      setPastActivities((pastActRes.data as Activity[]) ?? []);
      setAllUserAttendances((userAllAttRes.data as Attendance[]) ?? []);
      setLoading(false);
    }

    fetchHistory();
    return () => {
      active = false;
    };
  }, [user, monthFilter]);

  const summary = useMemo(() => {
    return {
      total: records.length,
      hadir: records.filter((r) => r.status === "hadir").length,
      terlambat: records.filter((r) => r.status === "terlambat").length,
    };
  }, [records]);

  const attendanceByActivityId = useMemo(() => {
    const map = new Map<number, Attendance>();
    allUserAttendances.forEach((att) => {
      if (att.activity_id !== null) {
        map.set(att.activity_id, att);
      }
    });
    return map;
  }, [allUserAttendances]);

  const openPhotoModal = async (att: Attendance) => {
    setPhotoModal({
      title: formatDateID(att.attendance_date),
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

  return (
    <>
      <div className="space-y-4">
        {/* Header + SIAPEL Segmented Tab */}
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
              Riwayat & Rekap Saya
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Catatan presensi serta daftar acara yang telah berlangsung.
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-[#0f1724]">
            <button
              type="button"
              onClick={() => router.replace("/riwayat")}
              className={`rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                tab === "absen"
                  ? "bg-cyan-400 text-slate-950"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              Riwayat Absen
            </button>
            <button
              type="button"
              onClick={() => router.replace("/riwayat?tab=acara")}
              className={`rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                tab === "acara"
                  ? "bg-cyan-400 text-slate-950"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              Riwayat Acara Lalu ({pastActivities.length})
            </button>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-7 w-7 animate-spin text-cyan-500" />
          </div>
        ) : tab === "absen" ? (
          <>
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800/90 dark:bg-[#0f1724]">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Pilih Bulan
              </span>
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-cyan-500" />
                <input
                  type="month"
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                  className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
                />
              </div>
            </div>

            {/* Symmetric 3-Column Counters */}
            <section className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800/90 dark:bg-[#0f1724]">
                <p className="text-xs text-slate-500 dark:text-slate-400">Total</p>
                <p className="mt-1 text-xl font-bold text-cyan-600 dark:text-cyan-400">
                  {summary.total}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800/90 dark:bg-[#0f1724]">
                <p className="text-xs text-slate-500 dark:text-slate-400">Tepat Waktu</p>
                <p className="mt-1 text-xl font-bold text-emerald-600 dark:text-emerald-400">
                  {summary.hadir}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800/90 dark:bg-[#0f1724]">
                <p className="text-xs text-slate-500 dark:text-slate-400">Terlambat</p>
                <p className="mt-1 text-xl font-bold text-rose-500 dark:text-rose-400">
                  {summary.terlambat}
                </p>
              </div>
            </section>

            {records.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-800 dark:bg-[#0f1724]">
                <Clock className="mx-auto h-9 w-9 text-slate-400" />
                <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Belum ada catatan absen pada bulan ini
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {records.map((att) => (
                  <div
                    key={att.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {formatDateID(att.attendance_date)}
                        </p>
                        <p className="text-xs font-medium text-cyan-600 dark:text-cyan-400">
                          {att.activities?.title || "Absen Harian Reguler"}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${
                          att.status === "hadir"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : att.status === "terlambat"
                            ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            : "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300"
                        }`}
                      >
                        {att.status}
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-2 divide-x divide-slate-200 rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-center dark:divide-slate-800 dark:border-slate-800 dark:bg-[#0b121e]">
                      <div>
                        <span className="text-xs text-slate-400">Jam Masuk</span>
                        <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                          {formatTimeWIB(att.check_in_at)}
                        </p>
                      </div>

                      <div>
                        <span className="text-xs text-slate-400">Jam Pulang</span>
                        <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                          {att.check_out_at ? formatTimeWIB(att.check_out_at) : "Belum"}
                        </p>
                      </div>
                    </div>

                    {(att.check_in_photo_path || att.check_out_photo_path) && (
                      <button
                        type="button"
                        onClick={() => openPhotoModal(att)}
                        className="mt-3 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-xs font-bold text-cyan-700 hover:bg-cyan-500/20 dark:text-cyan-400"
                      >
                        <ImageIcon className="h-4 w-4" />
                        <span>Lihat Foto Absen</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          /* Past Events History Tab (Requested by User: Tanggal + Judul Acara + Status Hadir) */
          <div className="space-y-3">
            {pastActivities.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-800 dark:bg-[#0f1724]">
                <CalendarCheck className="mx-auto h-9 w-9 text-slate-400" />
                <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Belum ada riwayat acara yang telah berlangsung
                </p>
              </div>
            ) : (
              pastActivities.map((act) => {
                const userAtt = attendanceByActivityId.get(act.id);
                return (
                  <div
                    key={act.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800/90 dark:bg-[#0f1724]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-cyan-600 dark:text-cyan-400">
                          {formatDateID(act.activity_date)} · {act.start_time.slice(0, 5)}–{act.end_time.slice(0, 5)} WIB
                        </p>
                        <h2 className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                          {act.title}
                        </h2>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium dark:bg-slate-800">
                            {act.category}
                          </span>
                          {act.location_name && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5" />
                              {act.location_name}
                            </span>
                          )}
                        </div>
                      </div>

                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold ${
                          userAtt
                            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                        }`}
                      >
                        {userAtt ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Hadir</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Tidak Hadir</span>
                          </>
                        )}
                      </span>
                    </div>

                    {userAtt && (
                      <div className="mt-3 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-[#0b121e]">
                        <span>
                          Masuk: <strong>{formatTimeWIB(userAtt.check_in_at)}</strong>
                        </span>
                        <span>
                          Pulang:{" "}
                          <strong>
                            {userAtt.check_out_at
                              ? formatTimeWIB(userAtt.check_out_at)
                              : "Belum"}
                          </strong>
                        </span>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Photo Preview Modal */}
      {photoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-[#0f1724]">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Foto Absen · {photoModal.title}
              </h3>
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
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <p className="flex items-center gap-1 text-xs font-bold text-slate-600 dark:text-slate-300">
                    <Camera className="h-3.5 w-3.5" /> Foto Masuk
                  </p>
                  {photoModal.inUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={photoModal.inUrl}
                      alt="Foto Masuk"
                      className="aspect-[3/4] w-full rounded-2xl object-cover"
                    />
                  ) : (
                    <div className="flex aspect-[3/4] items-center justify-center rounded-2xl bg-slate-100 text-xs text-slate-400 dark:bg-slate-800">
                      Tidak ada foto
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <p className="flex items-center gap-1 text-xs font-bold text-slate-600 dark:text-slate-300">
                    <Camera className="h-3.5 w-3.5" /> Foto Pulang
                  </p>
                  {photoModal.outUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={photoModal.outUrl}
                      alt="Foto Pulang"
                      className="aspect-[3/4] w-full rounded-2xl object-cover"
                    />
                  ) : (
                    <div className="flex aspect-[3/4] items-center justify-center rounded-2xl bg-slate-100 text-xs text-slate-400 dark:bg-slate-800">
                      Belum absen pulang
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export default function RiwayatPage() {
  return (
    <AppShell requireUserOnly>
      <Suspense
        fallback={
          <div className="flex min-h-[50vh] items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-cyan-500" />
          </div>
        }
      >
        <RiwayatContent />
      </Suspense>
    </AppShell>
  );
}
