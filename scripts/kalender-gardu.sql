-- =============================================================================
-- K4 Kalender pekerjaan gardu: Inspeksi Gardu Tier 1 / Tier 2 & Pemeliharaan
-- Gardu (1 Des 2026) — rencana-kalender-pekerjaan.md. Jalankan SESUDAH
-- kalender-pekerjaan.sql (K3). Idempoten. ★ Definisi TERBARU
-- kalender_pekerjaan, siklus_bawaan & simpan_siklus_pekerjaan ada di file ini.
--
--   1. Siklus:
--      • igardu1 / igardu2 disimpan di siklus_pekerjaan, bawaan Tier 1 = 4 bulan,
--        Tier 2 = 6 bulan (keputusan user 1 Des), diatur manual per ULP.
--      • hargardu TIDAK punya angka kedua: siklus = 12 ÷ frekuensi_per_tahun di
--        Kriteria WO Pemeliharaan (wo_hargardu_settings). Mengubah siklus di
--        kalender = mengubah frekuensi itu (1, 2, 3, 4, 6, 12 bulan), sehingga
--        penyusunan WO otomatis ikut.
--   2. _riwayat_pekerjaan cabang igardu1 / igardu2 (tambalan definisi hidup,
--      butir 23.7). Hanya menambah cabang; cabang lain tidak tersentuh.
--   3. kalender_pekerjaan menerima igardu1 / igardu2 / hargardu. Objek = daftar
--      yang sama dengan Susun WO: Inspeksi Gardu = master gardu tanpa yang
--      nonaktif & gardu khusus (useWoIgardu.muatGardu); Pemeliharaan = seluruh
--      master gardu (lib/woGarduBulanan.ts). Bulan dikerjakan = bulan DIKIRIM
--      (Selesai/Diverifikasi), sama dengan Rekap Kinerja.
-- =============================================================================


-- ── 1. Siklus ────────────────────────────────────────────────────────────────
ALTER TABLE public.siklus_pekerjaan DROP CONSTRAINT IF EXISTS siklus_pekerjaan_kunci_check;
ALTER TABLE public.siklus_pekerjaan ADD CONSTRAINT siklus_pekerjaan_kunci_check
  CHECK (kunci IN ('perabasan', 'jtm', 'jtm2', 'jtr', 'igardu1', 'igardu2'));

CREATE OR REPLACE FUNCTION public.siklus_bawaan(p_kunci TEXT)
RETURNS INT LANGUAGE sql IMMUTABLE AS $fn$
  SELECT CASE p_kunci WHEN 'perabasan' THEN 2 WHEN 'jtr' THEN 12 WHEN 'hargardu' THEN 12
                      WHEN 'igardu1' THEN 4 ELSE 6 END;
$fn$;

