-- ════════════════════════════════════════════════════════════════════════════
-- Rekap Kinerja Inspeksi Gardu di bulan bertempelan + tutup tempel Excel
-- Inspeksi Gardu (16 Des 2026). Jalankan manual di Supabase SQL Editor.
-- Idempoten: dijalankan dua kali, jalan kedua tidak mengubah apa-apa.
-- ════════════════════════════════════════════════════════════════════════════
-- Masalah: bulan+ULP yang WO Inspeksi Gardu-nya DITEMPEL dari Excel hanya
-- menghitung realisasi dari CENTANG di web; WO aplikasi bulan itu diabaikan.
-- Kunjungan HP ke gardu tempelan tidak terhitung (Tanjung Nov 2026: 147
-- kunjungan, realisasi 0; Cakranegara Des 2026 sebelum perbaikan data).
--
-- 1. `_rekap_kinerja_inti`, bagian Inspeksi Gardu — gardu tempelan dihitung
--    terealisasi bila DICENTANG atau DIKUNJUNGI regu lewat HP di bulan
--    tempelan itu (terkirim, tidak tertahan usulan titik), sekali per gardu.
--    Belum disetujui += yang terealisasi lewat HP tanpa kunjungan Diverifikasi
--    (centang = sudah disetujui, seperti sebelumnya). Kunjungan ke gardu
--    tempelan tidak lagi masuk "di luar WO". Kunjungan yang tertaut WO
--    aplikasi bulan bertempelan (WO itu diabaikan) dan gardunya tidak di
--    tempelan → di luar WO (dulu hilang dari kedua kolom).
--    Bulan tanpa tempelan: TIDAK berubah.
-- 2. `tempel_wo` menolak Inspeksi Gardu (seperti Optimasi): WO-nya disusun di
--    menu Inspeksi Gardu supaya tampil di HP. Menghapus tempelan lama tetap
--    bisa (lewat simpan_wo_manual dengan daftar kosong).
--
-- Bagian lain kedua fungsi tidak disentuh: definisi yang TERPASANG dibaca,
-- satu bagian diganti, dan skrip berhenti tanpa mengubah apa pun bila
-- penandanya tidak ditemukan tepat sekali.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. _rekap_kinerja_inti ───────────────────────────────────────────────────
DO $do$
DECLARE
  def   TEXT;
  awal  TEXT := E'  -- ★★ Inspeksi Gardu Tier 1 & 2 (G4, 27 Okt 2026)';
  akhir TEXT := E'''igardu'' || t.tier, false, true)  AS jadi\n  ) tm;';
  p1    INT;
  p2    INT;
  baru  TEXT := $baru$  -- ★★ Inspeksi Gardu Tier 1 & 2 (G4, 27 Okt 2026) — tempelan Excel + WO
  --    Inspeksi Gardu dari aplikasi. Bulan+ULP yang SUDAH punya tempelan tetap
  --    memakai tempelan; WO aplikasi bulan itu tidak ikut dihitung (tidak ganda).
  --    Realisasi WO aplikasi = gardu WO yang kunjungannya sudah dikirim
  --    (Selesai/Diverifikasi, tidak tertahan usulan titik) — sama dengan
  --    wo_igardu_capaian. Belum disetujui = terkirim tapi belum Diverifikasi.
  -- ★★★★ Realisasi & Belum disetujui = bulan KUNJUNGAN yang terkirim, dari WO
  --      bulan mana pun (tunggakan ikut). WO terbit tetap bulan WO.
  -- ★ (16 Des 2026, rekap-igardu-tempelan.sql) Gardu tempelan terealisasi bila
  --   DICENTANG atau DIKUNJUNGI lewat HP di bulan tempelannya (terkirim, tidak
  --   tertahan), sekali per gardu. Kunjungan ke gardu tempelan bukan "di luar
  --   WO". Kunjungan bertaut WO aplikasi yang diabaikan (bulan bertempelan) dan
  --   gardunya tidak di tempelan = di luar WO.
  RETURN QUERY
  WITH wo_app AS (
    SELECT i.id, i.tier, w.tgl_wo
    FROM public.wo_igardu_item i
    JOIN public.wo_igardu w ON w.id = i.wo_id
    WHERE i.status <> 'Dibatalkan' AND w.status <> 'Dibatalkan'
      AND w.tgl_wo < d_akhr
      AND (u IS NULL OR upper(w.ulp) = u)
      AND NOT EXISTS (SELECT 1 FROM public.wo_manual m
                       WHERE m.jenis = 'igardu' || i.tier
                         AND m.tahun = extract(year FROM w.tgl_wo)::int
                         AND m.bulan = extract(month FROM w.tgl_wo)::int
                         AND m.ulp = upper(w.ulp))
  ), item AS (
    SELECT a.tier FROM wo_app a WHERE a.tgl_wo >= d_awal
  ), kirim AS (
    SELECT a.tier,
           EXISTS (SELECT 1 FROM public.inspeksi_gardu g
                    WHERE g.wo_item_id = a.id AND g.status = 'Diverifikasi') AS disetujui
    FROM wo_app a
    JOIN LATERAL (
      SELECT g.tgl FROM public.inspeksi_gardu g
      WHERE g.wo_item_id = a.id AND g.status IN ('Selesai', 'Diverifikasi')
        AND NOT EXISTS (SELECT 1 FROM public.master_usulan mu
                         WHERE mu.sumber_modul = 'inspeksi_gardu' AND mu.sumber_id = g.id
                           AND mu.status = 'menunggu')
      ORDER BY g.tgl LIMIT 1
    ) g ON true
    WHERE g.tgl >= t_awal AND g.tgl < t_akhr
  ), tpl AS (
    -- Gardu tempelan Inspeksi Gardu periode ini, dengan batas bulan tempelannya (WITA).
    SELECT right(m.jenis, 1) AS tier, m.ulp AS tpl_ulp, upper(btrim(mi.objek)) AS kode,
           mi.selesai_tgl IS NOT NULL AS dicentang,
           make_date(m.tahun, m.bulan, 1)::timestamp AT TIME ZONE 'Asia/Makassar' AS b_awal,
           (make_date(m.tahun, m.bulan, 1) + INTERVAL '1 month')::timestamp AT TIME ZONE 'Asia/Makassar' AS b_akhr
    FROM public.wo_manual m
    JOIN public.wo_manual_item mi ON mi.wo_id = m.id
    WHERE m.jenis IN ('igardu1', 'igardu2')
      AND m.tahun = p_tahun AND (p_bulan = 0 OR m.bulan = p_bulan)
      AND (u IS NULL OR m.ulp = u)
  ), tpl_jadi AS (
    -- Terealisasi lewat HP (bila belum dicentang): kunjungan terkirim, tidak tertahan.
    SELECT p.tier, p.dicentang,
           EXISTS (SELECT 1 FROM public.inspeksi_gardu g
                    WHERE upper(g.ulp) = p.tpl_ulp AND upper(g.gardu_kode) = p.kode AND g.tier = p.tier
                      AND g.status IN ('Selesai', 'Diverifikasi')
                      AND g.tgl >= p.b_awal AND g.tgl < p.b_akhr
                      AND NOT EXISTS (SELECT 1 FROM public.master_usulan mu
                                       WHERE mu.sumber_modul = 'inspeksi_gardu' AND mu.sumber_id = g.id
                                         AND mu.status = 'menunggu')) AS dikunjungi,
           EXISTS (SELECT 1 FROM public.inspeksi_gardu g
                    WHERE upper(g.ulp) = p.tpl_ulp AND upper(g.gardu_kode) = p.kode AND g.tier = p.tier
                      AND g.status = 'Diverifikasi'
                      AND g.tgl >= p.b_awal AND g.tgl < p.b_akhr) AS diverifikasi
    FROM tpl p
  ), luar AS (
    SELECT x.tier, count(*)::numeric AS n
    FROM public.inspeksi_gardu x
    WHERE x.status IN ('Selesai', 'Diverifikasi')
      AND x.tgl >= t_awal AND x.tgl < t_akhr
      AND (u IS NULL OR upper(x.ulp) = u)
      AND (x.wo_item_id IS NULL
           OR EXISTS (SELECT 1 FROM public.wo_igardu_item i
                        JOIN public.wo_igardu w ON w.id = i.wo_id
                        JOIN public.wo_manual m
                          ON m.jenis = 'igardu' || i.tier AND m.ulp = upper(w.ulp)
                         AND m.tahun = extract(year FROM w.tgl_wo)::int
                         AND m.bulan = extract(month FROM w.tgl_wo)::int
                       WHERE i.id = x.wo_item_id))
      AND NOT EXISTS (SELECT 1 FROM tpl p
                       WHERE p.tpl_ulp = upper(x.ulp) AND p.kode = upper(x.gardu_kode) AND p.tier = x.tier
                         AND x.tgl >= p.b_awal AND x.tgl < p.b_akhr)
    GROUP BY x.tier
  )
  SELECT 'igardu' || t.tier,
    -- NULL = belum ada WO sama sekali (tampil "—"), seperti sebelumnya.
    CASE WHEN tm.wo IS NULL AND NOT EXISTS (SELECT 1 FROM item WHERE item.tier = t.tier) THEN NULL
         ELSE COALESCE(tm.wo, 0) + (SELECT count(*) FROM item WHERE item.tier = t.tier) END,
    ((SELECT count(*) FROM tpl_jadi j WHERE j.tier = t.tier AND (j.dicentang OR j.dikunjungi))
      + (SELECT count(*) FROM kirim WHERE kirim.tier = t.tier))::numeric,
    ((SELECT count(*) FILTER (WHERE NOT kirim.disetujui) FROM kirim WHERE kirim.tier = t.tier)
      + (SELECT count(*) FROM tpl_jadi j WHERE j.tier = t.tier AND NOT j.dicentang AND j.dikunjungi AND NOT j.diverifikasi))::numeric,
    COALESCE((SELECT luar.n FROM luar WHERE luar.tier = t.tier), 0)
  FROM (VALUES ('1'), ('2')) t(tier)
  CROSS JOIN LATERAL (
    SELECT public._wo_manual_total(u, p_tahun, p_bulan, 'igardu' || t.tier, false, false) AS wo
  ) tm;$baru$;
BEGIN
  SELECT replace(pg_get_functiondef('public._rekap_kinerja_inti(text, integer, integer)'::regprocedure), E'\r\n', E'\n')
    INTO def;
  IF position('rekap-igardu-tempelan.sql' IN def) > 0 THEN
    RAISE NOTICE '_rekap_kinerja_inti sudah memuat perubahan ini — dilewati.';
    RETURN;
  END IF;
  IF (length(def) - length(replace(def, awal, ''))) / length(awal) <> 1
     OR (length(def) - length(replace(def, akhir, ''))) / length(akhir) <> 1 THEN
    RAISE EXCEPTION '_rekap_kinerja_inti: penanda bagian Inspeksi Gardu tidak ditemukan tepat sekali — skrip dihentikan, tidak ada yang berubah.';
  END IF;
  p1 := position(awal IN def);
  p2 := position(akhir IN def) + length(akhir);
  IF p2 <= p1 THEN
    RAISE EXCEPTION '_rekap_kinerja_inti: urutan penanda terbalik — skrip dihentikan, tidak ada yang berubah.';
  END IF;
  EXECUTE left(def, p1 - 1) || baru || substr(def, p2);
END $do$;

-- ── 2. tempel_wo: Inspeksi Gardu tidak bisa ditempel ─────────────────────────
DO $do$
DECLARE
  def  TEXT;
  lama TEXT := E'    RAISE EXCEPTION ''WO Optimasi Trafo tidak bisa ditempel — WO-nya lahir dari hasil pengukuran.'';\n  END IF;';
  sisip TEXT := E'\n  -- ★ rekap-igardu-tempelan.sql (16 Des 2026): WO Inspeksi Gardu disusun di menu\n'
             || E'  --   Inspeksi Gardu supaya tampil di HP regu; tempelan tidak pernah sampai ke HP.\n'
             || E'  IF p_jenis IN (''igardu1'', ''igardu2'') THEN\n'
             || E'    RAISE EXCEPTION ''WO Inspeksi Gardu tidak bisa ditempel — susun di menu Inspeksi Gardu supaya tampil di HP regu.'';\n'
             || E'  END IF;';
BEGIN
  SELECT replace(pg_get_functiondef('public.tempel_wo(text, integer, integer, text, jsonb, text)'::regprocedure), E'\r\n', E'\n')
    INTO def;
  IF position('rekap-igardu-tempelan.sql' IN def) > 0 THEN
    RAISE NOTICE 'tempel_wo sudah memuat perubahan ini — dilewati.';
    RETURN;
  END IF;
  IF (length(def) - length(replace(def, lama, ''))) / length(lama) <> 1 THEN
    RAISE EXCEPTION 'tempel_wo: penanda tidak ditemukan tepat sekali — skrip dihentikan, tidak ada yang berubah.';
  END IF;
  EXECUTE replace(def, lama, lama || sisip);
END $do$;

-- ── 3. Periksa (hanya membaca) ───────────────────────────────────────────────
-- Harapan: Tanjung Nov igardu1 realisasi ≈ 147 (dulu 0); Cakranegara Des
-- tidak berubah (tempelannya sudah dihapus): igardu1 realisasi 101, luar WO 4.
SELECT 'TANJUNG 2026-11' AS periode, * FROM public.rekap_kinerja('TANJUNG', 2026, 11) WHERE kunci LIKE 'igardu%'
UNION ALL
SELECT 'CAKRANEGARA 2026-12', * FROM public.rekap_kinerja('CAKRANEGARA', 2026, 12) WHERE kunci LIKE 'igardu%';
