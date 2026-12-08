-- =============================================================================
-- LIGA — material WAJIB diisi sebelum ditugaskan (8 Des 2026)
--
-- Keputusan user: admin mengisi material tiap temuan di tabel LIGA dulu
-- (boleh nihil); yang belum diisi TIDAK bisa ditugaskan dan tidak bisa dicetak
-- WO-nya. Butuh liga-wo-material.sql (kolom temuan_tanda.liga_material).
--
-- Tambal fungsi live tugaskan_liga (liga-tahap2.sql): satu pemeriksaan di awal
-- tiap temuan — gagalnya masuk daftar "gagal" seperti sebab lain. Idempoten.
-- =============================================================================

DO $tambal$
DECLARE
  def  TEXT := pg_get_functiondef('public.tugaskan_liga(text[],text,text,text,text,text)'::regprocedure);
  lama TEXT := 'PERFORM public.wajib_boleh_ulp(t.ulp);';
  baru TEXT := 'PERFORM public.wajib_boleh_ulp(t.ulp);
      IF t.liga_material IS NULL THEN  -- tambal liga-material-wajib
        RAISE EXCEPTION ''Material belum diisi — isi dulu di tabel LIGA (boleh nihil).'';
      END IF;';
BEGIN
  IF position('tambal liga-material-wajib' IN def) > 0 THEN RETURN; END IF;
  IF (length(def) - length(replace(def, lama, ''))) / length(lama) <> 1 THEN
    RAISE EXCEPTION 'Baris wajib_boleh_ulp di tugaskan_liga tidak ditemukan tepat satu — hentikan dan kabari.';
  END IF;
  EXECUTE replace(def, lama, baru);
END $tambal$;

-- ── Periksa ──────────────────────────────────────────────────────────────────
--   SELECT position('tambal liga-material-wajib' IN pg_get_functiondef('public.tugaskan_liga(text[],text,text,text,text,text)'::regprocedure)) > 0;
