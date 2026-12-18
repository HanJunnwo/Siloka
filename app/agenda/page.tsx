"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  CalendarCheck,
  CalendarDays,
  ChevronLeft,
  Clock,
  Loader2,
  Lock,
  MapPin,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { formatDateID, getJakartaDateString } from "@/lib/geo";
import { createClient } from "@/lib/supabase/client";
import type { Activity, GeofenceSettings } from "@/lib/types";

const SHORT_MONTHS_ID = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MEI",
  "JUN",
  "JUL",
  "AGU",
  "SEP",
  "OKT",
  "NOV",
  "DES",
];

function getBadgeDateParts(ymd: string): { day: string; month: string } {
  const parts = ymd.split("-");
  const monthIdx = Math.max(0, Math.min(11, Number(parts[1] || 1) - 1));
  return {
    day: parts[2] || "--",
    month: SHORT_MONTHS_ID[monthIdx] || "---",
  };
}

export default function AgendaPage() {
  const { profile } = useAuth();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [defaultGeo, setDefaultGeo] = useState<GeofenceSettings | null>(null);
  const [todayStr, setTodayStr] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadAgenda() {
      const supabase = createClient();
      const today = getJakartaDateString();

      const [actRes, geoRes] = await Promise.all([
        supabase
          .from("activities")
          .select("*")
          .gte("activity_date", today)
          .neq("status", "cancelled")
          .order("activity_date", { ascending: true })
          .order("start_time", { ascending: true }),
        supabase.from("geofence_settings").select("*").eq("id", 1).maybeSingle(),
      ]);

      if (!active) return;
      setTodayStr(today);
      setActivities((actRes.data as Activity[]) ?? []);
      if (geoRes.data) setDefaultGeo(geoRes.data as GeofenceSettings);
      setLoading(false);
    }

    loadAgenda();
    return () => {
      active = false;
    };
  }, []);

  const todayEvents = useMemo(
    () => activities.filter((a) => a.activity_date === todayStr),
    [activities, todayStr]
  );

  const upcomingEvents = useMemo(
    () => activities.filter((a) => a.activity_date > todayStr),
    [activities, todayStr]
  );

  return (
    <AppShell requireUserOnly hideMobileHeader>
      <div className="mx-auto max-w-2xl space-y-5">
        {/* Top Back Header matching Reference */}
        <header className="flex items-center gap-3 pt-1">
          <Link
            href="/dashboard"
            aria-label="Kembali ke Beranda"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0f1724] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-5 w-5" />
          </Link>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              Agenda &amp; Jadwal Presensi
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Daftar acara dan titik lokasi absen
            </p>
          </div>
        </header>

        {loading ? (
          <div className="flex justify-center py-14">
            <Loader2 className="h-7 w-7 animate-spin text-cyan-500" />
          </div>
        ) : (
          <>
            {/* SECTION 1: ACARA HARI INI */}
            <section className="space-y-3">
              <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                Jadwal Hari Ini
              </p>

              {todayEvents.length === 0 ? (
                <div className="flex items-center gap-3.5 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-cyan-50 text-cyan-600 dark:bg-cyan-500/15 dark:text-cyan-400">
                    <Clock className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      Belum Ada Acara Hari Ini
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Jadwal absen akan muncul di sini setelah dibuat oleh Admin.
                    </p>
                  </div>
                </div>
              ) : (
                todayEvents.map((act) => (
                  <div
                    key={act.id}
                    className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]"
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-cyan-50 text-cyan-600 dark:bg-cyan-500/15 dark:text-cyan-400">
                        <CalendarCheck className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h2 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                          {act.title}
                        </h2>
                        <p className="text-xs font-semibold text-cyan-600 dark:text-cyan-400">
                          Hari Ini · {formatDateID(act.activity_date)}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">
                          Jam Presensi:
                        </span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {act.start_time.slice(0, 5)} – {act.end_time.slice(0, 5)} WIB
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">
                          Lokasi Absen:
                        </span>
                        <span className="truncate font-semibold text-slate-800 dark:text-slate-200">
                          {act.location_name ||
                            defaultGeo?.location_name ||
                            "Lokasi Utama"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">
                          Target Peserta:
                        </span>
                        <span className="font-bold text-cyan-600 dark:text-cyan-400">
                          Seluruh Anggota Dharma Wanita
                        </span>
                      </div>
                    </div>

                    {profile?.is_active === false ? (
                      <button
                        type="button"
                        disabled
                        className="flex h-10.5 w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-2xl bg-slate-200 text-xs font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        <span>Akun Dinonaktifkan</span>
                      </button>
                    ) : (
                      <Link
                        href={`/absen?activity=${act.id}`}
                        className="flex h-10.5 w-full items-center justify-center rounded-2xl bg-cyan-600 text-xs font-bold text-white transition hover:bg-cyan-500"
                      >
                        Buka Halaman Absen →
                      </Link>
                    )}
                  </div>
                ))
              )}
            </section>

            {/* SECTION 2: AGENDA MENDATANG (Matches Reference Cards) */}
            <section className="space-y-3">
              <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                Agenda Acara Mendatang
              </p>

              {upcomingEvents.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-800 dark:bg-[#0f1724]">
                  <CalendarDays className="mx-auto h-9 w-9 text-slate-400" />
                  <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
                    Belum ada agenda mendatang
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Acara baru yang dijadwalkan Admin akan tampil di sini.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {upcomingEvents.map((act) => {
                    const { day, month } = getBadgeDateParts(act.activity_date);
                    return (
                      <div
                        key={act.id}
                        className="flex items-start gap-3.5 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]"
                      >
                        <div className="flex h-13 w-12 shrink-0 flex-col items-center justify-center rounded-2xl bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                          <span className="text-base leading-none font-extrabold">
                            {day}
                          </span>
                          <span className="mt-0.5 text-[10px] font-bold tracking-wide uppercase">
                            {month}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <h2 className="text-sm leading-snug font-bold text-slate-900 dark:text-white">
                            {act.title}
                          </h2>
                          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            Jam Sesi: {act.start_time.slice(0, 5)} –{" "}
                            {act.end_time.slice(0, 5)} WIB
                          </p>
                          {(act.description || act.location_name) && (
                            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                              {act.description ||
                                `Lokasi: ${act.location_name}`}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <span className="inline-flex items-center rounded-full bg-cyan-50 px-2.5 py-0.5 text-[11px] font-bold text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300">
                              {act.category}
                            </span>
                            {act.location_name && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                <MapPin className="h-3 w-3 text-cyan-600 dark:text-cyan-400" />
                                {act.location_name}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
