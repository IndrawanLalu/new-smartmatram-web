-- =============================================================================
-- PDKB (7 Des 2026): catat tugas yang SUDAH LAMA dikerjakan tanpa foto, dan
-- admin membuat temuan baru dari web untuk di-WO-kan ke PDKB.
--
--   1. pdkb_pekerjaan: foto boleh kosong HANYA bila tanpa_foto = true
--      (catatan wajib — alasan/keterangan). Tanggal tetap tanggal sebenarnya:
--      ikut LM 4DX / Pro NTB bulan itu (keputusan user).
--   2. View pdkb_pekerjaan_daftar dibuat ulang (p.* dibekukan saat dibuat).
--   3. simpan_pekerjaan_pdkb DITAMBAL dari definisi hidup (seperti
--      kategori-banyak.sql) — tidak ditulis ulang.
--   4. buat_tugas_pdkb — temuan baru dari web: baris `inspeksi` Ditugaskan,
--      eksekutor PDKB, source 'tugas_manual'. Foto temuan + foto lokasi WAJIB.
--      Tidak masuk hitungan WO Yantek/Harjar (semuanya menyaring eksekutor
--      HARJAR) dan tidak dikirim notifikasi WA temuan (wa-notify melewati
--      tugas_manual).
--
-- Idempoten. Jalankan sekaligus di SQL Editor. Tidak butuh OTA.
-- =============================================================================


-- ── 1. Kolom ─────────────────────────────────────────────────────────────────
ALTER TABLE public.pdkb_pekerjaan
  ALTER COLUMN foto_sebelum_url DROP NOT NULL,
  ALTER COLUMN foto_sesudah_url DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS tanpa_foto BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.pdkb_pekerjaan.tanpa_foto IS
  'Dicatat admin tanpa foto karena pekerjaannya sudah lama selesai (7 Des 2026). Catatan wajib.';

-- Tanpa CHECK foto-atau-tanpa_foto: INSERT di simpan_pekerjaan_pdkb terjadi
-- SEBELUM tanpa_foto diisi (tambalan di bawah), dan baris kategori tambahan
-- disalin tanpa kolom ini — CHECK akan menolaknya. Penjaganya di RPC.
ALTER TABLE public.pdkb_pekerjaan DROP CONSTRAINT IF EXISTS pdkb_pekerjaan_foto_atau_tanpa;


-- ── 2. View daftar (isi sama dengan kategori-banyak.sql) ─────────────────────
DROP VIEW IF EXISTS public.pdkb_pekerjaan_daftar;
CREATE VIEW public.pdkb_pekerjaan_daftar AS
SELECT p.*, r.label AS kategori_label,
       COALESCE(i.temuan, CASE WHEN x.id IS NOT NULL THEN 'Pohon / ROW' END) AS tugas_temuan,
       COALESCE(i.assigned_at, x.assigned_at) AS tugas_ditugaskan,
       COALESCE(i.source, x.source) AS tugas_sumber
FROM public.pdkb_pekerjaan p
LEFT JOIN public.pemeliharaan_jaringan_ref r ON r.kode = p.kategori
LEFT JOIN public.inspeksi i       ON p.tugas_tabel = 'inspeksi'       AND i.id::text = p.inspeksi_id
LEFT JOIN public.inspeksi_pohon x ON p.tugas_tabel = 'inspeksi_pohon' AND x.id::text = p.inspeksi_id;
GRANT SELECT ON public.pdkb_pekerjaan_daftar TO authenticated;


