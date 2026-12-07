-- =============================================================================
-- LIGA tahap 3 — dikerjakan regu dari menu LIGA di HP (7 Des 2026)
-- Jalankan SESUDAH liga-tahap2.sql dan liga-kunci-eksekusi.sql. Idempoten.
-- Jalankan SEBELUM OTA HP yang membawa menu LIGA.
--
-- Keputusan user 7 Des:
--   • Penerima: akun ULP tujuan dengan peran yang sama; bila admin memilih
--     regu, hanya tim login bernama itu.
--   • Hasil per temuan: Selesai (foto sesudah wajib, sampai 3) atau Tidak bisa
--     + alasan → kembali "Menunggu" di menu LIGA web, admin memutuskan.
--   • Tercatat SEKALI di ULP asal temuan (baris tugas tetap ber-ULP asal,
--     eksekutor 'LIGA') — tidak masuk hitungan regu pelaksana.
--   • Hanya dari menu LIGA: tugas dikunci pemicu (liga-kunci-eksekusi.sql),
--     kirim_liga satu-satunya jalan menutupnya.
-- =============================================================================

ALTER TABLE public.temuan_tanda
  ADD COLUMN IF NOT EXISTS liga_foto            TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS liga_hasil_catatan   TEXT,
  ADD COLUMN IF NOT EXISTS liga_dikerjakan_oleh TEXT,
  ADD COLUMN IF NOT EXISTS liga_dikerjakan_at   TIMESTAMPTZ;


-- ── Kirim hasil satu temuan LIGA ────────────────────────────────────────────
-- p_hasil: 'Selesai' (p_foto 1–3 URL, foto pertama = foto utama tugas) atau
--          'Tidak bisa' (p_catatan = alasan, wajib).
-- Kiriman ulang yang sama (sinyal putus sesudah server menerima) diterima diam.
CREATE OR REPLACE FUNCTION public.kirim_liga(
  p_kunci TEXT, p_hasil TEXT, p_foto TEXT[], p_catatan TEXT, p_nama TEXT
) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_role TEXT;
  v_unit TEXT;
  v_nama TEXT := NULLIF(btrim(COALESCE(p_nama, '')), '');
  v_cat  TEXT := NULLIF(btrim(COALESCE(p_catatan, '')), '');
  v_foto TEXT[] := ARRAY(SELECT f FROM unnest(COALESCE(p_foto, '{}')) f WHERE f LIKE 'http%');
  t      public.temuan_tanda;
BEGIN
  SELECT role, unit INTO v_role, v_unit FROM public.user_roles WHERE user_id = auth.uid();
  IF v_role IS NULL THEN RAISE EXCEPTION 'Sesi tidak dikenali server. Keluar lalu masuk lagi, kemudian kirim ulang.'; END IF;
  IF p_hasil NOT IN ('Selesai', 'Tidak bisa') THEN RAISE EXCEPTION 'Hasil "%" tidak dikenal — perbarui aplikasi.', COALESCE(p_hasil, '-'); END IF;

  PERFORM pg_advisory_xact_lock(hashtext('liga|' || p_kunci));
  SELECT * INTO t FROM public.temuan_tanda WHERE kunci = p_kunci FOR UPDATE;
  IF NOT FOUND OR NOT t.liga THEN RAISE EXCEPTION 'Temuan ini sudah dikeluarkan dari LIGA oleh admin.'; END IF;

  -- Kiriman ulang yang sudah diterima.
  IF t.liga_dikerjakan_oleh IS NOT DISTINCT FROM v_nama
     AND ((p_hasil = 'Selesai' AND t.liga_status = 'Selesai')
          OR (p_hasil = 'Tidak bisa' AND t.liga_status = 'Menunggu' AND t.liga_hasil_catatan IS NOT DISTINCT FROM v_cat)) THEN
    RETURN;
  END IF;

  IF t.liga_status IS DISTINCT FROM 'Ditugaskan' OR t.tugas_id IS NULL THEN
    RAISE EXCEPTION 'Temuan ini sudah tidak di tangan regu Anda (%) — mungkin dipindah atau dikembalikan admin.', COALESCE(t.liga_status, '-');
  END IF;
  IF upper(COALESCE(v_unit, '')) <> upper(COALESCE(t.liga_ulp, '')) OR upper(v_role) <> upper(COALESCE(t.liga_peran, '')) THEN
    RAISE EXCEPTION 'Tugas LIGA ini untuk % ULP % — bukan akun ini.', t.liga_peran, t.liga_ulp;
  END IF;
  IF t.liga_regu IS NOT NULL AND upper(t.liga_regu) IS DISTINCT FROM upper(v_nama) THEN
    RAISE EXCEPTION 'Tugas LIGA ini untuk regu %, bukan %.', t.liga_regu, COALESCE(v_nama, '-');
  END IF;

  IF p_hasil = 'Selesai' THEN
    IF cardinality(v_foto) = 0 THEN RAISE EXCEPTION 'Foto sesudah wajib — belum ada yang terunggah.'; END IF;
    IF cardinality(v_foto) > 3 THEN RAISE EXCEPTION 'Foto sesudah paling banyak 3.'; END IF;
    PERFORM set_config('smart.liga', '1', true);  -- lolos _liga_kunci_tugas
    -- Pemicu yang sudah ada menutup temuan di ULP asal; _liga_ikut_tugas
    -- menjadikan LIGA 'Selesai'.
    EXECUTE format(
      'UPDATE public.%I SET status = ''Selesai'', foto_sesudah_url = $2, keterangan = COALESCE($3, keterangan),
              tgl_eksekusi = $4, updated_by = $5 WHERE id = $1',
      t.tugas_tabel) USING t.tugas_id, v_foto[1], v_cat, (now() AT TIME ZONE 'Asia/Makassar')::date, v_nama;
    UPDATE public.temuan_tanda SET
      liga_foto = v_foto, liga_hasil_catatan = v_cat,
      liga_dikerjakan_oleh = v_nama, liga_dikerjakan_at = now(), diubah_at = now()
    WHERE kunci = p_kunci;
  ELSE
    IF v_cat IS NULL THEN RAISE EXCEPTION 'Tulis alasan tidak bisa dikerjakan.'; END IF;
    -- Tugas tetap milik LIGA; admin memutuskan di web (tugaskan ulang / kembalikan).
    UPDATE public.temuan_tanda SET
      liga_status = 'Menunggu', liga_hasil_catatan = v_cat,
      liga_dikerjakan_oleh = v_nama, liga_dikerjakan_at = now(),
      liga_catatan = concat_ws(' · ', liga_catatan, 'Tidak bisa (' || COALESCE(v_nama, '-') || '): ' || v_cat),
      diubah_at = now()
    WHERE kunci = p_kunci;
  END IF;
