-- =============================================================================
-- K3 Kalender pekerjaan: Inspeksi JTM Tier 1 / Tier 2 & Inspeksi JTR (1 Des 2026)
-- rencana-kalender-pekerjaan.md. Jalankan SESUDAH padanan-segmen.sql,
-- wo-daftar-garansi.sql, jtm-pecah-riwayat.sql, gardu-khusus.sql. Idempoten.
--
--   1. siklus_pekerjaan (kunci × ULP), diatur MANUAL per ULP dari kalender
--      (UP3 semua ULP, admin ULP sendiri). Bawaan bila belum diatur:
--      perabasan 2 · jtm 6 · jtm2 6 · jtr 12 bulan (sementara 1 Des 2026 —
--      user belum menetapkan; tinggal diubah di kalender).
--      perabasan_siklus (tabel K1) dipindah ke sini dan menjadi VIEW dengan
--      nama & kolom yang sama, supaya perabasan_kalender tidak perlu diubah.
--   2. _riwayat_pekerjaan('jtm'/'jtm2') ikut warisan (inspeksi_jtm_milik):
--      potongan Pecah / segmen pengganti Padanan mewarisi riwayat inspeksi —
--      sepola perabasan (padanan-segmen.sql). Hanya dipakai garansi &
--      kalender, BUKAN realisasi.
--   3. kalender_pekerjaan(kunci, ulp, tahun, bulan_wo) — JSON berbentuk sama
--      dengan perabasan_kalender. Objek = daftar yang sama dengan Susun WO:
--      JTM = segmen aktif kecuali tempelan; JTR = master_gardu_jtr tanpa
--      gardu khusus. Bulan dikerjakan = bulan DIKIRIM (Selesai/Diverifikasi),
--      sama dengan Rekap Kinerja.
-- =============================================================================


-- ── 1. Siklus per jenis pekerjaan per ULP ────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.siklus_pekerjaan (
  kunci        TEXT NOT NULL CHECK (kunci IN ('perabasan', 'jtm', 'jtm2', 'jtr')),
  ulp          TEXT NOT NULL,
  bulan        INT  NOT NULL CHECK (bulan BETWEEN 1 AND 24),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_oleh TEXT,
  PRIMARY KEY (kunci, ulp)
);
ALTER TABLE public.siklus_pekerjaan ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS siklus_pekerjaan_baca ON public.siklus_pekerjaan;
CREATE POLICY siklus_pekerjaan_baca ON public.siklus_pekerjaan FOR SELECT TO authenticated USING (true);
GRANT SELECT ON public.siklus_pekerjaan TO authenticated;

-- Pindahkan isi tabel K1 (sekali saja), lalu ganti dengan view bernama sama.
DO $do$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
             WHERE n.nspname = 'public' AND c.relname = 'perabasan_siklus' AND c.relkind = 'r') THEN
    INSERT INTO public.siklus_pekerjaan (kunci, ulp, bulan, updated_at, updated_oleh)
    SELECT 'perabasan', upper(ulp), bulan, updated_at, updated_oleh FROM public.perabasan_siklus
    ON CONFLICT (kunci, ulp) DO NOTHING;
    DROP TABLE public.perabasan_siklus;
  END IF;
END $do$;
CREATE OR REPLACE VIEW public.perabasan_siklus AS
  SELECT ulp, bulan FROM public.siklus_pekerjaan WHERE kunci = 'perabasan';
GRANT SELECT ON public.perabasan_siklus TO authenticated;

CREATE OR REPLACE FUNCTION public.siklus_bawaan(p_kunci TEXT)
RETURNS INT LANGUAGE sql IMMUTABLE AS $fn$
  SELECT CASE p_kunci WHEN 'perabasan' THEN 2 WHEN 'jtr' THEN 12 ELSE 6 END;
$fn$;

