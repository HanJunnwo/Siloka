"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Calendar,
  CalendarDays,
  ClipboardList,
  Clock,
  FolderKanban,
  Home,
  Lock,
  LogOut,
  MapPinOff,
  ScanFace,
  Settings,
  ShieldCheck,
  UserCircle,
  Users,
} from "lucide-react";
import { useAuth } from "./AuthProvider";
import { useFeedback } from "./FeedbackProvider";
import { SilokaLogo } from "./SilokaLogo";
import { ThemeToggle } from "./ThemeToggle";

interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: typeof FolderKanban;
}

const MEMBER_NAV: NavItem[] = [
  { href: "/dashboard", label: "Beranda", shortLabel: "Beranda", icon: Home },
  { href: "/agenda", label: "Agenda Acara", shortLabel: "Agenda", icon: Calendar },
  { href: "/absen", label: "Absen & Wajah", shortLabel: "Absen", icon: ScanFace },
  { href: "/riwayat", label: "Riwayat Absen", shortLabel: "Riwayat", icon: Clock },
  { href: "/profil", label: "Pengaturan & Profil", shortLabel: "Pengaturan", icon: Settings },
];

const ADMIN_MAIN_NAV: NavItem[] = [
  { href: "/dashboard", label: "Beranda", shortLabel: "Beranda", icon: FolderKanban },
];

const ADMIN_NAV: NavItem[] = [
  { href: "/admin/rekap", label: "Rekap Presensi", shortLabel: "Rekap", icon: ClipboardList },
  { href: "/admin/agenda", label: "Agenda Acara", shortLabel: "Acara", icon: CalendarDays },
  { href: "/admin/anggota", label: "Data Anggota", shortLabel: "Anggota", icon: Users },
  { href: "/admin/lokasi", label: "Pengaturan Sistem", shortLabel: "Setelan", icon: Settings },
];

