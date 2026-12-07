-- =============================================================================
-- Temuan per Penyulang — saringan SEGMEN (7 Des 2026)
--
-- Padam sering "dari segmen ini sampai segmen itu", jadi temuan dikelompokkan
-- per segmen supaya admin mudah memilah JTM / Gardu / ROW / JTR di rentang itu.
--
-- segmen_temuan_penyulang(penyulang, ulp, tiang[], gardu[]) → JSON:
--   segmen : segmen aktif penyulang itu, urut section hulu → hilir lalu nama
--            (dari segmen_section_utama — segmen tanpa tiang tidak ada).
--   tiang  : {tiang_id: segmen_id} — tiang temuan JTM/ROW (segmen_tiang).
--   gardu  : {kode: segmen_id}     — gardu temuan Gardu/JTR, lewat tiang
--            tempat gardu berdiri (gardu_jtm_tiang).
-- Tiang di beberapa segmen penyulang yang sama → segmen pertama menurut urutan.
--
-- Hanya-baca, tidak mengubah apa pun. Tidak butuh OTA.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.segmen_temuan_penyulang(
  p_penyulang TEXT,
  p_ulp       TEXT,
  p_tiang     UUID[],
  p_gardu     TEXT[]
) RETURNS JSONB
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $fn$
WITH s AS (
  SELECT u.segmen_id, u.segmen_nama, u.section_nama, u.section_urutan,
         row_number() OVER (ORDER BY u.section_urutan, u.section_nama, u.segmen_nama, u.segmen_id) AS urut
  FROM public.segmen_section_utama u
  JOIN public.segmen sg ON sg.id = u.segmen_id AND sg.status = 'aktif'
  WHERE upper(u.penyulang) = upper(btrim(p_penyulang)) AND upper(u.ulp) = upper(btrim(p_ulp))
), t AS (
  SELECT DISTINCT ON (st.tiang_id) st.tiang_id, st.segmen_id
  FROM public.segmen_tiang st
  JOIN s ON s.segmen_id = st.segmen_id
  WHERE st.tiang_id = ANY (COALESCE(p_tiang, '{}'))
  ORDER BY st.tiang_id, s.urut
), g AS (
  SELECT DISTINCT ON (gt.gardu_kode) gt.gardu_kode, st.segmen_id
  FROM public.gardu_jtm_tiang gt
  JOIN public.segmen_tiang st ON st.tiang_id = gt.tiang_id
  JOIN s ON s.segmen_id = st.segmen_id
  WHERE gt.gardu_kode = ANY (SELECT upper(btrim(x)) FROM unnest(COALESCE(p_gardu, '{}')) x)
  ORDER BY gt.gardu_kode, s.urut
)
SELECT jsonb_build_object(
  'segmen', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', segmen_id, 'nama', segmen_nama, 'section', section_nama) ORDER BY urut) FROM s), '[]'),
  'tiang',  COALESCE((SELECT jsonb_object_agg(tiang_id, segmen_id) FROM t), '{}'),
  'gardu',  COALESCE((SELECT jsonb_object_agg(gardu_kode, segmen_id) FROM g), '{}')
);
$fn$;
REVOKE ALL ON FUNCTION public.segmen_temuan_penyulang(TEXT, TEXT, UUID[], TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.segmen_temuan_penyulang(TEXT, TEXT, UUID[], TEXT[]) TO authenticated;