CREATE OR REPLACE FUNCTION public.simpan_siklus_pekerjaan(p_kunci TEXT, p_ulp TEXT, p_bulan INT, p_oleh TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  PERFORM public.wajib_boleh_ulp(upper(p_ulp));
  IF p_kunci NOT IN ('perabasan', 'jtm', 'jtm2', 'jtr') THEN RAISE EXCEPTION 'Jenis pekerjaan % tidak dikenal.', p_kunci; END IF;
  IF COALESCE(p_bulan, 0) NOT BETWEEN 1 AND 24 THEN RAISE EXCEPTION 'Siklus 1–24 bulan.'; END IF;
  INSERT INTO public.siklus_pekerjaan (kunci, ulp, bulan, updated_at, updated_oleh)
  VALUES (p_kunci, upper(p_ulp), p_bulan, now(), p_oleh)
  ON CONFLICT (kunci, ulp) DO UPDATE SET bulan = EXCLUDED.bulan, updated_at = now(), updated_oleh = EXCLUDED.updated_oleh;
END $fn$;
REVOKE ALL ON FUNCTION public.simpan_siklus_pekerjaan(TEXT, TEXT, INT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.simpan_siklus_pekerjaan(TEXT, TEXT, INT, TEXT) TO authenticated;

-- Nama lama tetap ada untuk web yang belum diperbarui (pembungkus tipis).
CREATE OR REPLACE FUNCTION public.simpan_perabasan_siklus(p_ulp TEXT, p_bulan INT, p_oleh TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $fn$
  SELECT public.simpan_siklus_pekerjaan('perabasan', p_ulp, p_bulan, p_oleh);
$fn$;


-- ── 2. Riwayat JTM ikut warisan — tambalan definisi hidup (butir 23.7) ───────
DO $do$
DECLARE
  src TEXT := pg_get_functiondef('public._riwayat_pekerjaan(text,text)'::regprocedure);
  p1  TEXT := 'SELECT\s+x\.segmen_id::text,\s+upper\(x\.ulp\),\s+x\.wo_item_id,';
  p2  TEXT := 'FROM\s+public\.inspeksi_jtm\s+x\s+LEFT\s+JOIN\s+public\.wo_inspeksi_item\s+it\s+ON\s+it\.id\s*=\s*x\.wo_item_id';
BEGIN
  IF src LIKE '%inspeksi_jtm_milik%' THEN
    RAISE NOTICE '_riwayat_pekerjaan (jtm) sudah ditambal — dilewati';
    RETURN;
  END IF;
  IF regexp_count(src, p1) <> 1 OR regexp_count(src, p2) <> 1 THEN
    RAISE EXCEPTION '_riwayat_pekerjaan jtm: penanda tidak ketemu tepat sekali (p1=%, p2=%) — periksa definisi hidup',
      regexp_count(src, p1), regexp_count(src, p2);
  END IF;
  src := regexp_replace(src, p1, 'SELECT m.segmen_id::text, upper(x.ulp), x.wo_item_id,');
  src := regexp_replace(src, p2,
    'FROM public.inspeksi_jtm_milik m JOIN public.inspeksi_jtm x ON x.id = m.inspeksi_id LEFT JOIN public.wo_inspeksi_item it ON it.id = x.wo_item_id');
  EXECUTE src;
END $do$;


-- ── 3. Kalender JTM / JTR ────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.kalender_pekerjaan(p_kunci TEXT, p_ulp TEXT, p_tahun INT, p_bulan_wo DATE DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  u     TEXT := NULLIF(NULLIF(upper(btrim(COALESCE(p_ulp, ''))), 'SEMUA'), '');
  bw    DATE := COALESCE(date_trunc('month', p_bulan_wo),
                         date_trunc('month', now() AT TIME ZONE 'Asia/Makassar') + interval '1 month')::date;
  jtm   BOOLEAN := p_kunci IN ('jtm', 'jtm2');
  hasil JSONB;
BEGIN
  IF p_kunci NOT IN ('jtm', 'jtm2', 'jtr') THEN RAISE EXCEPTION 'Kalender % tidak dikenal.', p_kunci; END IF;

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
    WHERE NOT jtm AND (u IS NULL OR upper(g.ulp) = u)
      AND NOT EXISTS (SELECT 1 FROM public.gardu_khusus k
                      WHERE upper(k.kode) = upper(g.gardu_kode) AND upper(k.ulp) = upper(g.ulp))
  ),
  r AS (SELECT * FROM public._riwayat_pekerjaan(p_kunci, u)),
  agg AS (
    SELECT r.objek,
      max(r.dasar) FILTER (WHERE r.selesai) AS terakhir,
      jsonb_agg(DISTINCT extract(month FROM r.dasar)::int)
        FILTER (WHERE r.selesai AND extract(year FROM r.dasar) = p_tahun) AS kerja,
      jsonb_agg(DISTINCT extract(month FROM r.tgl_wo)::int)
        FILTER (WHERE NOT r.selesai AND extract(year FROM r.tgl_wo) = p_tahun) AS wo,
      (array_agg(COALESCE(r.wo_nama, 'inspeksi di luar WO') ORDER BY r.tgl_wo DESC NULLS LAST)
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
    'siklus', COALESCE((SELECT jsonb_object_agg(s.ulp, s.bulan) FROM public.siklus_pekerjaan s WHERE s.kunci = p_kunci), '{}'::jsonb),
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
--   SELECT * FROM public.perabasan_siklus;                                       -- isi lama utuh
--   SELECT jsonb_array_length(public.kalender_pekerjaan('jtm', 'AMPENAN', 2026)->'segmen');
--   SELECT jsonb_array_length(public.kalender_pekerjaan('jtr', 'AMPENAN', 2026)->'segmen');
--   EXPLAIN ANALYZE SELECT public.kalender_pekerjaan('jtr', NULL, 2026);