export function AppShell({
  children,
  requireAdmin = false,
  requireUserOnly = false,
  hideMobileHeader = false,
  mobileTitle,
}: {
  children: ReactNode;
  requireAdmin?: boolean;
  requireUserOnly?: boolean;
  hideMobileHeader?: boolean;
  mobileTitle?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, profile, loading, signOut } = useAuth();
  const { confirmAction, notifyInfo } = useFeedback();
  const [fabOutside, setFabOutside] = useState(false);

  const handleConfirmLogout = async () => {
    const ok = await confirmAction({
      title: "Keluar dari Siloka?",
      message: "Anda harus masuk kembali untuk mengakses aplikasi presensi.",
      confirmLabel: "Ya, Keluar",
      tone: "danger",
    });
    if (!ok) return;
    await signOut();
    notifyInfo("Anda telah keluar dari akun.");
  };

  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ outside?: boolean }>).detail;
      setFabOutside(Boolean(detail?.outside));
    };
    window.addEventListener("siloka-absen-fab", handler);
    return () => window.removeEventListener("siloka-absen-fab", handler);
  }, []);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  useEffect(() => {
    if (!loading && requireAdmin && (!profile || profile.role !== "admin")) {
      router.replace("/dashboard");
    }
  }, [loading, requireAdmin, profile, router]);

  useEffect(() => {
    if (!loading && requireUserOnly && profile?.role === "admin") {
      router.replace("/admin/rekap");
    }
  }, [loading, requireUserOnly, profile, router]);

  if (
    loading ||
    !user ||
    (requireAdmin && profile?.role !== "admin") ||
    (requireUserOnly && profile?.role === "admin")
  ) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--background)] p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <SilokaLogo className="h-10 w-10 animate-pulse" />
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
            {requireAdmin && !loading && profile?.role !== "admin"
              ? "Halaman khusus Admin. Mengalihkan ke Beranda..."
              : requireUserOnly && !loading && profile?.role === "admin"
              ? "Menu Absen & Wajah khusus Anggota. Mengalihkan ke Panel Admin..."
              : "Memuat aplikasi Siloka..."}
          </p>
        </div>
      </div>
    );
  }

  const isAdmin = profile?.role === "admin";
  const isAccountInactive = !isAdmin && profile?.is_active === false;
  const todayFormatted = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date());

  // 5 bottom tabs: Anggota centers floating ABSEN, Admin uses flat SIAPEL 5-tab bar
  const mobileBottomItems: NavItem[] = isAdmin
    ? [
        ADMIN_MAIN_NAV[0], // Beranda
        ADMIN_NAV[0],      // Rekap
        ADMIN_NAV[2],      // Anggota
        ADMIN_NAV[1],      // Acara
        ADMIN_NAV[3],      // Lokasi
      ]
    : [
        MEMBER_NAV[0], // Beranda
        MEMBER_NAV[1], // Acara
        MEMBER_NAV[2], // Absen (Center)
        MEMBER_NAV[3], // Riwayat
        MEMBER_NAV[4], // Profil
      ];

  const sidebarPrimaryItems = isAdmin ? ADMIN_MAIN_NAV : MEMBER_NAV;

  const isActivePath = (href: string) =>
    pathname === href ||
    (href !== "/dashboard" &&
      !href.includes("?") &&
      pathname.startsWith(`${href}/`));

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--background)] md:flex-row print:block print:min-h-0 print:bg-white">
      {/* Desktop Sidebar */}
      <aside className="hidden w-68 shrink-0 flex-col border-r border-slate-200 bg-white px-4 py-5 md:flex dark:border-slate-800/90 dark:bg-[#0b121e] print:hidden">
        <Link href="/dashboard" className="mb-6 flex items-center gap-3 px-2">
          <SilokaLogo className="h-8 w-8" />
          <div>
            <p className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
              SILOKA
            </p>
            <p className="text-[11px] font-medium text-cyan-600 dark:text-cyan-400">
              Dharma Wanita · Tour Guide
            </p>
          </div>
        </Link>

        <div className="mb-5 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#0f1724]">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                {profile?.full_name || user.email}
              </p>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {profile?.guide_code || "Anggota"}
              </p>
            </div>
            <span
              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                isAdmin
                  ? "border border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "border border-cyan-500/30 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300"
              }`}
            >
              {isAdmin && <ShieldCheck className="h-3 w-3" />}
              {isAdmin ? "Admin" : "Anggota"}
            </span>
          </div>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto pr-1">
          <div>
            <p className="mb-2 px-3 text-[11px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
              Menu Utama
            </p>
            <div className="space-y-1">
              {sidebarPrimaryItems.map((item) => {
                const Icon = item.icon;
                const active = isActivePath(item.href);
                if (isAccountInactive && item.href === "/absen") {
                  return (
                    <button
                      key={item.href}
                      type="button"
                      disabled
                      title="Akun dinonaktifkan oleh Admin"
                      className="flex w-full cursor-not-allowed items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-400 opacity-60 dark:text-slate-500"
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="h-4.5 w-4.5 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      <Lock className="h-3.5 w-3.5 shrink-0" />
                    </button>
                  );
                }
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                      active
                        ? "bg-cyan-500/15 text-cyan-700 ring-1 ring-cyan-500/30 dark:text-cyan-300"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-white"
                    }`}
                  >
                    <Icon className="h-4.5 w-4.5 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>

          {isAdmin && (
            <div>
              <p className="mb-2 px-3 text-[11px] font-semibold tracking-wider text-cyan-600 uppercase dark:text-cyan-400">
                Panel Admin
              </p>
              <div className="space-y-1">
                {ADMIN_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = isActivePath(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                        active
                          ? "bg-cyan-500 text-slate-950 font-semibold shadow-sm"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-white"
                      }`}
                    >
                      <Icon className="h-4.5 w-4.5 shrink-0" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </nav>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Bar */}
        {!hideMobileHeader && isAdmin && mobileTitle ? (
          <header className="sticky top-0 z-40 flex items-center justify-between border-b border-slate-200/80 bg-white/95 px-4 py-3.5 backdrop-blur-md md:hidden dark:border-slate-800/90 dark:bg-[#070c14]/95 print:hidden">
            <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
              {mobileTitle}
            </h1>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span className="tabular-nums">{todayFormatted}</span>
            </span>
          </header>
        ) : !hideMobileHeader ? (
          <header className="sticky top-0 z-40 flex items-center justify-between border-b border-slate-200/90 bg-white/90 px-4 py-3 backdrop-blur-md md:hidden dark:border-slate-800/90 dark:bg-[#070c14]/90 print:hidden">
            <Link href="/dashboard" className="flex items-center gap-2.5">
              <SilokaLogo className="h-7 w-7" />
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                    SILOKA
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      isAdmin
                        ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                        : "bg-cyan-500/20 text-cyan-700 dark:text-cyan-300"
                    }`}
                  >
                    {isAdmin ? "ADMIN" : "USER"}
                  </span>
                </div>
                <p className="max-w-[165px] truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {profile?.full_name || "Dharma Wanita"}
                </p>
              </div>
            </Link>

            <div className="flex items-center gap-2">
              <Link
                href="/profil"
                aria-label="Profil Saya"
                title="Profil Saya"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 dark:border-slate-800 dark:bg-[#0f1724] dark:text-slate-300"
              >
                <UserCircle className="h-4.5 w-4.5" />
              </Link>
              <ThemeToggle className="h-9 w-9" />
              <button
                type="button"
                onClick={handleConfirmLogout}
                aria-label="Keluar"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-rose-50 hover:text-rose-600 dark:border-slate-800 dark:bg-[#0f1724] dark:text-slate-300 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </header>
        ) : null}

        {/* Admin sub-tabs hidden when mobile bottom bar already has all 4 */}

        {/* Inactive account banner */}
        {profile && !profile.is_active && (
          <div className="mx-4 mt-4 flex items-start gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-700 md:mx-8 dark:text-rose-200">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-semibold">Akun Anda Dinonaktifkan</p>
              <p className="text-xs opacity-90">
                Hubungi Admin/Ketua Dharma Wanita untuk mengaktifkan kembali akses presensi Anda.
              </p>
            </div>
          </div>
        )}

        {/* Main Content Area */}
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-4 pb-28 md:px-8 md:py-8 print:max-w-none print:p-0">
          {children}
        </main>
      </div>

      {/* SIAPEL Mobile Bottom Navigation */}
      <nav className="safe-pb fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-2 pt-1.5 backdrop-blur-lg md:hidden dark:border-slate-800/90 dark:bg-[#0b121e]/95 print:hidden">
        <div className="mx-auto grid max-w-md grid-cols-5 items-end gap-1">
          {mobileBottomItems.map((item) => {
            const Icon = item.icon;
            const active = isActivePath(item.href);
            const isFloatingAbsen = !isAdmin && item.href === "/absen";

            if (isFloatingAbsen) {
              if (isAccountInactive) {
                return (
                  <button
                    key={item.href}
                    type="button"
                    disabled
                    aria-label="Absen dinonaktifkan"
                    className="flex cursor-not-allowed flex-col items-center justify-center gap-1 opacity-75"
                  >
                    <span className="-mt-6 flex h-13 w-13 items-center justify-center rounded-full border-4 border-[var(--background)] bg-slate-300 text-slate-500 shadow-sm dark:bg-slate-800 dark:text-slate-400">
                      <Lock className="h-5 w-5" />
                    </span>
                    <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500">
                      {item.shortLabel}
                    </span>
                  </button>
                );
              }
              const showOutsideStyle = pathname === "/absen" && fabOutside;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex flex-col items-center justify-center gap-1"
                >
                  <span
                    className={`-mt-6 flex h-13 w-13 items-center justify-center rounded-full border-4 border-[var(--background)] shadow-lg transition active:scale-95 ${
                      showOutsideStyle
                        ? "bg-rose-600 text-white shadow-rose-500/35"
                        : active
                        ? "bg-gradient-to-br from-cyan-400 to-teal-500 text-white ring-2 ring-cyan-400/50 shadow-cyan-500/30"
                        : "bg-gradient-to-br from-cyan-400 to-teal-500 text-white shadow-cyan-500/30"
                    }`}
                  >
                    {showOutsideStyle ? (
                      <MapPinOff className="h-5.5 w-5.5" />
                    ) : (
                      <Icon className="h-5.5 w-5.5" />
                    )}
                  </span>
                  <span
                    className={`text-[11px] font-bold ${
                      showOutsideStyle
                        ? "text-rose-600 dark:text-rose-400"
                        : "text-cyan-600 dark:text-cyan-400"
                    }`}
                  >
                    {showOutsideStyle ? "Di Luar" : item.shortLabel}
                  </span>
                </Link>
              );
            }

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 transition active:scale-95 ${
                  active
                    ? "text-cyan-600 dark:text-cyan-400"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="text-[10.5px] font-semibold">{item.shortLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
