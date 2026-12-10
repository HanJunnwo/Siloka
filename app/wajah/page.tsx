"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";

export default function DaftarWajahRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/absen?mode=daftar-wajah");
  }, [router]);

  return (
    <AppShell requireUserOnly>
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-cyan-500" />
        <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
          Mengalihkan ke halaman Absen &amp; Daftar Wajah...
        </p>
      </div>
    </AppShell>
  );
}
