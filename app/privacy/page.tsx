import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-dvh bg-[var(--background)] px-4 py-8">
      <div className="mx-auto max-w-2xl space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8 dark:border-slate-800 dark:bg-[#0f1724]">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-600 hover:underline dark:text-cyan-400"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Kembali ke Beranda</span>
        </Link>

        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-500">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Kebijakan Privasi — Siloka
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Aplikasi Presensi Tour Guide Dharma Wanita
            </p>
          </div>
        </div>

        <div className="space-y-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          <p>
            Aplikasi <strong>Siloka</strong> mengumpulkan data secara terbatas hanya untuk
            keperluan pencatatan kehadiran kegiatan pemandu wisata (Tour Guide) Dharma Wanita.
          </p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong>Data Akun Google:</strong> Nama lengkap, alamat email, dan foto profil
              digunakan untuk autentikasi dan identifikasi anggota.
            </li>
            <li>
              <strong>Data Biometrik Wajah & Foto Selfie:</strong> Digunakan semata-mata untuk
              mencocokkan identitas saat absen masuk dan pulang.
            </li>
            <li>
              <strong>Lokasi GPS:</strong> Hanya diakses ketika pengguna membuka halaman
              beranda atau presensi untuk memvalidasi jarak dengan titik acara yang ditentukan
              Admin.
            </li>
          </ul>
          <p>
            Data tersimpan aman di Supabase dengan kebijakan akses terbatas (Row Level Security)
            dan tidak dibagikan kepada pihak ketiga untuk keperluan komersial.
          </p>
        </div>
      </div>
    </div>
  );
}
