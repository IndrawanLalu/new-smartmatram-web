-- ════════════════════════════════════════════════════════════════════════════
-- Perbaikan data SEKALI JALAN — Inspeksi Gardu ULP CAKRANEGARA, Desember 2026
-- ════════════════════════════════════════════════════════════════════════════
-- Masalah: WO Inspeksi Gardu Desember Cakranegara dibuat lewat TEMPELAN EXCEL
-- (wo_manual igardu1 = 163 gardu, igardu2 = 61 gardu). HP hanya membaca WO
-- aplikasi (wo_igardu), jadi Tier 1 tidak muncul di HP dan semua kunjungan
-- masuk "di luar WO"; Rekap Kinerja menghitung realisasi 0.
--
-- Yang dilakukan (satu blok, semua-atau-tidak sama sekali):
--   1. Cadangan tempelan igardu1/igardu2 Cakranegara Des 2026 ke dua tabel
--      _cadangan_wo_manual_igardu_cakra_202612 / _item_.
--   2. Tier 1: terbitkan WO aplikasi baru berisi 163 gardu tempelan (lewat
--      _igardu_isi_wo, fungsi yang sama dengan tombol Terbitkan WO di web).
--   3. Tier 2: gardu tempelan yang belum ada DITAMBAHKAN ke WO aplikasi yang
--      sudah ada ("TIER 2 DESEMBER"); yang sudah ada dibiarkan (gabung).
--   4. Kunjungan Desember yang terkirim (Selesai/Diverifikasi) tanpa WO dan
--      gardunya ada di WO itu → disambungkan (wo_item_id). Yang Diverifikasi →
--      item WO jadi 'Selesai' (sama dengan verifikasi_inspeksi_gardu).
--   5. Tempelan igardu1/igardu2 Cakranegara Des 2026 dihapus, supaya Rekap
--      Kinerja, surat WO dan HP memakai WO aplikasi yang sama.
--
-- Pengaman: blok BERHENTI dan TIDAK MENGUBAH APA PUN bila
--   - tempelan tidak ditemukan / sudah ada yang dicentang,
--   - WO aplikasi Tier 1 Cakranegara Desember sudah ada (cegah dobel),
--   - WO Tier 2 yang dituju bukan yang diharapkan / bukan 'Terbit',
--   - ada gardu tempelan yang dilewati karena sebab lain selain "sudah ada",
--   - jumlah kunjungan yang tersambung tidak sama dengan yang dihitung.
--
-- Cara pakai di Supabase SQL Editor:
--   A. Jalankan BAGIAN A (pratinjau, hanya membaca). Periksa angkanya.
--   B. Jalankan BAGIAN B (perbaikan). Hasil akhir tampil di BAGIAN C.
-- ════════════════════════════════════════════════════════════════════════════


-- ── BAGIAN A — PRATINJAU (hanya membaca) ─────────────────────────────────────
WITH tempel AS (
  SELECT m.jenis, right(m.jenis, 1) AS tier, i.objek, i.selesai_tgl
  FROM public.wo_manual m JOIN public.wo_manual_item i ON i.wo_id = m.id
  WHERE m.ulp = 'CAKRANEGARA' AND m.tahun = 2026 AND m.bulan = 12 AND m.jenis IN ('igardu1', 'igardu2')
), kunjungan AS (
  SELECT x.tier, x.gardu_kode
  FROM public.inspeksi_gardu x
  WHERE x.ulp = 'CAKRANEGARA' AND x.wo_item_id IS NULL
    AND x.status IN ('Selesai', 'Diverifikasi')
    AND x.tgl >= timestamptz '2026-12-01 00:00+08' AND x.tgl < timestamptz '2027-01-01 00:00+08'
)
SELECT t.tier,
  (SELECT count(*) FROM tempel p WHERE p.tier = t.tier)                                   AS gardu_tempelan,
  (SELECT count(*) FROM tempel p WHERE p.tier = t.tier AND p.selesai_tgl IS NOT NULL)     AS sudah_dicentang_harus_0,
  (SELECT count(*) FROM public.wo_igardu_item i JOIN public.wo_igardu w ON w.id = i.wo_id
    WHERE w.ulp = 'CAKRANEGARA' AND w.tier = t.tier AND w.tgl_wo = '2026-12-01' AND w.status <> 'Dibatalkan'
      AND i.status <> 'Dibatalkan')                                                       AS item_wo_aplikasi_sekarang,
  (SELECT count(*) FROM kunjungan k WHERE k.tier = t.tier)                                AS kunjungan_di_luar_wo,
  (SELECT count(*) FROM kunjungan k WHERE k.tier = t.tier
     AND EXISTS (SELECT 1 FROM tempel p WHERE p.tier = k.tier AND upper(btrim(p.objek)) = upper(k.gardu_kode))
  )                                                                                       AS akan_tersambung_kira2
