-- ═══════════════════════════════════════════════════════════════════════════
-- Optimasi Trafo — input admin di luar WO, dari web (4 Des 2026)
--
-- Admin/UP3 mencatat realisasi optimasi trafo yang tidak lewat HP (mis. regu
-- mengirim foto papan nama lewat WA). Keputusan user 4 Des 2026:
--   · foto papan nama lama & baru TETAP wajib (diunggah dari komputer);
--   · status = Selesai ("Menunggu verifikasi"), sama dengan kiriman HP —
--     master gardu baru berubah setelah diverifikasi;
--   · tanggal pekerjaan boleh mundur, tapi hanya sampai TANGGAL 1 BULAN LALU
--     (WITA), dan tidak boleh melewati hari ini.
--
-- Pemeriksaan isian, kaitan otomatis ke WO terbuka, dan susunan usulan master
-- TIDAK ditulis ulang: fungsi ini memeriksa peran + tanggal, lalu menyerahkan
-- ke `simpan_optimasi_trafo` yang sama dengan HP. Alur HP tidak berubah.
--
-- Koreksi admin ikut dibatasi (4 Des 2026): tanggal pekerjaan yang DIUBAH
-- lewat Koreksi harus jatuh di rentang yang sama. Tanggal yang tidak diubah
-- dibiarkan, supaya catatan lama tetap bisa dikoreksi isian lainnya.
--
-- Aman diulang. Jalankan di Supabase SQL Editor SESUDAH optimasi-kembalikan.sql.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. Penjaga tanggal: awal bulan lalu s/d hari ini (WITA) ─────────────────
CREATE OR REPLACE FUNCTION public._optimasi_cek_tgl_admin(p_tgl DATE)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
  v_hari DATE := (now() AT TIME ZONE 'Asia/Makassar')::date;
  v_min  DATE := (date_trunc('month', (now() AT TIME ZONE 'Asia/Makassar')::date) - INTERVAL '1 month')::date;
BEGIN
  IF p_tgl IS NULL THEN
    RAISE EXCEPTION 'Tanggal pekerjaan wajib diisi';
  END IF;
  IF p_tgl > v_hari THEN
    RAISE EXCEPTION 'Tanggal pekerjaan tidak boleh melewati hari ini (%)', to_char(v_hari, 'DD-MM-YYYY');
  END IF;
  IF p_tgl < v_min THEN
    RAISE EXCEPTION 'Tanggal pekerjaan paling lama mundur sampai % (awal bulan lalu)', to_char(v_min, 'DD-MM-YYYY');
  END IF;
END $$;


