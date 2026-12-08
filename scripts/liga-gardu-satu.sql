-- =============================================================================
-- LIGA gardu (8 Des 2026)
--
-- 1. Tugaskan temuan gardu gagal "operator does not exist: text = uuid" —
--    sama dengan JTM (liga-id-teks.sql): inspeksi.id bertipe TEXT, sedangkan
--    teruskan_temuan_gardu & pemicu _tugas_temuan_gardu_ikut membandingkannya
--    langsung dengan UUID. Diganti lewat id::text (indeks id::text sudah ada,
--    pdkb-2.sql). Jalur yang sama dipakai Perlu Perbaikan → regu lain, jadi
--    ikut sembuh.
--
-- 2. Keputusan user: temuan-temuan GARDU YANG SAMA yang ditugaskan sekaligus
--    = SATU tugas, itemnya digabung (seperti teruskan_temuan_gardu biasa).
--    tugaskan_liga memproses per temuan, jadi tiap item sempat jadi tugas
--    sendiri. Sekarang _liga_siapkan_tugas mencatat tugas gardu yang dibuat
--    dalam panggilan ini (penanda transaksi smart.liga_gardu); item berikutnya
--    dari gardu yang sama dipindah ke tugas itu (uraian digabung) dan tugas
--    barunya dihapus. Tugas gardu yang sudah ada sebelumnya tidak disentuh.
--
-- Tambal fungsi live (definisi hidup). Idempoten. Tidak butuh OTA.
-- =============================================================================

-- ── 1. id::text di jalur temuan gardu → regu ────────────────────────────────
DO $tambal$
DECLARE
  f    TEXT;
  def  TEXT;
  baru TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.teruskan_temuan_gardu(jsonb,text,text,text,text)',
    'public._tugas_temuan_gardu_ikut()'
  ] LOOP
    def := pg_get_functiondef(f::regprocedure);
    IF position('tambal liga-id-teks' IN def) > 0 THEN CONTINUE; END IF;
    baru := replace(replace(replace(def,
              'WHERE id = v_tugas', 'WHERE id::text = v_tugas::text'),
              'tugas_id = NEW.id', 'tugas_id::text = NEW.id::text'),
              'tugas_id = OLD.id', 'tugas_id::text = OLD.id::text');
    IF baru = def THEN
      RAISE EXCEPTION '% — perbandingan id tidak ditemukan; hentikan dan kabari.', f;
    END IF;
    baru := regexp_replace(baru, '(\$[a-z_]*\$)', E'\\1\n-- tambal liga-id-teks', '');
    EXECUTE baru;
    RAISE NOTICE '% — ditambal.', f;
  END LOOP;
END $tambal$;


-- ── 2. Gabung: item gardu yang sama → satu tugas ─────────────────────────────
-- Pindahkan baris tindak lanjut dari tugas p_dari ke p_ke, susun ulang uraian
-- tugas p_ke dari semua itemnya, lalu hapus p_dari (dibuat di transaksi ini).
CREATE OR REPLACE FUNCTION public._liga_gabung_tugas_gardu(p_tabel TEXT, p_dari UUID, p_ke UUID)
RETURNS VOID
LANGUAGE plpgsql SET search_path = public AS $fn$
DECLARE
  v_urai TEXT;
