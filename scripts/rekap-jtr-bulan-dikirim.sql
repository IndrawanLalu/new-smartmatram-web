-- =============================================================================
-- Rekap Kinerja: realisasi Inspeksi JTR = bulan DIKIRIM (tgl_selesai), bukan
-- bulan mulai dikerjakan (30 Nov 2026). Idempoten.
--
-- Inspeksi JTR dibuat di server saat MULAI dikerjakan (status 'Dalam
-- Proses'), jadi created_at = tanggal mulai. _rekap_kinerja_inti menghitung
-- JTR dari created_at → AM003 (mulai 1 Okt, selesai 3 Nov, 0,681 km) masuk
-- Oktober, padahal belum selesai di Oktober; PRO NTB & Realisasi Harian
-- memakai tgl_selesai (November) → Rekap 145,32 vs PRO NTB 146 km.
-- Kini sama dengan JTM ("bulan realisasi = bulan DIKIRIM") dan dengan
-- realisasi_rentang: COALESCE(tgl_selesai, tgl_mulai, tanggal dibuat WITA).
--
-- Ditambal pada definisi YANG SEDANG BERLAKU (pg_get_functiondef), bukan
-- disalin dari berkas — hanya satu baris saringan JTR yang diganti. Gagal
-- dengan jelas bila baris itu tidak ditemukan tepat satu kali.
-- =============================================================================

DO $do$
DECLARE
  def  TEXT;
  lama TEXT := 'WHERE r.created_at >= t_awal AND r.created_at < t_akhr';
  baru TEXT := 'WHERE COALESCE(r.tgl_selesai, r.tgl_mulai, (r.created_at AT TIME ZONE ''Asia/Makassar'')::date) >= d_awal'
            || E'\n    AND COALESCE(r.tgl_selesai, r.tgl_mulai, (r.created_at AT TIME ZONE ''Asia/Makassar'')::date) < d_akhr'
            || '  -- ★ bulan DIKIRIM (rekap-jtr-bulan-dikirim.sql)';
  n    INT;
BEGIN
  SELECT replace(pg_get_functiondef('public._rekap_kinerja_inti(text,integer,integer)'::regprocedure), E'\r\n', E'\n') INTO def;
  IF position('rekap-jtr-bulan-dikirim.sql' IN def) > 0 THEN
    RAISE NOTICE 'Sudah ditambal — tidak ada yang diubah.';
    RETURN;
  END IF;
  n := (length(def) - length(replace(def, lama, ''))) / length(lama);
  IF n <> 1 THEN
    RAISE EXCEPTION 'Saringan JTR ditemukan % kali (harus 1) — tambalan dibatalkan, tidak ada yang berubah.', n;
  END IF;
  EXECUTE replace(def, lama, baru);
  RAISE NOTICE 'Rekap Kinerja JTR kini memakai bulan dikirim.';
END $do$;


-- ── Periksa ──────────────────────────────────────────────────────────────────
--   SELECT kunci, realisasi, luar_wo FROM rekap_kinerja('AMPENAN', 2026, 11) WHERE kunci = 'jtr';
--   → realisasi + luar WO kini memuat AM003 (0,681 km) di November.
