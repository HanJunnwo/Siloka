-- Siloka Migration 0006: Admin Delete Member RPC
-- Allows Admin to permanently delete an anggota account from auth.users (cascading to profiles & attendances).

CREATE OR REPLACE FUNCTION public.admin_delete_member(target_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller uuid := (SELECT auth.uid());
  v_target_role text;
BEGIN
  IF v_caller IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'Hanya Admin yang dapat menghapus akun anggota.';
  END IF;

  IF target_user_id = v_caller THEN
    RAISE EXCEPTION 'Tidak dapat menghapus akun Anda sendiri.';
  END IF;

  SELECT role INTO v_target_role FROM public.profiles WHERE id = target_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Anggota tidak ditemukan.';
  END IF;

  IF v_target_role = 'admin' THEN
    RAISE EXCEPTION 'Akun Admin tidak dapat dihapus melalui menu ini.';
  END IF;

  DELETE FROM auth.users WHERE id = target_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_member(uuid) TO authenticated, service_role;
