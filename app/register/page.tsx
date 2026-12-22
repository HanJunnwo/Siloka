"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Phone,
  User,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useFeedback } from "@/components/FeedbackProvider";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { SilokaLogo } from "@/components/SilokaLogo";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function RegisterPage() {
  const router = useRouter();
  const { notifySuccess, notifyError } = useFeedback();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 6) {
      setError("Kata sandi minimal 6 karakter.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Konfirmasi kata sandi tidak cocok.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
          data: {
            full_name: fullName.trim(),
            phone: phone.trim(),
          },
        },
      });

      if (signUpError) {
        const msg = signUpError.message.toLowerCase();
        let friendly = signUpError.message;
        if (msg.includes("rate limit")) {
          friendly =
            "Batas pengiriman email konfirmasi Supabase sedang penuh. Gunakan tombol 'Daftar dengan Akun Google' atau coba lagi nanti.";
        } else if (msg.includes("already registered")) {
          friendly = "Email ini sudah terdaftar. Silakan langsung masuk di halaman Login.";
        } else if (msg.includes("profiles_phone_unique_idx") || msg.includes("database error saving new user")) {
          friendly = "Nomor WhatsApp ini sudah terdaftar di akun lain atau data tidak valid.";
        }
        setError(friendly);
        notifyError(friendly);
        return;
      }

      // Supabase returns an empty identities array when Confirm Email is ON and email already exists
      if (data.user && (!data.user.identities || data.user.identities.length === 0)) {
        const dupMsg = "Email ini sudah terdaftar. Silakan langsung masuk di halaman Login.";
        setError(dupMsg);
        notifyError(dupMsg);
        return;
      }

      if (data.session) {
        if (data.user?.id && phone.trim()) {
          try {
            await supabase.functions.invoke("send-agenda-reminders", {
              body: { targetUserId: data.user.id },
            });
          } catch {
            // Non-blocking catch-up reminder
          }
        }
        await supabase.auth.signOut();
      }

      notifySuccess("Akun berhasil dibuat. Silakan masuk.");
      router.push("/login?registered=1");
      router.refresh();
    } catch {
      setError("Gagal mendaftar. Periksa koneksi internet Anda.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--background)] px-4 py-6">
      <div className="mx-auto flex w-full max-w-md items-center justify-between">
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Masuk</span>
        </Link>
        <ThemeToggle />
      </div>

      <div className="mx-auto my-auto w-full max-w-md py-6">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800/90 dark:bg-[#0f1724]">
          <div className="mb-5 flex flex-col items-center text-center">
            <SilokaLogo className="mb-3 h-10 w-10" />
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Daftar Anggota Siloka
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Pendaftaran Tour Guide Dharma Wanita
            </p>
          </div>

          {error && (
            <div className="mb-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* Google Sign-Up / Sign-In (Instant, no email rate limit!) */}
          <GoogleSignInButton
            label="Daftar dengan Akun Google"
            onError={(msg) => setError(msg)}
          />

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
            <span className="text-[11px] font-medium text-slate-400">
              atau daftar manual
            </span>
            <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="fullName"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Nama Lengkap
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="fullName"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Masukkan nama lengkap"
                      className="h-11.5 w-full rounded-xl border border-slate-200 bg-slate-50 pr-4 pl-10 text-sm text-slate-900 outline-none transition focus:border-cyan-500 dark:border-slate-800 dark:bg-[#0b121e] dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="phone"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Nomor WhatsApp / HP
                  </label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Masukkan nomor WhatsApp"
                      className="h-11.5 w-full rounded-xl border border-slate-200 bg-slate-50 pr-4 pl-10 text-sm text-slate-900 outline-none transition focus:border-cyan-500 dark:border-slate-800 dark:bg-[#0b121e] dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="email"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Masukkan email"
                      className="h-11.5 w-full rounded-xl border border-slate-200 bg-slate-50 pr-4 pl-10 text-sm text-slate-900 outline-none transition focus:border-cyan-500 dark:border-slate-800 dark:bg-[#0b121e] dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="password"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Kata Sandi (min. 6 karakter)
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan kata sandi"
                      className="h-11.5 w-full rounded-xl border border-slate-200 bg-slate-50 pr-11 pl-10 text-sm text-slate-900 outline-none transition focus:border-cyan-500 dark:border-slate-800 dark:bg-[#0b121e] dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Sembunyikan sandi" : "Lihat sandi"}
                      className="absolute top-1/2 right-3 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="confirmPassword"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Konfirmasi Kata Sandi
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="confirmPassword"
                      type={showConfirmPassword ? "text" : "password"}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Masukkan ulang kata sandi"
                      className="h-11.5 w-full rounded-xl border border-slate-200 bg-slate-50 pr-11 pl-10 text-sm text-slate-900 outline-none transition focus:border-cyan-500 dark:border-slate-800 dark:bg-[#0b121e] dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      aria-label={
                        showConfirmPassword
                          ? "Sembunyikan konfirmasi sandi"
                          : "Lihat konfirmasi sandi"
                      }
                      className="absolute top-1/2 right-3 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-cyan-400 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-cyan-300 active:scale-[0.99] disabled:opacity-60"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Mendaftarkan...</span>
                    </>
                  ) : (
                    <span>Buat Akun Anggota</span>
                  )}
                </button>
              </form>

          <p className="mt-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Sudah punya akun?{" "}
            <Link
              href="/login"
              className="font-semibold text-cyan-600 hover:underline dark:text-cyan-400"
            >
              Masuk di sini
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
