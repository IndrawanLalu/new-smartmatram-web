-- ════════════════════════════════════════════════════════════════════════════
-- Realisasi perabasan dihitung di TANGGAL SELESAI (dikirim) — mulai Des 2026
-- (18 Des 2026). Jalankan manual di Supabase SQL Editor. Idempoten.
-- ════════════════════════════════════════════════════════════════════════════
-- Keputusan user 18 Des: dulu (3 Nov) realisasi segmen perabasan WO memakai
-- tanggal MULAI dirabas. Akibatnya segmen yang dimulai minggu pertama dan
-- dikirim minggu kedua: minggu pertama belum terhitung (belum selesai), lalu
-- saat dikirim angkanya mundur ke minggu pertama — minggu kedua kosong.
--
-- Aturan baru, satu fungsi `perabasan_tgl_realisasi(tgl_mulai, tgl_selesai)`:
--   · selesai ≥ 1 Des 2026 → tanggal SELESAI;
--   · selesai sebelum itu   → tanggal mulai, seperti dulu (Okt–Nov tetap).
-- Segmen yang dimulai November tapi baru dikirim Desember pindah ke Desember
-- (memang belum selesai di November).
--
-- Yang ditambal (definisi HIDUP lewat pg_get_functiondef, bukan salinan skrip
-- lama — keduanya sudah disalin ke banyak skrip):
--   1. realisasi_rentang   → Realisasi Harian LM, Copy to LM 4DX, PRO NTB,
--                             Realisasi Bulanan, lampiran tagihan.
--   2. _rekap_kinerja_inti → Rekap Kinerja, SLA, gambar rekap, Kinerja Yantek.
-- Perabasan di luar WO tidak berubah (satu tanggal kerja, `tgl`).
-- ════════════════════════════════════════════════════════════════════════════

-- ── 0. Aturan tanggal, di satu tempat ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.perabasan_tgl_realisasi(p_mulai DATE, p_selesai DATE)
RETURNS DATE
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_selesai >= DATE '2026-12-01' THEN p_selesai
              ELSE COALESCE(p_mulai, p_selesai) END
$$;
COMMENT ON FUNCTION public.perabasan_tgl_realisasi(DATE, DATE) IS
  'Tanggal realisasi segmen perabasan WO: tanggal selesai (sejak 1 Des 2026); sebelumnya tanggal mulai.';
GRANT EXECUTE ON FUNCTION public.perabasan_tgl_realisasi(DATE, DATE) TO authenticated;

-- ── 1–2. Tambal kedua fungsi ─────────────────────────────────────────────────
DO $do$
DECLARE
  fn   TEXT;
  def  TEXT;
  lama TEXT := 'COALESCE(i.tgl_mulai, i.tgl_selesai)';
  baru TEXT := 'public.perabasan_tgl_realisasi(i.tgl_mulai, i.tgl_selesai)';
  n    INT;
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.realisasi_rentang(text, date, date)',
                            'public._rekap_kinerja_inti(text, integer, integer)'] LOOP
    def := pg_get_functiondef(fn::regprocedure);
    n := (length(def) - length(replace(def, lama, ''))) / length(lama);
    IF n = 0 THEN
      IF position('perabasan_tgl_realisasi' IN def) > 0 THEN
        RAISE NOTICE '% sudah memakai perabasan_tgl_realisasi — dilewati.', fn;
        CONTINUE;
      END IF;
      RAISE EXCEPTION '%: tanggal perabasan (%) tidak ditemukan — skrip dihentikan, tidak ada yang berubah.', fn, lama;
    END IF;
    EXECUTE replace(def, lama, baru);
    RAISE NOTICE '%: % tempat diganti.', fn, n;
  END LOOP;
END $do$;

NOTIFY pgrst, 'reload schema';

-- ── 3. Periksa (hanya membaca) ───────────────────────────────────────────────
-- a. Harapan: kedua kolom true, dan daftar_sisa kosong (tidak ada fungsi lain
--    yang masih menghitung perabasan dari tanggal mulai).
SELECT position('perabasan_tgl_realisasi' IN pg_get_functiondef('public.realisasi_rentang(text, date, date)'::regprocedure)) > 0   AS rentang_ok,
       position('perabasan_tgl_realisasi' IN pg_get_functiondef('public._rekap_kinerja_inti(text, integer, integer)'::regprocedure)) > 0 AS rekap_ok,
       (SELECT string_agg(p.proname, ', ') FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
         WHERE s.nspname = 'public' AND p.prosrc LIKE '%COALESCE(i.tgl_mulai, i.tgl_selesai)%') AS daftar_sisa;

-- b. Segmen yang berpindah bulan karena aturan ini (dimulai sebelum bulan
--    selesainya, selesai sejak 1 Des 2026).
SELECT upper(w.ulp) AS ulp, i.segmen_nama, i.panjang_km, i.tgl_mulai, i.tgl_selesai, i.status
FROM public.wo_perabasan_item i JOIN public.wo_perabasan w ON w.id = i.wo_id
WHERE i.status IN ('Selesai', 'Diverifikasi') AND i.tgl_selesai >= DATE '2026-12-01'
  AND date_trunc('month', i.tgl_mulai) < date_trunc('month', i.tgl_selesai)
ORDER BY 1, i.tgl_selesai;
