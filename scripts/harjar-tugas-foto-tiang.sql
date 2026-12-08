-- =============================================================================
-- Pemeliharaan Jaringan — Buat Tugas dari web: foto + tiang terdekat (8 Des 2026)
--
-- Keputusan user:
--   • Foto temuan & foto lokasi boleh diunggah, TIDAK wajib.
--   • Titik seperti koreksi pekerjaan: isi koordinat → pilih tiang JTM / gardu
--     terdekat, HANYA dari penyulang yang dipilih.
--
--   1. inspeksi.tiang_terdekat_id / gardu_terdekat — rujukan pilihan admin.
--      SENGAJA bukan sumber_tiang_id: kolom itu menandai temuan JTM dan
--      dihitung di papan temuan per tiang.
--   2. terdekat_penyulang(lat, lng, penyulang) — tiang JTM (≤5) + gardu (≤3)
--      penyulang itu dalam 200 m, terdekat dulu.
--   3. buat_tugas_harjar_web = buat_tugas_harjar + foto + rujukan, SATU
--      transaksi. buat_tugas_harjar tidak diubah (dipakai jtr-usulan-perbaikan).
-- Idempoten. Tidak butuh OTA.
-- =============================================================================

ALTER TABLE public.inspeksi
  ADD COLUMN IF NOT EXISTS tiang_terdekat_id UUID,
  ADD COLUMN IF NOT EXISTS gardu_terdekat    TEXT;


CREATE OR REPLACE FUNCTION public.terdekat_penyulang(
  p_lat DOUBLE PRECISION, p_lng DOUBLE PRECISION, p_penyulang TEXT, p_radius_m INTEGER DEFAULT 200
) RETURNS jsonb
LANGUAGE sql STABLE AS $$
  WITH k AS (
    SELECT p_lat - d.dlat AS la0, p_lat + d.dlat AS la1,
           p_lng - d.dlng AS ln0, p_lng + d.dlng AS ln1
    FROM (SELECT p_radius_m / 111320.0 AS dlat,
                 p_radius_m / (111320.0 * cos(radians(p_lat))) AS dlng) d
  ),
  jtm AS (
    SELECT DISTINCT ON (x.tiang_id) x.*
    FROM (
      SELECT t.id AS tiang_id,
             COALESCE(kp.kode, t.kode) AS kode,
             t.lat::float8 AS lat, t.lng::float8 AS lng,
             public.jarak_meter(p_lat, p_lng, t.lat, t.lng) AS jarak
      FROM public.tiang t
      CROSS JOIN k
      LEFT JOIN public.tiang_kode_penyulang kp ON kp.tiang_id = t.id
      WHERE t.gardu_kode IS NULL AND t.status_hidup = 'aktif'
        AND t.lat BETWEEN k.la0 AND k.la1 AND t.lng BETWEEN k.ln0 AND k.ln1
        AND upper(COALESCE(kp.penyulang, t.penyulang, t.feeder)) = upper(btrim(p_penyulang))
    ) x
    WHERE x.jarak <= p_radius_m
    ORDER BY x.tiang_id, x.jarak
  ),
  jtm5 AS (
    SELECT j.*,
           (SELECT s.nama FROM public.segmen_tiang st
              JOIN public.segmen s ON s.id = st.segmen_id
             WHERE st.tiang_id = j.tiang_id AND s.status = 'aktif'
               AND upper(s.penyulang) = upper(btrim(p_penyulang))
             LIMIT 1) AS segmen
    FROM jtm j ORDER BY j.jarak LIMIT 5
  ),
  gardu3 AS (
    SELECT btrim(g.kode) AS kode, g.lat::float8 AS lat, g.lng::float8 AS lng,
           public.jarak_meter(p_lat, p_lng, g.lat, g.lng) AS jarak
    FROM public.gardu g CROSS JOIN k
    WHERE g.lat BETWEEN k.la0 AND k.la1 AND g.lng BETWEEN k.ln0 AND k.ln1
      AND (g.status IS NULL OR g.status ILIKE 'aktif')
      AND upper(g.feeder) = upper(btrim(p_penyulang))
      AND public.jarak_meter(p_lat, p_lng, g.lat, g.lng) <= p_radius_m
    ORDER BY jarak LIMIT 3
  )
  SELECT jsonb_build_object(
    'jtm',   COALESCE((SELECT jsonb_agg(to_jsonb(j) ORDER BY j.jarak) FROM jtm5 j), '[]'::jsonb),
    'gardu', COALESCE((SELECT jsonb_agg(to_jsonb(g) ORDER BY g.jarak) FROM gardu3 g), '[]'::jsonb)
  );
