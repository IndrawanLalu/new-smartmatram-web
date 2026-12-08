-- =============================================================================
-- LIGA — penyulang padam per paket + latar peta WO (8 Des 2026)
--
-- Keputusan user:
--   • Di LIGA admin memilih PAKET dulu; pekerjaan terikat paket. Untuk paket
--     itu admin mengisi penyulang yang padam beserta section-nya (pilihan dari
--     sistem, tetap bisa diubah). Tampil di WO PDF di bawah Regu pelaksana.
--   • Peta WO: tiang JTM penyulang itu (dengan garisnya), gardu, dan keypoint
--     ditampilkan buram sebagai latar.
--
--   1. liga_paket — kunci = nama paket (temuan_tanda.paket), padam =
--      [{penyulang, section: [..]}].
--   2. simpan_padam_liga(p_paket, p_padam, p_oleh)
--   3. liga_latar_peta(penyulang[], kotak) — tiang JTM (+ titik induknya untuk
--      garis), keypoint (recloser/LBS/LBSM), gardu; dibatasi kotak peta WO.
--   4. liga_paket.judul_wo + simpan_judul_wo_liga — judul blok judul WO per
--      paket, disunting admin sebelum cetak (berlaku untuk semua admin).
-- Idempoten. Tidak butuh OTA.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.liga_paket (
  paket      TEXT PRIMARY KEY CHECK (btrim(paket) <> ''),
  padam      JSONB NOT NULL DEFAULT '[]'::jsonb,
  diubah_oleh TEXT,
  diubah_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.liga_paket ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS liga_paket_baca ON public.liga_paket;
CREATE POLICY liga_paket_baca ON public.liga_paket FOR SELECT TO authenticated USING (true);
REVOKE INSERT, UPDATE, DELETE ON public.liga_paket FROM anon, authenticated;
GRANT SELECT ON public.liga_paket TO authenticated;


CREATE OR REPLACE FUNCTION public.simpan_padam_liga(p_paket TEXT, p_padam JSONB, p_oleh TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_paket TEXT := btrim(COALESCE(p_paket, ''));
  bersih  JSONB;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Masuk dulu.'; END IF;
  IF v_paket = '' THEN RAISE EXCEPTION 'Pilih paket dulu.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.temuan_tanda WHERE liga AND paket = v_paket) THEN
    RAISE EXCEPTION 'Paket "%" tidak ada di LIGA.', v_paket;
  END IF;
  IF jsonb_typeof(COALESCE(p_padam, '[]'::jsonb)) <> 'array' THEN RAISE EXCEPTION 'Isian padam tidak dikenal.'; END IF;

  -- Penyulang kosong dibuang; section kosong dibuang; urutan dipertahankan.
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'penyulang', upper(btrim(x->>'penyulang')),
           'section', COALESCE((SELECT jsonb_agg(btrim(s)) FROM jsonb_array_elements_text(COALESCE(x->'section', '[]'::jsonb)) s
                                WHERE btrim(s) <> ''), '[]'::jsonb)) ORDER BY o), '[]'::jsonb)
    INTO bersih
    FROM jsonb_array_elements(COALESCE(p_padam, '[]'::jsonb)) WITH ORDINALITY AS t(x, o)
   WHERE btrim(COALESCE(x->>'penyulang', '')) <> '';

  INSERT INTO public.liga_paket (paket, padam, diubah_oleh, diubah_at)
  VALUES (v_paket, bersih, p_oleh, now())
  ON CONFLICT (paket) DO UPDATE SET padam = EXCLUDED.padam, diubah_oleh = EXCLUDED.diubah_oleh, diubah_at = now();
  RETURN bersih;