CREATE OR REPLACE FUNCTION public.simpan_siklus_pekerjaan(p_kunci TEXT, p_ulp TEXT, p_bulan INT, p_oleh TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  u TEXT := upper(btrim(COALESCE(p_ulp, '')));
BEGIN
  PERFORM public.wajib_boleh_ulp(u);
  IF p_kunci = 'hargardu' THEN
    -- Satu angka dengan Kriteria WO Pemeliharaan: siklus = 12 ÷ frekuensi.
    IF COALESCE(p_bulan, 0) NOT IN (1, 2, 3, 4, 6, 12) THEN
      RAISE EXCEPTION 'Siklus Pemeliharaan Gardu: 1, 2, 3, 4, 6, atau 12 bulan (12 ÷ frekuensi per tahun).';
    END IF;
    INSERT INTO public.wo_hargardu_settings (ulp, frekuensi_per_tahun, terbit_otomatis, updated_at)
    VALUES (u, 12 / p_bulan,
            -- Baris baru mewarisi 'ALL' bila ada (sama dengan penjadwal terbit otomatis).
            COALESCE((SELECT s.terbit_otomatis FROM public.wo_hargardu_settings s WHERE s.ulp = 'ALL'), true),
            now())
    ON CONFLICT (ulp) DO UPDATE SET frekuensi_per_tahun = EXCLUDED.frekuensi_per_tahun, updated_at = now();
    RETURN;
  END IF;
  IF p_kunci NOT IN ('perabasan', 'jtm', 'jtm2', 'jtr', 'igardu1', 'igardu2') THEN
    RAISE EXCEPTION 'Jenis pekerjaan % tidak dikenal.', p_kunci;
  END IF;
  IF COALESCE(p_bulan, 0) NOT BETWEEN 1 AND 24 THEN RAISE EXCEPTION 'Siklus 1–24 bulan.'; END IF;
  INSERT INTO public.siklus_pekerjaan (kunci, ulp, bulan, updated_at, updated_oleh)
  VALUES (p_kunci, u, p_bulan, now(), p_oleh)
  ON CONFLICT (kunci, ulp) DO UPDATE SET bulan = EXCLUDED.bulan, updated_at = now(), updated_oleh = EXCLUDED.updated_oleh;
END $fn$;
REVOKE ALL ON FUNCTION public.simpan_siklus_pekerjaan(TEXT, TEXT, INT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.simpan_siklus_pekerjaan(TEXT, TEXT, INT, TEXT) TO authenticated;


-- ── 2. Riwayat Inspeksi Gardu — tambalan definisi hidup (butir 23.7) ─────────
-- dasar = tanggal kirim (WITA) bila Selesai/Diverifikasi; selain itu bulan WO.
DO $do$
DECLARE
  src  TEXT := pg_get_functiondef('public._riwayat_pekerjaan(text,text)'::regprocedure);
  p    TEXT := '(\n\s*ELSE\s+RAISE\s+EXCEPTION\s+''Jenis pekerjaan )';
  baru TEXT := $cabang$
  ELSIF p_kunci IN ('igardu1', 'igardu2') THEN
    RETURN QUERY
      SELECT upper(x.ulp) || '|' || upper(x.gardu_kode), upper(x.ulp), x.wo_item_id, w.nama, w.tgl_wo,
             CASE WHEN x.status IN ('Selesai', 'Diverifikasi') THEN (x.tgl AT TIME ZONE 'Asia/Makassar')::date
                  ELSE COALESCE(w.tgl_wo, (x.tgl AT TIME ZONE 'Asia/Makassar')::date) END,
             x.status IN ('Selesai', 'Diverifikasi')
      FROM public.inspeksi_gardu x
      LEFT JOIN public.wo_igardu_item it ON it.id = x.wo_item_id
      LEFT JOIN public.wo_igardu w ON w.id = it.wo_id
      WHERE x.status <> 'Dibatalkan' AND x.tier = right(p_kunci, 1)
        AND (u IS NULL OR upper(x.ulp) = u) AND x.tgl >= batas
      UNION ALL
      -- Item WO yang belum diinspeksi sama sekali.
      SELECT upper(it.ulp) || '|' || upper(it.gardu_kode), upper(it.ulp), it.id, w.nama, w.tgl_wo, w.tgl_wo, false
      FROM public.wo_igardu_item it JOIN public.wo_igardu w ON w.id = it.wo_id
      WHERE it.tier = right(p_kunci, 1) AND it.status = 'Terbuka' AND w.status <> 'Dibatalkan'
        AND (u IS NULL OR upper(it.ulp) = u) AND w.tgl_wo >= batas
        AND NOT EXISTS (SELECT 1 FROM public.inspeksi_gardu x WHERE x.wo_item_id = it.id AND x.status <> 'Dibatalkan');
$cabang$;
BEGIN
  IF src LIKE '%igardu1%' THEN
    RAISE NOTICE '_riwayat_pekerjaan (igardu) sudah ditambal — dilewati';
    RETURN;
  END IF;
  IF regexp_count(src, p) <> 1 THEN
    RAISE EXCEPTION '_riwayat_pekerjaan igardu: penanda ELSE tidak ketemu tepat sekali (%) — periksa definisi hidup',
      regexp_count(src, p);
  END IF;
  EXECUTE regexp_replace(src, p, replace(baru, '\', '\\') || '\1');
END $do$;


-- ── 3. Kalender ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.kalender_pekerjaan(p_kunci TEXT, p_ulp TEXT, p_tahun INT, p_bulan_wo DATE DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  u     TEXT := NULLIF(NULLIF(upper(btrim(COALESCE(p_ulp, ''))), 'SEMUA'), '');
  bw    DATE := COALESCE(date_trunc('month', p_bulan_wo),
                         date_trunc('month', now() AT TIME ZONE 'Asia/Makassar') + interval '1 month')::date;
  jtm   BOOLEAN := p_kunci IN ('jtm', 'jtm2');
  gardu BOOLEAN := p_kunci IN ('igardu1', 'igardu2', 'hargardu');
  hasil JSONB;
BEGIN
  IF p_kunci NOT IN ('jtm', 'jtm2', 'jtr', 'igardu1', 'igardu2', 'hargardu') THEN
    RAISE EXCEPTION 'Kalender % tidak dikenal.', p_kunci;
  END IF;

  WITH obj AS (
    SELECT p.segmen_id::text AS id, upper(p.ulp) AS ulp, p.penyulang, p.nama, p.panjang_pakai_km AS km,
           p.sumber, p.jumlah_tiang AS tiang, p.panjang_dari = 'ketikan' AS ketik
    FROM public.segmen_panjang p
    -- Tempelan WO bukan segmen inspeksi JTM (sama dengan Susun WO & server).
    WHERE jtm AND p.status = 'aktif' AND p.sumber IS DISTINCT FROM 'tempelan'
      AND (u IS NULL OR upper(p.ulp) = u)
    UNION ALL
    SELECT upper(g.ulp) || '|' || upper(g.gardu_kode), upper(g.ulp),
           COALESCE(g.penyulang, '(penyulang belum tercatat)'),
           g.gardu_kode || COALESCE(' · ' || g.nama, ''),
           NULLIF(g.panjang_km, 0)::numeric, NULL, NULL, false
    FROM public.master_gardu_jtr g
    -- Gardu khusus tidak punya JTR yang diinspeksi PLN (gardu-khusus.sql).
    WHERE p_kunci = 'jtr' AND (u IS NULL OR upper(g.ulp) = u)
      AND NOT EXISTS (SELECT 1 FROM public.gardu_khusus k
                      WHERE upper(k.kode) = upper(g.gardu_kode) AND upper(k.ulp) = upper(g.ulp))
    UNION ALL
    SELECT upper(g.ulp) || '|' || upper(g.kode), upper(g.ulp),
           COALESCE(NULLIF(btrim(g.feeder), ''), '(penyulang belum tercatat)'),
           g.kode || COALESCE(' · ' || g.nama, ''),
           NULL::numeric, NULL, NULL, false
    FROM public.gardu g
    WHERE gardu AND (u IS NULL OR upper(g.ulp) = u)
      -- Inspeksi Gardu: tanpa nonaktif & gardu khusus (status kosong = aktif).
      AND (p_kunci = 'hargardu' OR (
            lower(COALESCE(g.status, '')) <> 'nonaktif'
            AND NOT EXISTS (SELECT 1 FROM public.gardu_khusus k
                            WHERE upper(k.kode) = upper(g.kode) AND upper(k.ulp) = upper(g.ulp))))
  ),
  r AS (SELECT * FROM public._riwayat_pekerjaan(p_kunci, u)),
  agg AS (
    SELECT r.objek,
      max(r.dasar) FILTER (WHERE r.selesai) AS terakhir,
      jsonb_agg(DISTINCT extract(month FROM r.dasar)::int)
        FILTER (WHERE r.selesai AND extract(year FROM r.dasar) = p_tahun) AS kerja,
      jsonb_agg(DISTINCT extract(month FROM r.tgl_wo)::int)
        FILTER (WHERE NOT r.selesai AND extract(year FROM r.tgl_wo) = p_tahun) AS wo,
      -- WO bulanan (Pemeliharaan) tidak bernama → "WO 12/2026".
      (array_agg(COALESCE(r.wo_nama, 'WO ' || to_char(r.tgl_wo, 'MM/YYYY'), 'inspeksi di luar WO')
                 ORDER BY r.tgl_wo DESC NULLS LAST)
         FILTER (WHERE NOT r.selesai))[1] AS wo_aktif
    FROM r GROUP BY r.objek
  ),
  garansi AS (
    SELECT g.objek, max(g.garansi_sampai) AS sampai
    FROM (SELECT DISTINCT ulp FROM obj) s, LATERAL public.garansi_objek(p_kunci, s.ulp, bw) g
    GROUP BY 1
  ),
  padanan AS (   -- segmen yang sudah digantikan (padanan-segmen.sql) — JTM saja
    SELECT l.id, upper(l.ulp) AS ulp, l.penyulang, l.nama, l.sumber, l.panjang_manual_km AS km,
           min(w.sejak) AS sejak, min(w.oleh) AS oleh, jsonb_agg(b.nama ORDER BY b.nama) AS baru
    FROM public.segmen_warisan w
    JOIN public.segmen l ON l.id = w.asal_id
    JOIN public.segmen b ON b.id = w.segmen_id
    WHERE jtm AND w.padanan AND l.status <> 'aktif' AND (u IS NULL OR upper(l.ulp) = u)
    GROUP BY l.id
  )
  SELECT jsonb_build_object(
    'bulan_wo', bw,
    'bawaan', public.siklus_bawaan(p_kunci),
    'siklus', COALESCE(CASE WHEN p_kunci = 'hargardu'
        THEN (SELECT jsonb_object_agg(s.ulp, round(12.0 / s.frekuensi_per_tahun)::int)
              FROM public.wo_hargardu_settings s WHERE s.ulp <> 'ALL')
        ELSE (SELECT jsonb_object_agg(s.ulp, s.bulan) FROM public.siklus_pekerjaan s WHERE s.kunci = p_kunci) END,
      '{}'::jsonb),
    'padanan', COALESCE((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.ulp, x.penyulang, x.nama) FROM padanan x), '[]'::jsonb),
    -- Kunci 'rabas' = bulan DIKERJAKAN (nama dipertahankan agar sebentuk dengan perabasan_kalender).
    'segmen', COALESCE(jsonb_agg(jsonb_build_object(
      'id', o.id, 'ulp', o.ulp, 'penyulang', o.penyulang, 'nama', o.nama, 'km', o.km,
      'sumber', o.sumber, 'tiang', COALESCE(o.tiang, 0), 'ketik', o.ketik,
      'terakhir', a.terakhir, 'terakhir_regu', NULL,
      'rabas', COALESCE(a.kerja, '[]'::jsonb), 'wo', COALESCE(a.wo, '[]'::jsonb),
      'wo_aktif', a.wo_aktif, 'garansi_sampai', g.sampai
    ) ORDER BY o.ulp, o.penyulang, o.sumber, o.nama), '[]'::jsonb)
  ) INTO hasil
  FROM obj o
  LEFT JOIN agg a ON a.objek = o.id
  LEFT JOIN garansi g ON g.objek = o.id;

  RETURN hasil;
END $fn$;
REVOKE ALL ON FUNCTION public.kalender_pekerjaan(TEXT, TEXT, INT, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.kalender_pekerjaan(TEXT, TEXT, INT, DATE) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ── Periksa ──────────────────────────────────────────────────────────────────
--   SELECT jsonb_array_length(public.kalender_pekerjaan('igardu1', 'AMPENAN', 2026)->'segmen');
--   SELECT public.kalender_pekerjaan('hargardu', 'TANJUNG', 2026)->'siklus';   -- {"TANJUNG": 4, ...}
--   EXPLAIN ANALYZE SELECT public.kalender_pekerjaan('hargardu', NULL, 2026);