$$;
GRANT EXECUTE ON FUNCTION public.terdekat_penyulang(DOUBLE PRECISION, DOUBLE PRECISION, TEXT, INTEGER) TO authenticated;


CREATE OR REPLACE FUNCTION public.buat_tugas_harjar_web(
  p_jenis TEXT, p_penyulang TEXT, p_uraian TEXT, p_lokasi TEXT, p_koordinat TEXT,
  p_prioritas TEXT, p_catatan TEXT, p_nama TEXT,
  p_foto_temuan TEXT, p_foto_lokasi TEXT, p_tiang_id UUID, p_gardu TEXT
) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  baru TEXT;
BEGIN
  IF COALESCE(p_foto_temuan, 'http') NOT LIKE 'http%' OR COALESCE(p_foto_lokasi, 'http') NOT LIKE 'http%' THEN
    RAISE EXCEPTION 'Alamat foto tidak dikenal — unggah ulang fotonya.';
  END IF;
  IF p_tiang_id IS NOT NULL AND btrim(COALESCE(p_koordinat, '')) = '' THEN
    RAISE EXCEPTION 'Tiang terdekat dipilih tanpa titik — isi titiknya dulu.';
  END IF;

  baru := public.buat_tugas_harjar(p_jenis, p_penyulang, p_uraian, p_lokasi, p_koordinat, p_prioritas, p_catatan, p_nama);
  UPDATE public.inspeksi SET
    foto_sebelum_url  = NULLIF(btrim(COALESCE(p_foto_temuan, '')), ''),
    foto_lokasi_url   = NULLIF(btrim(COALESCE(p_foto_lokasi, '')), ''),
    tiang_terdekat_id = p_tiang_id,
    gardu_terdekat    = NULLIF(upper(btrim(COALESCE(p_gardu, ''))), '')
  WHERE id::text = baru;
  RETURN baru;
END $fn$;
REVOKE ALL ON FUNCTION public.buat_tugas_harjar_web(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buat_tugas_harjar_web(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ── Periksa ──────────────────────────────────────────────────────────────────
--   SELECT terdekat_penyulang(-8.58, 116.09, 'AMPENAN');


-- ── 4. Foto lokasi di rincian tugas web (tambahan, 8 Des 2026) ──────────────
-- Satu kolom di BELAKANG view harjar_tugas (pola harjar-tugas-tanggal.sql,
-- definisi hidup). Berhenti bila bentuknya tidak dikenali — view tidak diubah.
DO $patch$
DECLARE
  def  TEXT := pg_get_viewdef('public.harjar_tugas'::regclass, true);
  baru TEXT;
BEGIN
  IF position('foto_lokasi_url' IN def) > 0 THEN
    RAISE NOTICE 'harjar_tugas sudah punya foto_lokasi_url — dilewati.';
    RETURN;
  END IF;
  IF def !~ '\n\s*FROM inspeksi i\M' THEN
    RAISE EXCEPTION 'Bentuk harjar_tugas tidak dikenali (FROM inspeksi i tidak ditemukan) — view TIDAK diubah.';
  END IF;
  baru := regexp_replace(def, '\n(\s*)FROM inspeksi i\M',
            E',\n    i.foto_lokasi_url\n\1FROM inspeksi i');
  EXECUTE 'CREATE OR REPLACE VIEW public.harjar_tugas AS ' || baru;
END $patch$;
GRANT SELECT ON public.harjar_tugas TO authenticated;
NOTIFY pgrst, 'reload schema';
