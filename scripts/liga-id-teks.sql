-- =============================================================================
-- LIGA — "operator does not exist: text = uuid" saat Tugaskan (8 Des 2026)
--
-- Temuan manual (mis. Tiang LKR-028, VISTA) gagal ditugaskan: fungsi LIGA
-- membandingkan id tabel tugas (inspeksi / inspeksi_pohon) langsung dengan
-- UUID, padahal id salah satu tabel itu TEXT. Pola proyek (pdkb-2.sql):
-- bandingkan lewat id::text — indeks inspeksi_id_teks_idx /
-- inspeksi_pohon_id_teks_idx sudah ada, jadi tetap cepat.
--
-- Tambal fungsi live (definisi hidup, bukan file lama), semua perbandingan
-- id tugas di fungsi LIGA:
--   'WHERE id = $1'      → 'WHERE id::text = $1::text'   (SQL dinamis)
--   'i.id = v_id'        → 'i.id::text = v_id::text'
--   'tugas_id = NEW.id'  → 'tugas_id::text = NEW.id::text' (pemicu ikut Selesai)
-- Fungsi yang sudah ditambal dilewati. Idempoten. Tidak butuh OTA.
-- =============================================================================

DO $tambal$
DECLARE
  f    TEXT;
  def  TEXT;
  baru TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.tugaskan_liga(text[],text,text,text,text,text)',
    'public.kembalikan_liga(text[],text)',
    'public._liga_siapkan_tugas(public.temuan_tanda,text,text)',
    'public._liga_ikut_tugas()',
    'public.kirim_liga(text,text,text[],text,text)',
    'public.ambil_liga(text,text,text)'
  ] LOOP
    def := pg_get_functiondef(f::regprocedure);
    IF position('tambal liga-id-teks' IN def) > 0 THEN CONTINUE; END IF;
    baru := replace(replace(replace(def,
              'WHERE id = $1', 'WHERE id::text = $1::text'),
              'i.id = v_id', 'i.id::text = v_id::text'),
              'tugas_id = NEW.id', 'tugas_id::text = NEW.id::text');
    IF baru = def THEN
      RAISE NOTICE '% — tidak ada perbandingan id tugas, dilewati.', f;
      CONTINUE;
    END IF;
    -- Penanda di badan fungsi (setelah AS $..$ pertama).
    baru := regexp_replace(baru, '(\$[a-z_]*\$)', E'\\1\n-- tambal liga-id-teks', '');
    EXECUTE baru;
    RAISE NOTICE '% — ditambal.', f;
  END LOOP;
END $tambal$;

-- ── Periksa: semua harus true ────────────────────────────────────────────────
--   SELECT p.proname, position('tambal liga-id-teks' IN pg_get_functiondef(p.oid)) > 0 AS ditambal
--   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--   WHERE n.nspname = 'public' AND p.proname IN ('tugaskan_liga','kembalikan_liga','_liga_siapkan_tugas','_liga_ikut_tugas','kirim_liga','ambil_liga');
