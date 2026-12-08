-- =============================================================================
-- LIGA — semua akun melihat semua tugas LIGA + "Ambil" dari HP (8 Des 2026)
--
-- Keputusan user:
--   • Menu LIGA di HP untuk SEMUA akun (termasuk admin), dan semua tugas LIGA
--     terlihat walau sudah ditugaskan ke regu lain (HARGAR melihat tugas HARJAR).
--   • Ada kendala di lapangan → regu menekan "Ambil" → tugas pindah ke regu
--     itu tanpa admin mengubahnya di web. Regu lama tidak bisa mengirimnya lagi
--     (kirim_liga mencocokkan pemegang).
--   • Tercatat tetap di ULP asal temuan (baris tugasnya sama; hanya team_name
--     dan penerima LIGA yang berganti).
--
-- temuan_tanda sudah bisa dibaca semua akun (temuan_tanda_baca). Tidak ada
-- yang diubah pada fungsi lama. Idempoten.
-- =============================================================================

ALTER TABLE public.temuan_tanda
  ADD COLUMN IF NOT EXISTS liga_diambil_dari TEXT,          -- pemegang sebelumnya "PERAN · regu · ULP"
  ADD COLUMN IF NOT EXISTS liga_diambil_oleh TEXT,
  ADD COLUMN IF NOT EXISTS liga_diambil_at   TIMESTAMPTZ;

-- HP memuat semua tugas LIGA yang Ditugaskan.
CREATE INDEX IF NOT EXISTS ix_temuan_tanda_liga_status ON public.temuan_tanda (liga_status) WHERE liga;


-- p_pemegang = pemegang yang DILIHAT di HP ("PERAN · regu · ULP"). Bila
-- sementara itu sudah dipindah/diambil orang lain, ditolak — bukan menimpa.
CREATE OR REPLACE FUNCTION public.ambil_liga(p_kunci TEXT, p_pemegang TEXT, p_nama TEXT)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_role TEXT;
  v_unit TEXT;
  v_nama TEXT := NULLIF(btrim(COALESCE(p_nama, '')), '');
  v_lama TEXT;
  v_tim  TEXT;
  t      public.temuan_tanda;
BEGIN
  SELECT role, upper(unit) INTO v_role, v_unit FROM public.user_roles WHERE user_id = auth.uid();
  IF v_role IS NULL THEN RAISE EXCEPTION 'Sesi tidak dikenali server. Keluar lalu masuk lagi.'; END IF;
  IF COALESCE(v_unit, '') = '' THEN RAISE EXCEPTION 'Akun tanpa ULP tidak bisa mengambil tugas LIGA.'; END IF;
  IF v_nama IS NULL THEN RAISE EXCEPTION 'Nama regu/petugas akun ini kosong — hubungi admin.'; END IF;

  PERFORM pg_advisory_xact_lock(hashtext('liga|' || p_kunci));
  SELECT * INTO t FROM public.temuan_tanda WHERE kunci = p_kunci FOR UPDATE;
  IF NOT FOUND OR NOT t.liga THEN RAISE EXCEPTION 'Temuan ini sudah dikeluarkan dari LIGA oleh admin.'; END IF;
  IF t.liga_status IS DISTINCT FROM 'Ditugaskan' OR t.tugas_id IS NULL OR t.tugas_tabel NOT IN ('inspeksi', 'inspeksi_pohon') THEN
    RAISE EXCEPTION 'Tugas ini sudah tidak bisa diambil (%).', COALESCE(t.liga_status, '-');
  END IF;

  v_lama := concat_ws(' · ', t.liga_peran, t.liga_regu, t.liga_ulp);
  -- Sudah milik akun ini → tidak ada yang berubah.
  IF upper(COALESCE(t.liga_ulp, '')) = v_unit AND upper(COALESCE(t.liga_peran, '')) = upper(v_role)
     AND upper(COALESCE(t.liga_regu, '')) = upper(v_nama) THEN
    RETURN;
  END IF;
  IF v_lama IS DISTINCT FROM btrim(COALESCE(p_pemegang, '')) THEN
    RAISE EXCEPTION 'Tugas ini sudah dipegang % — muat ulang daftar LIGA.', v_lama;
  END IF;

  v_tim := concat_ws(' · ', v_role, v_nama, v_unit);
  PERFORM set_config('smart.liga', '1', true);  -- lolos _liga_kunci_tugas
  EXECUTE format('UPDATE public.%I SET team_name = $2, updated_by = $3 WHERE id = $1 AND eksekutor = ''LIGA''', t.tugas_tabel)
    USING t.tugas_id, v_tim, v_nama;
  UPDATE public.tindak_lanjut_gardu SET tugas_regu = 'LIGA · ' || v_tim
  WHERE tugas_tabel = t.tugas_tabel AND tugas_id = t.tugas_id;

  UPDATE public.temuan_tanda SET
    liga_ulp = v_unit, liga_peran = v_role, liga_regu = v_nama,
    liga_diambil_dari = v_lama, liga_diambil_oleh = v_nama, liga_diambil_at = now(),
    diubah_at = now()
  WHERE kunci = p_kunci;
END $fn$;
REVOKE ALL ON FUNCTION public.ambil_liga(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ambil_liga(TEXT, TEXT, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ── Periksa ──────────────────────────────────────────────────────────────────
--   SELECT kunci, liga_peran, liga_regu, liga_ulp, liga_diambil_dari, liga_diambil_oleh, liga_diambil_at
--   FROM temuan_tanda WHERE liga AND liga_diambil_at IS NOT NULL ORDER BY liga_diambil_at DESC;
