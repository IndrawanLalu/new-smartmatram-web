-- =============================================================================
-- Km beku Inspeksi JTM ikut koreksi titik — HANYA di bulan yang sama (15 Des 2026)
-- Jalankan manual di Supabase SQL Editor, SESUDAH jtm-km-disetujui.sql dan
-- jtm-inspeksi-ikut-peta.sql. Idempoten.
--
-- Masalah (Cakranegara Des 2026, Rekap Kinerja 128,91 vs Excel 122,92):
-- admin menyetujui inspeksi, lalu 1–3 menit kemudian mengoreksi koordinat
-- tiang (master_audit 'sunting_admin'). Km dibekukan saat disetujui, jadi yang
-- terkunci adalah km dari titik inspektor SEBELUM dikoreksi — kelebihan
-- 0,5–1,9 km per segmen, 14,9 km untuk Cakranegara Desember.
--
-- Keputusan user 15 Des 2026: koreksi titik ikut memperbarui km beku, tapi
-- HANYA bila koreksinya terjadi di bulan realisasi inspeksi itu (bulan
-- dikirim, WITA). Bulan yang sudah lewat tetap terkunci (tujuan keputusan
-- 23 Okt tetap berlaku).
--
-- Cakupan "koreksi titik" = lat/lng tiang berubah. Segmen yang terpengaruh =
-- segmen yang memuat tiang itu (gawang dihitung bila tiang dan induknya ada di
-- segmen yang sama, jadi gawang ke anak pun ada di segmen yang memuat tiang ini).
-- Km item WO ikut disamakan lewat _jtm_km_wo_item (WO bulan lalu tidak disentuh
-- oleh _wo_inspeksi_km_ikut).
-- =============================================================================


-- ── 1. Bekukan ulang km inspeksi disetujui di segmen-segmen tertentu ─────────
-- Hanya inspeksi yang bulan realisasinya = bulan berjalan (WITA).
CREATE OR REPLACE FUNCTION public._jtm_bekukan_ulang_km(p_segmen UUID[])
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_n    INTEGER;
  v_item UUID;
BEGIN
  IF p_segmen IS NULL OR cardinality(p_segmen) = 0 THEN RETURN 0; END IF;

  WITH ubah AS (
    UPDATE public.inspeksi_jtm_km kd
       SET km = sp.panjang_pakai_km
      FROM public.inspeksi_jtm m
      JOIN public.segmen_panjang sp ON sp.segmen_id = m.segmen_id
     WHERE kd.inspeksi_id = m.id
       AND m.status = 'Diverifikasi'
       AND m.segmen_id = ANY (p_segmen)
       AND date_trunc('month', COALESCE(m.tgl_selesai, m.created_at) AT TIME ZONE 'Asia/Makassar')
           = date_trunc('month', now() AT TIME ZONE 'Asia/Makassar')
       AND kd.km IS DISTINCT FROM sp.panjang_pakai_km
    RETURNING m.wo_item_id
  )
  SELECT count(*) INTO v_n FROM ubah;

  -- KMS item WO yang tersambung ikut disamakan.
  FOR v_item IN
    SELECT DISTINCT m.wo_item_id FROM public.inspeksi_jtm m
     WHERE m.segmen_id = ANY (p_segmen) AND m.wo_item_id IS NOT NULL
       AND m.status = 'Diverifikasi'
       AND date_trunc('month', COALESCE(m.tgl_selesai, m.created_at) AT TIME ZONE 'Asia/Makassar')
           = date_trunc('month', now() AT TIME ZONE 'Asia/Makassar')
  LOOP
    PERFORM public._jtm_km_wo_item(v_item);
  END LOOP;

  RETURN v_n;
END $fn$;
REVOKE ALL ON FUNCTION public._jtm_bekukan_ulang_km(UUID[]) FROM PUBLIC, anon, authenticated;


-- ── 2. Pemicu: koordinat tiang berubah ───────────────────────────────────────
-- Tingkat pernyataan (satu kali per UPDATE, juga untuk koreksi massal).
-- Tabel transisi tidak boleh dipakai bersama daftar kolom (UPDATE OF lat, lng),
-- jadi perubahan koordinat dicari dengan membandingkan lama ↔ baru.
CREATE OR REPLACE FUNCTION public.jtm_km_beku_ikut_titik()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE v_segmen UUID[];
BEGIN
  SELECT array_agg(DISTINCT st.segmen_id) INTO v_segmen
  FROM baru b
  JOIN lama l ON l.id = b.id
  JOIN public.segmen_tiang st ON st.tiang_id = b.id
  WHERE (b.lat, b.lng) IS DISTINCT FROM (l.lat, l.lng);

  PERFORM public._jtm_bekukan_ulang_km(v_segmen);
  RETURN NULL;
END $fn$;

DROP TRIGGER IF EXISTS trg_jtm_km_beku_ikut_titik ON public.tiang;
CREATE TRIGGER trg_jtm_km_beku_ikut_titik
  AFTER UPDATE ON public.tiang
  REFERENCING OLD TABLE AS lama NEW TABLE AS baru
  FOR EACH STATEMENT EXECUTE FUNCTION public.jtm_km_beku_ikut_titik();


-- ── 3. Samakan sekarang: inspeksi disetujui bulan ini (Desember 2026) ────────
-- Km beku bulan berjalan disamakan dengan km titik sekarang — koreksi yang
-- sudah terjadi bulan ini memang seharusnya ikut. Bulan lalu TIDAK disentuh.
SELECT public._jtm_bekukan_ulang_km(array_agg(DISTINCT m.segmen_id)) AS inspeksi_dibekukan_ulang
FROM public.inspeksi_jtm m
WHERE m.status = 'Diverifikasi' AND m.segmen_id IS NOT NULL
  AND date_trunc('month', COALESCE(m.tgl_selesai, m.created_at) AT TIME ZONE 'Asia/Makassar')
      = date_trunc('month', now() AT TIME ZONE 'Asia/Makassar');


-- =============================================================================
-- Periksa hasilnya
-- =============================================================================
-- a. Bulan ini, km beku = km titik — HARUS 0:
--      SELECT count(*) FROM inspeksi_jtm m
--      JOIN inspeksi_jtm_km kd ON kd.inspeksi_id = m.id
--      JOIN segmen_panjang sp ON sp.segmen_id = m.segmen_id
--      WHERE m.status = 'Diverifikasi'
--        AND date_trunc('month', COALESCE(m.tgl_selesai, m.created_at) AT TIME ZONE 'Asia/Makassar')
--            = date_trunc('month', now() AT TIME ZONE 'Asia/Makassar')
--        AND kd.km IS DISTINCT FROM sp.panjang_pakai_km;
--
-- b. Rekap Kinerja Cakranegara Des 2026, baris jtm — realisasi HARUS 114,05
--    (56,61 menunggu + 57,44 disetujui) bila belum ada perubahan lain:
--      SELECT * FROM rekap_kinerja('CAKRANEGARA', 2026, 12) WHERE kunci = 'jtm';
-- =============================================================================
