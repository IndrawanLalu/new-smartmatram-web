-- ════════════════════════════════════════════════════════════════════════════
-- Setujui sekaligus: Inspeksi Gardu + Inspeksi JTR (18 Des 2026)
-- Jalankan manual di Supabase SQL Editor. Idempoten. Pola yang sama dengan
-- hargardu-setujui-banyak.sql.
-- ════════════════════════════════════════════════════════════════════════════
-- 1. `putuskan_inspeksi_jtr` memeriksa hak akses ULP (wajib_boleh_ulp: UP3
--    semua ULP, admin ULP-nya sendiri). Dulu tidak memeriksa sama sekali.
--    Pemanggilnya hanya web (tabel /admin/jtr + panel peta); HP tidak.
-- 2. `setujui_inspeksi_gardu_banyak(p_id uuid[], p_oleh)` — per kunjungan
--    memanggil `verifikasi_inspeksi_gardu`. Dilewati:
--      - tidak ditemukan / status bukan 'Selesai' (menunggu persetujuan),
--      - usulan titik gardu masih menunggu (diputuskan di detail).
-- 3. `setujui_inspeksi_jtr_banyak(p_id uuid[], p_nama)` — per inspeksi
--    memanggil `putuskan_inspeksi_jtr(.., true, ..)`. Dilewati bila daftar
--    periksa belum bersih (sama dengan tombol Setujui di panel peta):
--      - status bukan 'Selesai',
--      - kabel belum jelas asalnya (jtr_gawang_terputus),
--      - tiang tanpa kabel (gardu_jtr_panjang.tiang_tanpa_kabel),
--      - usulan titik gardu menunggu (master_usulan sumber inspeksi_jtr).
--    Temuan tidak menghalangi (keputusan 1 Okt 2026).
-- Keduanya HANYA menyetujui; mengembalikan tetap satu per satu (wajib alasan).
-- Hak akses ULP diperiksa untuk SEMUA ULP yang terlibat sebelum ada yang
-- diubah; satu saja tidak berhak → seluruhnya ditolak.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. Hak akses ULP di putuskan_inspeksi_jtr ────────────────────────────────
DO $do$
DECLARE
  def  TEXT;
  lama TEXT := E'  IF NOT FOUND THEN RAISE EXCEPTION ''Inspeksi tidak ditemukan''; END IF;';
  sisip TEXT := E'\n  -- ★ setujui-banyak-igardu-jtr.sql (18 Des 2026): UP3 semua ULP, admin ULP sendiri.\n'
             || E'  PERFORM public.wajib_boleh_ulp(i.ulp);';
BEGIN
  SELECT replace(pg_get_functiondef('public.putuskan_inspeksi_jtr(uuid, boolean, text, text)'::regprocedure), E'\r\n', E'\n')
    INTO def;
  IF position('wajib_boleh_ulp' IN def) > 0 THEN
    RAISE NOTICE 'putuskan_inspeksi_jtr sudah memeriksa hak akses ULP — dilewati.';
    RETURN;
  END IF;
  IF (length(def) - length(replace(def, lama, ''))) / length(lama) <> 1 THEN
    RAISE EXCEPTION 'putuskan_inspeksi_jtr: penanda tidak ditemukan tepat sekali — skrip dihentikan, tidak ada yang berubah.';
  END IF;
  EXECUTE replace(def, lama, lama || sisip);
END $do$;

