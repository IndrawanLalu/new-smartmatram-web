-- ════════════════════════════════════════════════════════════════════════════
-- Setujui sekaligus Inspeksi JTR: usulan titik gardu < 20 m ikut disetujui
-- (18 Des 2026). Jalankan manual di Supabase SQL Editor. Idempoten.
-- Menggantikan setujui_inspeksi_jtr_banyak dari setujui-banyak-igardu-jtr.sql.
-- ════════════════════════════════════════════════════════════════════════════
-- Banyak inspeksi JTR tertahan karena usulan titik gardu yang bergeser hanya
-- 1–10 m (GPS HP). Keputusan user: selisih < 20 m disetujui saja.
--
-- Urutan per inspeksi (tidak ada yang diubah sebelum semua syarat lolos):
--   1. status harus 'Selesai';
--   2. kabel belum jelas asalnya / tiang tanpa kabel → dilewati (seperti dulu);
--   3. usulan titik gardu menunggu yang TIDAK bisa disetujui otomatis —
--      selisih ≥ 20 m, selisih tak tercatat, atau bukan koordinat — →
--      dilewati; usulan kecilnya juga tidak disentuh;
--   4. lolos: usulan koordinat < 20 m disetujui lewat `putuskan_usulan`
--      (jejak audit sama dengan menekan Setujui di kartu usulan), lalu
--      inspeksinya disetujui lewat `putuskan_inspeksi_jtr`.
-- Hanya Setujui sekaligus yang berubah; tombol Setujui satu per satu (panel
-- peta / rincian) tetap seperti selama ini.
-- ════════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.setujui_inspeksi_jtr_banyak(p_id UUID[], p_nama TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  BATAS_M  CONSTANT NUMERIC := 20;
  ids      UUID[];
  k        UUID;
  i        RECORD;
  u        RECORD;
  unit     TEXT;
  n        INT := 0;
  titik    INT := 0;
  putus    INT;
  tanpa    INT;
  besar    INT;
  sebab    TEXT[];
  dilewati JSONB := '[]'::jsonb;
BEGIN
  SELECT array_agg(DISTINCT v) INTO ids FROM unnest(COALESCE(p_id, '{}')) v WHERE v IS NOT NULL;
  IF COALESCE(cardinality(ids), 0) = 0 THEN RAISE EXCEPTION 'Pilih minimal satu inspeksi.'; END IF;
  IF cardinality(ids) > 200 THEN RAISE EXCEPTION 'Paling banyak 200 inspeksi JTR sekali setujui.'; END IF;

  FOR unit IN SELECT DISTINCT j.ulp FROM public.inspeksi_jtr j WHERE j.id = ANY (ids) LOOP
    PERFORM public.wajib_boleh_ulp(unit);
  END LOOP;

  FOREACH k IN ARRAY ids LOOP
    SELECT j.id, j.gardu_kode, j.ulp, j.status INTO i FROM public.inspeksi_jtr j WHERE j.id = k FOR UPDATE;
    IF NOT FOUND THEN
      dilewati := dilewati || jsonb_build_object('kode', k::text, 'sebab', 'Inspeksi tidak ditemukan.');
      CONTINUE;
    END IF;
    IF i.status <> 'Selesai' THEN
      dilewati := dilewati || jsonb_build_object('kode', i.gardu_kode,
        'sebab', format('Berstatus %s, bukan menunggu persetujuan.', i.status));
      CONTINUE;
    END IF;

    -- Daftar periksa — kueri yang sama dengan panel peta (PersetujuanJtrPeta).
    SELECT count(*) INTO putus FROM public.jtr_gawang_terputus t
     WHERE t.gardu_kode = i.gardu_kode AND t.ulp = i.ulp;
    SELECT COALESCE(sum(p.tiang_tanpa_kabel), 0) INTO tanpa FROM public.gardu_jtr_panjang p
     WHERE p.gardu_kode = i.gardu_kode AND p.ulp = i.ulp;
    -- Usulan yang tetap harus dilihat sendiri: bukan koordinat, atau ≥ 20 m,
    -- atau selisihnya tidak tercatat.
    SELECT count(*) INTO besar FROM public.master_usulan m
     WHERE m.entitas = 'gardu' AND m.entitas_kode = upper(i.gardu_kode) AND m.ulp = upper(i.ulp)
       AND m.sumber_modul = 'inspeksi_jtr' AND m.status = 'menunggu'
       AND NOT (m.field = 'koordinat' AND m.bukti_selisih IS NOT NULL AND m.bukti_selisih < BATAS_M);

    sebab := '{}';
    IF putus > 0 THEN sebab := sebab || format('%s kabel belum jelas asalnya', putus); END IF;
    IF tanpa > 0 THEN sebab := sebab || format('%s tiang tanpa kabel', tanpa); END IF;
    IF besar > 0 THEN sebab := sebab || format('%s usulan titik gardu ≥ %s m menunggu', besar, BATAS_M); END IF;
    IF cardinality(sebab) > 0 THEN
      dilewati := dilewati || jsonb_build_object('kode', i.gardu_kode,
        'sebab', array_to_string(sebab, ', ') || ' — setujui lewat rincian.');
      CONTINUE;
    END IF;

    -- Semua syarat lolos: sahkan usulan titik kecil, lalu inspeksinya.
    FOR u IN
      SELECT m.id, m.bukti_selisih FROM public.master_usulan m
       WHERE m.entitas = 'gardu' AND m.entitas_kode = upper(i.gardu_kode) AND m.ulp = upper(i.ulp)
         AND m.sumber_modul = 'inspeksi_jtr' AND m.status = 'menunggu'
       FOR UPDATE
    LOOP
      PERFORM public.putuskan_usulan(u.id, true, p_nama,
        format('Selisih %s m (< %s m) — disetujui bersama inspeksi JTR', u.bukti_selisih, BATAS_M));
      titik := titik + 1;
    END LOOP;

    PERFORM public.putuskan_inspeksi_jtr(k, true, p_nama, NULL);
    n := n + 1;
  END LOOP;

  RETURN jsonb_build_object('disetujui', n, 'titik', titik, 'dilewati', dilewati);
END $fn$;

REVOKE ALL ON FUNCTION public.setujui_inspeksi_jtr_banyak(UUID[], TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.setujui_inspeksi_jtr_banyak(UUID[], TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ── Periksa (hanya membaca) ──────────────────────────────────────────────────
-- a. Fungsi baru terpasang: harapan true.
SELECT position('BATAS_M' IN pg_get_functiondef('public.setujui_inspeksi_jtr_banyak(uuid[], text)'::regprocedure)) > 0
         AS aturan_20m_terpasang;

-- b. Gambaran: inspeksi JTR menunggu persetujuan dan usulan titiknya.
SELECT j.ulp,
       count(DISTINCT j.id)                                                            AS inspeksi_menunggu,
       count(m.id) FILTER (WHERE m.field = 'koordinat' AND m.bukti_selisih < 20)        AS titik_kurang_20m,
       count(m.id) FILTER (WHERE NOT (m.field = 'koordinat' AND m.bukti_selisih IS NOT NULL AND m.bukti_selisih < 20))
                                                                                       AS titik_perlu_dilihat
FROM public.inspeksi_jtr j
LEFT JOIN public.master_usulan m
  ON m.entitas = 'gardu' AND m.entitas_kode = upper(j.gardu_kode) AND m.ulp = upper(j.ulp)
 AND m.sumber_modul = 'inspeksi_jtr' AND m.status = 'menunggu'
WHERE j.status = 'Selesai'
GROUP BY j.ulp
ORDER BY j.ulp;
