-- =============================================================================
-- Rekap Kinerja: realisasi Perabasan ikut yang BELUM diverifikasi (4 Des 2026)
-- Jalankan manual di Supabase SQL Editor. Idempoten.
--
-- Keputusan user 4 Des 2026: realisasi perabasan dihitung walaupun belum
-- diverifikasi, seperti modul lain (Pemeliharaan JTM, Optimasi, dst.):
--   · Realisasi       = km segmen Selesai + Diverifikasi   (dulu: Diverifikasi saja)
--   · Belum disetujui = km segmen Selesai                  (tetap — bagian dari realisasi)
-- Dasar bulan tidak berubah: bulan MULAI DIRABAS (COALESCE(tgl_mulai, tgl_selesai)).
-- SLA ikut, karena dibangun di atas _rekap_kinerja_inti.
--
-- Kenapa DITAMBAL, bukan disalin utuh: _rekap_kinerja_inti sudah disalin ke
-- banyak skrip, dan menyalin ulang dari skrip yang ternyata bukan definisi
-- terakhir akan membatalkan perubahan lain diam-diam. Blok ini mengambil
-- definisi yang SEDANG HIDUP di database, mengganti satu syarat saja, lalu
-- memasangnya kembali. Jalan kedua kali = tidak ada yang diubah.
-- =============================================================================

DO $$
DECLARE
  def  TEXT := pg_get_functiondef('public._rekap_kinerja_inti(text, integer, integer)'::regprocedure);
  -- Syarat realisasi blok 'perabasan' — satu-satunya yang memakai tgl_mulai.
  pola TEXT := $p$WHERE i\.status = 'Diverifikasi'(\s+AND COALESCE\(i\.tgl_mulai, i\.tgl_selesai\) >= d_awal)$p$;
  n    INT;
BEGIN
  SELECT count(*) INTO n FROM regexp_matches(def, pola, 'g');

  IF n = 0 THEN
    IF def LIKE '%i.status IN (''Selesai'', ''Diverifikasi'')%' THEN
      RAISE NOTICE 'Sudah terpasang sebelumnya — tidak ada yang diubah.';
      RETURN;
    END IF;
    RAISE EXCEPTION 'Syarat realisasi perabasan tidak ditemukan di _rekap_kinerja_inti — periksa definisinya dulu.';
  ELSIF n > 1 THEN
    RAISE EXCEPTION 'Syarat realisasi perabasan ditemukan % kali — tidak berani menambal otomatis.', n;
  END IF;

  EXECUTE regexp_replace(def, pola, $r$WHERE i.status IN ('Selesai', 'Diverifikasi')\1$r$);
  RAISE NOTICE 'Realisasi perabasan kini menghitung Selesai + Diverifikasi.';
END $$;

-- Cek cepat (opsional): realisasi ≥ belum_disetujui untuk perabasan.
-- SELECT * FROM public._rekap_kinerja_inti('AMPENAN', 2026, 11) WHERE kunci = 'perabasan';
