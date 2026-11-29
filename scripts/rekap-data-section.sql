-- =============================================================================
-- Rekap Data JTM bertingkat Penyulang → Section → Segmen, seperti pohon di
-- /peta (26 Nov 2026). Jalankan SESUDAH rekap-data-simpan.sql. Idempoten.
--
-- Keputusan user 26 Nov: tampil seperti peta; yang tampil = segmen AKTIF yang
-- ADA TIANGNYA, sudah diinspeksi atau belum (belum → angka kosong).
--
-- • rekap_data_jtm_pohon(p_ulp) — baris bertingkat (tingkat = 'penyulang' |
--   'section' | 'segmen' | 'jumlah'). Angka tetap HANYA dari tiang inspeksi
--   Selesai/Diverifikasi, dihitung sama dengan rekap_data_jtm.
--   Baris section dihitung per TIANG (tiang batas dua segmen sekali, gardu
--   sekali) — bukan jumlah baris segmennya.
--   Section rumah segmen = segmen_section_utama (sama dengan peta); segmen yang
--   melewati keypoint membawa teks `lintas` (⚠ di peta).
-- • rekap_data_jtm (dipakai peta, satu penyulang/segmen) TIDAK diubah. Bagian
--   hitung per tiang di bawah salinan dari master-penyulang-cepat.sql — ubah
--   keduanya bersamaan.
-- • Simpanan 5 menit kini diisi dari fungsi ini, dan section yang kotor
--   disusun ulang dulu (seperti peta sebelum menggambar pohon).
-- =============================================================================


