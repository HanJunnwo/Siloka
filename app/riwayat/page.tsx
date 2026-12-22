"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  Clock,
  Loader2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { formatDateID, formatTimeWIB, getJakartaDateString } from "@/lib/geo";
import { createClient } from "@/lib/supabase/client";
import type { Activity, Attendance } from "@/lib/types";

export default function RiwayatPage() {
  const { user, profile } = useAuth();
  const [monthFilter, setMonthFilter] = useState<string>("");
  const [records, setRecords] = useState<Attendance[]>([]);
  const [pastActivities, setPastActivities] = useState<Activity[]>([]);
  const [allUserAttendances, setAllUserAttendances] = useState<Attendance[]>([]);
  const [thumbUrls, setThumbUrls] = useState<Record<number, string>>({});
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
      const joinedDate = profile?.created_at
        ? getJakartaDateString(new Date(profile.created_at))
        : today;
      const effectiveMonth = monthFilter || today.slice(0, 7);
      const [year, month] = effectiveMonth.split("-").map(Number);
      const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
      const lastDay = new Date(year, month, 0).getDate();
      const endDate = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
      const effectiveActStart = startDate > joinedDate ? startDate : joinedDate;
      const effectiveActEnd = endDate < today ? endDate : today;

      const [monthlyRes, pastActRes, userAllAttRes] = await Promise.all([
        supabase
          .from("attendances")
          .select("*, activities(id, title, category, activity_date, start_time, end_time)")
          .eq("user_id", currentUserId)
          .gte("attendance_date", startDate)
          .lte("attendance_date", endDate)
          .order("attendance_date", { ascending: false })
          .order("created_at", { ascending: false }),
        effectiveActStart <= effectiveActEnd
          ? supabase
              .from("activities")
              .select("*")
              .gte("activity_date", effectiveActStart)
              .lte("activity_date", effectiveActEnd)
              .neq("status", "cancelled")
              .order("activity_date", { ascending: false })
              .order("start_time", { ascending: false })
          : Promise.resolve({ data: [] as Activity[] }),
        supabase
          .from("attendances")
          .select(
            "id, activity_id, status, check_in_at, check_out_at, check_in_distance_m, check_in_photo_path, check_out_photo_path, attendance_date"
          )
          .eq("user_id", currentUserId)
          .not("activity_id", "is", null),
      ]);

      if (!active) return;
      const monthlyList = (monthlyRes.data as Attendance[]) ?? [];
      const allAttList = (userAllAttRes.data as Attendance[]) ?? [];
      if (!monthFilter) setMonthFilter(effectiveMonth);
      setRecords(monthlyList);
      setPastActivities((pastActRes.data as Activity[]) ?? []);
      setAllUserAttendances(allAttList);
      setLoading(false);

      // Load small signed thumbnails for cards (matches reference photo thumbnails)
      const combined = [...monthlyList, ...allAttList];
      const pathEntries = Array.from(
        new Map(
          combined
            .filter((r) => Boolean(r.check_in_photo_path))
            .map((r) => [r.id, r.check_in_photo_path as string])
        ).entries()
      );
      if (pathEntries.length > 0) {
        const { data: signedList } = await supabase.storage
          .from("attendance-photos")
          .createSignedUrls(
            pathEntries.map(([, p]) => p),
            60 * 10
          );
        if (active && signedList) {
          const map: Record<number, string> = {};
          signedList.forEach(
            (item: { signedUrl?: string | null }, idx: number) => {
              if (item.signedUrl) {
                map[pathEntries[idx][0]] = item.signedUrl;
              }
            }
          );
          setThumbUrls(map);
        }
      }
    }

    fetchHistory();
    return () => {
      active = false;
    };
  }, [user, profile?.created_at, monthFilter]);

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
    <AppShell requireUserOnly hideMobileHeader>
      <div className="mx-auto max-w-2xl space-y-4">
        {/* Top Back Header matching Agenda & Profil (Judul besar + keterangan singkat) */}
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
              Riwayat Presensi
            </h1>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              Catatan hadir dan daftar acara yang telah berlangsung
            </p>
          </div>
        </header>

        {/* Unified History List (Hadir / Alpa only, no tabs) */}
        <div className="flex items-center justify-between gap-2 rounded-3xl border border-slate-200/80 bg-white px-4 py-3 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]">
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
            Bulan
          </span>
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
            <input
              type="month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="h-9.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-7 w-7 animate-spin text-cyan-500" />
          </div>
        ) : (
          (() => {
            const monthActivities = monthFilter
              ? pastActivities.filter((a) => a.activity_date.startsWith(monthFilter))
              : pastActivities;
            const coveredIds = new Set(monthActivities.map((a) => a.id));
            const extraRecords = records.filter(
              (r) => r.activity_id === null || !coveredIds.has(r.activity_id)
            );

            if (monthActivities.length === 0 && extraRecords.length === 0) {
              return (
                <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-800 dark:bg-[#0f1724]">
                  <Calendar className="mx-auto h-9 w-9 text-slate-400" />
                  <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
                    Belum ada riwayat presensi pada bulan ini
                  </p>
                </div>
              );
            }

            return (
              <div className="space-y-2.5">
                {(() => {
                  const now = new Date();
                  const nowToday = getJakartaDateString(now);
                  const nowTimeWIB = new Intl.DateTimeFormat("en-GB", {
                    timeZone: "Asia/Jakarta",
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                    hourCycle: "h23",
                  }).format(now);

                  return monthActivities.map((act) => {
                    const userAtt = attendanceByActivityId.get(act.id);
                    const thumb = userAtt ? thumbUrls[userAtt.id] : null;
                    const timeRangeLabel =
                      act.end_time && act.end_time > act.start_time
                        ? `${act.start_time.slice(0, 5)} – ${act.end_time.slice(0, 5)} WIB`
                        : `${act.start_time.slice(0, 5)} WIB`;
                    const deadline =
                      act.end_time && act.end_time > act.start_time
                        ? act.end_time.slice(0, 8)
                        : null;
                    const isExpired =
                      act.activity_date < nowToday ||
                      (act.activity_date === nowToday &&
                        deadline !== null &&
                        nowTimeWIB > deadline);

                    return (
                      <div
                        key={`act-${act.id}`}
                        onClick={() => (userAtt ? openPhotoModal(userAtt) : undefined)}
                        className={`flex items-center gap-3 rounded-3xl border p-3.5 shadow-xs ${
                          userAtt
                            ? "cursor-pointer border-slate-200/80 bg-white hover:border-cyan-300 dark:border-slate-800/90 dark:bg-[#0f1724]"
                            : isExpired
                            ? "border-rose-200/80 bg-rose-50/40 dark:border-rose-500/30 dark:bg-rose-950/15"
                            : "border-amber-200/80 bg-amber-50/40 dark:border-amber-500/30 dark:bg-amber-950/15"
                        }`}
                      >
                        {userAtt ? (
                          thumb ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={thumb}
                              alt="Foto absen"
                              className="h-13 w-13 shrink-0 rounded-2xl border border-slate-200 object-cover dark:border-slate-700"
                            />
                          ) : (
                            <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl border border-cyan-200 bg-cyan-50 text-cyan-600 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300">
                              <Check className="h-5 w-5" />
                            </div>
                          )
                        ) : isExpired ? (
                          <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl border border-rose-200 bg-white text-rose-500 dark:border-rose-500/30 dark:bg-[#0f1724] dark:text-rose-400">
                            <X className="h-5 w-5" />
                          </div>
                        ) : (
                          <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl border border-amber-200 bg-white text-amber-500 dark:border-amber-500/30 dark:bg-[#0f1724] dark:text-amber-400">
                            <Clock className="h-5 w-5" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                            {formatDateID(act.activity_date)}
                          </p>
                          <span
                            className={`mt-1 inline-block max-w-full truncate rounded-lg border px-2 py-0.5 text-[11px] font-semibold ${
                              userAtt
                                ? "border-cyan-200 bg-cyan-50 text-cyan-700 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300"
                                : isExpired
                                ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                                : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                            }`}
                          >
                            {act.title}
                          </span>

                          {userAtt ? (
                            <div className="mt-1 space-y-0.5">
                              <p className="truncate text-[11px] font-medium text-cyan-700 dark:text-cyan-400">
                                Jam Kumpul · {formatTimeWIB(userAtt.check_in_at)}
                                {typeof userAtt.check_in_distance_m === "number"
                                  ? ` · Jarak: ${Math.round(userAtt.check_in_distance_m)} m`
                                  : ""}
                              </p>
                              <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                                Jam Absen: {timeRangeLabel}
                              </p>
                            </div>
                          ) : isExpired ? (
                            <p className="mt-1 flex items-center gap-1 truncate text-[11px] font-medium text-rose-600 dark:text-rose-400">
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              <span>Tidak ada presensi (Alpa) · {timeRangeLabel}</span>
                            </p>
                          ) : (
                            <p className="mt-1 flex items-center gap-1 truncate text-[11px] font-medium text-amber-700 dark:text-amber-400">
                              <Clock className="h-3 w-3 shrink-0" />
                              <span>Jam Absen: {timeRangeLabel}</span>
                            </p>
                          )}
                        </div>

                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                            userAtt
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                              : isExpired
                              ? "border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                              : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                          }`}
                        >
                          {userAtt ? (
                            <Check className="h-3 w-3" />
                          ) : isExpired ? (
                            <X className="h-3 w-3" />
                          ) : (
                            <Clock className="h-3 w-3" />
                          )}
                          <span>
                            {userAtt ? "Hadir" : isExpired ? "Alpa" : "Belum Absen"}
                          </span>
                        </span>
                      </div>
                    );
                  });
                })()}

                {extraRecords.map((att) => {
                  const thumb = thumbUrls[att.id];
                  return (
                    <button
                      key={`rec-${att.id}`}
                      type="button"
                      onClick={() => openPhotoModal(att)}
                      className="flex w-full items-center gap-3 rounded-3xl border border-slate-200/80 bg-white p-3.5 text-left shadow-xs transition hover:border-cyan-300 active:scale-[0.99] dark:border-slate-800/90 dark:bg-[#0f1724]"
                    >
                      {thumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={thumb}
                          alt="Foto absen"
                          className="h-13 w-13 shrink-0 rounded-2xl border border-slate-200 object-cover dark:border-slate-700"
                        />
                      ) : (
                        <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl border border-cyan-200 bg-cyan-50 text-cyan-600 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300">
                          <Check className="h-5 w-5" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                          {formatDateID(att.attendance_date)}
                        </p>
                        <span className="mt-1 inline-block max-w-full truncate rounded-lg border border-cyan-200 bg-cyan-50 px-2 py-0.5 text-[11px] font-semibold text-cyan-700 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300">
                          {att.activities?.title || "Presensi Acara"}
                        </span>
                        <p className="mt-1 truncate text-[11px] font-medium text-cyan-700 dark:text-cyan-400">
                          Jam Kumpul · {formatTimeWIB(att.check_in_at)}
                          {typeof att.check_in_distance_m === "number"
                            ? ` · Jarak: ${Math.round(att.check_in_distance_m)} m`
                            : ""}
                        </p>
                      </div>

                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                        <Check className="h-3 w-3" />
                        <span>Hadir</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })()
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
              <div className="space-y-1.5">
                <p className="flex items-center gap-1 text-xs font-bold text-slate-600 dark:text-slate-300">
                  <Camera className="h-3.5 w-3.5" /> Foto Absen Kumpul
                </p>
                {photoModal.inUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={photoModal.inUrl}
                    alt="Foto Absen Kumpul"
                    className="mx-auto aspect-[3/4] max-h-96 w-full rounded-2xl object-cover"
                  />
                ) : (
                  <div className="flex aspect-[3/4] items-center justify-center rounded-2xl bg-slate-100 text-xs text-slate-400 dark:bg-slate-800">
                    Tidak ada foto
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