END $fn$;
REVOKE ALL ON FUNCTION public.kirim_liga(TEXT, TEXT, TEXT[], TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.kirim_liga(TEXT, TEXT, TEXT[], TEXT, TEXT) TO authenticated;


-- ── Kembalikan: "Menunggu" yang tugasnya masih dipegang LIGA ────────────────
-- Sesudah "Tidak bisa" temuan Menunggu tapi tugasnya masih bereksekutor LIGA.
-- kembalikan_liga (tahap 2) hanya membatalkan tugas yang Ditugaskan — ditambal
-- supaya yang dilihat adalah ADA-TIDAKNYA tugas, bukan statusnya.
DO $tambal$
DECLARE
  r   RECORD;
  def TEXT := pg_get_functiondef('public.kembalikan_liga(text[],text)'::regprocedure);
BEGIN
  IF position('-- tambal liga-hp' IN def) > 0 THEN RETURN; END IF;
  FOR r IN SELECT * FROM (VALUES
    ('IF t.liga_status = ''Ditugaskan'' AND t.tugas_id IS NOT NULL AND t.tugas_tabel IN',
     'IF t.tugas_id IS NOT NULL AND t.tugas_tabel IN'),
    ('liga_status = CASE WHEN t.liga_status = ''Ditugaskan'' THEN ''Dikembalikan'' END,',
     'liga_status = CASE WHEN t.tugas_id IS NOT NULL THEN ''Dikembalikan'' END,  -- tambal liga-hp'),
    ('CASE WHEN t.liga_status = ''Ditugaskan'' THEN ''dikembalikan '' ELSE ''dikeluarkan '' END',
     'CASE WHEN t.tugas_id IS NOT NULL THEN ''dikembalikan '' ELSE ''dikeluarkan '' END')
  ) v(lama, baru) LOOP
    IF (length(def) - length(replace(def, r.lama, ''))) / length(r.lama) <> 1 THEN
      RAISE EXCEPTION 'Penanda kembalikan_liga tidak ditemukan tepat sekali: % — hentikan dan kabari.', r.lama;
    END IF;
    def := replace(def, r.lama, r.baru);
  END LOOP;
  EXECUTE def;
END $tambal$;

NOTIFY pgrst, 'reload schema';

-- ── Periksa ──────────────────────────────────────────────────────────────────
--   SELECT position('tambal liga-hp' IN pg_get_functiondef('public.kembalikan_liga(text[],text)'::regprocedure)) > 0;  -- true
--   SELECT kunci, liga_status, liga_dikerjakan_oleh, liga_hasil_catatan, liga_foto FROM temuan_tanda WHERE liga;
