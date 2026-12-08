-- =============================================================================
-- LIGA — WO PDF + material per item (8 Des 2026)
--
-- Keputusan user:
--   • WO LIGA dicetak dari temuan yang dicentang (lembar A3 seperti gambar survey).
--   • Tiap item yang masuk WO WAJIB diisi materialnya: boleh lebih dari satu,
--     boleh nihil.
--   • Nama material disimpan untuk dipakai lagi berikutnya.
--
--   1. temuan_tanda.liga_material JSONB: NULL = belum diisi, [] = nihil,
--      [{nama, satuan, jumlah}] = isinya.
--   2. material_nama — daftar nama material (umum, bukan khusus LIGA, supaya
--      modul lain bisa memakainya). Unik tanpa beda huruf besar/kecil.
--   3. simpan_material_liga(p_isi) — [{kunci, uraian?, material:[…]}] sekaligus;
--      nama yang dipakai otomatis masuk / dihitung di material_nama. uraian =
--      nama pekerjaan yang disunting admin (salinan LIGA; kosong = tetap).
--   4. pekerjaan_nama (8 Des, susulan) — nama pekerjaan sebagai SARAN berikutnya
--      beserta material terakhirnya: dipilih → material terisi otomatis
--      (tetap bisa diubah). Terisi otomatis oleh simpan_material_liga.
-- Idempoten. Tidak butuh OTA.
-- =============================================================================

ALTER TABLE public.temuan_tanda ADD COLUMN IF NOT EXISTS liga_material JSONB;


CREATE TABLE IF NOT EXISTS public.material_nama (
  id       SERIAL PRIMARY KEY,
  nama     TEXT NOT NULL CHECK (btrim(nama) <> ''),
  satuan   TEXT,
  dipakai  INTEGER NOT NULL DEFAULT 0,
  terakhir TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_material_nama ON public.material_nama (upper(nama));

ALTER TABLE public.material_nama ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS material_nama_baca ON public.material_nama;
CREATE POLICY material_nama_baca ON public.material_nama FOR SELECT TO authenticated USING (true);
-- Tulis HANYA lewat RPC.
REVOKE INSERT, UPDATE, DELETE ON public.material_nama FROM anon, authenticated;
GRANT SELECT ON public.material_nama TO authenticated;


CREATE TABLE IF NOT EXISTS public.pekerjaan_nama (
  id       SERIAL PRIMARY KEY,
  nama     TEXT NOT NULL CHECK (btrim(nama) <> ''),
  material JSONB NOT NULL DEFAULT '[]'::jsonb,   -- material terakhir dipakai; [] = nihil
  dipakai  INTEGER NOT NULL DEFAULT 0,
  terakhir TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_pekerjaan_nama ON public.pekerjaan_nama (upper(nama));

ALTER TABLE public.pekerjaan_nama ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pekerjaan_nama_baca ON public.pekerjaan_nama;
CREATE POLICY pekerjaan_nama_baca ON public.pekerjaan_nama FOR SELECT TO authenticated USING (true);
REVOKE INSERT, UPDATE, DELETE ON public.pekerjaan_nama FROM anon, authenticated;
GRANT SELECT ON public.pekerjaan_nama TO authenticated;


CREATE OR REPLACE FUNCTION public.simpan_material_liga(p_isi JSONB)
RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  e      JSONB;
  bersih JSONB;
  v_ur   TEXT;
  n      INTEGER := 0;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Masuk dulu.'; END IF;
  IF jsonb_typeof(p_isi) <> 'array' THEN RAISE EXCEPTION 'Isian material tidak dikenal.'; END IF;

  FOR e IN SELECT x FROM jsonb_array_elements(p_isi) x LOOP
    -- Baris tanpa nama dibuang; nama kembar dalam satu item digabung jumlahnya.
    SELECT COALESCE(jsonb_agg(jsonb_build_object('nama', m.nama, 'satuan', m.satuan, 'jumlah', m.jumlah) ORDER BY m.urut), '[]'::jsonb)
      INTO bersih
      FROM (
        SELECT min(btrim(x->>'nama')) AS nama,
               max(NULLIF(btrim(COALESCE(x->>'satuan', '')), '')) AS satuan,
               sum((x->>'jumlah')::numeric) AS jumlah,
               min(o) AS urut
        FROM jsonb_array_elements(COALESCE(e->'material', '[]'::jsonb)) WITH ORDINALITY AS t(x, o)
        WHERE btrim(COALESCE(x->>'nama', '')) <> ''
        GROUP BY upper(btrim(x->>'nama'))
      ) m;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(bersih) x WHERE (x->>'jumlah') IS NULL OR (x->>'jumlah')::numeric <= 0) THEN
      RAISE EXCEPTION 'Jumlah material harus lebih dari 0.';
    END IF;

    UPDATE public.temuan_tanda SET
      liga_material = bersih,
      uraian        = COALESCE(NULLIF(btrim(COALESCE(e->>'uraian', '')), ''), uraian),
      diubah_at     = now()
     WHERE kunci = e->>'kunci' AND liga
    RETURNING btrim(uraian) INTO v_ur;
    IF NOT FOUND THEN CONTINUE; END IF;
    n := n + 1;

    -- Saran nama pekerjaan + material terakhirnya.
    IF v_ur <> '' THEN
      INSERT INTO public.pekerjaan_nama (nama, material, dipakai, terakhir)
      VALUES (v_ur, bersih, 1, now())
      ON CONFLICT ((upper(nama))) DO UPDATE
        SET material = EXCLUDED.material,
            dipakai  = pekerjaan_nama.dipakai + 1,
            terakhir = now();
    END IF;

    INSERT INTO public.material_nama (nama, satuan, dipakai, terakhir)
    SELECT x->>'nama', x->>'satuan', 1, now() FROM jsonb_array_elements(bersih) x
    ON CONFLICT ((upper(nama))) DO UPDATE
      SET satuan   = COALESCE(EXCLUDED.satuan, material_nama.satuan),
          dipakai  = material_nama.dipakai + 1,
          terakhir = now();
  END LOOP;
  RETURN n;
END $fn$;
REVOKE ALL ON FUNCTION public.simpan_material_liga(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.simpan_material_liga(JSONB) TO authenticated;

-- ── 5. Isi awal saran dari material yang SUDAH tersimpan ─────────────────────
-- Item yang diisi sebelum pekerjaan_nama ada belum tercatat sebagai saran.
-- Per nama pekerjaan diambil isian TERBARU; saran yang sudah ada tidak ditimpa.
INSERT INTO public.pekerjaan_nama (nama, material, dipakai, terakhir)
SELECT DISTINCT ON (upper(btrim(t.uraian)))
       btrim(t.uraian), t.liga_material,
       count(*) OVER (PARTITION BY upper(btrim(t.uraian))), t.diubah_at
FROM public.temuan_tanda t
WHERE t.liga AND t.liga_material IS NOT NULL AND btrim(t.uraian) <> ''
ORDER BY upper(btrim(t.uraian)), t.diubah_at DESC
ON CONFLICT ((upper(nama))) DO NOTHING;

NOTIFY pgrst, 'reload schema';

-- ── Periksa ──────────────────────────────────────────────────────────────────
--   SELECT nama, satuan, dipakai FROM material_nama ORDER BY dipakai DESC;
--   SELECT nama, material, dipakai FROM pekerjaan_nama ORDER BY dipakai DESC;
