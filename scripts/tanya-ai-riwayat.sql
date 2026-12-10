-- =============================================================================
-- Riwayat Tanya AI (10 Des 2026, rencana-tanya-ai-lokal.md keputusan T3).
-- Jalankan manual di Supabase SQL Editor. Aman diulang.
--
-- Satu baris = satu pertanyaan: siapa, apa jawabannya, alat apa yang dipanggil
-- (argumen + lama + galat), model, lama total. Dipakai untuk menemukan jawaban
-- yang salah/kaku lalu memperbaiki alat atau instruksinya.
--
-- Ditulis HANYA oleh server (service role, app/api/chat/route.ts).
-- Dibaca HANYA UP3.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.tanya_ai_riwayat (
  id          BIGSERIAL PRIMARY KEY,
  dibuat_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_id     UUID,
  nama        TEXT,
  role        TEXT,
  unit        TEXT,
  pertanyaan  TEXT NOT NULL,
  jawaban     TEXT,
  alat        JSONB NOT NULL DEFAULT '[]'::jsonb,
  model       TEXT,
  durasi_ms   INT,
  galat       TEXT
);

CREATE INDEX IF NOT EXISTS tanya_ai_riwayat_waktu ON public.tanya_ai_riwayat (dibuat_at DESC);

ALTER TABLE public.tanya_ai_riwayat ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tanya_ai_riwayat FROM anon, authenticated;
GRANT SELECT ON public.tanya_ai_riwayat TO authenticated;

DROP POLICY IF EXISTS tanya_ai_riwayat_up3 ON public.tanya_ai_riwayat;
CREATE POLICY tanya_ai_riwayat_up3 ON public.tanya_ai_riwayat
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role = 'UP3'));
