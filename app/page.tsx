"use client";

import Link from "next/link";
import {
  ArrowRight,
  CalendarCheck,
  Compass,
  MapPin,
  ScanFace,
  ShieldCheck,
  Users,
} from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useAuth } from "@/components/AuthProvider";

export default function HomePage() {
  const { user, loading } = useAuth();

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-[var(--background)]">
      {/* Subtle decorative radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-40 -z-10 h-96 bg-gradient-to-b from-teal-500/15 via-emerald-500/5 to-transparent blur-3xl dark:from-teal-500/10"
      />

      {/* Header */}
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-teal-600 to-emerald-700 text-white shadow-sm">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <p className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
              SILOKA
            </p>
            <p className="text-[11px] font-medium text-teal-700 dark:text-teal-400">
              Dharma Wanita · Tour Guide
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          {!loading && user ? (
            <Link
              href="/dashboard"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-700 dark:bg-teal-500 dark:text-slate-950 dark:hover:bg-teal-400"
            >
              <span>Dashboard</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          ) : (
            <Link
              href="/login"
              className="inline-flex h-10 items-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-700 dark:bg-teal-500 dark:text-slate-950 dark:hover:bg-teal-400"
            >
              Masuk
            </Link>
          )}
        </div>
      </header>

      {/* Hero */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-4 py-10 sm:px-6 md:py-16">
        <div className="mx-auto max-w-2xl text-center">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50/90 px-3.5 py-1.5 text-xs font-semibold text-teal-800 dark:border-teal-800/70 dark:bg-teal-950/50 dark:text-teal-300">
            <ShieldCheck className="h-4 w-4" />
            <span>Presensi Biometrik & Geofence GPS · Alur SIAPEL</span>
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl dark:text-white">
            Presensi Digital{" "}
            <span className="bg-gradient-to-r from-teal-600 to-emerald-600 bg-clip-text text-transparent dark:from-teal-400 dark:to-emerald-300">
              Pemandu Wisata
            </span>{" "}
            Dharma Wanita
          </h1>

          <p className="mt-4 text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-400">
            Catat kehadiran pemandu wisata secara akurat langsung dari ponsel menggunakan
            verifikasi wajah real-time, foto selfie, dan radius GPS titik lokasi tetap.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
            {!loading && user ? (
              <Link
                href="/absen"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-teal-600 px-6 text-base font-semibold text-white shadow-lg shadow-teal-600/20 transition hover:bg-teal-700 active:scale-[0.98] dark:bg-teal-500 dark:text-slate-950"
              >
                <span>Buka Kamera Presensi</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-teal-600 px-6 text-base font-semibold text-white shadow-lg shadow-teal-600/20 transition hover:bg-teal-700 active:scale-[0.98] dark:bg-teal-500 dark:text-slate-950"
                >
                  <span>Masuk Presensi</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/register"
                  className="inline-flex h-12 items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 text-base font-semibold text-slate-800 transition hover:bg-slate-50 active:scale-[0.98] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  Daftar Anggota Baru
                </Link>
              </>
            )}
          </div>
        </div>

        {/* Feature cards */}
        <section className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/70">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-400">
              <ScanFace className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Face Recognition
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Pencocokan biometrik wajah 128-dimensi langsung di browser + foto selfie bukti hadir.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/70">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
              <MapPin className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Geofence 1 Titik Tetap
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Validasi jarak GPS real-time dan verifikasi server terhadap koordinat & radius lokasi.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/70">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-400">
              <CalendarCheck className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Agenda Kegiatan
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Presensi harian reguler maupun terhubung langsung dengan agenda pemanduan wisata.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/70">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-400">
              <Users className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Rekap & Export Admin
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Pantau kehadiran, foto selfie check-in/out, jarak GPS, dan ekspor laporan CSV/Excel.
            </p>
          </div>
        </section>
      </main>

      <footer className="mx-auto w-full max-w-5xl px-4 py-6 text-center text-xs text-slate-400 dark:text-slate-500">
        Siloka · Sistem Presensi Pemandu Wisata Dharma Wanita
      </footer>
    </div>
  );
}
