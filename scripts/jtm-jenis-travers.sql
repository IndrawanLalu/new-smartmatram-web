-- =============================================================================
-- Inspeksi JTM — isian baru "Jenis Travers": Besi / Kayu (7 Des 2026)
--
-- Keputusan user:
--   • Nama di layar "Jenis Travers" (ejaan sama dengan "Kondisi Travers"),
--     tepat di atas Kondisi Travers, kelompok Konstruksi.
--   • Tier 1 saja, WAJIB.
--   • Tidak diisi tombol "Tiang normal" (nilai_bawaan kosong) — petugas memilih
--     sendiri Besi/Kayu di tiap tiang.
--   • Per kabel/penyulang yang lewat (milik 'sirkit'), sama dengan Kondisi
--     Travers — tiang underbuild punya travers tiap sirkit.
--   • Besi dan Kayu sama-sama NORMAL: ini jenis, bukan temuan.
--
-- Daftar isian = data: HP (getItem), web (Isian JTM, rincian), dan Excel
-- membacanya sendiri. Tidak butuh OTA. Isian ini bisa diubah lagi dari web
-- (Inspeksi JTM › Pengaturan › Isian). Idempoten.
-- =============================================================================

DO $fn$
DECLARE
  v_urut INT;
BEGIN
  IF EXISTS (SELECT 1 FROM public.jtm_item_ref WHERE kode = 'jenis_travers') THEN
    RETURN;  -- sudah ada; ubah lewat web bila perlu
  END IF;

  SELECT urutan INTO v_urut FROM public.jtm_item_ref WHERE kode = 'kondisi_travers';
  IF v_urut IS NULL THEN RAISE EXCEPTION 'Isian kondisi_travers tidak ada — hentikan dan kabari.'; END IF;

  -- Beri tempat: isian mulai Kondisi Travers ke bawah bergeser satu, urutan
  -- antar-isian lain tidak berubah.
  UPDATE public.jtm_item_ref SET urutan = urutan + 1, updated_at = now() WHERE urutan >= v_urut;

  INSERT INTO public.jtm_item_ref
    (kode, nama, kelompok, dimensi, tipe, tier, milik, wajib, urutan, aktif, tampil_dashboard, nilai_bawaan)
  VALUES
    ('jenis_travers', 'Jenis Travers', 'Konstruksi', 'tunggal', 'pilihan', '1', 'sirkit', true, v_urut, true, false, NULL);
END $fn$;

INSERT INTO public.jtm_opsi_ref (item_kode, kode, label, normal, urutan, aktif, dari_ref) VALUES
  ('jenis_travers', 'besi', 'Besi', true, 10, true, false),
  ('jenis_travers', 'kayu', 'Kayu', true, 20, true, false)
ON CONFLICT (item_kode, kode) DO NOTHING;

-- ── Periksa ──────────────────────────────────────────────────────────────────
--   SELECT kode, nama, kelompok, tier, milik, wajib, urutan, nilai_bawaan
--   FROM jtm_item_ref WHERE kelompok = 'Konstruksi' ORDER BY urutan;
--   SELECT * FROM jtm_opsi_ref WHERE item_kode = 'jenis_travers';
