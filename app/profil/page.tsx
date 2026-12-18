"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  Edit3,
  Loader2,
  LogOut,
  Moon,
  Palette,
  ScanFace,
  ShieldCheck,
  Sun,
  TriangleAlert,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { useFeedback } from "@/components/FeedbackProvider";
import { useTheme } from "@/components/ThemeProvider";
import { formatDateID, formatTimeWIB } from "@/lib/geo";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/lib/types";

function formatDateTimeShortWIB(iso: string): string {
  return `${formatDateID(iso)}, ${formatTimeWIB(iso)}`;
}

function ProfileForm({
  userId,
  profile,
  onSaved,
}: {
  userId: string;
  profile: Profile | null;
  onSaved: () => Promise<void>;
}) {
  const { confirmAction, notifySuccess, notifyError } = useFeedback();
  const [fullName, setFullName] = useState(profile?.full_name ?? "");
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (newPassword || confirmPassword) {
      if (newPassword.length < 6) {
        setFeedback({
          type: "error",
          text: "Password baru minimal 6 karakter.",
        });
        return;
      }
      if (newPassword !== confirmPassword) {
        setFeedback({
          type: "error",
          text: "Konfirmasi password baru tidak cocok.",
        });
        return;
      }
    }

    const ok = await confirmAction({
      title: "Simpan Perubahan Profil?",
      message: newPassword
        ? "Nama, nomor WhatsApp, dan password baru Anda akan disimpan."
        : "Perubahan nama dan nomor WhatsApp Anda akan disimpan.",
      confirmLabel: "Ya, Simpan",
      tone: "primary",
    });
    if (!ok) return;

    setSaving(true);

    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("profiles")
        .update({
          full_name: fullName.trim(),
          phone: phone.trim() || null,
        })
        .eq("id", userId);

      if (error) {
        const msg = error.message.toLowerCase();
        if (msg.includes("profiles_phone_unique_idx") || msg.includes("duplicate key")) {
          throw new Error("Nomor WhatsApp ini sudah digunakan oleh akun lain.");
        }
        throw new Error(error.message);
      }

      if (newPassword) {
        const { error: pwError } = await supabase.auth.updateUser({
          password: newPassword,
        });
        if (pwError) throw new Error(pwError.message);
        setNewPassword("");
        setConfirmPassword("");
      }

      await onSaved();
      if (phone.trim()) {
        void supabase.functions.invoke("send-agenda-reminders", {
          body: { targetUserId: userId },
        });
      }
      notifySuccess("Perubahan profil berhasil disimpan.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan profil.";
      notifyError(msg);
      setFeedback({
        type: "error",
        text: msg,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]">
      <div className="flex items-start gap-2.5">
        <Edit3 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-cyan-600 dark:text-cyan-400" />
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Koreksi &amp; Edit Data Profil
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Perbarui informasi jika terdapat perubahan data anggota atau nomor HP.
          </p>
        </div>
      </div>

      <div className="my-4 h-px bg-slate-100 dark:bg-slate-800" />

      {feedback && (
        <div
          className={`mb-4 flex items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-semibold ${
            feedback.type === "success"
              ? "border-cyan-200 bg-cyan-50 text-cyan-800 dark:border-cyan-900/60 dark:bg-cyan-950/40 dark:text-cyan-300"
              : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <TriangleAlert className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
            Nama Lengkap
          </label>
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
            Nomor WhatsApp / HP
          </label>
          <input
            type="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Masukkan nomor WhatsApp"
            className="h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
          />
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Digunakan untuk pengiriman pengingat absen via WhatsApp.
          </p>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
            Alamat Email Akun
          </label>
          <input
            type="email"
            disabled
            value={profile?.email ?? ""}
            className="h-12 w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm font-medium text-slate-600 dark:border-slate-800 dark:bg-[#0b121e]/70 dark:text-slate-400"
          />
        </div>

        <div className="my-2 h-px bg-slate-100 dark:bg-slate-800" />

        <p className="text-xs font-bold text-cyan-700 dark:text-cyan-400">
          Ganti Password (Kosongkan jika tidak ingin mengubah)
        </p>

        <div>
          <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
            Password Baru
          </label>
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Min. 6 karakter"
            className="h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
            Ulangi Password Baru
          </label>
          <input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Konfirmasi password"
            className="h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-cyan-600 text-sm font-bold text-white shadow-sm transition hover:bg-cyan-500 active:scale-[0.99] disabled:opacity-60"
        >
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Menyimpan Perubahan...</span>
            </>
          ) : (
            <span>Simpan Perubahan Profil</span>
          )}
        </button>
      </form>
    </section>
  );
}

export default function ProfilPage() {
  const { user, profile, refreshProfile, signOut } = useAuth();
  const { confirmAction, notifyInfo } = useFeedback();
  const { theme, setTheme } = useTheme();
  const [facePhotoUrl, setFacePhotoUrl] = useState<string | null>(null);

  const handleLogout = async () => {
    const ok = await confirmAction({
      title: "Keluar dari Siloka?",
      message: "Anda harus masuk kembali untuk melakukan presensi.",
      confirmLabel: "Ya, Keluar",
      tone: "danger",
    });
    if (!ok) return;
    await signOut();
    notifyInfo("Anda telah keluar dari akun.");
  };

  const isAdmin = profile?.role === "admin";
  const hasFace = Boolean(
    profile?.face_descriptor && profile.face_descriptor.length > 0
  );

  useEffect(() => {
    let active = true;
    async function loadFacePhoto() {
      if (!profile?.face_photo_url) {
        if (active) setFacePhotoUrl(null);
        return;
      }
      const supabase = createClient();
      const { data } = await supabase.storage
        .from("face-references")
        .createSignedUrl(profile.face_photo_url, 60 * 10);
      if (active && data?.signedUrl) {
        setFacePhotoUrl(data.signedUrl);
      }
    }
    loadFacePhoto();
    return () => {
      active = false;
    };
  }, [profile?.face_photo_url]);

  return (
    <AppShell requireUserOnly hideMobileHeader>
      <div className="mx-auto max-w-2xl space-y-4">
        {/* Header Bar matching Screenshot 3 */}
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
              Pengaturan &amp; Profil
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Kelola preferensi tema dan koreksi informasi akun
            </p>
          </div>
        </header>

        {/* Centered Hero Identity Card matching Screenshot 3 */}
        <section className="rounded-3xl border border-slate-200/80 bg-white px-5 py-6 text-center shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]">
          <div className="relative mx-auto inline-block">
            {facePhotoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={facePhotoUrl}
                alt="Foto profil anggota"
                className="h-22 w-22 rounded-full border-3 border-cyan-400 object-cover shadow-sm"
              />
            ) : (
              <div className="flex h-22 w-22 items-center justify-center rounded-full border-3 border-cyan-400 bg-cyan-50 text-2xl font-extrabold text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300">
                {(profile?.full_name || "A").slice(0, 1).toUpperCase()}
              </div>
            )}
            <span
              className={`absolute right-0.5 bottom-0.5 h-5 w-5 rounded-full border-2 border-white dark:border-[#0f1724] ${
                profile?.is_active !== false ? "bg-emerald-500" : "bg-rose-500"
              }`}
            />
          </div>

          <h2 className="mt-3.5 text-lg font-bold text-slate-900 dark:text-white">
            {profile?.full_name || "Anggota Dharma Wanita"}
          </h2>
          <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            {profile?.phone || profile?.email}
          </p>

          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            {isAdmin && (
              <span className="inline-flex items-center rounded-full border border-cyan-200 bg-cyan-50 px-3 py-1 text-xs font-bold text-cyan-700 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300">
                Admin / Ketua
              </span>
            )}
            {!isAdmin && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-bold ${
                  hasFace
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                    : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                }`}
              >
                <Check className="h-3.5 w-3.5" />
                <span>{hasFace ? "Biometrik Aktif" : "Belum Daftar Wajah"}</span>
              </span>
            )}
          </div>
        </section>

        {/* Tema Tampilan Sistem Card matching Screenshot 3 */}
        <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]">
          <div className="flex items-start gap-2.5">
            <Palette className="mt-0.5 h-4.5 w-4.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Tema Tampilan Sistem
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Pilih mode tampilan antarmuka (Light Mode atau Dark Mode)
              </p>
            </div>
          </div>

          <div className="my-4 h-px bg-slate-100 dark:bg-slate-800" />

          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setTheme("light")}
              className={`flex w-full items-start gap-3.5 rounded-2xl border p-4 text-left transition ${
                theme === "light"
                  ? "border-cyan-500 bg-cyan-50/40 ring-1 ring-cyan-500/30 dark:bg-cyan-500/10"
                  : "border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0b121e] dark:hover:bg-slate-800/50"
              }`}
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100/80 text-amber-500 dark:bg-amber-500/15 dark:text-amber-300">
                <Sun className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    Mode Terang
                  </span>
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                      theme === "light"
                        ? "border-cyan-600 bg-cyan-600 text-white"
                        : "border-slate-300 dark:border-slate-600"
                    }`}
                  >
                    {theme === "light" && (
                      <span className="h-2 w-2 rounded-full bg-white" />
                    )}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Latar belakang putih bersih dengan kontras tinggi, ideal untuk suasana
                  siang hari.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setTheme("dark")}
              className={`flex w-full items-start gap-3.5 rounded-2xl border p-4 text-left transition ${
                theme === "dark"
                  ? "border-cyan-500 bg-cyan-50/40 ring-1 ring-cyan-500/30 dark:bg-cyan-500/10"
                  : "border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0b121e] dark:hover:bg-slate-800/50"
              }`}
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-cyan-300">
                <Moon className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    Mode Gelap
                  </span>
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                      theme === "dark"
                        ? "border-cyan-400 bg-cyan-400 text-slate-950"
                        : "border-slate-300 dark:border-slate-600"
                    }`}
                  >
                    {theme === "dark" && (
                      <span className="h-2 w-2 rounded-full bg-slate-950" />
                    )}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Tampilan gelap modern Siloka Dharma Wanita, nyaman di mata dan hemat
                  daya perangkat.
                </p>
              </div>
            </button>
          </div>
        </section>

        {/* Koreksi & Edit Data Profil Card matching Screenshots 4 & 5 */}
        {user && (
          <ProfileForm
            key={profile?.updated_at ?? user.id}
            userId={user.id}
            profile={profile}
            onSaved={refreshProfile}
          />
        )}

        {/* Status Biometrik Wajah Card (User only, matching Screenshot 5) */}
        {!isAdmin && (
          <section className="space-y-4 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4.5 w-4.5 shrink-0 text-cyan-600 dark:text-cyan-400" />
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Status Biometrik Wajah
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Sistem verifikasi presensi berbasis pengenalan wajah
                </p>
              </div>
            </div>

            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/40 p-3.5 dark:border-slate-800 dark:bg-[#0b121e]">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  {facePhotoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={facePhotoUrl}
                      alt="Foto referensi wajah"
                      className="h-12 w-12 shrink-0 rounded-2xl border border-slate-200 object-cover dark:border-slate-700"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-400 dark:border-slate-700 dark:bg-[#0f1724]">
                      <ScanFace className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      Verifikasi Wajah
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {hasFace ? "Biometrik Terverifikasi" : "Belum Didaftarkan"}
                    </p>
                  </div>
                </div>

                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                    hasFace
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                      : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      hasFace ? "bg-emerald-500" : "bg-amber-500"
                    }`}
                  />
                  <span>{hasFace ? "Aktif" : "Belum"}</span>
                </span>
              </div>

              <div className="h-px bg-slate-200/80 dark:bg-slate-800" />

              <p className="flex items-center gap-1.5 text-xs font-semibold text-cyan-700 dark:text-cyan-400">
                <Check className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {profile?.face_enrolled_at
                    ? `Terdaftar: ${formatDateTimeShortWIB(profile.face_enrolled_at)}`
                    : "Wajah belum pernah didaftarkan"}
                </span>
              </p>

              {profile?.is_active === false ? (
                <button
                  type="button"
                  disabled
                  className="flex h-11 w-full cursor-not-allowed items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-xs font-bold text-slate-400 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-500"
                >
                  Akun Dinonaktifkan
                </button>
              ) : (
                <Link
                  href="/absen?mode=daftar-wajah"
                  className="flex h-11 w-full items-center justify-center rounded-xl border border-amber-300 bg-amber-50/90 text-xs font-bold text-amber-800 transition hover:bg-amber-100 active:scale-[0.99] dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20"
                >
                  {hasFace ? "Perbarui Data Wajah" : "Daftar Wajah Sekarang"}
                </Link>
              )}
            </div>
          </section>
        )}

        <p className="pt-1 text-center text-xs font-medium text-slate-400 dark:text-slate-500">
          siloka v.0.0.15 made by Han Junnwo
        </p>

        {/* Keluar dari Akun (Logout) Button matching Screenshot 5 */}
        <button
          type="button"
          onClick={handleLogout}
          className="flex h-12.5 w-full items-center justify-center gap-2 rounded-2xl border border-rose-300 bg-rose-50/80 text-sm font-bold text-rose-600 transition hover:bg-rose-100 active:scale-[0.99] dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
        >
          <LogOut className="h-4 w-4" />
          <span>Keluar dari Akun (Logout)</span>
        </button>
      </div>
    </AppShell>
  );
}