-- ── 1. Pohon rekap ──────────────────────────────────────────────────────────
DROP FUNCTION IF EXISTS public.rekap_data_jtm_pohon(TEXT);
CREATE FUNCTION public.rekap_data_jtm_pohon(p_ulp TEXT DEFAULT NULL)
RETURNS TABLE (
  tingkat         TEXT,
  penyulang       TEXT,
  ulp             TEXT,
  section_id      UUID,
  section         TEXT,
  section_urutan  INT,
  segmen_id       UUID,
  segmen          TEXT,
  induk_segmen_id UUID,
  lintas          TEXT,
  kms             NUMERIC,
  tiang           INT,
  ukuran          JSONB,
  jenis           JSONB,
  jenis_tiang     JSONB,
  peralatan       JSONB,
  gardu           INT,
  gardu_kva       NUMERIC,
  gardu_beban_kva NUMERIC
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
WITH m AS (
  SELECT i.id, upper(i.penyulang) AS p, upper(i.ulp) AS u,
         COALESCE(i.tgl_selesai::timestamptz, i.verified_at, i.tgl_mulai::timestamptz) AS w
  FROM inspeksi_jtm i
  WHERE i.status IN ('Selesai', 'Diverifikasi')
    AND i.segmen_id IS NOT NULL
    AND (p_ulp IS NULL OR upper(i.ulp) = upper(p_ulp))
), tk AS (
  SELECT DISTINCT ON (sx.segmen_id, t.tiang_id)
         sx.segmen_id, m.p, m.u, t.tiang_id, t.id AS titik_id
  FROM inspeksi_jtm_titik t
  JOIN m ON m.id = t.inspeksi_id
  JOIN tiang ta ON ta.id = t.tiang_id AND ta.status_hidup = 'aktif'
  JOIN segmen_tiang sx ON sx.tiang_id = t.tiang_id
  JOIN segmen sgx ON sgx.id = sx.segmen_id AND upper(sgx.penyulang) = m.p
  ORDER BY sx.segmen_id, t.tiang_id, m.w DESC NULLS LAST
), nilai AS (
  SELECT DISTINCT ON (tk.segmen_id, tk.tiang_id, pr.item_kode)
         tk.segmen_id, tk.tiang_id, pr.item_kode, pr.nilai
  FROM tk
  JOIN inspeksi_jtm_periksa pr
    ON pr.titik_id = tk.titik_id AND pr.bagian = '-' AND pr.nilai IS NOT NULL
   AND pr.item_kode IN ('ukuran_konduktor', 'jenis_konduktor', 'jenis_tiang')
  LEFT JOIN segmen ss ON ss.id = pr.sirkit_segmen_id
  ORDER BY tk.segmen_id, tk.tiang_id, pr.item_kode,
           CASE WHEN upper(ss.penyulang) = tk.p THEN 0 WHEN ss.id IS NULL THEN 1 ELSE 2 END,
           pr.updated_at DESC
), dasar0 AS (
  SELECT tk.segmen_id, tk.p, tk.u, tk.tiang_id,
         g.panjang_m, n.ukuran, n.jenis,
         CASE WHEN upper(COALESCE(t.penyulang, '')) <> tk.p THEN 'menumpang' ELSE n.jenis_tiang END AS jenis_tiang,
         t.penanda,
         upper(NULLIF(btrim(t.gardu_di_tiang), '')) AS gardu_kode
  FROM tk
  JOIN tiang t ON t.id = tk.tiang_id
  LEFT JOIN (
    SELECT g.tiang_id, si.segmen_id, g.panjang_m
    FROM tiang_gawang_jtm g
    JOIN segmen_tiang si ON si.tiang_id = g.induk_id
  ) g ON g.tiang_id = tk.tiang_id AND g.segmen_id = tk.segmen_id
  LEFT JOIN (
    SELECT segmen_id, tiang_id,
           max(nilai) FILTER (WHERE item_kode = 'ukuran_konduktor') AS ukuran,
           max(nilai) FILTER (WHERE item_kode = 'jenis_konduktor')  AS jenis,
           max(nilai) FILTER (WHERE item_kode = 'jenis_tiang')      AS jenis_tiang
    FROM nilai GROUP BY segmen_id, tiang_id
  ) n ON n.segmen_id = tk.segmen_id AND n.tiang_id = tk.tiang_id
), milik AS MATERIALIZED (
  SELECT v.tiang_id, upper(v.penyulang) AS p, v.hitung FROM jtm_pemilik_penanda v
), dasar AS (
  SELECT d.segmen_id, d.p, d.u, d.tiang_id, d.panjang_m, d.ukuran, d.jenis, d.jenis_tiang,
         CASE WHEN COALESCE(v.hitung, true) THEN d.penanda END AS penanda,
         CASE WHEN COALESCE(v.hitung, true) THEN d.gardu_kode END AS gardu_kode
  FROM dasar0 d
  LEFT JOIN milik v ON v.tiang_id = d.tiang_id AND v.p = d.p
), rumah AS MATERIALIZED (
  -- Section rumah segmen — sama dengan pohon di /peta.
  SELECT u.segmen_id, u.section_id FROM segmen_section_utama u
), semua AS MATERIALIZED (
  -- lv + sk = kunci baris (sk tidak pernah NULL: penyulang & jumlah = uuid nol).
  SELECT 'segmen'::text AS lv, d.segmen_id AS sk, d.p, d.u, d.tiang_id, d.panjang_m,
         d.ukuran, d.jenis, d.jenis_tiang, d.penanda, d.gardu_kode
  FROM dasar d
  UNION ALL
  SELECT * FROM (
    SELECT DISTINCT ON (r.section_id, d.p, d.u, d.tiang_id)
           'section'::text, r.section_id, d.p, d.u, d.tiang_id, d.panjang_m,
           d.ukuran, d.jenis, d.jenis_tiang, d.penanda, d.gardu_kode
    FROM dasar d
    JOIN rumah r ON r.segmen_id = d.segmen_id
    ORDER BY r.section_id, d.p, d.u, d.tiang_id, d.panjang_m DESC NULLS LAST
  ) x
  UNION ALL
  SELECT * FROM (
    SELECT DISTINCT ON (d.p, d.u, d.tiang_id)
           'penyulang'::text, '00000000-0000-0000-0000-000000000000'::uuid, d.p, d.u, d.tiang_id, d.panjang_m,
           d.ukuran, d.jenis, d.jenis_tiang, d.penanda, d.gardu_kode
    FROM dasar d
    ORDER BY d.p, d.u, d.tiang_id, d.panjang_m DESC NULLS LAST
  ) y
  UNION ALL
  SELECT * FROM (
    SELECT DISTINCT ON (d.tiang_id)
           'jumlah'::text, '00000000-0000-0000-0000-000000000000'::uuid, '', '', d.tiang_id, d.panjang_m,
           d.ukuran, d.jenis, d.jenis_tiang, d.penanda, d.gardu_kode
    FROM dasar0 d
    ORDER BY d.tiang_id, (d.jenis_tiang = 'menumpang') NULLS FIRST, d.panjang_m DESC NULLS LAST
  ) z
), pokok AS (
  SELECT s.lv, s.sk, s.p, s.u,
         round((COALESCE(sum(s.panjang_m), 0) / 1000)::numeric, 3) AS kms,
         count(*)::int AS tiang,
         count(DISTINCT s.gardu_kode)::int AS gardu
  FROM semua s
  GROUP BY s.lv, s.sk, s.p, s.u
), gd AS (
  SELECT DISTINCT s.lv, s.sk, s.p, s.u, s.gardu_kode FROM semua s WHERE s.gardu_kode IS NOT NULL
), gd_ulp AS (
  SELECT DISTINCT gardu_kode, u FROM gd WHERE u <> ''
), daya AS (
  SELECT DISTINCT ON (upper(kode)) upper(kode) AS kode, daya FROM gardu ORDER BY upper(kode), daya DESC NULLS LAST
), beban AS (
  SELECT x.gardu_kode, x.u, b.beban_kva
  FROM gd_ulp x
  JOIN LATERAL (
    SELECT p.beban_kva FROM pengukuran_gardu p
     WHERE upper(p.no_gardu) = x.gardu_kode AND upper(p.petugas_unit) = x.u
       AND p.hasil_penyeimbangan_id IS NULL AND p.dikembalikan_at IS NULL
     ORDER BY p.tanggal_pengukuran DESC, p.created_at DESC
     LIMIT 1
  ) b ON true
), beban_kode AS (
  SELECT gardu_kode, max(beban_kva) AS beban_kva FROM beban GROUP BY 1
), kva AS (
  SELECT x.lv, x.sk, x.p, x.u,
         sum(dy.daya)::numeric AS gardu_kva,
         sum(CASE WHEN x.u = '' THEN bk.beban_kva ELSE bb.beban_kva END)::numeric AS gardu_beban_kva
  FROM gd x
  LEFT JOIN daya dy ON dy.kode = x.gardu_kode
  LEFT JOIN beban bb ON bb.gardu_kode = x.gardu_kode AND bb.u = x.u
  LEFT JOIN beban_kode bk ON bk.gardu_kode = x.gardu_kode
  GROUP BY x.lv, x.sk, x.p, x.u
), km_per AS (
  SELECT lv, sk, p, u, 'ukuran' AS dim, COALESCE(ukuran, '-') AS k, sum(panjang_m) AS v
  FROM semua WHERE panjang_m IS NOT NULL GROUP BY 1, 2, 3, 4, 6
  UNION ALL
  SELECT lv, sk, p, u, 'jenis', COALESCE(jenis, '-'), sum(panjang_m)
  FROM semua WHERE panjang_m IS NOT NULL GROUP BY 1, 2, 3, 4, 6
), n_per AS (
  SELECT lv, sk, p, u, 'jenis_tiang' AS dim, COALESCE(jenis_tiang, '-') AS k, count(*) AS v
  FROM semua GROUP BY 1, 2, 3, 4, 6
  UNION ALL
  SELECT lv, sk, p, u, 'peralatan', lower(penanda), count(*)
  FROM semua WHERE penanda IS NOT NULL AND lower(penanda) <> 'gardu' GROUP BY 1, 2, 3, 4, 6
), obj AS (
  SELECT lv, sk, p, u, dim, jsonb_object_agg(k, round((v / 1000)::numeric, 3)) AS isi
  FROM km_per GROUP BY 1, 2, 3, 4, 5
  UNION ALL
  SELECT lv, sk, p, u, dim, jsonb_object_agg(k, v)
  FROM n_per GROUP BY 1, 2, 3, 4, 5
), objp AS (
  SELECT lv, sk, p, u, jsonb_object_agg(dim, isi) AS d FROM obj GROUP BY 1, 2, 3, 4
), seg AS (
  -- Kerangka: segmen AKTIF yang ada tiangnya (= pohon di peta), diinspeksi atau belum.
  SELECT s.id, upper(s.penyulang) AS p, upper(s.ulp) AS u
  FROM segmen s
  WHERE s.status = 'aktif'
    AND (p_ulp IS NULL OR upper(s.ulp) = upper(p_ulp))
    AND EXISTS (SELECT 1 FROM segmen_tiang st WHERE st.segmen_id = s.id)
), sec AS (
  SELECT sc.id, upper(sc.penyulang) AS p, upper(sc.ulp) AS u
  FROM section sc
  WHERE (p_ulp IS NULL OR upper(sc.ulp) = upper(p_ulp))
), kunci AS (
  SELECT 'segmen'::text AS lv, id AS sk, p, u FROM seg
  UNION SELECT 'section', id, p, u FROM sec
  UNION SELECT 'penyulang', '00000000-0000-0000-0000-000000000000'::uuid, p, u FROM seg
  UNION SELECT 'penyulang', '00000000-0000-0000-0000-000000000000'::uuid, p, u FROM sec
  UNION SELECT 'jumlah', '00000000-0000-0000-0000-000000000000'::uuid, '', ''
  -- Baris hasil inspeksi; baris segmen hanya untuk segmen yang masih aktif.
  UNION SELECT k.lv, k.sk, k.p, k.u FROM pokok k
         WHERE k.lv <> 'segmen' OR EXISTS (SELECT 1 FROM segmen s WHERE s.id = k.sk AND s.status = 'aktif')
), lintas AS MATERIALIZED (
  SELECT l.segmen_id, l.section FROM segmen_lintas_section l
), baris AS (
  SELECT k.*,
         CASE k.lv WHEN 'section' THEN k.sk WHEN 'segmen' THEN rm.section_id END AS sid
  FROM kunci k
  LEFT JOIN rumah rm ON k.lv = 'segmen' AND rm.segmen_id = k.sk
)
SELECT
  b.lv,
  COALESCE(pr.penyulang, b.p),
  b.u,
  b.sid,
  sx.nama,
  sx.urutan,
  CASE WHEN b.lv = 'segmen' THEN b.sk END,
  sg.nama,
  sg.induk_segmen_id,
  li.section,
  COALESCE(k.kms, 0),
  COALESCE(k.tiang, 0),
  COALESCE(o.d->'ukuran', '{}'),
  COALESCE(o.d->'jenis', '{}'),
  COALESCE(o.d->'jenis_tiang', '{}'),
  COALESCE(o.d->'peralatan', '{}'),
  COALESCE(k.gardu, 0),
  COALESCE(kv.gardu_kva, 0),
  COALESCE(kv.gardu_beban_kva, 0)
FROM baris b
LEFT JOIN pokok k ON k.lv = b.lv AND k.sk = b.sk AND k.p = b.p AND k.u = b.u
LEFT JOIN objp o  ON o.lv = b.lv AND o.sk = b.sk AND o.p = b.p AND o.u = b.u
LEFT JOIN kva kv  ON kv.lv = b.lv AND kv.sk = b.sk AND kv.p = b.p AND kv.u = b.u
LEFT JOIN segmen sg  ON b.lv = 'segmen' AND sg.id = b.sk
LEFT JOIN section sx ON sx.id = b.sid
LEFT JOIN lintas li  ON b.lv = 'segmen' AND li.segmen_id = b.sk
LEFT JOIN LATERAL (
  SELECT r.penyulang FROM penyulang_ref r WHERE upper(r.penyulang) = b.p LIMIT 1
) pr ON b.p <> ''
ORDER BY b.u, b.p, sx.urutan NULLS LAST, sx.nama, b.lv, sg.nama
$$;

REVOKE ALL ON FUNCTION public.rekap_data_jtm_pohon(TEXT) FROM PUBLIC, anon, authenticated;
COMMENT ON FUNCTION public.rekap_data_jtm_pohon(TEXT) IS
  'Rekap Data JTM bertingkat penyulang → section → segmen (segmen aktif bertiang, diinspeksi atau belum). Hanya dibaca penyegaran simpanan (rekap-data-section.sql).';


-- ── 2. Penyegaran simpanan dari pohon ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.segarkan_rekap_data_jtm()
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_l   TEXT;
  v_n   INT := 0;
  v_t0  TIMESTAMPTZ;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtext('segarkan_rekap_data_jtm')) THEN
    RETURN -1;                                   -- putaran sebelumnya masih jalan
  END IF;

  -- Section yang kotor (tiang berubah) disusun ulang dulu, seperti peta.
  -- Gagal = section lama tetap dipakai, rekap tetap disegarkan.
  BEGIN
    PERFORM public.segarkan_section_kotor(NULL, 1000);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'segarkan_section_kotor gagal: %', SQLERRM;
  END;

  FOR v_l IN
    SELECT '' UNION
    SELECT upper(btrim(ulp)) FROM public.inspeksi_jtm WHERE NULLIF(btrim(ulp), '') IS NOT NULL UNION
    SELECT upper(btrim(ulp)) FROM public.segmen WHERE NULLIF(btrim(ulp), '') IS NOT NULL UNION
    SELECT upper(btrim(ulp)) FROM public.penyulang_ref WHERE NULLIF(btrim(ulp), '') IS NOT NULL
  LOOP
    v_t0 := clock_timestamp();
    DELETE FROM public.rekap_data_jtm_simpan WHERE lingkup = v_l;
    INSERT INTO public.rekap_data_jtm_simpan (lingkup, urut, baris)
    SELECT v_l, r.n::int, to_jsonb(r) - 'n'
    FROM public.rekap_data_jtm_pohon(NULLIF(v_l, '')) WITH ORDINALITY AS r(
      tingkat, penyulang, ulp, section_id, section, section_urutan, segmen_id, segmen,
      induk_segmen_id, lintas, kms, tiang, ukuran, jenis, jenis_tiang, peralatan,
      gardu, gardu_kva, gardu_beban_kva, n);

    INSERT INTO public.rekap_data_jtm_simpan_waktu (lingkup, diperbarui, lama_ms)
    VALUES (v_l, now(), (extract(epoch FROM clock_timestamp() - v_t0) * 1000)::int)
    ON CONFLICT (lingkup) DO UPDATE SET diperbarui = EXCLUDED.diperbarui, lama_ms = EXCLUDED.lama_ms;
    v_n := v_n + 1;
  END LOOP;

  DELETE FROM public.rekap_data_jtm_simpan s
   WHERE NOT EXISTS (SELECT 1 FROM public.rekap_data_jtm_simpan_waktu w
                      WHERE w.lingkup = s.lingkup AND w.diperbarui = now());
  DELETE FROM public.rekap_data_jtm_simpan_waktu WHERE diperbarui <> now();
  RETURN v_n;
