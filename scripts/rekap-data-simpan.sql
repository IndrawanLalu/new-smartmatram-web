-- =============================================================================
-- Rekap Data JTM dari SIMPANAN, disegarkan pg_cron SEKALI sehari pukul
-- 00.00 WITA (26 Nov 2026 tiap 5 menit; 10 Des 2026 diubah, lihat bagian 4).
-- Jalankan SESUDAH master-penyulang-cepat.sql. Idempoten.
--
-- Masalah: rekap_data_jtm menyisir semua tiang hasil inspeksi tiap kali layar
-- dibuka → melewati batas waktu permintaan web (authenticated), terutama
-- Semua ULP. Kini dihitung di belakang layar (pg_cron, tanpa batas web) lalu
-- disimpan; layar tinggal membaca.
--
-- Hal yang dijaga:
-- • Hasil per ULP TIDAK sama dengan hasil Semua ULP yang disaring ULP-nya
--   (baris jumlah, dan tiang yang diinspeksi dua ULP) → tiap lingkup dihitung
--   sendiri: '' (Semua ULP) + tiap ULP. Isinya persis rekap_data_jtm(p_ulp).
-- • Penyegaran satu transaksi: pembaca melihat isi lama sampai selesai (MVCC),
--   tidak pernah setengah/kosong. Gagal → isi lama tetap, galat di cron.
-- • Putaran yang masih jalan → putaran berikutnya dilewati (advisory lock).
-- • Tabel simpanan tertutup (RLS, tanpa hak) — hanya dibaca lewat fungsi.
-- • Fungsi lama rekap_data_jtm / rekap_data_jtm_semua TIDAK diubah: peta
--   (satu penyulang/segmen) tetap hitung langsung, web lama tetap jalan.
-- • Lingkup yang belum pernah disegarkan → diperbarui NULL → web hitung
--   langsung (cara lama).
-- =============================================================================


-- ── 1. Tabel simpanan ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.rekap_data_jtm_simpan (
  lingkup    TEXT NOT NULL,             -- '' = Semua ULP, selain itu ULP (huruf besar)
  urut       INT  NOT NULL,             -- urutan sama dengan rekap_data_jtm_semua
  baris      JSONB NOT NULL,
  PRIMARY KEY (lingkup, urut)
);

CREATE TABLE IF NOT EXISTS public.rekap_data_jtm_simpan_waktu (
  lingkup    TEXT PRIMARY KEY,
  diperbarui TIMESTAMPTZ NOT NULL,
  lama_ms    INT
);

ALTER TABLE public.rekap_data_jtm_simpan       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rekap_data_jtm_simpan_waktu ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rekap_data_jtm_simpan       FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.rekap_data_jtm_simpan_waktu FROM PUBLIC, anon, authenticated;


-- ── 2. Penyegaran ───────────────────────────────────────────────────────────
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

  FOR v_l IN
    SELECT '' UNION
    SELECT upper(btrim(ulp)) FROM public.inspeksi_jtm WHERE NULLIF(btrim(ulp), '') IS NOT NULL UNION
    SELECT upper(btrim(ulp)) FROM public.penyulang_ref WHERE NULLIF(btrim(ulp), '') IS NOT NULL
  LOOP
    v_t0 := clock_timestamp();
    DELETE FROM public.rekap_data_jtm_simpan WHERE lingkup = v_l;
    INSERT INTO public.rekap_data_jtm_simpan (lingkup, urut, baris)
    SELECT v_l,
           (row_number() OVER (ORDER BY r.ulp, r.penyulang, r.segmen NULLS LAST))::int,
           to_jsonb(r)
    FROM public.rekap_data_jtm(NULLIF(v_l, ''), NULL, NULL) r;

    INSERT INTO public.rekap_data_jtm_simpan_waktu (lingkup, diperbarui, lama_ms)
    VALUES (v_l, now(), (extract(epoch FROM clock_timestamp() - v_t0) * 1000)::int)
    ON CONFLICT (lingkup) DO UPDATE SET diperbarui = EXCLUDED.diperbarui, lama_ms = EXCLUDED.lama_ms;
    v_n := v_n + 1;
  END LOOP;

  -- ULP yang sudah tidak ada lagi di data → buang simpanannya.
  DELETE FROM public.rekap_data_jtm_simpan s
   WHERE NOT EXISTS (SELECT 1 FROM public.rekap_data_jtm_simpan_waktu w
                      WHERE w.lingkup = s.lingkup AND w.diperbarui = now());
  DELETE FROM public.rekap_data_jtm_simpan_waktu WHERE diperbarui <> now();
  RETURN v_n;
