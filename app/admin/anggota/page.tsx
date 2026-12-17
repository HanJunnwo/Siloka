"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Edit3,
  Loader2,
  RotateCcw,
  Search,
  Trash2,
  UserCheck,
  UserX,
  Users,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { useFeedback } from "@/components/FeedbackProvider";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/lib/types";

export default function AdminAnggotaPage() {
  const { user, refreshProfile } = useAuth();
  const { confirmAction, notifySuccess, notifyError } = useFeedback();
  const [members, setMembers] = useState<Profile[]>([]);
  const [photoMap, setPhotoMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [noFaceOnly, setNoFaceOnly] = useState(false);

  const [editing, setEditing] = useState<Profile | null>(null);
  const [editForm, setEditForm] = useState({
    full_name: "",
    phone: "",
    is_active: true,
  });
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Profile | null>(null);
  const [deleting, setDeleting] = useState(false);

  const resolveMemberPhotos = useCallback(async (list: Profile[]) => {
    const map: Record<string, string> = {};
    const paths: string[] = [];
    const pathToIds: Record<string, string[]> = {};

    for (const m of list) {
      if (m.face_enrolled_at && m.face_photo_url) {
        paths.push(m.face_photo_url);
        pathToIds[m.face_photo_url] = [...(pathToIds[m.face_photo_url] || []), m.id];
      }
    }

    if (paths.length > 0) {
      const supabase = createClient();
      const { data: signedList } = await supabase.storage
        .from("face-references")
        .createSignedUrls(paths, 600);

      if (signedList) {
        for (const item of signedList) {
          if (item.path && item.signedUrl) {
            for (const id of pathToIds[item.path] || []) {
              map[id] = item.signedUrl;
            }
          }
        }
      }
    }

    return map;
  }, []);

  const loadMembers = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .eq("role", "anggota")
      .order("full_name", { ascending: true });

    const list = (data as Profile[]) ?? [];
    setMembers(list);
    const photos = await resolveMemberPhotos(list);
    setPhotoMap(photos);
    setLoading(false);
  }, [resolveMemberPhotos]);

  useEffect(() => {
    let active = true;
    async function init() {
      const supabase = createClient();
      const { data } = await supabase
        .from("profiles")
        .select("*")
        .eq("role", "anggota")
        .order("full_name", { ascending: true });

      if (!active) return;
      const list = (data as Profile[]) ?? [];
      setMembers(list);
      const photos = await resolveMemberPhotos(list);
      if (!active) return;
      setPhotoMap(photos);
      setLoading(false);
    }
    init();
    return () => {
      active = false;
    };
  }, [resolveMemberPhotos]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (m.role !== "anggota") return false;
      if (noFaceOnly && m.face_enrolled_at) return false;
      if (!q) return true;
      return (
        m.full_name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        (m.phone || "").toLowerCase().includes(q)
      );
    });
  }, [members, search, noFaceOnly]);

  const openEditModal = (m: Profile) => {
    setEditing(m);
    setEditForm({
      full_name: m.full_name,
      phone: m.phone || "",
      is_active: m.is_active,
    });
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const ok = await confirmAction({
      title: "Simpan Perubahan Data?",
      message: `Perbarui data anggota "${editForm.full_name.trim()}"?`,
      confirmLabel: "Ya, Simpan",
      tone: "primary",
    });
    if (!ok) return;

    setSaving(true);
    const supabase = createClient();

    const { error } = await supabase
      .from("profiles")
      .update({
        full_name: editForm.full_name.trim(),
        phone: editForm.phone.trim() || null,
        is_active: editForm.is_active,
      })
      .eq("id", editing.id);

    setSaving(false);
    if (!error) {
      if (editing.id === user?.id) {
        await refreshProfile();
      }
      const targetId = editing.id;
      const targetRole = editing.role;
      const nextPhone = editForm.phone.trim();
      setEditing(null);
      await loadMembers();
      if (nextPhone && targetRole === "anggota") {
        void supabase.functions.invoke("send-agenda-reminders", {
          body: { targetUserId: targetId },
        });
      }
      notifySuccess("Data anggota berhasil diperbarui.");
    } else {
      const msg = error.message.toLowerCase();
      notifyError(
        msg.includes("profiles_phone_unique_idx") || msg.includes("duplicate key")
          ? "Nomor WhatsApp ini sudah digunakan oleh akun anggota lain."
          : `Gagal memperbarui data: ${error.message}`
      );
    }
  };

  const handleResetFace = async (m: Profile) => {
    const ok = await confirmAction({
      title: "Reset Biometrik Wajah?",
      message: `Data wajah terdaftar untuk ${m.full_name} akan dihapus dan anggota perlu daftar wajah ulang.`,
      confirmLabel: "Ya, Reset",
      tone: "warning",
    });
    if (!ok) return;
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
      notifySuccess(`Biometrik wajah ${m.full_name} berhasil direset.`);
    } else {
      notifyError(`Gagal mereset biometrik: ${error.message}`);
    }
  };

  const handleToggleActive = async (m: Profile) => {
    if (m.id === user?.id && m.is_active) {
      notifyError("Tidak dapat menonaktifkan akun Anda sendiri.");
      return;
    }
    const ok = await confirmAction({
      title: m.is_active ? "Nonaktifkan Akun?" : "Aktifkan Akun?",
      message: m.is_active
        ? `${m.full_name} tidak akan bisa melakukan presensi selama dinonaktifkan.`
        : `${m.full_name} akan diizinkan kembali melakukan presensi.`,
      confirmLabel: m.is_active ? "Ya, Nonaktifkan" : "Ya, Aktifkan",
      tone: m.is_active ? "warning" : "primary",
    });
    if (!ok) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("profiles")
      .update({ is_active: !m.is_active })
      .eq("id", m.id);

    if (!error) {
      await loadMembers();
      notifySuccess(
        `${m.full_name} berhasil ${!m.is_active ? "diaktifkan" : "dinonaktifkan"}.`
      );
    } else {
      notifyError(`Gagal mengubah status: ${error.message}`);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const supabase = createClient();

    if (deleteTarget.face_photo_url) {
      await supabase.storage
        .from("face-references")
        .remove([deleteTarget.face_photo_url]);
    }

    const { error } = await supabase.rpc("admin_delete_member", {
      target_user_id: deleteTarget.id,
    });

    setDeleting(false);
    if (error) {
      notifyError(`Gagal menghapus user: ${error.message}`);
      return;
    }

    const deletedName = deleteTarget.full_name;
    setDeleteTarget(null);
    await loadMembers();
    notifySuccess(`Akun ${deletedName} berhasil dihapus permanen.`);
  };

  return (
    <AppShell requireAdmin mobileTitle="Data Anggota">
      <div className="mx-auto max-w-2xl space-y-4">
        <div>
          <h1 className="text-base font-bold text-slate-900 sm:text-xl dark:text-white">
            Daftar Anggota Dharma Wanita
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Total: {members.length} anggota terdaftar
          </p>
        </div>

        {/* Search Bar Card */}
        <section className="flex items-center gap-2 rounded-3xl border border-slate-200/80 bg-white p-2.5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, email, atau nomor WhatsApp..."
              className="h-10.5 w-full rounded-2xl border border-slate-200 bg-slate-50/60 pr-3 pl-9 text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-800 dark:bg-[#0b121e] dark:text-white"
            />
          </div>
          <button
            type="button"
            onClick={() => setNoFaceOnly((v) => !v)}
            className={`h-10.5 shrink-0 rounded-2xl px-3.5 text-xs font-bold transition ${noFaceOnly
              ? "bg-amber-500 text-slate-950"
              : "bg-cyan-600 text-white hover:bg-cyan-500"
              }`}
          >
            {noFaceOnly ? "Tampilkan Semua" : "Cek Wajah"}
          </button>
        </section>

        {/* Member Cards */}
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
              const photoUrl = m.face_enrolled_at ? photoMap[m.id] : undefined;
              return (
                <div
                  key={m.id}
                  className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f1724]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      {m.face_enrolled_at && photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={photoUrl}
                          alt={m.full_name}
                          className="h-12 w-12 shrink-0 rounded-full border-2 border-cyan-500/40 object-cover"
                        />
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-sm font-bold text-slate-600 dark:border-slate-700 dark:bg-[#162032] dark:text-slate-300">
                          {m.full_name.slice(0, 1).toUpperCase()}
                        </div>
                      )}

                      <div className="min-w-0">
                        <h2 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                          {m.full_name}
                        </h2>
                        <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {m.email}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${m.face_enrolled_at
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                        : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                        }`}
                    >
                      {m.face_enrolled_at ? "Biometrik Aktif" : "Belum Biometrik"}
                    </span>
                  </div>

                  <p className="mt-2.5 truncate text-xs text-slate-500 dark:text-slate-400">
                    {m.phone ? `WhatsApp: ${m.phone}` : "No. WhatsApp belum diisi"}
                  </p>

                  {/* User Management Actions */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800/80">
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-bold ${m.is_active
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-500 dark:text-rose-400"
                        }`}
                    >
                      {m.is_active ? "Akun Aktif" : "Akun Nonaktif"}
                    </span>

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
                        className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold ${m.is_active
                          ? "border-rose-200 bg-rose-50/80 text-rose-600 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                          : "border-cyan-200 bg-cyan-50/80 text-cyan-700 hover:bg-cyan-100 dark:border-cyan-500/30 dark:bg-cyan-500/10 dark:text-cyan-300"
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

                      <button
                        type="button"
                        onClick={() => setDeleteTarget(m)}
                        aria-label={`Hapus ${m.full_name}`}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-300 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-bold text-rose-600 transition hover:bg-rose-500/20 dark:border-rose-500/40 dark:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Hapus</span>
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

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Email
                </label>
                <input
                  type="email"
                  disabled
                  value={editing.email}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-100 px-3 text-sm text-slate-500 dark:border-slate-800 dark:bg-[#0b121e]/70 dark:text-slate-400"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Nomor WhatsApp
                </label>
                <input
                  type="tel"
                  value={editForm.phone}
                  onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="08xxxxxxxxxx"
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

      {/* Delete User Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-[#0f1724]">
            <div className="flex flex-col items-center text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Hapus Akun Anggota?
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Anda yakin ingin menghapus akun{" "}
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  {deleteTarget.full_name}
                </span>{" "}
                ({deleteTarget.email})? Seluruh data profil, biometrik, dan riwayat presensinya akan terhapus permanen.
              </p>
            </div>

            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="h-11 flex-1 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-600 text-xs font-bold text-white transition hover:bg-rose-500 disabled:opacity-60"
              >
                {deleting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Menghapus...</span>
                  </>
                ) : (
                  <span>Ya, Hapus</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
