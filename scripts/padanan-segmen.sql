-- =============================================================================
-- K2 Padankan segmen (1 Des 2026) — rencana-kalender-pekerjaan.md
-- Jalankan SESUDAH kalender-perabasan-sumber.sql & jtm-pecah-riwayat.sql.
-- Idempoten.
--
-- Satu jalur bisa tercatat dua kali: segmen impor/tempelan TANPA titik dan
-- segmen hasil penitikan. Padankan = segmen lama (tanpa titik) DIGANTIKAN
-- segmen yang sudah dititik di penyulang yang sama:
--   • segmen lama → status 'nonaktif' (keluar dari Susun WO, kalender, km);
--   • riwayatnya DIWARISKAN lewat segmen_warisan (tabel Pecah/Gabung):
--     pekerjaan yang dibuat sebelum `sejak` dihitung milik pengganti.
--
-- ★ Syarat user: realisasi bulan-bulan sebelumnya TIDAK BOLEH berubah.
--   Rekap Kinerja / realisasi_rentang / lampiran menghitung dari item WO
--   (km tersimpan di item, km JTM dibekukan saat disetujui) tanpa menyaring
--   status segmen. Fungsi ini HANYA mengubah segmen.status + segmen_warisan.
--   Tidak menyentuh segmen_tiang, panjang_manual_km, item WO, inspeksi.
--   Satu-satunya celah (inspeksi JTM Selesai belum disetujui memakai km
--   segmen hidup) ditutup: padanan DITOLAK selama segmen lama masih punya
--   pekerjaan yang belum diverifikasi/disetujui.
-- =============================================================================


-- ── 1. Penanda padanan di segmen_warisan ─────────────────────────────────────
ALTER TABLE public.segmen_warisan
  ADD COLUMN IF NOT EXISTS padanan BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS oleh    TEXT;
CREATE INDEX IF NOT EXISTS segmen_warisan_asal_idx ON public.segmen_warisan (asal_id);


-- ── 2. Item rabas milik segmen: sendiri + warisan (pola inspeksi_jtm_milik) ──
-- Berlaku juga untuk Pecah/Gabung: potongan mewarisi rabas segmen asalnya.
CREATE OR REPLACE VIEW public.perabasan_item_milik AS
SELECT i.segmen_id, i.id AS item_id, true AS sendiri
FROM public.wo_perabasan_item i
UNION ALL
SELECT a.segmen_id, i.id, false
FROM public.segmen_asal a
JOIN public.wo_perabasan_item i ON i.segmen_id = a.asal_id AND i.created_at < a.sampai;
COMMENT ON VIEW public.perabasan_item_milik IS
  'Item WO perabasan per segmen termasuk warisan (Pecah/Gabung/Padanan). sendiri=false = warisan. Bukan untuk realisasi.';
GRANT SELECT ON public.perabasan_item_milik TO authenticated;


-- ── 3. Riwayat perabasan (garansi) ikut warisan — tambalan definisi hidup ────
-- teknisaplikasi.md butir 23.7: tambal definisi hidup, penanda harus ketemu
-- tepat sekali, berhenti bila tidak.
DO $do$
DECLARE
  src TEXT := pg_get_functiondef('public._riwayat_pekerjaan(text,text)'::regprocedure);
  p1  TEXT := 'SELECT\s+i\.segmen_id::text,\s+upper\(i\.ulp\),\s+i\.id,\s+w\.nama,\s+w\.tgl_wo,';
  p2  TEXT := 'FROM\s+public\.wo_perabasan_item\s+i\s+JOIN\s+public\.wo_perabasan\s+w\s+ON\s+w\.id\s*=\s*i\.wo_id';
BEGIN
  IF src LIKE '%perabasan_item_milik%' THEN
    RAISE NOTICE '_riwayat_pekerjaan sudah ditambal — dilewati';
    RETURN;
  END IF;
  IF regexp_count(src, p1) <> 1 OR regexp_count(src, p2) <> 1 THEN
    RAISE EXCEPTION '_riwayat_pekerjaan: penanda tidak ketemu tepat sekali (p1=%, p2=%) — definisi hidup berbeda, periksa dulu',
      regexp_count(src, p1), regexp_count(src, p2);
  END IF;
  src := regexp_replace(src, p1, 'SELECT m.segmen_id::text, upper(i.ulp), i.id, w.nama, w.tgl_wo,');
  src := regexp_replace(src, p2,
    'FROM public.perabasan_item_milik m JOIN public.wo_perabasan_item i ON i.id = m.item_id JOIN public.wo_perabasan w ON w.id = i.wo_id');
  EXECUTE src;
