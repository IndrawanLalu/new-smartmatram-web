-- =============================================================================
-- LIGA — regu yang dipilih admin = SALAH SATU nama yang login (8 Des 2026)
--
-- Akun regu (HARGAR, HARJAR, …) login dengan memilih beberapa personil; nama di
-- HP jadi "Ahmad & Budi & Candra". Admin yang memilih satu nama ("Budi") di
-- Tugaskan LIGA membuat kirim_liga menolak, karena dibandingkan utuh.
-- Sekarang cukup salah satu nama yang login sama dengan regu pilihan admin.
-- Regu tidak dipilih (kosong) = semua akun peran itu di ULP itu — tidak berubah.
--
-- Tambal fungsi live kirim_liga (liga-hp.sql) — satu baris, idempoten.
-- =============================================================================

DO $tambal$
DECLARE
  def  TEXT := pg_get_functiondef('public.kirim_liga(text,text,text[],text,text)'::regprocedure);
  lama TEXT := 'IF t.liga_regu IS NOT NULL AND upper(t.liga_regu) IS DISTINCT FROM upper(v_nama) THEN';
  baru TEXT := 'IF t.liga_regu IS NOT NULL AND upper(t.liga_regu) IS DISTINCT FROM upper(v_nama)  -- tambal liga-regu-anggota
     AND NOT upper(btrim(t.liga_regu)) = ANY (SELECT upper(btrim(x)) FROM unnest(string_to_array(COALESCE(v_nama, ''''), ''&'')) x) THEN';
BEGIN
  IF position('tambal liga-regu-anggota' IN def) > 0 THEN RETURN; END IF;
  IF (length(def) - length(replace(def, lama, ''))) / length(lama) <> 1 THEN
    RAISE EXCEPTION 'Baris pemeriksa regu di kirim_liga tidak ditemukan tepat satu — hentikan dan kabari.';
  END IF;
  EXECUTE replace(def, lama, baru);
END $tambal$;

-- ── Periksa ──────────────────────────────────────────────────────────────────
--   SELECT position('tambal liga-regu-anggota' IN pg_get_functiondef('public.kirim_liga(text,text,text[],text,text)'::regprocedure)) > 0;
