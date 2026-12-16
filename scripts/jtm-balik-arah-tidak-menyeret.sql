-- ════════════════════════════════════════════════════════════════════════════
-- Balik arah JTM: membalik satu penyulang TIDAK PERNAH menyeret penyulang lain
-- (16 Des 2026)
--
-- Masalah: 30 Nov admin Ampenan membalik batang TERONG TAWAH (tombol "Balik
-- arah" di tiang KUR-0xx) lalu membaliknya lagi. KURANJI menumpang di tiang
-- itu tanpa induk sendiri (= ikut batang), jadi ikut terbalik dua kali dan
-- kini mengalir berlawanan: garis KURANJI putus di KUR-086 | KUR-087, dan
-- KUR-132 ↔ KUR-133 melingkar.
--
-- Isi:
--   1. _jtm_balik_arah (batang): sebelum induk batang diubah, induk lama tiap
--      penyulang yang menumpang di rantai & hilirnya dicatat; sesudahnya yang
--      arahnya berubah dikembalikan ke induk lamanya (disimpan sebagai induk
--      khusus penyulang itu). Kembalian baru: 'tetap' (penyulang menumpang di
--      rantai — arahnya tidak berubah), 'induk_disimpan' (berapa yang dikunci).
--      'ikut_terbalik' tetap ada, selalu [] (web lama tidak rusak).
--   2. _jtm_balik_arah_penyulang (menumpang): kembalian baru 'pemilik' —
--      penyulang pemilik tiang di rantai (arahnya tetap).
--   3. Data: KURANJI KUR-087 … KUR-132 dibalik ikut KUR-086 (46 tiang), sama
--      persis dengan tombol "Balik arah KURANJI (menumpang)". Dilewati kalau
--      sudah dibetulkan dari peta.
--
-- Aman dijalankan ulang (penanda + penjaga keadaan).
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. _jtm_balik_arah: kunci arah penyulang yang menumpang ──────────────────
DO $patch$
DECLARE
  f   TEXT;
  def TEXT;
  baru TEXT;
  m   TEXT[];
  r   TEXT[];
  i   INT;
BEGIN
  f := 'public._jtm_balik_arah(uuid,uuid,uuid,boolean,text,text)'::regprocedure::text;
  def := replace(pg_get_functiondef(f::regprocedure), E'\r\n', E'\n');
  IF position('induk_disimpan' IN def) > 0 THEN
    RAISE NOTICE '_jtm_balik_arah sudah ditambal — dilewati.';
    RETURN;
  END IF;

  m := ARRAY[
    -- a. variabel
    E'  ikut    JSONB;\n',
    -- b. daftar "ikut terbalik" → daftar "tetap"
    E'  SELECT COALESCE(jsonb_agg(DISTINCT kp.penyulang), ''[]''::jsonb) INTO ikut\n  FROM public.tiang_kode_penyulang kp\n  WHERE kp.tiang_id = ANY(jalur) AND NOT kp.utama AND kp.induk_id IS NULL\n    AND upper(kp.penyulang) <> upper(a.penyulang);\n',
    -- c. catat induk lama sebelum batang diubah
    E'    -- B dulu: memutus rantai lama dari bawah',
    -- d. kembalikan yang berubah, sesudah induk batang diubah
    E'    INSERT INTO public.master_audit\n      (entitas, entitas_kode, ulp, field, nilai_lama, nilai_baru, aksi, oleh_uid, oleh_nama)\n    SELECT ''tiang'', x->>''kode'', COALESCE(a.ulp, ''-''), ''induk_id'',',
    -- e. kembalian
    E'    ''ikut_terbalik'', ikut);'
  ];
  r := ARRAY[
    E'  ikut    JSONB;\n  tetap   JSONB;\n  s_tiang UUID[];\n  s_peny  TEXT[];\n  s_induk UUID[];\n  pin_n   INT := 0;\n',
    E'  -- ★ 16 Des 2026: penyulang yang menumpang TIDAK ikut terbalik — induk\n  -- lamanya dikunci saat diterapkan. ''ikut_terbalik'' selalu [] (web lama).\n  ikut := ''[]''::jsonb;\n  SELECT COALESCE(jsonb_agg(DISTINCT kp.penyulang), ''[]''::jsonb) INTO tetap\n  FROM public.tiang_kode_penyulang kp\n  WHERE kp.tiang_id = ANY(jalur) AND NOT kp.utama\n    AND upper(kp.penyulang) <> upper(a.penyulang);\n',
    E'    -- ★ Induk efektif penyulang lain yang ikut batang (induk_id kosong), di\n    -- A dan seluruh hilirnya — dicatat SEBELUM induk batang berubah.\n    WITH RECURSIVE turun AS (\n      SELECT p_dari AS id\n      UNION\n      SELECT t.id FROM public.tiang t JOIN turun ON t.induk_id = turun.id\n    )\n    SELECT array_agg(kp.tiang_id), array_agg(kp.penyulang),\n           array_agg(public.jtm_induk_di_penyulang(kp.tiang_id, kp.penyulang))\n      INTO s_tiang, s_peny, s_induk\n    FROM turun JOIN public.tiang_kode_penyulang kp ON kp.tiang_id = turun.id\n    WHERE NOT kp.utama AND kp.induk_id IS NULL\n      AND upper(kp.penyulang) <> upper(a.penyulang);\n\n    -- B dulu: memutus rantai lama dari bawah',
    E'    -- ★ Yang arahnya berubah karena batang dibalik: kunci ke induk lamanya.\n    FOR i IN 1..COALESCE(array_length(s_tiang, 1), 0) LOOP\n      IF s_induk[i] IS NOT NULL\n         AND public.jtm_induk_di_penyulang(s_tiang[i], s_peny[i]) IS DISTINCT FROM s_induk[i] THEN\n        UPDATE public.tiang_kode_penyulang SET induk_id = s_induk[i], updated_at = now()\n         WHERE tiang_id = s_tiang[i] AND upper(penyulang) = upper(s_peny[i]);\n        INSERT INTO public.master_audit\n          (entitas, entitas_kode, ulp, field, nilai_lama, nilai_baru, aksi, oleh_uid, oleh_nama)\n        VALUES (''tiang'', COALESCE(public._jtm_nama_di(s_tiang[i], s_peny[i]), ''-''), COALESCE(a.ulp, ''-''), ''induk_penyulang'',\n                jsonb_build_object(''penyulang'', s_peny[i], ''induk'', NULL),\n                jsonb_build_object(''penyulang'', s_peny[i], ''induk'', public._jtm_nama_di(s_induk[i], s_peny[i]),\n                                   ''lewat'', ''dikunci saat balik arah '' || a.penyulang),\n                ''koreksi_meja'', auth.uid(), p_oleh);\n        pin_n := pin_n + 1;\n      END IF;\n    END LOOP;\n\n    INSERT INTO public.master_audit\n      (entitas, entitas_kode, ulp, field, nilai_lama, nilai_baru, aksi, oleh_uid, oleh_nama)\n    SELECT ''tiang'', x->>''kode'', COALESCE(a.ulp, ''-''), ''induk_id'',',
    E'    ''ikut_terbalik'', ikut,\n    ''tetap'', tetap,\n    ''induk_disimpan'', pin_n);'
  ];

  baru := def;
  FOR i IN 1..array_length(m, 1) LOOP
    IF (length(baru) - length(replace(baru, m[i], ''))) / length(m[i]) <> 1 THEN
      RAISE EXCEPTION '_jtm_balik_arah: penanda % tidak ditemukan tepat sekali — tambalan dibatalkan.', i;
    END IF;
    baru := replace(baru, m[i], r[i]);
  END LOOP;
  EXECUTE baru;
  RAISE NOTICE '_jtm_balik_arah ditambal.';
END $patch$;

-- ── 2. _jtm_balik_arah_penyulang: sebut pemilik tiang di kembalian ───────────
DO $patch$
DECLARE
  f   TEXT;
  def TEXT;
  m   TEXT := E'    ''ikut_terbalik'', ''[]''::jsonb);';
BEGIN
  f := 'public._jtm_balik_arah_penyulang(text,uuid,uuid,uuid,boolean,text,text)'::regprocedure::text;
  def := replace(pg_get_functiondef(f::regprocedure), E'\r\n', E'\n');
  IF position('''pemilik''' IN def) > 0 THEN
    RAISE NOTICE '_jtm_balik_arah_penyulang sudah ditambal — dilewati.';
    RETURN;
  END IF;
  IF (length(def) - length(replace(def, m, ''))) / length(m) <> 1 THEN
    RAISE EXCEPTION '_jtm_balik_arah_penyulang: penanda tidak ditemukan tepat sekali — dibatalkan.';
  END IF;
  EXECUTE replace(def, m,
    E'    ''ikut_terbalik'', ''[]''::jsonb,\n    -- ★ 16 Des 2026: pemilik tiang di rantai — arahnya tidak berubah.\n    ''pemilik'', (SELECT COALESCE(jsonb_agg(DISTINCT t.penyulang), ''[]''::jsonb)\n                FROM unnest(jalur) j(id) JOIN public.tiang t ON t.id = j.id\n                WHERE t.penyulang IS NOT NULL));');
  RAISE NOTICE '_jtm_balik_arah_penyulang ditambal.';
END $patch$;

-- ── 3. Data: KURANJI KUR-087 … KUR-132 ikut KUR-086 ─────────────────────────
DO $data$
DECLARE
  id086 UUID; id087 UUID; id088 UUID; id132 UUID;
  hasil JSONB;
BEGIN
  SELECT tiang_id INTO id086 FROM public.tiang_kode_penyulang WHERE upper(penyulang) = 'KURANJI' AND kode = 'KUR-086';
  SELECT tiang_id INTO id087 FROM public.tiang_kode_penyulang WHERE upper(penyulang) = 'KURANJI' AND kode = 'KUR-087';
  SELECT tiang_id INTO id088 FROM public.tiang_kode_penyulang WHERE upper(penyulang) = 'KURANJI' AND kode = 'KUR-088';
  SELECT tiang_id INTO id132 FROM public.tiang_kode_penyulang WHERE upper(penyulang) = 'KURANJI' AND kode = 'KUR-132';
  IF id086 IS NULL OR id087 IS NULL OR id088 IS NULL OR id132 IS NULL THEN
    RAISE NOTICE 'KURANJI: tiang KUR-086/087/088/132 tidak lengkap (nama sudah berubah?) — dilewati, betulkan dari peta.';
    RETURN;
  END IF;
  IF public.jtm_induk_di_penyulang(id087, 'KURANJI') IS DISTINCT FROM id088 THEN
    RAISE NOTICE 'KURANJI: induk KUR-087 bukan KUR-088 lagi (sudah dibetulkan?) — dilewati.';
    RETURN;
  END IF;

  hasil := public._jtm_balik_arah_penyulang(
    'KURANJI', id132, id087, id086, true,
    'Kuranji terseret balik arah batang Terong Tawah 30 Nov 2026', 'Perbaikan sistem');
  IF jsonb_array_length(hasil->'tiang') <> 46 THEN
    RAISE EXCEPTION 'KURANJI: rantai % tiang, diharapkan 46 — dibatalkan.', jsonb_array_length(hasil->'tiang');
  END IF;
  RAISE NOTICE 'KURANJI: % tiang dibalik (KUR-087 … KUR-132 ikut KUR-086).', jsonb_array_length(hasil->'tiang');
END $data$;

-- ── Cek (harus: KUR-087 → KUR-086, KUR-132 → KUR-131, KUR-133 → KUR-132) ─────
SELECT kp.kode,
       public._jtm_nama_di(public.jtm_induk_di_penyulang(kp.tiang_id, 'KURANJI'), 'KURANJI') AS induk_kuranji
FROM public.tiang_kode_penyulang kp
WHERE upper(kp.penyulang) = 'KURANJI' AND kp.kode IN ('KUR-086', 'KUR-087', 'KUR-088', 'KUR-131', 'KUR-132', 'KUR-133')
ORDER BY kp.kode;