-- ── 2. Input di luar WO ─────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.input_optimasi_trafo_admin(
  p_kode_gardu   TEXT,
  p_ulp          TEXT,
  p_kva_lama     NUMERIC,
  p_kva_baru     NUMERIC,
  p_no_seri_lama TEXT,
  p_no_seri_baru TEXT,
  p_asal         TEXT,
  p_tujuan       TEXT,
  p_alasan       TEXT,
  p_foto_lama    TEXT,
  p_foto_baru    TEXT,
  p_tgl_operasi  DATE,
  p_seri_lama_tak_terbaca BOOLEAN DEFAULT false,
  p_merk_baru    TEXT DEFAULT NULL,
  p_tahun_baru   INT  DEFAULT NULL,
  p_asal_kode    TEXT DEFAULT NULL,
  p_asal_ulp     TEXT DEFAULT NULL,
  p_tujuan_kode  TEXT DEFAULT NULL,
  p_tujuan_ulp   TEXT DEFAULT NULL,
  p_catatan      TEXT DEFAULT NULL,
  p_nama         TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_role  TEXT;
  v_unit  TEXT;
BEGIN
  SELECT role, unit INTO v_role, v_unit FROM public.user_roles WHERE user_id = auth.uid();
  IF v_role IS NULL OR v_role NOT IN ('admin', 'UP3') THEN
    RAISE EXCEPTION 'Hanya admin atau UP3 yang bisa mencatat optimasi trafo dari web';
  END IF;
  IF v_role = 'admin' AND upper(COALESCE(v_unit, '')) <> upper(COALESCE(p_ulp, '')) THEN
    RAISE EXCEPTION 'Admin % hanya bisa mencatat gardu ULP sendiri', v_unit;
  END IF;

  PERFORM public._optimasi_cek_tgl_admin(p_tgl_operasi);

  RETURN public.simpan_optimasi_trafo(
    p_kode_gardu   => p_kode_gardu,
    p_ulp          => p_ulp,
    p_kva_lama     => p_kva_lama,
    p_kva_baru     => p_kva_baru,
    p_no_seri_lama => p_no_seri_lama,
    p_no_seri_baru => p_no_seri_baru,
    p_asal         => p_asal,
    p_tujuan       => p_tujuan,
    p_alasan       => p_alasan,
    p_foto_lama    => p_foto_lama,
    p_foto_baru    => p_foto_baru,
    p_seri_lama_tak_terbaca => p_seri_lama_tak_terbaca,
    p_merk_baru    => p_merk_baru,
    p_tahun_baru   => p_tahun_baru,
    p_asal_kode    => p_asal_kode,
    p_asal_ulp     => p_asal_ulp,
    p_tujuan_kode  => p_tujuan_kode,
    p_tujuan_ulp   => p_tujuan_ulp,
    p_tgl_mutasi   => p_tgl_operasi,
    p_tgl_operasi  => p_tgl_operasi,
    p_catatan      => p_catatan,
    p_nama         => p_nama
  );
END $$;

GRANT EXECUTE ON FUNCTION public.input_optimasi_trafo_admin(
  TEXT, TEXT, NUMERIC, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, DATE,
  BOOLEAN, TEXT, INT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;


-- ── 3. Koreksi admin dari web ───────────────────────────────────────────────
-- Pembungkus `ubah_optimasi_trafo`. HP tetap memanggil `ubah_optimasi_trafo`
-- langsung (kiriman ulang catatan yang dikembalikan), jadi alur HP tidak
-- tersentuh.
CREATE OR REPLACE FUNCTION public.koreksi_optimasi_trafo_admin(
  p_id           UUID,
  p_kva_lama     NUMERIC,
  p_kva_baru     NUMERIC,
  p_no_seri_lama TEXT,
  p_no_seri_baru TEXT,
  p_asal         TEXT,
  p_tujuan       TEXT,
  p_alasan       TEXT,
  p_tgl_operasi  DATE,
  p_seri_lama_tak_terbaca BOOLEAN DEFAULT false,
  p_merk_baru    TEXT DEFAULT NULL,
  p_tahun_baru   INT  DEFAULT NULL,
  p_asal_kode    TEXT DEFAULT NULL,
  p_asal_ulp     TEXT DEFAULT NULL,
  p_tujuan_kode  TEXT DEFAULT NULL,
  p_tujuan_ulp   TEXT DEFAULT NULL,
  p_catatan      TEXT DEFAULT NULL
) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_lama DATE;
BEGIN
  SELECT tgl_operasi INTO v_lama FROM public.optimasi_trafo WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Catatan tidak ditemukan'; END IF;
  IF p_tgl_operasi IS DISTINCT FROM v_lama THEN
    PERFORM public._optimasi_cek_tgl_admin(p_tgl_operasi);
  END IF;

  PERFORM public.ubah_optimasi_trafo(
    p_id           => p_id,
    p_kva_lama     => p_kva_lama,
    p_kva_baru     => p_kva_baru,
    p_no_seri_lama => p_no_seri_lama,
    p_no_seri_baru => p_no_seri_baru,
    p_asal         => p_asal,
    p_tujuan       => p_tujuan,
    p_alasan       => p_alasan,
    p_seri_lama_tak_terbaca => p_seri_lama_tak_terbaca,
    p_merk_baru    => p_merk_baru,
    p_tahun_baru   => p_tahun_baru,
    p_asal_kode    => p_asal_kode,
    p_asal_ulp     => p_asal_ulp,
    p_tujuan_kode  => p_tujuan_kode,
    p_tujuan_ulp   => p_tujuan_ulp,
    p_tgl_mutasi   => p_tgl_operasi,
    p_tgl_operasi  => p_tgl_operasi,
    p_catatan      => p_catatan
  );
END $$;

GRANT EXECUTE ON FUNCTION public.koreksi_optimasi_trafo_admin(
  UUID, NUMERIC, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, DATE,
  BOOLEAN, TEXT, INT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