BEGIN
  IF p_tabel NOT IN ('inspeksi', 'inspeksi_pohon') THEN
    RAISE EXCEPTION 'Tabel tugas % tidak dikenal.', p_tabel;
  END IF;
  UPDATE public.tindak_lanjut_gardu SET tugas_id = p_ke
  WHERE tugas_tabel = p_tabel AND tugas_id = p_dari;

  SELECT string_agg(DISTINCT x.item_nama || COALESCE(': ' || x.nilai_label, ''), '; ')
  INTO v_urai
  FROM public.tindak_lanjut_gardu x
  WHERE x.tugas_tabel = p_tabel AND x.tugas_id = p_ke;

  -- deskripsi = "Temuan gardu <kode>: <uraian>" (teruskan_temuan_gardu).
  IF p_tabel = 'inspeksi' THEN
    UPDATE public.inspeksi
    SET deskripsi = left(split_part(deskripsi, ':', 1) || ': ' || COALESCE(v_urai, '-'), 500),
        temuan    = left(COALESCE(v_urai, temuan), 200)
    WHERE id::text = p_ke::text;
  ELSE
    UPDATE public.inspeksi_pohon
    SET deskripsi = left(split_part(deskripsi, ':', 1) || ': ' || COALESCE(v_urai, '-'), 500)
    WHERE id::text = p_ke::text;
  END IF;

  -- Penanda smart.liga='1' sudah dipasang _liga_siapkan_tugas → kunci LIGA mengizinkan.
  EXECUTE format('DELETE FROM public.%I WHERE id::text = $1::text', p_tabel) USING p_dari;
END $fn$;
REVOKE ALL ON FUNCTION public._liga_gabung_tugas_gardu(TEXT, UUID, UUID) FROM PUBLIC, anon, authenticated;


DO $tambal$
DECLARE
  def  TEXT := pg_get_functiondef('public._liga_siapkan_tugas(public.temuan_tanda,text,text)'::regprocedure);
  pola TEXT := 'RETURN QUERY\s+SELECT x\.tugas_tabel, x\.tugas_id FROM public\.tindak_lanjut_gardu x\s+WHERE upper\(x\.gardu_kode\) = upper\(a\[2\]\)[^;]*x\.jalur = ''tugas'';\s+RETURN;';
  baru TEXT := $baru$-- tambal liga-gardu-satu: gardu yang sama dalam satu panggilan = satu tugas.
    SELECT x.tugas_tabel AS tabel, x.tugas_id AS id INTO j FROM public.tindak_lanjut_gardu x
    WHERE upper(x.gardu_kode) = upper(a[2]) AND upper(x.ulp) = upper(a[3])
      AND x.item_kode = a[4] AND x.bagian = a[5] AND x.jalur = 'tugas'
    LIMIT 1;
    IF j.id IS NULL THEN RETURN; END IF;
    h  := COALESCE(NULLIF(current_setting('smart.liga_gardu', true), ''), '{}')::jsonb;
    gp := h -> (upper(a[3]) || '|' || upper(a[2]));
    IF gp IS NOT NULL AND gp->>'tabel' = j.tabel AND gp->>'id' <> j.id::text THEN
      PERFORM public._liga_gabung_tugas_gardu(j.tabel, j.id, (gp->>'id')::uuid);
      RETURN QUERY SELECT gp->>'tabel', (gp->>'id')::uuid;
      RETURN;
    END IF;
    PERFORM set_config('smart.liga_gardu',
      (h || jsonb_build_object(upper(a[3]) || '|' || upper(a[2]), jsonb_build_object('tabel', j.tabel, 'id', j.id)))::text, true);
    RETURN QUERY SELECT j.tabel, j.id;
    RETURN;$baru$;
BEGIN
  IF position('tambal liga-gardu-satu' IN def) > 0 THEN RETURN; END IF;
  IF (SELECT count(*) FROM regexp_matches(def, pola, 'g')) <> 1 THEN
    RAISE EXCEPTION 'Bagian akhir jalur gardu di _liga_siapkan_tugas tidak ditemukan tepat satu — hentikan dan kabari.';
  END IF;
  EXECUTE regexp_replace(def, pola, baru);
END $tambal$;

-- ── Periksa: semua true ──────────────────────────────────────────────────────
--   SELECT p.proname,
--          position('tambal liga-id-teks' IN pg_get_functiondef(p.oid)) > 0 AS id_teks,
--          position('tambal liga-gardu-satu' IN pg_get_functiondef(p.oid)) > 0 AS gardu_satu
--   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--   WHERE n.nspname = 'public' AND p.proname IN ('teruskan_temuan_gardu','_tugas_temuan_gardu_ikut','_liga_siapkan_tugas');
