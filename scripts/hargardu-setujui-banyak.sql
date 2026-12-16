-- ════════════════════════════════════════════════════════════════════════════
-- Pemeliharaan Gardu: setujui sekaligus + hak akses ULP (16 Des 2026)
-- Jalankan manual di Supabase SQL Editor. Idempoten.
-- ════════════════════════════════════════════════════════════════════════════
-- 1. `putuskan_pemeliharaan` memeriksa hak akses ULP (wajib_boleh_ulp: UP3
--    semua ULP, admin ULP-nya sendiri). Dulu tidak memeriksa sama sekali —
--    siapa pun yang login bisa memutuskan pekerjaan ULP mana pun lewat RPC.
--    Pemanggilnya hanya tombol web (sudah dicek: tidak ada cron/fungsi lain).
-- 2. `setujui_pemeliharaan_banyak(p_id uuid[], p_nama)` — HANYA menyetujui
--    (menolak tetap satu per satu karena wajib beralasan). Per pekerjaan
--    memanggil `putuskan_pemeliharaan`, jadi aturannya persis sama dengan
--    tombol Setujui. Dilewati (tidak menggagalkan yang lain):
--      - tidak ditemukan / status bukan 'Selesai' (menunggu persetujuan),
--      - masih punya usulan koreksi master yang menunggu (kVA/titik harus
--        dilihat sendiri di detail, seperti selama ini).
--    Hak akses ULP diperiksa untuk SEMUA ULP yang terlibat sebelum ada yang
--    diubah; satu saja tidak berhak → seluruhnya ditolak.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. Hak akses ULP di putuskan_pemeliharaan ────────────────────────────────
DO $do$
DECLARE
  def  TEXT;
  lama TEXT := E'  IF NOT FOUND THEN RAISE EXCEPTION ''Pemeliharaan tidak ditemukan''; END IF;';
  sisip TEXT := E'\n  -- ★ hargardu-setujui-banyak.sql (16 Des 2026): UP3 semua ULP, admin ULP sendiri.\n'
             || E'  PERFORM public.wajib_boleh_ulp(m.ulp);';
BEGIN
  SELECT replace(pg_get_functiondef('public.putuskan_pemeliharaan(uuid, boolean, text, text)'::regprocedure), E'\r\n', E'\n')
    INTO def;
  IF position('wajib_boleh_ulp' IN def) > 0 THEN
    RAISE NOTICE 'putuskan_pemeliharaan sudah memeriksa hak akses ULP — dilewati.';
    RETURN;
  END IF;
  IF (length(def) - length(replace(def, lama, ''))) / length(lama) <> 1 THEN
    RAISE EXCEPTION 'putuskan_pemeliharaan: penanda tidak ditemukan tepat sekali — skrip dihentikan, tidak ada yang berubah.';
  END IF;
  EXECUTE replace(def, lama, lama || sisip);
END $do$;

-- ── 2. Setujui sekaligus ─────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.setujui_pemeliharaan_banyak(p_id UUID[], p_nama TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  ids      UUID[];
  k        UUID;
  m        RECORD;
  unit     TEXT;
  n        INT := 0;
  dilewati JSONB := '[]'::jsonb;
BEGIN
  SELECT array_agg(DISTINCT x) INTO ids FROM unnest(COALESCE(p_id, '{}')) x WHERE x IS NOT NULL;
  IF COALESCE(cardinality(ids), 0) = 0 THEN RAISE EXCEPTION 'Pilih minimal satu pemeliharaan.'; END IF;
  IF cardinality(ids) > 500 THEN RAISE EXCEPTION 'Paling banyak 500 pemeliharaan sekali setujui.'; END IF;

  -- Hak akses dulu, untuk setiap ULP yang terlibat — sebelum apa pun berubah.
  FOR unit IN SELECT DISTINCT p.ulp FROM public.pemeliharaan_gardu p WHERE p.id = ANY (ids) LOOP
    PERFORM public.wajib_boleh_ulp(unit);
  END LOOP;

  FOREACH k IN ARRAY ids LOOP
    SELECT p.id, p.gardu_kode, p.status INTO m FROM public.pemeliharaan_gardu p WHERE p.id = k FOR UPDATE;
    IF NOT FOUND THEN
      dilewati := dilewati || jsonb_build_object('gardu', k::text, 'sebab', 'Pemeliharaan tidak ditemukan.');
      CONTINUE;
    END IF;
    IF m.status <> 'Selesai' THEN
      dilewati := dilewati || jsonb_build_object('gardu', m.gardu_kode,
        'sebab', format('Berstatus %s, bukan menunggu persetujuan.', m.status));
      CONTINUE;
    END IF;
    IF EXISTS (SELECT 1 FROM public.master_usulan u
                WHERE u.sumber_modul = 'pemeliharaan_gardu' AND u.sumber_id = k AND u.status = 'menunggu') THEN
      dilewati := dilewati || jsonb_build_object('gardu', m.gardu_kode,
        'sebab', 'Masih ada koreksi master menunggu — setujui lewat detail.');
      CONTINUE;
    END IF;
    PERFORM public.putuskan_pemeliharaan(k, true, p_nama, NULL);
    n := n + 1;
  END LOOP;

  RETURN jsonb_build_object('disetujui', n, 'dilewati', dilewati);
END $fn$;

REVOKE ALL ON FUNCTION public.setujui_pemeliharaan_banyak(UUID[], TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.setujui_pemeliharaan_banyak(UUID[], TEXT) TO authenticated;

-- ── 3. Periksa (hanya membaca) ───────────────────────────────────────────────
-- Harapan: kedua baris = true.
SELECT position('wajib_boleh_ulp' IN pg_get_functiondef('public.putuskan_pemeliharaan(uuid, boolean, text, text)'::regprocedure)) > 0
         AS putuskan_cek_ulp,
       to_regprocedure('public.setujui_pemeliharaan_banyak(uuid[], text)') IS NOT NULL AS fungsi_banyak_ada;