FROM (VALUES ('1'), ('2')) t(tier);


-- ── BAGIAN B — PERBAIKAN ─────────────────────────────────────────────────────
DO $perbaikan$
DECLARE
  c_ulp    CONSTANT TEXT := 'CAKRANEGARA';
  c_tgl_wo CONSTANT DATE := '2026-12-01';
  c_awal   CONSTANT TIMESTAMPTZ := '2026-12-01 00:00+08';
  c_akhir  CONSTANT TIMESTAMPTZ := '2027-01-01 00:00+08';
  c_wo_t2  CONSTANT UUID := '954c59f2-c15c-42f5-9da1-242960ba033b';   -- "TIER 2 DESEMBER"
  m1  public.wo_manual;
  m2  public.wo_manual;
  w2  public.wo_igardu;
  wo1 UUID;
  kode1 TEXT[];
  kode2 TEXT[];
  h1 JSONB;
  h2 JSONB;
  n_sudah_t2 INT;
  n_harap INT;
  n_sambung INT;
  n_selesai INT;
  n_hapus INT;
BEGIN
  -- ── Pemeriksaan awal ──
  SELECT * INTO m1 FROM public.wo_manual
   WHERE ulp = c_ulp AND tahun = 2026 AND bulan = 12 AND jenis = 'igardu1' FOR UPDATE;
  SELECT * INTO m2 FROM public.wo_manual
   WHERE ulp = c_ulp AND tahun = 2026 AND bulan = 12 AND jenis = 'igardu2' FOR UPDATE;
  IF m1.id IS NULL OR m2.id IS NULL THEN
    RAISE EXCEPTION 'Tempelan igardu1/igardu2 Cakranegara Des 2026 tidak ditemukan — sudah diperbaiki? Tidak ada yang diubah.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.wo_manual_item WHERE wo_id IN (m1.id, m2.id) AND selesai_tgl IS NOT NULL) THEN
    RAISE EXCEPTION 'Ada gardu tempelan yang sudah dicentang di web — hentikan, laporkan dulu. Tidak ada yang diubah.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.wo_igardu
              WHERE ulp = c_ulp AND tier = '1' AND tgl_wo = c_tgl_wo AND status <> 'Dibatalkan') THEN
    RAISE EXCEPTION 'WO aplikasi Tier 1 Cakranegara Desember sudah ada — dicegah dobel. Tidak ada yang diubah.';
  END IF;
  SELECT * INTO w2 FROM public.wo_igardu WHERE id = c_wo_t2 FOR UPDATE;
  IF w2.id IS NULL OR w2.ulp <> c_ulp OR w2.tier <> '2' OR w2.tgl_wo <> c_tgl_wo OR w2.status <> 'Terbit' THEN
    RAISE EXCEPTION 'WO Tier 2 yang dituju (%) tidak sesuai harapan. Tidak ada yang diubah.', c_wo_t2;
  END IF;

  -- ── 1. Cadangan ──
  -- DDL tidak menerima variabel PL/pgSQL langsung → EXECUTE dengan literal.
  EXECUTE format('CREATE TABLE public._cadangan_wo_manual_igardu_cakra_202612 AS
                    SELECT * FROM public.wo_manual WHERE id IN (%L, %L)', m1.id, m2.id);
  EXECUTE format('CREATE TABLE public._cadangan_wo_manual_item_igardu_cakra_202612 AS
                    SELECT * FROM public.wo_manual_item WHERE wo_id IN (%L, %L)', m1.id, m2.id);
  -- Tabel cadangan jangan terbaca lewat API (kunci anon).
  ALTER TABLE public._cadangan_wo_manual_igardu_cakra_202612 ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public._cadangan_wo_manual_item_igardu_cakra_202612 ENABLE ROW LEVEL SECURITY;

  SELECT array_agg(btrim(objek) ORDER BY urutan, objek) INTO kode1 FROM public.wo_manual_item WHERE wo_id = m1.id;
  SELECT array_agg(btrim(objek) ORDER BY urutan, objek) INTO kode2 FROM public.wo_manual_item WHERE wo_id = m2.id;
  -- Daftar kosong membuat cardinality() NULL dan pemeriksaan di bawah lolos diam-diam.
  IF COALESCE(cardinality(kode1), 0) = 0 OR COALESCE(cardinality(kode2), 0) = 0 THEN
    RAISE EXCEPTION 'Tempelan Tier 1/Tier 2 kosong. Tidak ada yang diubah.';
  END IF;

  -- ── 2. Tier 1: WO aplikasi baru ──
  INSERT INTO public.wo_igardu (ulp, tier, nama, tgl_wo, target, created_by, created_oleh)
  VALUES (c_ulp, '1', 'INSPEKSI GARDU TIER 1 DESEMBER 2026', c_tgl_wo, cardinality(kode1), m1.oleh_uid, m1.oleh)
  RETURNING id INTO wo1;
  h1 := public._igardu_isi_wo(wo1, kode1, '{}'::jsonb);
  IF (h1->>'item')::int <> cardinality(kode1) OR jsonb_array_length(h1->'dilewati') <> 0 THEN
    RAISE EXCEPTION 'Tier 1: hanya % dari % gardu masuk, dilewati: %. Tidak ada yang diubah.',
      h1->>'item', cardinality(kode1), h1->'dilewati';
  END IF;

  -- ── 3. Tier 2: tambahkan yang belum ada ke WO yang sudah ada ──
  SELECT count(*) INTO n_sudah_t2 FROM unnest(kode2) k
   WHERE EXISTS (SELECT 1 FROM public.wo_igardu_item i
                  WHERE i.wo_id = c_wo_t2 AND i.status = 'Terbuka' AND upper(i.gardu_kode) = upper(k));
  h2 := public._igardu_isi_wo(c_wo_t2, kode2, '{}'::jsonb);
  IF (h2->>'item')::int + n_sudah_t2 <> cardinality(kode2)
     OR jsonb_array_length(h2->'dilewati') <> n_sudah_t2
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(h2->'dilewati') d
                 WHERE d->>'sebab' NOT LIKE 'Masih terbuka di WO%') THEN
    RAISE EXCEPTION 'Tier 2: masuk %, sudah ada %, dari % gardu; dilewati: %. Tidak ada yang diubah.',
      h2->>'item', n_sudah_t2, cardinality(kode2), h2->'dilewati';
  END IF;
  UPDATE public.wo_igardu SET
    target = (SELECT count(*) FROM public.wo_igardu_item WHERE wo_id = c_wo_t2 AND status <> 'Dibatalkan'),
    updated_at = now()
  WHERE id = c_wo_t2;

  -- ── 4. Sambungkan kunjungan Desember ke item WO ──
  SELECT count(*) INTO n_harap
  FROM public.inspeksi_gardu x
  JOIN public.wo_igardu_item i
    ON i.wo_id IN (wo1, c_wo_t2) AND i.status = 'Terbuka'
   AND i.tier = x.tier AND i.ulp = x.ulp AND i.gardu_kode = x.gardu_kode
  WHERE x.ulp = c_ulp AND x.wo_item_id IS NULL AND x.status IN ('Selesai', 'Diverifikasi')
    AND x.tgl >= c_awal AND x.tgl < c_akhir;

  -- Satu gardu dikunjungi dua kali → dua kunjungan ke satu item; tolak, periksa manual.
  IF EXISTS (
    SELECT 1 FROM public.inspeksi_gardu x
    JOIN public.wo_igardu_item i
      ON i.wo_id IN (wo1, c_wo_t2) AND i.status = 'Terbuka'
     AND i.tier = x.tier AND i.ulp = x.ulp AND i.gardu_kode = x.gardu_kode
    WHERE x.ulp = c_ulp AND x.wo_item_id IS NULL AND x.status IN ('Selesai', 'Diverifikasi')
      AND x.tgl >= c_awal AND x.tgl < c_akhir
    GROUP BY i.id HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Ada gardu yang dikunjungi lebih dari sekali — perlu diperiksa manual. Tidak ada yang diubah.';
  END IF;

  UPDATE public.inspeksi_gardu x SET wo_item_id = i.id
  FROM public.wo_igardu_item i
  WHERE i.wo_id IN (wo1, c_wo_t2) AND i.status = 'Terbuka'
    AND i.tier = x.tier AND i.ulp = x.ulp AND i.gardu_kode = x.gardu_kode
    AND x.ulp = c_ulp AND x.wo_item_id IS NULL AND x.status IN ('Selesai', 'Diverifikasi')
    AND x.tgl >= c_awal AND x.tgl < c_akhir;
  GET DIAGNOSTICS n_sambung = ROW_COUNT;
  IF n_sambung <> n_harap THEN
    RAISE EXCEPTION 'Kunjungan tersambung % ≠ dihitung %. Tidak ada yang diubah.', n_sambung, n_harap;
  END IF;

  -- Kunjungan yang sudah Diverifikasi → item WO Selesai (seperti verifikasi biasa).
  UPDATE public.wo_igardu_item i SET status = 'Selesai', updated_at = now()
  WHERE i.wo_id IN (wo1, c_wo_t2) AND i.status = 'Terbuka'
    AND EXISTS (SELECT 1 FROM public.inspeksi_gardu x WHERE x.wo_item_id = i.id AND x.status = 'Diverifikasi');
  GET DIAGNOSTICS n_selesai = ROW_COUNT;

  -- ── 5. Hapus tempelan (item ikut terhapus: ON DELETE CASCADE) ──
  DELETE FROM public.wo_manual WHERE id IN (m1.id, m2.id);
  GET DIAGNOSTICS n_hapus = ROW_COUNT;
  IF n_hapus <> 2 THEN
    RAISE EXCEPTION 'Hapus tempelan % baris, seharusnya 2. Tidak ada yang diubah.', n_hapus;
  END IF;

  -- ── Catatan riwayat ──
  INSERT INTO public.master_audit (entitas, entitas_kode, ulp, field, nilai_lama, nilai_baru, aksi, oleh_uid, oleh_nama)
  VALUES ('wo_igardu', 'Desember 2026', c_ulp, 'pindah_tempelan',
          jsonb_build_object('wo_manual_igardu1', m1.id, 'wo_manual_igardu2', m2.id,
                             'gardu_t1', cardinality(kode1), 'gardu_t2', cardinality(kode2)),
          jsonb_build_object('wo_t1', wo1, 'item_t1', h1->'item', 'wo_t2', c_wo_t2, 'tambah_t2', h2->'item',
                             'kunjungan_tersambung', n_sambung, 'item_selesai', n_selesai,
                             'cadangan', '_cadangan_wo_manual_igardu_cakra_202612'),
          'sunting_admin', NULL, 'Perbaikan data (tempelan → WO aplikasi)');

  RAISE NOTICE 'Selesai: WO T1 % (% gardu), T2 +% gardu, % kunjungan tersambung, % item Selesai.',
    wo1, h1->>'item', h2->>'item', n_sambung, n_selesai;
END $perbaikan$;


-- ── BAGIAN C — HASIL (hanya membaca) ─────────────────────────────────────────
-- Harapan: igardu1 wo_terbit 163, realisasi ≈ jumlah "akan_tersambung" di
-- Bagian A, luar_wo = sisanya (gardu yang tidak ada di tempelan).
SELECT * FROM public.rekap_kinerja('CAKRANEGARA', 2026, 12) WHERE kunci IN ('igardu1', 'igardu2');
