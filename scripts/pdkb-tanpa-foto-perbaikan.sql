-- Perbaikan pdkb-tanpa-foto-dan-temuan.sql (7 Des 2026):
-- CHECK pdkb_pekerjaan_foto_atau_tanpa menolak "simpan tanpa foto", karena baris
-- disisipkan sebelum tanpa_foto diisi. Penjaganya cukup di simpan_pekerjaan_pdkb.
ALTER TABLE public.pdkb_pekerjaan DROP CONSTRAINT IF EXISTS pdkb_pekerjaan_foto_atau_tanpa;
