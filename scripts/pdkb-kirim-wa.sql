-- =============================================================================
-- PDKB — Kirim tugas ke WA (7 Des 2026)
--
-- Keputusan user: tombol di rincian tugas PDKB → jendela bagikan HP admin
-- (2 foto + teks sekaligus). Isi pesan: penyulang (+ underbuild), section,
-- pekerjaan, lokasi = tautan Google Maps. Foto: temuan + lokasi; tanpa foto
-- lokasi → foto lain apa saja; hanya ada satu → satu saja.
--
--   1. inspeksi.section_nama / underbuild — isian baru form Temuan baru PDKB
--      (temuan dari web tidak punya tiang untuk dihitung).
--   2. buat_temuan_pdkb = buat_tugas_pdkb + section & underbuild, SATU
--      transaksi. buat_tugas_pdkb tidak diubah.
--   3. pdkb_info_wa(id, tabel) — section, underbuild, tiang, foto untuk pesan.
--      Temuan JTM: dari tiangnya (segmen_tiang); Gardu & JTR: dari tiang
--      tempat gardu berdiri (gardu_jtm_tiang); temuan web: isian form.
-- Idempoten. Tidak butuh OTA.
-- =============================================================================

ALTER TABLE public.inspeksi
  ADD COLUMN IF NOT EXISTS section_nama TEXT,
  ADD COLUMN IF NOT EXISTS underbuild   TEXT[];


-- ── 2. Temuan baru PDKB + section & underbuild ──────────────────────────────
CREATE OR REPLACE FUNCTION public.buat_temuan_pdkb(
  p_jenis TEXT, p_penyulang TEXT, p_gardu TEXT, p_uraian TEXT, p_lokasi TEXT, p_koordinat TEXT,
  p_prioritas TEXT, p_catatan TEXT, p_foto_temuan TEXT, p_foto_lokasi TEXT, p_nama TEXT,
  p_section TEXT, p_underbuild TEXT[]
) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  baru TEXT;
BEGIN
  baru := public.buat_tugas_pdkb(p_jenis, p_penyulang, p_gardu, p_uraian, p_lokasi, p_koordinat,
                                 p_prioritas, p_catatan, p_foto_temuan, p_foto_lokasi, p_nama);
  UPDATE public.inspeksi SET
    section_nama = NULLIF(btrim(COALESCE(p_section, '')), ''),
    underbuild   = NULLIF(ARRAY(SELECT DISTINCT upper(btrim(x)) FROM unnest(COALESCE(p_underbuild, '{}')) x
                                WHERE btrim(x) <> '' AND upper(btrim(x)) <> upper(btrim(COALESCE(p_penyulang, '')))), '{}')
  WHERE id::text = baru;
  RETURN baru;
