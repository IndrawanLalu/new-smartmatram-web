-- =============================================================================
-- Temuan per Penyulang + WO LIGA — tahap 1 (7 Des 2026)
--
-- Tab baru "Temuan per Penyulang" di Monitoring Inspeksi menggabungkan temuan
-- JTM / JTR / Gardu / ROW satu penyulang (untuk gerebek saat padam). Admin bisa:
--   • Tugaskan (fungsi tugaskan lama per sumber) + nama paket gerebek
--   • "Teruskan ke LIGA" — temuan apa pun, juga yang sudah diteruskan ke
--     HARGAR/HARJAR/PDKB/PERABASAN. Masuk menu LIGA (web, di bawah PDKB).
--
-- Penanda disimpan di tabel SENDIRI berkunci temuan, supaya fungsi tugaskan
-- dan view temuan yang ada tidak berubah. Salinan ringkas temuannya (uraian,
-- lokasi, titik, foto) ikut disimpan untuk menu LIGA (web & HP nanti).
--
-- Kunci (dibuat web, sama dengan kunci tampilan):
--   jtm|<tiang_id>|<item>|<bagian>|<sirkit>|<tgl temuan>
--   jtr|<tiang_id>|<tiang_kode>|<temuan>|<tgl temuan>
--   gardu|<kode>|<ulp>|<item>|<bagian>|<tgl temuan>
--   inspeksi|<id>   ·   inspeksi_pohon|<id>
-- Tanggal temuan ikut kunci: temuan yang sama pada kunjungan berikutnya =
-- temuan baru, tidak mewarisi penanda lama.
--
-- Tahap 2 (menyusul): penugasan LIGA ke ULP + regu lain, kembalikan ke WO biasa.
-- Idempoten. Tidak butuh OTA.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.temuan_tanda (
  kunci         TEXT PRIMARY KEY,
  jenis         TEXT NOT NULL CHECK (jenis IN ('JTM', 'JTR', 'GARDU', 'ROW')),
  asal          TEXT NOT NULL,              -- jtm · jtr · gardu · inspeksi · inspeksi_pohon
  ulp           TEXT NOT NULL,
  penyulang     TEXT,
  objek         TEXT,                       -- kode tiang / gardu
  uraian        TEXT NOT NULL,
  lokasi        TEXT,
  lat           DOUBLE PRECISION,
  lng           DOUBLE PRECISION,
  foto_url      TEXT,
  ditemukan_pada DATE,
  paket         TEXT,                       -- nama paket gerebek (boleh kosong)
  liga          BOOLEAN NOT NULL DEFAULT false,
  liga_status   TEXT CHECK (liga_status IN ('Menunggu', 'Ditugaskan', 'Selesai', 'Dikembalikan')),
  liga_catatan  TEXT,
  liga_oleh     TEXT,
  liga_at       TIMESTAMPTZ,
  dibuat_oleh   TEXT,
  dibuat_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  diubah_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_temuan_tanda_penyulang ON public.temuan_tanda (ulp, penyulang);
CREATE INDEX IF NOT EXISTS ix_temuan_tanda_liga ON public.temuan_tanda (liga_status, ulp) WHERE liga;

ALTER TABLE public.temuan_tanda ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS temuan_tanda_baca ON public.temuan_tanda;
CREATE POLICY temuan_tanda_baca ON public.temuan_tanda FOR SELECT TO authenticated USING (true);
-- Tulis HANYA lewat RPC di bawah.
REVOKE INSERT, UPDATE, DELETE ON public.temuan_tanda FROM anon, authenticated;
GRANT SELECT ON public.temuan_tanda TO authenticated;


-- ── Tandai: paket gerebek dan/atau Teruskan ke LIGA ──────────────────────────
-- p_baris: [{kunci, jenis, asal, ulp, penyulang, objek, uraian, lokasi, lat,
--            lng, foto_url, ditemukan_pada}]
-- p_liga true  → masuk LIGA (status Menunggu). Yang sudah LIGA aktif dilewati.
-- p_liga false → hanya paket (dipakai sesudah Tugaskan). Penanda LIGA tetap.
-- p_paket kosong tidak menghapus paket yang sudah ada.
CREATE OR REPLACE FUNCTION public.tandai_temuan(
  p_baris   JSONB,
  p_paket   TEXT,
  p_liga    BOOLEAN,
  p_catatan TEXT,
  p_oleh    TEXT
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  b       JSONB;
  v_ulp   TEXT;
  v_paket TEXT := NULLIF(btrim(COALESCE(p_paket, '')), '');
  v_cat   TEXT := NULLIF(btrim(COALESCE(p_catatan, '')), '');
  n_ok    INT := 0;
  n_lewat INT := 0;
BEGIN
  IF jsonb_typeof(p_baris) IS DISTINCT FROM 'array' OR jsonb_array_length(p_baris) = 0 THEN
    RAISE EXCEPTION 'Tidak ada temuan yang dipilih.';
  END IF;
  IF NOT COALESCE(p_liga, false) AND v_paket IS NULL THEN
    RAISE EXCEPTION 'Nama paket kosong — tidak ada yang disimpan.';
  END IF;

  FOR b IN SELECT * FROM jsonb_array_elements(p_baris) LOOP
    v_ulp := upper(btrim(COALESCE(b->>'ulp', '')));
    IF v_ulp = '' OR COALESCE(b->>'kunci', '') = '' OR COALESCE(btrim(b->>'uraian'), '') = '' THEN
      RAISE EXCEPTION 'Data temuan tidak lengkap (kunci/ULP/uraian).';
    END IF;
    IF b->>'jenis' NOT IN ('JTM', 'JTR', 'GARDU', 'ROW') THEN
      RAISE EXCEPTION 'Jenis temuan % tidak dikenal.', COALESCE(b->>'jenis', '-');
    END IF;
    PERFORM public.wajib_boleh_ulp(v_ulp);

    IF COALESCE(p_liga, false) AND EXISTS (
      SELECT 1 FROM public.temuan_tanda t
      WHERE t.kunci = b->>'kunci' AND t.liga AND t.liga_status IN ('Menunggu', 'Ditugaskan')
    ) THEN
      n_lewat := n_lewat + 1;
      CONTINUE;
    END IF;

    INSERT INTO public.temuan_tanda AS t (
      kunci, jenis, asal, ulp, penyulang, objek, uraian, lokasi, lat, lng, foto_url, ditemukan_pada,
      paket, liga, liga_status, liga_catatan, liga_oleh, liga_at, dibuat_oleh
    ) VALUES (
      b->>'kunci', b->>'jenis', COALESCE(b->>'asal', ''), v_ulp,
      NULLIF(upper(btrim(COALESCE(b->>'penyulang', ''))), ''),
      NULLIF(b->>'objek', ''), btrim(b->>'uraian'), NULLIF(b->>'lokasi', ''),
      NULLIF(b->>'lat', '')::double precision, NULLIF(b->>'lng', '')::double precision,
      NULLIF(b->>'foto_url', ''), NULLIF(left(b->>'ditemukan_pada', 10), '')::date,
      v_paket, COALESCE(p_liga, false),
      CASE WHEN p_liga THEN 'Menunggu' END,
      CASE WHEN p_liga THEN v_cat END,
      CASE WHEN p_liga THEN p_oleh END,
      CASE WHEN p_liga THEN now() END,
      p_oleh
    )
    ON CONFLICT (kunci) DO UPDATE SET
      paket        = COALESCE(EXCLUDED.paket, t.paket),
      liga         = t.liga OR EXCLUDED.liga,
      liga_status  = CASE WHEN EXCLUDED.liga THEN 'Menunggu' ELSE t.liga_status END,
      liga_catatan = CASE WHEN EXCLUDED.liga THEN EXCLUDED.liga_catatan ELSE t.liga_catatan END,
      liga_oleh    = CASE WHEN EXCLUDED.liga THEN EXCLUDED.liga_oleh ELSE t.liga_oleh END,
      liga_at      = CASE WHEN EXCLUDED.liga THEN EXCLUDED.liga_at ELSE t.liga_at END,
      -- salinan temuan disegarkan (foto/lokasi bisa diperbaiki sejak ditandai)
      uraian = EXCLUDED.uraian, lokasi = EXCLUDED.lokasi, lat = EXCLUDED.lat, lng = EXCLUDED.lng,
      foto_url = EXCLUDED.foto_url, objek = EXCLUDED.objek,
      diubah_at = now();
    n_ok := n_ok + 1;
  END LOOP;

  RETURN jsonb_build_object('disimpan', n_ok, 'dilewati', n_lewat);
END $fn$;
REVOKE ALL ON FUNCTION public.tandai_temuan(JSONB, TEXT, BOOLEAN, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tandai_temuan(JSONB, TEXT, BOOLEAN, TEXT, TEXT) TO authenticated;


-- ── Batalkan LIGA — hanya selama belum ditugaskan ke regu ULP lain ───────────
CREATE OR REPLACE FUNCTION public.batal_liga_temuan(p_kunci TEXT, p_oleh TEXT)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE t public.temuan_tanda;
BEGIN
  SELECT * INTO t FROM public.temuan_tanda WHERE kunci = p_kunci FOR UPDATE;
  IF NOT FOUND OR NOT t.liga THEN RAISE EXCEPTION 'Temuan ini tidak ada di LIGA.'; END IF;
  PERFORM public.wajib_boleh_ulp(t.ulp);
  IF t.liga_status IS DISTINCT FROM 'Menunggu' THEN
    RAISE EXCEPTION 'Sudah % — tidak bisa dibatalkan dari sini.', COALESCE(t.liga_status, '-');
  END IF;
  UPDATE public.temuan_tanda
     SET liga = false, liga_status = NULL,
         liga_catatan = concat_ws(' · ', liga_catatan, 'dibatalkan ' || COALESCE(p_oleh, '-')),
         diubah_at = now()
   WHERE kunci = p_kunci;
END $fn$;
REVOKE ALL ON FUNCTION public.batal_liga_temuan(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.batal_liga_temuan(TEXT, TEXT) TO authenticated;
