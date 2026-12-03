-- =============================================================================
-- Penugasan Khusus (P0) yantek — tarikan APKT `detailCheckInCheckOutKhusus`
-- (2 Des 2026). Kembaran `yantek_harian` (WO gangguan), satu baris per
-- TANGGAL CATAT × POSKO. Dipisah tabel supaya daftar tanggal, Papan Juara, dan
-- rating WO gangguan tidak tersentuh.
--
-- Satu nomor tugas (P…) tercatat sekali PER PERSONIL (1–3 orang piket); P0
-- dihitung per nama personil, sama dengan WO gangguan (satuPerPetugas).
-- Baris APKT tidak membawa id_posko — perintah konsol Smart menyisipkannya.
-- Idempoten.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.yantek_khusus_harian (
  tanggal       TEXT NOT NULL,              -- 'YYYY-MM-DD' dari waktu_catat, atau 'unknown'
  id_posko      INT  NOT NULL,              -- 441501 Ampenan · 441101 Cakra · 441301 Tanjung · 441701 Gerung; 0 = tanpa posko
  label         TEXT,
  rows          JSONB NOT NULL DEFAULT '[]'::jsonb,
  jumlah        INT GENERATED ALWAYS AS (jsonb_array_length(rows)) STORED,
  disimpan_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  disimpan_oleh UUID,
  PRIMARY KEY (tanggal, id_posko),
  CONSTRAINT yantek_khusus_harian_tanggal_valid CHECK (tanggal ~ '^\d{4}-\d{2}-\d{2}$' OR tanggal = 'unknown'),
  CONSTRAINT yantek_khusus_harian_rows_larik CHECK (jsonb_typeof(rows) = 'array')
);

COMMENT ON TABLE public.yantek_khusus_harian IS
  'Tarikan Penugasan Khusus (P0) APKT per tanggal catat × posko. Kembaran yantek_harian (WO gangguan).';

ALTER TABLE public.yantek_khusus_harian ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS yantek_khusus_harian_semua ON public.yantek_khusus_harian;
CREATE POLICY yantek_khusus_harian_semua ON public.yantek_khusus_harian
  FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.yantek_khusus_harian TO authenticated;

NOTIFY pgrst, 'reload schema';