END $fn$;
REVOKE ALL ON FUNCTION public.buat_temuan_pdkb(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buat_temuan_pdkb(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT[]) TO authenticated;


-- ── 3. Bahan pesan WA satu tugas ────────────────────────────────────────────
-- → {tiang, segmen, section, underbuild[], foto[]} (foto: temuan, lalu lokasi /
--   foto lain; paling banyak 2).
CREATE OR REPLACE FUNCTION public.pdkb_info_wa(p_id TEXT, p_tabel TEXT)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $fn$
DECLARE
  r       JSONB;
  v_peny  TEXT;
  v_tiang UUID;
  v_gardu TEXT;
  v_kode  TEXT;
  v_seg   TEXT;
  v_sec   TEXT;
  v_ub    TEXT[];
  v_f1    TEXT;
  v_f2    TEXT;
BEGIN
  IF p_tabel = 'inspeksi_pohon' THEN
    SELECT to_jsonb(x) INTO r FROM public.inspeksi_pohon x WHERE x.id::text = p_id;
  ELSE
    SELECT to_jsonb(x) INTO r FROM public.inspeksi x WHERE x.id::text = p_id;
  END IF;
  IF r IS NULL THEN RAISE EXCEPTION 'Tugas tidak ditemukan.'; END IF;
  v_peny := upper(btrim(COALESCE(r->>'penyulang', '')));

  -- Tiang: tiang temuan (JTM) bila bersegmen, selain itu tiang gardu (Gardu, JTR).
  v_tiang := NULLIF(r->>'sumber_tiang_id', '')::uuid;
  IF v_tiang IS NULL OR NOT EXISTS (SELECT 1 FROM public.segmen_tiang st WHERE st.tiang_id = v_tiang) THEN
    v_gardu := substring(COALESCE(r->>'lokasi', '') FROM 'Gardu ([^ ·]+)');
    IF v_gardu IS NOT NULL THEN
      SELECT gt.tiang_id INTO v_tiang FROM public.gardu_jtm_tiang gt WHERE gt.gardu_kode = upper(v_gardu) LIMIT 1;
    END IF;
  END IF;

  IF v_tiang IS NOT NULL THEN
    SELECT t.kode INTO v_kode FROM public.tiang t WHERE t.id = v_tiang;
    SELECT u.segmen_nama, u.section_nama INTO v_seg, v_sec
    FROM public.segmen_tiang st
    JOIN public.segmen_section_utama u ON u.segmen_id = st.segmen_id
    JOIN public.segmen sg ON sg.id = st.segmen_id AND sg.status = 'aktif'
    WHERE st.tiang_id = v_tiang
    ORDER BY (upper(u.penyulang) = v_peny) DESC, u.section_urutan
    LIMIT 1;
    v_ub := ARRAY(
      SELECT DISTINCT upper(u.penyulang)
      FROM public.segmen_tiang st
      JOIN public.segmen_section_utama u ON u.segmen_id = st.segmen_id
      JOIN public.segmen sg ON sg.id = st.segmen_id AND sg.status = 'aktif'
      WHERE st.tiang_id = v_tiang AND upper(u.penyulang) <> v_peny
      ORDER BY 1);
  END IF;

  v_f1 := NULLIF(r->>'foto_sebelum_url', '');
  v_f2 := COALESCE(NULLIF(r->>'foto_lokasi_url', ''),
                   CASE WHEN NULLIF(r->>'image_url', '') IS DISTINCT FROM v_f1 THEN NULLIF(r->>'image_url', '') END);

  RETURN jsonb_build_object(
    'tiang', v_kode,
    'segmen', v_seg,
    'section', COALESCE(v_sec, NULLIF(r->>'section_nama', '')),
    'underbuild', to_jsonb(COALESCE(NULLIF(v_ub, '{}'), ARRAY(
      SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(r->'underbuild') = 'array' THEN r->'underbuild' ELSE '[]'::jsonb END)))),
    'foto', to_jsonb(ARRAY(SELECT f FROM unnest(ARRAY[v_f1, v_f2]) f WHERE f IS NOT NULL))
  );
END $fn$;
GRANT EXECUTE ON FUNCTION public.pdkb_info_wa(TEXT, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ── Periksa ──────────────────────────────────────────────────────────────────
--   SELECT id, tabel, pdkb_info_wa(id, tabel) FROM pdkb_tugas ORDER BY assigned_at DESC NULLS LAST LIMIT 5;


-- ── 4. Grup WA PDKB per ULP (bot SMART, 7 Des 2026) ─────────────────────────
-- Tombol "Kirim ke grup WA PDKB" di modal Kirim ke WA → bot mengirim gambar
-- gabungan + teks sebagai keterangan (satu pesan). Isi ID grupnya di
-- Pengaturan › WA. Cara manual (Bagikan / Salin) tetap ada.
INSERT INTO public.wa_settings (id, label, category, ulp, group_id, enabled) VALUES
  ('pdkb_ampenan',     'Tugas PDKB — AMPENAN',     'pdkb', 'AMPENAN',     '', true),
  ('pdkb_cakranegara', 'Tugas PDKB — CAKRANEGARA', 'pdkb', 'CAKRANEGARA', '', true),
  ('pdkb_gerung',      'Tugas PDKB — GERUNG',      'pdkb', 'GERUNG',      '', true),
  ('pdkb_tanjung',     'Tugas PDKB — TANJUNG',     'pdkb', 'TANJUNG',     '', true)
ON CONFLICT (id) DO NOTHING;