-- ── 2. Inspeksi Gardu: setujui sekaligus ─────────────────────────────────────
CREATE OR REPLACE FUNCTION public.setujui_inspeksi_gardu_banyak(p_id UUID[], p_oleh TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  ids      UUID[];
  k        UUID;
  x        RECORD;
  unit     TEXT;
  n        INT := 0;
  dilewati JSONB := '[]'::jsonb;
BEGIN
  SELECT array_agg(DISTINCT v) INTO ids FROM unnest(COALESCE(p_id, '{}')) v WHERE v IS NOT NULL;
  IF COALESCE(cardinality(ids), 0) = 0 THEN RAISE EXCEPTION 'Pilih minimal satu inspeksi.'; END IF;
  IF cardinality(ids) > 500 THEN RAISE EXCEPTION 'Paling banyak 500 inspeksi sekali setujui.'; END IF;

  FOR unit IN SELECT DISTINCT g.ulp FROM public.inspeksi_gardu g WHERE g.id = ANY (ids) LOOP
    PERFORM public.wajib_boleh_ulp(unit);
  END LOOP;

  FOREACH k IN ARRAY ids LOOP
    SELECT g.id, g.gardu_kode, g.status INTO x FROM public.inspeksi_gardu g WHERE g.id = k FOR UPDATE;
    IF NOT FOUND THEN
      dilewati := dilewati || jsonb_build_object('kode', k::text, 'sebab', 'Inspeksi tidak ditemukan.');
      CONTINUE;
    END IF;
    IF x.status <> 'Selesai' THEN
      dilewati := dilewati || jsonb_build_object('kode', x.gardu_kode,
        'sebab', format('Berstatus %s, bukan menunggu persetujuan.', x.status));
      CONTINUE;
    END IF;
    IF EXISTS (SELECT 1 FROM public.master_usulan u
                WHERE u.sumber_modul = 'inspeksi_gardu' AND u.sumber_id = k AND u.status = 'menunggu') THEN
      dilewati := dilewati || jsonb_build_object('kode', x.gardu_kode,
        'sebab', 'Usulan titik gardu menunggu — setujui lewat detail.');
      CONTINUE;
    END IF;
    PERFORM public.verifikasi_inspeksi_gardu(k, p_oleh);
    n := n + 1;
  END LOOP;

  RETURN jsonb_build_object('disetujui', n, 'dilewati', dilewati);
END $fn$;

REVOKE ALL ON FUNCTION public.setujui_inspeksi_gardu_banyak(UUID[], TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.setujui_inspeksi_gardu_banyak(UUID[], TEXT) TO authenticated;

-- ── 3. Inspeksi JTR: setujui sekaligus (hanya yang daftar periksanya bersih) ─
CREATE OR REPLACE FUNCTION public.setujui_inspeksi_jtr_banyak(p_id UUID[], p_nama TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  ids      UUID[];
  k        UUID;
  i        RECORD;
  unit     TEXT;
  n        INT := 0;
  putus    INT;
  tanpa    INT;
  usul     INT;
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
    SELECT count(*) INTO usul FROM public.master_usulan u
     WHERE u.entitas = 'gardu' AND u.entitas_kode = upper(i.gardu_kode) AND u.ulp = upper(i.ulp)
       AND u.sumber_modul = 'inspeksi_jtr' AND u.status = 'menunggu';

    sebab := '{}';
    IF putus > 0 THEN sebab := sebab || format('%s kabel belum jelas asalnya', putus); END IF;
    IF tanpa > 0 THEN sebab := sebab || format('%s tiang tanpa kabel', tanpa); END IF;
    IF usul  > 0 THEN sebab := sebab || format('%s usulan titik gardu menunggu', usul); END IF;
    IF cardinality(sebab) > 0 THEN
      dilewati := dilewati || jsonb_build_object('kode', i.gardu_kode,
        'sebab', array_to_string(sebab, ', ') || ' — setujui lewat rincian.');
      CONTINUE;
    END IF;

    PERFORM public.putuskan_inspeksi_jtr(k, true, p_nama, NULL);
    n := n + 1;
  END LOOP;

  RETURN jsonb_build_object('disetujui', n, 'dilewati', dilewati);
END $fn$;

REVOKE ALL ON FUNCTION public.setujui_inspeksi_jtr_banyak(UUID[], TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.setujui_inspeksi_jtr_banyak(UUID[], TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ── 4. Periksa (hanya membaca) ───────────────────────────────────────────────
-- Harapan: ketiga kolom = true.
SELECT position('wajib_boleh_ulp' IN pg_get_functiondef('public.putuskan_inspeksi_jtr(uuid, boolean, text, text)'::regprocedure)) > 0
         AS jtr_cek_ulp,
       to_regprocedure('public.setujui_inspeksi_gardu_banyak(uuid[], text)') IS NOT NULL AS igardu_banyak_ada,
       to_regprocedure('public.setujui_inspeksi_jtr_banyak(uuid[], text)')   IS NOT NULL AS jtr_banyak_ada;