-- ── 3. simpan_pekerjaan_pdkb: p_isi.tanpa_foto ───────────────────────────────
DO $$
DECLARE
  f     TEXT := 'public.simpan_pekerjaan_pdkb(jsonb)';
  def   TEXT;
  lama1 TEXT := E'  IF COALESCE(v_fs, '''') NOT LIKE ''http%'' OR COALESCE(v_fd, '''') NOT LIKE ''http%'' THEN';
  baru1 TEXT := E'  -- ★ tanpa foto (pdkb-tanpa-foto-dan-temuan.sql): pekerjaan lama, catatan wajib.\n'
             || E'  IF COALESCE((p_isi->>''tanpa_foto'')::boolean, false) THEN\n'
             || E'    IF btrim(COALESCE(p_isi->>''catatan'', '''')) = '''' THEN\n'
             || E'      RAISE EXCEPTION ''Catatan wajib diisi untuk pekerjaan tanpa foto — mis. kapan dikerjakan dan kenapa fotonya tidak ada.'';\n'
             || E'    END IF;\n'
             || E'  ELSIF COALESCE(v_fs, '''') NOT LIKE ''http%'' OR COALESCE(v_fd, '''') NOT LIKE ''http%'' THEN';
  lama2 TEXT := E'  -- Tugas ditutup';
  baru2 TEXT := E'  IF COALESCE((p_isi->>''tanpa_foto'')::boolean, false) THEN\n'
             || E'    UPDATE public.pdkb_pekerjaan SET tanpa_foto = true WHERE id = v_id;\n'
             || E'  END IF;\n\n'
             || E'  -- Tugas ditutup';
  n1 INT;
  n2 INT;
BEGIN
  SELECT replace(pg_get_functiondef(f::regprocedure), E'\r\n', E'\n') INTO def;
  IF position('pdkb-tanpa-foto-dan-temuan.sql' IN def) > 0 THEN
    RAISE NOTICE 'simpan_pekerjaan_pdkb sudah ditambal — dilewati.';
    RETURN;
  END IF;
  n1 := (length(def) - length(replace(def, lama1, ''))) / length(lama1);
  n2 := (length(def) - length(replace(def, lama2, ''))) / length(lama2);
  IF n1 <> 1 OR n2 <> 1 THEN
    RAISE EXCEPTION 'Tambalan simpan_pekerjaan_pdkb: penanda ketemu % dan % kali (harus 1 dan 1) — tidak ada yang berubah. Kirim pesan ini ke pengembang.', n1, n2;
  END IF;
  EXECUTE replace(replace(def, lama1, baru1), lama2, baru2);
END $$;


-- ── 4. Temuan baru dari web → tugas PDKB ─────────────────────────────────────
-- Bentuknya sama dengan tugas temuan: satu baris `inspeksi` Ditugaskan,
-- eksekutor PDKB. Temuan gardu: lokasi "Gardu <kode> · …" (sama dengan temuan
-- gardu yang diteruskan ke PDKB — layar membaca kodenya dari situ).
CREATE OR REPLACE FUNCTION public.buat_tugas_pdkb(
  p_jenis       TEXT,
  p_penyulang   TEXT,
  p_gardu       TEXT,
  p_uraian      TEXT,
  p_lokasi      TEXT,
  p_koordinat   TEXT,
  p_prioritas   TEXT,
  p_catatan     TEXT,
  p_foto_temuan TEXT,
  p_foto_lokasi TEXT,
  p_nama        TEXT
) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_jenis TEXT := upper(btrim(COALESCE(p_jenis, '')));
  v_peny  TEXT := NULLIF(upper(btrim(COALESCE(p_penyulang, ''))), '');
  v_gardu TEXT := NULLIF(upper(btrim(COALESCE(p_gardu, ''))), '');
  v_lok   TEXT := btrim(COALESCE(p_lokasi, ''));
  v_ulp   TEXT;
  v_titik TEXT;
  m       TEXT[];
  g       RECORD;
  baru    TEXT;
