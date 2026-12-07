-- =============================================================================
-- Temuan JTM timeout (7 Des 2026) — dua indeks, TANPA mengubah view/RPC/web/HP.
--
-- EXPLAIN ANALYZE `jtm_temuan WHERE ulp = 'AMPENAN'` (2.205 temuan) = 5,4 dtk:
--   • 3,9 dtk — baca kondisi_tiang_terakhir: ±4.000 baris temuan tersebar di
--     ±419 ribu baris → 3.314 halaman dibaca dari DISK, ULP lain baru dibuang
--     setelah dibaca.
--   • 1,2 dtk — kategori_temuan di inspeksi_jtm_periksa: 1.028 bacaan disk.
-- Lewat web (RLS + JSON) melewati batas 8 dtk saat data tidak di memori.
--
-- Perbaikan: indeks yang memuat SEMUA kolom yang dibaca view (index-only scan),
-- jadi tabelnya tidak perlu disentuh.
--
-- ⚠ CARA MENJALANKAN: `CONCURRENTLY` dan `VACUUM` TIDAK boleh di dalam
-- transaksi. Di Supabase SQL Editor, jalankan SATU PERINTAH SEKALIGUS
-- (blok perintahnya, lalu Run) — langkah 1, 2, 3, 4 berurutan. Tabel tidak
-- dikunci; HP tetap bisa mengirim inspeksi selama indeks dibuat.
-- Aman dijalankan ulang (IF NOT EXISTS).
-- =============================================================================


-- ── 1. Kondisi tiang: indeks lengkap (±40–80 MB) ─────────────────────────────
-- Kunci (item_kode, nilai, ulp): view bergabung dari jtm_opsi_ref lewat
-- (item_kode, nilai), lalu ULP ikut jadi syarat indeks — berlaku untuk satu
-- ULP maupun semua ULP. INCLUDE = kolom yang dibaca view (subkueri k).
CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_kondisi_tiang_temuan
  ON public.kondisi_tiang_terakhir (item_kode, nilai, ulp)
  INCLUDE (tiang_id, bagian, sirkit_segmen_id, catatan, foto_url, tgl, inspeksi_id);


-- ── 2. Kategori temuan: indeks kecil, hanya baris yang berkategori ───────────
CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_periksa_jtm_kategori
  ON public.inspeksi_jtm_periksa (titik_id, item_kode, bagian)
  INCLUDE (sirkit_segmen_id, kategori_temuan)
  WHERE kategori_temuan IS NOT NULL;


-- ── 3. Peta visibilitas + statistik ──────────────────────────────────────────
-- Index-only scan hanya melewati tabel untuk halaman yang ditandai "semua
-- terlihat" oleh VACUUM. Sesudah ini autovacuum yang menjaganya.
VACUUM (ANALYZE) public.kondisi_tiang_terakhir;

-- ── 4. ──
VACUUM (ANALYZE) public.inspeksi_jtm_periksa;


-- ── Periksa ──────────────────────────────────────────────────────────────────
-- Indeks jadi & sah (indisvalid = true; kalau false → DROP INDEX lalu ulangi):
--   SELECT c.relname, i.indisvalid, pg_size_pretty(pg_relation_size(c.oid))
--   FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
--   WHERE c.relname IN ('ix_kondisi_tiang_temuan', 'ix_periksa_jtm_kategori');
--
-- Bandingkan dengan 5,4 dtk sebelumnya. Yang dicari di rencana:
-- "Index Only Scan using ix_kondisi_tiang_temuan" dan
-- "Index Only Scan using ix_periksa_jtm_kategori", "Heap Fetches" kecil.
--   EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM public.jtm_temuan WHERE ulp = 'AMPENAN';
--
-- Batal (kalau perlu):
--   DROP INDEX CONCURRENTLY IF EXISTS public.ix_kondisi_tiang_temuan;
--   DROP INDEX CONCURRENTLY IF EXISTS public.ix_periksa_jtm_kategori;
