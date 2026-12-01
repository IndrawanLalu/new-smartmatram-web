-- =============================================================================
-- K1 Kalender Perabasan: sumber segmen + bulan usulan (1 Des 2026)
-- rencana-kalender-pekerjaan.md. Jalankan SESUDAH perabasan-kalender.sql.
-- Idempoten. Hanya-baca (tidak mengubah data).
--
-- Berubah dari perabasan-kalender.sql:
--   • per segmen ditambah `sumber` (lapangan/impor/tempelan/manual),
--     `tiang` (jumlah tiang dititik), `ketik` (panjang = angka ketikan).
--     Layar tidak lagi menjumlah km lintas sumber (jalur yang sama bisa
--     tercatat dua kali: penitikan + impor/tempelan).
--   • p_bulan_wo: usulan & masa garansi dihitung terhadap bulan WO yang
--     dipilih (bulan ini / bulan depan). NULL = bulan depan (perilaku lama).
--   • rabas[]/wo[]/terakhir/wo_aktif dihitung SEKALI dengan GROUP BY.
--     Dulu tiga subkueri berkorelasi per segmen memindai seluruh item
--     (teknisaplikasi.md butir 23.4) — semua ULP 2,3 dtk.
--   • kunci `bulan_depan` diganti `bulan_wo`.
--
-- Fungsi lama berparameter (TEXT, INT) di-DROP: kalau dibiarkan, PostgREST
-- melihat dua fungsi senama dan panggilan dua-argumen menjadi ambigu.
-- perabasan_kalender hanya pernah didefinisikan di perabasan-kalender.sql,
-- jadi menulis ulang di sini tidak membatalkan tambalan lain.
-- =============================================================================

DROP FUNCTION IF EXISTS public.perabasan_kalender(TEXT, INT);

CREATE OR REPLACE FUNCTION public.perabasan_kalender(p_ulp TEXT, p_tahun INT, p_bulan_wo DATE DEFAULT NULL)
RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  WITH u AS (SELECT NULLIF(upper(btrim(COALESCE(p_ulp, ''))), 'SEMUA') AS ulp),
  bw AS (
    SELECT COALESCE(date_trunc('month', p_bulan_wo),
                    date_trunc('month', now() AT TIME ZONE 'Asia/Makassar') + interval '1 month')::date AS tgl
  ),
  seg AS (
    SELECT p.segmen_id, upper(p.ulp) AS ulp, p.penyulang, p.nama, p.panjang_pakai_km AS km,
           p.sumber, p.jumlah_tiang, p.panjang_dari
    FROM public.segmen_panjang p, u
    WHERE p.status = 'aktif' AND (u.ulp IS NULL OR upper(p.ulp) = u.ulp)
  ),
  agg AS (
    SELECT i.segmen_id,
      (array_agg(i.tgl_mulai ORDER BY i.tgl_mulai DESC)
         FILTER (WHERE i.status = 'Diverifikasi' AND i.tgl_mulai IS NOT NULL))[1] AS terakhir,
      (array_agg(i.regu ORDER BY i.tgl_mulai DESC)
         FILTER (WHERE i.status = 'Diverifikasi' AND i.tgl_mulai IS NOT NULL))[1] AS terakhir_regu,
      jsonb_agg(DISTINCT extract(month FROM i.tgl_mulai)::int)
        FILTER (WHERE i.status = 'Diverifikasi' AND extract(year FROM i.tgl_mulai) = p_tahun) AS rabas,
      jsonb_agg(DISTINCT extract(month FROM w.tgl_wo)::int)
        FILTER (WHERE i.status <> 'Diverifikasi' AND extract(year FROM w.tgl_wo) = p_tahun) AS wo,
      (array_agg(w.nama ORDER BY w.tgl_wo DESC)
         FILTER (WHERE w.status = 'Terbit' AND i.status IN ('Dijadwalkan', 'Dalam Proses', 'Selesai', 'Ditolak')))[1] AS wo_aktif
    FROM public.wo_perabasan_item i
    JOIN public.wo_perabasan w ON w.id = i.wo_id
    WHERE i.status <> 'Dibatalkan' AND w.status <> 'Dibatalkan'
      AND i.segmen_id IN (SELECT segmen_id FROM seg)
    GROUP BY i.segmen_id
  ),
  garansi AS (
    SELECT g.objek::uuid AS segmen_id, max(g.garansi_sampai) AS sampai
    FROM (SELECT DISTINCT ulp FROM seg) s, bw,
         LATERAL public.garansi_objek('perabasan', s.ulp, bw.tgl) g
    GROUP BY 1
  )
  SELECT jsonb_build_object(
    'bulan_wo', (SELECT tgl FROM bw),
    'siklus', COALESCE((SELECT jsonb_object_agg(ulp, bulan) FROM public.perabasan_siklus), '{}'::jsonb),
    'segmen', COALESCE(jsonb_agg(jsonb_build_object(
      'id', s.segmen_id, 'ulp', s.ulp, 'penyulang', s.penyulang, 'nama', s.nama, 'km', s.km,
      'sumber', s.sumber, 'tiang', s.jumlah_tiang, 'ketik', s.panjang_dari = 'ketikan',
      'terakhir', a.terakhir, 'terakhir_regu', a.terakhir_regu,
      'rabas', COALESCE(a.rabas, '[]'::jsonb), 'wo', COALESCE(a.wo, '[]'::jsonb),
      'wo_aktif', a.wo_aktif, 'garansi_sampai', g.sampai
    ) ORDER BY s.ulp, s.penyulang, s.sumber, s.nama), '[]'::jsonb)
  )
  FROM seg s
  LEFT JOIN agg a ON a.segmen_id = s.segmen_id
  LEFT JOIN garansi g ON g.segmen_id = s.segmen_id;
$fn$;
REVOKE ALL ON FUNCTION public.perabasan_kalender(TEXT, INT, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.perabasan_kalender(TEXT, INT, DATE) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ── Periksa ──────────────────────────────────────────────────────────────────
--   SELECT jsonb_array_length(public.perabasan_kalender('AMPENAN', 2026)->'segmen');   -- 150
--   SELECT public.perabasan_kalender('AMPENAN', 2026, '2026-12-01')->'bulan_wo';      -- "2026-12-01"
--   EXPLAIN ANALYZE SELECT public.perabasan_kalender(NULL, 2026);                     -- dulu 2,3 dtk