END $fn$;

REVOKE ALL ON FUNCTION public.segarkan_rekap_data_jtm() FROM PUBLIC, anon, authenticated;


-- ── 3. Dibaca layar ─────────────────────────────────────────────────────────
-- { diperbarui, baris: [...] }; diperbarui NULL = lingkup belum pernah
-- disegarkan → web menghitung langsung.
CREATE OR REPLACE FUNCTION public.rekap_data_jtm_simpanan(p_ulp TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  WITH l AS (SELECT upper(btrim(COALESCE(p_ulp, ''))) AS k)
  SELECT jsonb_build_object(
    'diperbarui', (SELECT w.diperbarui FROM public.rekap_data_jtm_simpan_waktu w, l WHERE w.lingkup = l.k),
    'baris', COALESCE((SELECT jsonb_agg(s.baris ORDER BY s.urut)
                         FROM public.rekap_data_jtm_simpan s, l WHERE s.lingkup = l.k), '[]'::jsonb))
$fn$;
REVOKE ALL ON FUNCTION public.rekap_data_jtm_simpanan(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rekap_data_jtm_simpanan(TEXT) TO authenticated;


-- ── 4. Jadwal: sekali sehari pukul 00.00 WITA ──────────────────────────────
-- ⚠ BUKAN tiap 5 menit lagi (10 Des 2026). Satu putaran 85–120 dtk (5 lingkup,
-- beban terbesar database: 178.000 dtk di pg_stat_statements) → tiap 5 menit
-- database sibuk ±2 menit, dan kirim_tiang_jtm dari HP (biasanya 0,2 dtk)
-- melambat sampai 14,7 dtk → HP "Server tidak menjawab dalam 15 detik".
-- Kiriman titik JTM 30 hari (10 Des): ramai 09–13 (Tier 1) & 18–21 WITA
-- (Tier 2 malam), nyaris nol 23–07. Kata user: Tier 1 08–17, Tier 2 16–21,
-- admin melihat rekapnya esok hari → cukup sekali, tengah malam, sesudah
-- pekerjaan sehari penuh masuk. pg_cron memakai jam UTC: 16 UTC = 00.00 WITA.
-- statement_timeout 10 menit KHUSUS job ini: beberapa putaran lama gagal tepat
-- di 2 menit (batas waktu), dan sekali sehari berarti gagal = tertinggal sehari.
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'rekap-data-jtm-segarkan';
SELECT cron.schedule('rekap-data-jtm-segarkan', '0 16 * * *',
  $$SET statement_timeout = '10min'; SELECT public.segarkan_rekap_data_jtm()$$);

NOTIFY pgrst, 'reload schema';


-- ── Sesudahnya (jalankan TERPISAH) ──────────────────────────────────────────
-- 1) Isi pertama sekarang (atau tunggu jadwal berikutnya). Hasil = jumlah lingkup:
--      SELECT public.segarkan_rekap_data_jtm();
-- 2) Berapa lama tiap lingkup dihitung:
--      SELECT * FROM rekap_data_jtm_simpan_waktu ORDER BY lingkup;
-- 3) Jadwal berjalan:
--      SELECT status, return_message, start_time, end_time FROM cron.job_run_details
--       WHERE jobid IN (SELECT jobid FROM cron.job WHERE jobname = 'rekap-data-jtm-segarkan')
--       ORDER BY start_time DESC LIMIT 5;
