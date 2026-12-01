-- =============================================================================
-- G1/G3 Penyulang gardu menurut penitikan JTM (1 Des 2026)
-- rencana-kalender-pekerjaan.md bagian G. Jalankan SESUDAH peta-gardu-janggal.sql.
-- Idempoten. Hanya-baca.
--
-- gardu.feeder diisi impor AMG (NAMA PENYULANG) dan ditimpa tiap impor ulang.
-- Data 1 Des: 500 gardu penyulang master ≠ penyulang tiangnya (GUNUNG SARI →
-- MVTIC SHERATON 61). Penitikan lapangan MENANG (sepola panjang segmen).
--
-- Satu baris per (ULP tiang, kode gardu) yang tercatat di tiang JTM aktif:
--   penyulang[]  semua penyulang yang memikul tiang itu (tiang bersama →
--                lebih dari satu). feeder master yang ada di sini = SESUAI.
--   utama        penyulang utama tiang — yang ditampilkan "di tiang X" dan
--                dipakai untuk gardu BARU dari impor.
-- Saringan tiang SAMA dengan gardu_janggal_peta (tanpa syarat koordinat),
-- supaya "beda" di sini dan di panel Gardu janggal tidak berbeda pendapat.
-- Dipakai: impor Master Gardu (G1), Susun WO gardu (G3).
-- =============================================================================

CREATE OR REPLACE VIEW public.gardu_penyulang_tiang AS
SELECT upper(t.ulp) AS ulp,
       upper(btrim(t.gardu_di_tiang)) AS kode,
       array_agg(DISTINCT upper(p.penyulang)) FILTER (WHERE p.penyulang IS NOT NULL) AS penyulang,
       min(COALESCE(u.penyulang, t.penyulang)) AS utama
FROM public.tiang t
LEFT JOIN LATERAL (
  SELECT k.penyulang FROM public.tiang_kode_penyulang k WHERE k.tiang_id = t.id AND k.utama LIMIT 1
) u ON true
CROSS JOIN LATERAL (
  SELECT k.penyulang FROM public.tiang_kode_penyulang k WHERE k.tiang_id = t.id
  UNION SELECT t.penyulang
) p
WHERE t.status_hidup = 'aktif' AND t.gardu_kode IS NULL AND t.pasangan_portal_dari IS NULL
  AND NULLIF(btrim(t.gardu_di_tiang), '') IS NOT NULL
GROUP BY 1, 2;

COMMENT ON VIEW public.gardu_penyulang_tiang IS
  'Penyulang gardu menurut tiang JTM tempat gardu dicatat. feeder master di penyulang[] = sesuai; utama = penyulang yang ditampilkan.';
GRANT SELECT ON public.gardu_penyulang_tiang TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ── Periksa ──────────────────────────────────────────────────────────────────
--   SELECT count(*) FROM public.gardu_penyulang_tiang;                         -- ±1.650
--   SELECT * FROM public.gardu_penyulang_tiang WHERE kode IN (SELECT kode FROM gardu WHERE feeder = 'GUNUNG SARI') LIMIT 5;
--   EXPLAIN ANALYZE SELECT * FROM public.gardu_penyulang_tiang WHERE ulp = 'AMPENAN';