BEGIN
  IF v_jenis NOT IN ('JTM', 'JTR', 'GARDU') THEN RAISE EXCEPTION 'Jenis harus JTM, JTR, atau Gardu.'; END IF;
  IF btrim(COALESCE(p_uraian, '')) = '' THEN RAISE EXCEPTION 'Uraian temuan wajib diisi.'; END IF;
  IF p_prioritas NOT IN ('Normal', 'Scheduled', 'Urgent', 'Emergency') THEN
    RAISE EXCEPTION 'Prioritas % tidak dikenal.', COALESCE(p_prioritas, '-');
  END IF;
  IF COALESCE(p_foto_temuan, '') NOT LIKE 'http%' OR COALESCE(p_foto_lokasi, '') NOT LIKE 'http%' THEN
    RAISE EXCEPTION 'Foto temuan dan foto lokasi dua-duanya wajib.';
  END IF;

  IF v_jenis = 'GARDU' THEN
    IF v_gardu IS NULL THEN RAISE EXCEPTION 'Kode gardu wajib diisi.'; END IF;
    SELECT upper(btrim(gd.kode)) AS kode, upper(gd.ulp) AS ulp, gd.feeder, gd.alamat INTO g
    FROM public.gardu gd WHERE upper(btrim(gd.kode)) = v_gardu
    ORDER BY gd.kode LIMIT 1;
    IF g.kode IS NULL THEN RAISE EXCEPTION 'Gardu % tidak ada di master gardu.', v_gardu; END IF;
    v_ulp := g.ulp;
    v_peny := COALESCE(upper(g.feeder), v_peny);
    v_lok := 'Gardu ' || g.kode || CASE WHEN v_lok <> '' THEN ' · ' || v_lok
                                       WHEN COALESCE(g.alamat, '') <> '' THEN ' · ' || g.alamat ELSE '' END;
  ELSE
    IF v_lok = '' THEN RAISE EXCEPTION 'Lokasi wajib diisi — tiang, gardu terdekat, atau alamat yang bisa dicari regu.'; END IF;
    SELECT upper(pr.ulp) INTO v_ulp FROM public.penyulang_ref pr WHERE upper(pr.penyulang) = v_peny LIMIT 1;
    IF v_ulp IS NULL THEN RAISE EXCEPTION 'Penyulang % tidak ada di master penyulang.', COALESCE(v_peny, '-'); END IF;
  END IF;
  PERFORM public.wajib_boleh_ulp(v_ulp);

  -- Titik tidak wajib; kalau diisi harus "lintang, bujur" (tempel dari Google Maps).
  IF btrim(COALESCE(p_koordinat, '')) <> '' THEN
    m := regexp_match(p_koordinat, '^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$');
    IF m IS NULL OR abs(m[1]::numeric) > 90 OR abs(m[2]::numeric) > 180 THEN
      RAISE EXCEPTION 'Titik harus berbentuk "lintang, bujur", mis. -8.5833, 116.1167 (tempel dari Google Maps).';
    END IF;
    v_titik := m[1] || ', ' || m[2];
  END IF;

  INSERT INTO public.inspeksi (
    category, temuan, deskripsi, lokasi, ulp, penyulang,
    inspektor, nama_inspektor, inspektor_or_petugas,
    koordinat, status, eksekutor, assigned_at, tgl_inspeksi,
    keterangan, source, updated_by, jenis_jaringan,
    foto_sebelum_url, foto_lokasi_url
  ) VALUES (
    p_prioritas, btrim(p_uraian), NULLIF(btrim(COALESCE(p_catatan, '')), ''), v_lok, v_ulp, v_peny,
    p_nama, p_nama, p_nama,
    v_titik,
    -- Eksekutor diisi lewat UPDATE di bawah, sama dengan buat_tugas_harjar
    -- (pemicu notifikasi penugasan hanya menyala saat UPDATE).
    'Ditugaskan', '', now(), (now() AT TIME ZONE 'Asia/Makassar')::date,
    NULLIF(btrim(COALESCE(p_catatan, '')), ''), 'tugas_manual', p_nama,
    CASE WHEN v_jenis IN ('JTM', 'JTR') THEN v_jenis END,
    p_foto_temuan, p_foto_lokasi
  )
  RETURNING id INTO baru;

  UPDATE public.inspeksi SET eksekutor = 'PDKB' WHERE id::text = baru;
  RETURN baru;
END $fn$;
REVOKE ALL ON FUNCTION public.buat_tugas_pdkb(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buat_tugas_pdkb(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;


-- ── Periksa ──────────────────────────────────────────────────────────────────
--   SELECT position('pdkb-tanpa-foto-dan-temuan.sql' IN pg_get_functiondef('public.simpan_pekerjaan_pdkb(jsonb)'::regprocedure)) > 0;  -- true
--   SELECT count(*) FROM pdkb_pekerjaan_daftar;   -- sama dengan sebelum
