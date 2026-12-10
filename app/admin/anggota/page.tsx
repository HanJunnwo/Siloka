"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Loader2,
  RotateCcw,
  Search,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { getJakartaDateString } from "@/lib/geo";
import { createClient } from "@/lib/supabase/client";
import type { Profile, UserRole } from "@/lib/types";

export default function AdminAnggotaPage() {
  const { user, refreshProfile } = useAuth();
  const [members, setMembers] = useState<Profile[]>([]);
  const [presentTodayIds, setPresentTodayIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "present" | "absent" | "no_face">("all");
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [editing, setEditing] = useState<Profile | null>(null);
  const [editForm, setEditForm] = useState({
    full_name: "",
    guide_code: "",
    phone: "",
    specialization: "",
    role: "anggota" as UserRole,
    is_active: true,
  });
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const loadMembers = useCallback(async () => {
    const supabase = createClient();
    const today = getJakartaDateString();
    const [memRes, attRes] = await Promise.all([
      supabase
        .from("profiles")
        .select("*")
        .order("role", { ascending: true })
        .order("full_name", { ascending: true }),
      supabase
        .from("attendances")
        .select("user_id")
        .eq("attendance_date", today),
    ]);

    setMembers((memRes.data as Profile[]) ?? []);
    setPresentTodayIds(
      ((attRes.data as { user_id: string }[]) ?? []).map((r) => r.user_id)
    );
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      const supabase = createClient();
      const today = getJakartaDateString();
      const [memRes, attRes] = await Promise.all([
        supabase
          .from("profiles")
          .select("*")
          .order("role", { ascending: true })
          .order("full_name", { ascending: true }),
        supabase
          .from("attendances")
          .select("user_id")
          .eq("attendance_date", today),
      ]);

      if (!active) return;
      setMembers((memRes.data as Profile[]) ?? []);
      setPresentTodayIds(
        ((attRes.data as { user_id: string }[]) ?? []).map((r) => r.user_id)
      );
      setLoading(false);
    }
    init();
    return () => {
      active = false;
    };
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const presentSet = useMemo(() => new Set(presentTodayIds), [presentTodayIds]);

  const guideMembersCount = useMemo(
    () => members.filter((m) => m.role === "anggota").length,
    [members]
  );

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      const isPresent = presentSet.has(m.id);
      if (filter === "present" && (m.role === "admin" || !isPresent)) return false;
      if (filter === "absent" && (m.role === "admin" || isPresent)) return false;
      if (filter === "no_face" && (m.role === "admin" || m.face_enrolled_at))
        return false;
      if (!q) return true;
      return (
        m.full_name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        (m.guide_code || "").toLowerCase().includes(q) ||
        (m.phone || "").toLowerCase().includes(q)
      );
    });
  }, [members, search, filter, presentSet]);

  const openEditModal = (m: Profile) => {
    setEditing(m);
    setEditForm({
      full_name: m.full_name,
      guide_code: m.guide_code || "",
      phone: m.phone || "",
      specialization: m.specialization || "",
      role: m.role,
      is_active: m.is_active,
    });
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    const supabase = createClient();

    const { error } = await supabase
      .from("profiles")
      .update({
        full_name: editForm.full_name.trim(),
        guide_code: editForm.guide_code.trim() || null,
        phone: editForm.phone.trim() || null,
        specialization: editForm.specialization.trim() || null,
        role: editForm.role,
        is_active: editForm.is_active,
      })
      .eq("id", editing.id);

    setSaving(false);
    if (!error) {
      if (editing.id === user?.id) {
        await refreshProfile();
      }
      setEditing(null);
      await loadMembers();
      showToast("Data anggota berhasil diperbarui.");
    } else {
      showToast(`Gagal: ${error.message}`);
    }
  };

  const handleResetFace = async (m: Profile) => {
    if (!confirm(`Reset data biometrik wajah untuk ${m.full_name}?`)) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("profiles")
      .update({
        face_descriptor: null,
        face_photo_url: null,
        face_enrolled_at: null,
      })
      .eq("id", m.id);

    if (!error) {
      if (m.face_photo_url) {
        await supabase.storage.from("face-references").remove([m.face_photo_url]);
      }
      if (m.id === user?.id) await refreshProfile();
      await loadMembers();
      showToast(`Biometrik wajah ${m.full_name} direset.`);
    }
  };

  const handleToggleActive = async (m: Profile) => {
    if (m.id === user?.id && m.is_active) {
      showToast("Tidak dapat menonaktifkan akun Anda sendiri.");
      return;
    }
    const supabase = createClient();
    const { error } = await supabase
      .from("profiles")
      .update({ is_active: !m.is_active })
      .eq("id", m.id);

    if (!error) {
      await loadMembers();
      showToast(
        `${m.full_name} ${!m.is_active ? "diaktifkan" : "dinonaktifkan"}.`
      );
    }
  };

  const copyRegisterLink = async () => {
    const url = `${window.location.origin}/register`;
    await navigator.clipboard.writeText(url);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2500);
  };

  return (
    <AppShell requireAdmin mobileTitle="Data Anggota">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-base font-bold text-slate-900 sm:text-xl dark:text-white">
              Daftar Anggota Dharma Wanita
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Total: {guideMembersCount} anggota terdaftar · {presentTodayIds.length} hadir hari ini
            </p>
          </div>

          <button
            type="button"
            onClick={copyRegisterLink}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-cyan-600 px-3.5 text-xs font-bold text-white transition hover:bg-cyan-500"
          >
            {copiedInvite ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedInvite ? "Disalin!" : "Link Daftar"}</span>
          </button>
        </div>

        {toast && (
          <div className="rounded-2xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-2.5 text-xs font-semibold text-cyan-700 dark:text-cyan-300">
            {toast}
          </div>
        )}

        {/* Filter Tabs matching Screenshot 4 */}
        <div className="grid grid-cols-3 gap-2">
          {[
            { id: "all", label: `Semua (${members.length})` },
            { id: "present", label: `Hadir (${presentTodayIds.length})` },
            { id: "absent", label: "Belum Absen" },
          ].map((tabItem) => (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => setFilter(tabItem.id as typeof filter)}
              className={`h-10 rounded-2xl border text-xs font-bold transition ${
                filter === tabItem.id
                  ? "border-cyan-500 bg-cyan-50/70 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0f1724] dark:text-slate-300"
              }`}
            >
              {tabItem.label}
            </button>
          ))}
        </div>

        {/* Search Bar Card matching Screenshot 4 */}
        <section className="flex items-center gap-2 rounded-3xl border border-slate-200/80 bg-white p-2.5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, kode guide, email..."
              className="h-10.5 w-full rounded-2xl border border-slate-200 bg-slate-50/60 pr-3 pl-9 text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-800 dark:bg-[#0b121e] dark:text-white"
            />
          </div>
          <button
            type="button"
            onClick={() => setFilter(filter === "no_face" ? "all" : "no_face")}
            className={`h-10.5 shrink-0 rounded-2xl px-3.5 text-xs font-bold transition ${
              filter === "no_face"
                ? "bg-amber-500 text-slate-950"
                : "bg-cyan-600 text-white hover:bg-cyan-500"
            }`}
          >
            {filter === "no_face" ? "Reset Filter" : "Cek Wajah"}
          </button>
        </section>

        {/* SIAPEL-style Member Cards (Matches Screenshot 4) */}
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-7 w-7 animate-spin text-cyan-500" />
          </div>
        ) : filteredMembers.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-800 dark:bg-[#0f1724]">
            <Users className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
              Tidak ada anggota yang cocok
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredMembers.map((m) => {
              const isPresentToday = presentSet.has(m.id);
              return (
                <div
                  key={m.id}
                  className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                          isPresentToday
                            ? "border-2 border-emerald-400 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                            : "border border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-[#162032] dark:text-slate-300"
                        }`}
                      >
                        {m.full_name.slice(0, 1).toUpperCase()}
                      </div>

                      <div className="min-w-0">
                        <h2 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                          {m.full_name}
                        </h2>
                        <p className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {m.guide_code ? `Kode: ${m.guide_code}` : m.email}
                        </p>
                      </div>
                    </div>

                    {m.role === "admin" ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-cyan-200 bg-cyan-50 px-2.5 py-0.5 text-[11px] font-bold text-cyan-700 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300">
                        <ShieldCheck className="h-3 w-3" />
                        <span>Admin</span>
                      </span>
                    ) : (
                      <span
                        className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                          m.face_enrolled_at
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                            : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                        }`}
                      >
                        {m.face_enrolled_at ? "Biometrik Aktif" : "Belum Biometrik"}
                      </span>
                    )}
                  </div>

                  <p className="mt-2.5 truncate text-xs text-slate-500 dark:text-slate-400">
                    {m.specialization || m.email}
                    {m.phone ? ` · ${m.phone}` : ""}
                  </p>

                  {/* Action Strip matching Screenshot 4 */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800/80">
                    {m.role === "admin" ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-700 dark:text-cyan-300">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Pengelola</span>
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                          isPresentToday
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-slate-400 dark:text-slate-500"
                        }`}
                      >
                        {isPresentToday ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5" />
                        )}
                        <span>{isPresentToday ? "Hadir Hari Ini" : "Belum Absen"}</span>
                      </span>
                    )}

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(m)}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0b121e] dark:text-slate-200"
                      >
                        <Edit3 className="h-3 w-3" />
                        <span>Edit</span>
                      </button>

                      {m.face_enrolled_at && (
                        <button
                          type="button"
                          onClick={() => handleResetFace(m)}
                          className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50/90 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Reset</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleToggleActive(m)}
                        className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold ${
                          m.is_active
                            ? "border-rose-200 bg-rose-50/80 text-rose-600 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                            : "border-emerald-200 bg-emerald-50/80 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                        }`}
                      >
                        {m.is_active ? (
                          <>
                            <UserX className="h-3 w-3" />
                            <span>Nonaktif</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="h-3 w-3" />
                            <span>Aktifkan</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-[#0f1724]">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Edit Data Anggota
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  value={editForm.full_name}
                  onChange={(e) => setEditForm((f) => ({ ...f, full_name: e.target.value }))}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Kode Pemandu
                  </label>
                  <input
                    type="text"
                    value={editForm.guide_code}
                    onChange={(e) => setEditForm((f) => ({ ...f, guide_code: e.target.value }))}
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Role
                  </label>
                  <select
                    value={editForm.role}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, role: e.target.value as UserRole }))
                    }
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
                  >
                    <option value="anggota">Anggota (Guide)</option>
                    <option value="admin">Admin / Ketua</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Nomor HP
                </label>
                <input
                  type="tel"
                  value={editForm.phone}
                  onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Spesialisasi
                </label>
                <input
                  type="text"
                  value={editForm.specialization}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, specialization: e.target.value }))
                  }
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-[#0b121e] dark:text-white"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={editForm.is_active}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, is_active: e.target.checked }))
                  }
                  className="h-4 w-4 rounded accent-cyan-500"
                />
                <span>Akun Aktif (diizinkan presensi)</span>
              </label>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="h-11 flex-1 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-11 flex-1 rounded-xl bg-cyan-400 text-xs font-bold text-slate-950 hover:bg-cyan-300 disabled:opacity-60"
                >
                  {saving ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