END $fn$;
REVOKE ALL ON FUNCTION public.simpan_padam_liga(TEXT, JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.simpan_padam_liga(TEXT, JSONB, TEXT) TO authenticated;


CREATE OR REPLACE FUNCTION public.liga_latar_peta(
  p_penyulang TEXT[], p_la0 DOUBLE PRECISION, p_la1 DOUBLE PRECISION, p_ln0 DOUBLE PRECISION, p_ln1 DOUBLE PRECISION
) RETURNS JSONB
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH p AS (SELECT upper(btrim(x)) AS nama FROM unnest(p_penyulang) x),
  jtm AS (
    SELECT DISTINCT ON (t.id)
           t.id, t.lat::float8 AS lat, t.lng::float8 AS lng,
           CASE WHEN public.section_jenis_batas(t.penanda)
                THEN public.section_label_hulu(t.penanda, t.nama_peralatan, COALESCE(kp.kode, t.kode)) END AS kp,
           i.lat::float8 AS ilat, i.lng::float8 AS ilng
    FROM public.tiang t
    LEFT JOIN public.tiang_kode_penyulang kp ON kp.tiang_id = t.id
    LEFT JOIN public.tiang i ON i.id = COALESCE(kp.induk_id, t.induk_id)
    WHERE t.gardu_kode IS NULL AND t.status_hidup = 'aktif'
      AND t.lat BETWEEN p_la0 AND p_la1 AND t.lng BETWEEN p_ln0 AND p_ln1
      AND upper(COALESCE(kp.penyulang, t.penyulang, t.feeder)) IN (SELECT nama FROM p)
    ORDER BY t.id
    LIMIT 6000
  ),
  gd AS (
    SELECT btrim(g.kode) AS kode, g.lat::float8 AS lat, g.lng::float8 AS lng
    FROM public.gardu g
    WHERE g.lat BETWEEN p_la0 AND p_la1 AND g.lng BETWEEN p_ln0 AND p_ln1
      AND (g.status IS NULL OR g.status ILIKE 'aktif')
      AND upper(g.feeder) IN (SELECT nama FROM p)
    LIMIT 1500
  )
  SELECT jsonb_build_object(
    'tiang', COALESCE((SELECT jsonb_agg(jsonb_build_object('lat', lat, 'lng', lng, 'ilat', ilat, 'ilng', ilng, 'kp', kp)) FROM jtm), '[]'::jsonb),
    'gardu', COALESCE((SELECT jsonb_agg(to_jsonb(gd)) FROM gd), '[]'::jsonb)
  );
$$;
GRANT EXECUTE ON FUNCTION public.liga_latar_peta(TEXT[], DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION) TO authenticated;

-- ── 4. Judul WO per paket ────────────────────────────────────────────────────
ALTER TABLE public.liga_paket ADD COLUMN IF NOT EXISTS judul_wo TEXT;

CREATE OR REPLACE FUNCTION public.simpan_judul_wo_liga(p_paket TEXT, p_judul TEXT, p_oleh TEXT)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_paket TEXT := btrim(COALESCE(p_paket, ''));
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Masuk dulu.'; END IF;
  IF v_paket = '' THEN RAISE EXCEPTION 'Pilih paket dulu.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.temuan_tanda WHERE liga AND paket = v_paket) THEN
    RAISE EXCEPTION 'Paket "%" tidak ada di LIGA.', v_paket;
  END IF;
  INSERT INTO public.liga_paket (paket, judul_wo, diubah_oleh, diubah_at)
  VALUES (v_paket, NULLIF(btrim(COALESCE(p_judul, '')), ''), p_oleh, now())
  ON CONFLICT (paket) DO UPDATE SET judul_wo = EXCLUDED.judul_wo, diubah_oleh = EXCLUDED.diubah_oleh, diubah_at = now();
END $fn$;
REVOKE ALL ON FUNCTION public.simpan_judul_wo_liga(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.simpan_judul_wo_liga(TEXT, TEXT, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ── Periksa ──────────────────────────────────────────────────────────────────
--   SELECT paket, padam, judul_wo FROM liga_paket;
--   SELECT jsonb_array_length(liga_latar_peta(ARRAY['AMPENAN'], -8.60, -8.55, 116.05, 116.12)->'tiang');