END $do$;


-- ── 4. Kalender: rabas warisan + daftar padanan ──────────────────────────────
-- Salinan kalender-perabasan-sumber.sql; yang berubah ★.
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
    SELECT m.segmen_id,   -- ★ pemilik (sendiri/warisan), bukan i.segmen_id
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
    FROM public.perabasan_item_milik m                                   -- ★
    JOIN public.wo_perabasan_item i ON i.id = m.item_id                  -- ★
    JOIN public.wo_perabasan w ON w.id = i.wo_id
    WHERE i.status <> 'Dibatalkan' AND w.status <> 'Dibatalkan'
      AND m.segmen_id IN (SELECT segmen_id FROM seg)
    GROUP BY m.segmen_id
  ),
  garansi AS (
    SELECT g.objek::uuid AS segmen_id, max(g.garansi_sampai) AS sampai
    FROM (SELECT DISTINCT ulp FROM seg) s, bw,
         LATERAL public.garansi_objek('perabasan', s.ulp, bw.tgl) g
    GROUP BY 1
  ),
  -- ★ Segmen yang sudah digantikan (untuk Batalkan padanan).
  padanan AS (
    SELECT l.id, upper(l.ulp) AS ulp, l.penyulang, l.nama, l.sumber, l.panjang_manual_km AS km,
           min(w.sejak) AS sejak, min(w.oleh) AS oleh, jsonb_agg(b.nama ORDER BY b.nama) AS baru
    FROM public.segmen_warisan w
    JOIN public.segmen l ON l.id = w.asal_id
    JOIN public.segmen b ON b.id = w.segmen_id
    CROSS JOIN u
    WHERE w.padanan AND l.status <> 'aktif' AND (u.ulp IS NULL OR upper(l.ulp) = u.ulp)
    GROUP BY l.id
  )
  SELECT jsonb_build_object(
    'bulan_wo', (SELECT tgl FROM bw),
    'siklus', COALESCE((SELECT jsonb_object_agg(ulp, bulan) FROM public.perabasan_siklus), '{}'::jsonb),
    'padanan', COALESCE((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.ulp, x.penyulang, x.nama) FROM padanan x), '[]'::jsonb),  -- ★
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