END $fn$;

REVOKE ALL ON FUNCTION public.segarkan_rekap_data_jtm() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';


-- ── Sesudahnya (jalankan TERPISAH) ──────────────────────────────────────────
-- 1) Isi ulang simpanan sekarang (atau tunggu ≤5 menit):
--      SELECT public.segarkan_rekap_data_jtm();
--      SELECT * FROM rekap_data_jtm_simpan_waktu ORDER BY lingkup;
-- 2) Cek TERONG TAWAH — section & segmen urut seperti di peta:
--      SELECT baris->>'tingkat' tingkat, baris->>'section' section, baris->>'segmen' segmen,
--             baris->>'tiang' tiang, baris->>'kms' kms
--        FROM rekap_data_jtm_simpan
--       WHERE lingkup = '' AND upper(baris->>'penyulang') = 'TERONG TAWAH'
--       ORDER BY urut;
-- 3) Baris penyulang harus sama dengan rekap_data_jtm (hasil 0 baris):
--      SELECT r.penyulang, r.ulp, r.kms, r.tiang FROM rekap_data_jtm(NULL) r WHERE r.segmen_id IS NULL AND r.penyulang <> ''
--      EXCEPT
--      SELECT baris->>'penyulang', baris->>'ulp', (baris->>'kms')::numeric, (baris->>'tiang')::int
--        FROM rekap_data_jtm_simpan WHERE lingkup = '' AND baris->>'tingkat' = 'penyulang';