-- ── 5. Padankan ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.padankan_segmen(p_lama UUID, p_baru UUID[], p_oleh TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  l      public.segmen%ROWTYPE;
  v_baru UUID[] := ARRAY(SELECT DISTINCT x FROM unnest(p_baru) x WHERE x IS NOT NULL);
  n_ok   INT;
  v      TEXT;
BEGIN
  SELECT * INTO l FROM public.segmen WHERE id = p_lama FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Segmen tidak ditemukan.'; END IF;
  PERFORM public.wajib_boleh_ulp(upper(l.ulp));
  IF l.status <> 'aktif' THEN RAISE EXCEPTION 'Segmen % sudah tidak aktif.', l.nama; END IF;
  IF EXISTS (SELECT 1 FROM public.segmen_tiang WHERE segmen_id = p_lama) THEN
    RAISE EXCEPTION 'Segmen % sudah dititik — yang bisa digantikan hanya segmen tanpa titik.', l.nama;
  END IF;
  IF cardinality(v_baru) = 0 THEN RAISE EXCEPTION 'Pilih minimal satu segmen pengganti.'; END IF;
  IF p_lama = ANY (v_baru) THEN RAISE EXCEPTION 'Segmen tidak bisa menggantikan dirinya sendiri.'; END IF;

  -- Pengganti dikunci baca supaya tidak dinonaktifkan bersamaan.
  SELECT count(*) INTO n_ok FROM (
    SELECT 1 FROM public.segmen b
    WHERE b.id = ANY (v_baru) AND b.status = 'aktif'
      AND upper(b.ulp) = upper(l.ulp) AND upper(b.penyulang) = upper(l.penyulang)
      AND EXISTS (SELECT 1 FROM public.segmen_tiang t WHERE t.segmen_id = b.id)
    FOR SHARE OF b) x;
  IF n_ok <> cardinality(v_baru) THEN
    RAISE EXCEPTION 'Segmen pengganti harus aktif, sudah dititik, dan berada di penyulang % (%).', l.penyulang, upper(l.ulp);
  END IF;

  -- Pekerjaan yang belum final di segmen lama → tolak (realisasinya bisa
  -- masih membaca segmen hidup, dan HP regu masih memegangnya).
  SELECT w.nama INTO v FROM public.wo_perabasan_item i JOIN public.wo_perabasan w ON w.id = i.wo_id
  WHERE i.segmen_id = p_lama AND i.status NOT IN ('Diverifikasi', 'Dibatalkan') AND w.status <> 'Dibatalkan' LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Segmen % masih di % dan belum diverifikasi — selesaikan atau keluarkan dari WO dulu.', l.nama, v;
  END IF;
  IF EXISTS (SELECT 1 FROM public.inspeksi_jtm WHERE segmen_id = p_lama AND status NOT IN ('Diverifikasi', 'Dibatalkan')) THEN
    RAISE EXCEPTION 'Segmen % masih punya inspeksi JTM yang belum disetujui.', l.nama;
  END IF;
  SELECT w.nama INTO v FROM public.wo_inspeksi_item i JOIN public.wo_inspeksi w ON w.id = i.wo_id
  WHERE i.segmen_id = p_lama AND i.status = 'Terbuka' AND w.status <> 'Dibatalkan' LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Segmen % masih di WO inspeksi % yang belum dikerjakan — keluarkan dulu.', l.nama, v;
  END IF;
  IF EXISTS (SELECT 1 FROM public.segmen WHERE induk_segmen_id = p_lama AND status = 'aktif') THEN
    RAISE EXCEPTION 'Segmen % masih menjadi induk segmen lain.', l.nama;
  END IF;

  INSERT INTO public.segmen_warisan (segmen_id, asal_id, sejak, padanan, oleh)
  SELECT b, p_lama, now(), true, p_oleh FROM unnest(v_baru) b
  ON CONFLICT (segmen_id, asal_id) DO NOTHING;

  UPDATE public.segmen SET status = 'nonaktif', updated_at = now() WHERE id = p_lama;

  INSERT INTO public.master_audit (entitas, entitas_kode, ulp, field, nilai_lama, nilai_baru, aksi, oleh_uid, oleh_nama)
  VALUES ('segmen', p_lama::text, upper(l.ulp), 'status', to_jsonb('aktif'::text),
          jsonb_build_object('status', 'nonaktif', 'digantikan', v_baru), 'padankan', auth.uid(), p_oleh);

  RETURN jsonb_build_object('lama', l.nama, 'baru', cardinality(v_baru));
END $fn$;
REVOKE ALL ON FUNCTION public.padankan_segmen(UUID, UUID[], TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.padankan_segmen(UUID, UUID[], TEXT) TO authenticated;


-- ── 6. Batalkan padanan ──────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.batalkan_padanan_segmen(p_lama UUID, p_oleh TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  l public.segmen%ROWTYPE;
  n INT;
BEGIN
  SELECT * INTO l FROM public.segmen WHERE id = p_lama FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Segmen tidak ditemukan.'; END IF;
  PERFORM public.wajib_boleh_ulp(upper(l.ulp));
  IF l.status = 'aktif' THEN RAISE EXCEPTION 'Segmen % masih aktif — tidak ada padanan untuk dibatalkan.', l.nama; END IF;

  DELETE FROM public.segmen_warisan WHERE asal_id = p_lama AND padanan;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN RAISE EXCEPTION 'Segmen % tidak dinonaktifkan lewat padanan.', l.nama; END IF;

  UPDATE public.segmen SET status = 'aktif', updated_at = now() WHERE id = p_lama;

  INSERT INTO public.master_audit (entitas, entitas_kode, ulp, field, nilai_lama, nilai_baru, aksi, oleh_uid, oleh_nama)
  VALUES ('segmen', p_lama::text, upper(l.ulp), 'status', to_jsonb(l.status),
          jsonb_build_object('status', 'aktif'), 'batal_padanan', auth.uid(), p_oleh);

  RETURN jsonb_build_object('lama', l.nama, 'lepas', n);
END $fn$;
REVOKE ALL ON FUNCTION public.batalkan_padanan_segmen(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.batalkan_padanan_segmen(UUID, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ── Periksa ──────────────────────────────────────────────────────────────────
--   SELECT prosrc LIKE '%perabasan_item_milik%' FROM pg_proc WHERE proname = '_riwayat_pekerjaan';  -- true
--   SELECT public.perabasan_kalender('AMPENAN', 2026)->'padanan';                                    -- []
--   EXPLAIN ANALYZE SELECT public.perabasan_kalender(NULL, 2026);
