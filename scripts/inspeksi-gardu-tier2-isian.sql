-- =============================================================================
-- Inspeksi Gardu Tier 2 — isian suhu berhalaman + temuan dari Δ suhu (6 Des 2026)
-- Jalankan manual di Supabase SQL Editor, SESUDAH inspeksi-gardu-isian.sql.
-- Idempoten.
--
-- ⚠ URUTAN: OTA HP DULU, baru SQL ini. HP lama membaca SELURUH katalog isian
--   tanpa saringan tier, jadi begitu isian Tier 2 ada di tabel, HP lama
--   memasukkannya ke formulir Tier 1.
--
-- Keputusan user 6 Des 2026:
--   • Tier 2 = isian per bagian seperti Tier 1, katalog yang sama (kolom tier):
--       Suhu ambien (halaman pertama, wajib, dasar Δ ambien)
--       Arrester      : suhu R/S/T + dB (hasil alat, boleh kosong — alat belum ada)
--       Fuse Cut Out  : suhu R/S/T + dB (boleh kosong)
--       Inlet / Outlet: suhu inlet (bushing sekunder, PHB TR),
--                       suhu outlet (sambungan JTR, PHB TR)
--       PHB TR        : suhu busbar PHB TR
--       Trafo         : suhu body, bushing TM, bushing TR
--     Tiap bagian: 1 FOTO THERMAL wajib + catatan pekerjaan (boleh kosong).
--   • Temuan otomatis dari Δ, untuk semua isian suhu Tier 2:
--       Δ sejenis = suhu tertinggi − terendah antar rincian satu isian
--                   (fasa R/S/T, dua ujung inlet/outlet);
--       Δ ambien  = suhu titik tertinggi − suhu ambien.
--     Batas bertingkat (diatur di Pengaturan, UP3):
--       Δ sejenis ≥ 4 Biasa · ≥ 8 Rawan · ≥ 15 Urgent
--       Δ ambien  ≥ 10 Biasa · ≥ 20 Rawan · ≥ 40 Urgent
--     Satu isian = paling banyak satu temuan, prioritas = tingkat tertinggi.
--   • dB dicatat saja, tidak dinilai.
--
-- Isi:
--   1. igardu_isian_ref + tier, peran ('ambien' | 'suhu' | NULL)
--   2. igardu_pengaturan + batas Δ
--   3. Isian awal Tier 2
--   4. kirim_inspeksi_gardu_isi — menerima Tier 1 & 2, kelengkapan per tier,
--      + temuan Δ untuk Tier 2  (⚠ definisi TERBARU kini di SINI)
--   5. simpan_igardu_isian + tier, peran (⚠ definisi TERBARU kini di SINI)
--   6. simpan_igardu_batas_suhu (baru)
-- =============================================================================

-- ── 1. Katalog: tier + peran suhu ────────────────────────────────────────────
ALTER TABLE public.igardu_isian_ref
  ADD COLUMN IF NOT EXISTS tier  TEXT NOT NULL DEFAULT '1',
  ADD COLUMN IF NOT EXISTS peran TEXT;
ALTER TABLE public.igardu_isian_ref DROP CONSTRAINT IF EXISTS igardu_isian_tier_valid;
ALTER TABLE public.igardu_isian_ref ADD CONSTRAINT igardu_isian_tier_valid CHECK (tier IN ('1', '2'));
ALTER TABLE public.igardu_isian_ref DROP CONSTRAINT IF EXISTS igardu_isian_peran_valid;
ALTER TABLE public.igardu_isian_ref ADD CONSTRAINT igardu_isian_peran_valid
  CHECK (peran IS NULL OR (peran IN ('ambien', 'suhu') AND tipe = 'angka'));


-- ── 2. Batas Δ ───────────────────────────────────────────────────────────────
ALTER TABLE public.igardu_pengaturan
  ADD COLUMN IF NOT EXISTS dt_sejenis_biasa  NUMERIC NOT NULL DEFAULT 4,
  ADD COLUMN IF NOT EXISTS dt_sejenis_rawan  NUMERIC NOT NULL DEFAULT 8,
  ADD COLUMN IF NOT EXISTS dt_sejenis_urgent NUMERIC NOT NULL DEFAULT 15,
  ADD COLUMN IF NOT EXISTS dt_ambien_biasa   NUMERIC NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS dt_ambien_rawan   NUMERIC NOT NULL DEFAULT 20,
  ADD COLUMN IF NOT EXISTS dt_ambien_urgent  NUMERIC NOT NULL DEFAULT 40;


-- ── 3. Isian awal Tier 2 ─────────────────────────────────────────────────────
-- Foto thermal satu per bagian, dipasang di isian suhu pertama bagian itu.
-- ON CONFLICT DO NOTHING: menjalankan ulang tidak menimpa suntingan Pengaturan.
INSERT INTO public.igardu_isian_ref
  (kode, tier, peran, bagian, nama, tipe, satuan, rincian, per_jurusan, foto, wajib, item_tl, urutan) VALUES
  ('t2_ambien',       '2', 'ambien', 'Suhu ambien',    'Suhu ambien',           'angka', '°C', '{}',                                false, false, true,  NULL,               300),
  ('t2_arrester',     '2', 'suhu',   'Arrester',       'Suhu arrester',         'angka', '°C', '{R,S,T}',                           false, true,  true,  'arrester',         310),
  ('t2_arrester_db',  '2', NULL,     'Arrester',       'dB arrester',           'angka', 'dB', '{}',                                false, false, false, NULL,               320),
  ('t2_fco',          '2', 'suhu',   'Fuse Cut Out',   'Suhu fuse cut out',     'angka', '°C', '{R,S,T}',                           false, true,  true,  'cut_out',          330),
  ('t2_fco_db',       '2', NULL,     'Fuse Cut Out',   'dB fuse cut out',       'angka', 'dB', '{}',                                false, false, false, NULL,               340),
  ('t2_inlet',        '2', 'suhu',   'Inlet / Outlet', 'Suhu inlet',            'angka', '°C', ARRAY['Bushing sekunder', 'PHB TR'], false, true,  true,  'kabel_inlet',      350),
  ('t2_outlet',       '2', 'suhu',   'Inlet / Outlet', 'Suhu outlet',           'angka', '°C', ARRAY['Sambungan JTR', 'PHB TR'],    false, false, true,  'kabel_outlet',     360),
  ('t2_busbar',       '2', 'suhu',   'PHB TR',         'Suhu busbar PHB TR',    'angka', '°C', '{}',                                false, true,  true,  'busbar_tr',        370),
  ('t2_trafo_body',   '2', 'suhu',   'Trafo',          'Suhu body trafo',       'angka', '°C', '{}',                                false, true,  true,  'kondisi_trafo',    380),
  ('t2_trafo_tm',     '2', 'suhu',   'Trafo',          'Suhu bushing TM trafo', 'angka', '°C', '{}',                                false, false, true,  'bushing_primer',   390),
  ('t2_trafo_tr',     '2', 'suhu',   'Trafo',          'Suhu bushing TR trafo', 'angka', '°C', '{}',                                false, false, true,  'bushing_sekunder', 400)
ON CONFLICT (kode) DO NOTHING;


-- ── 4. Kirim: Tier 1 & 2 ─────────────────────────────────────────────────────
-- Sama dengan inspeksi-gardu-isian.sql, kecuali yang bertanda ★:
--   ★ tier 1 ATAU 2; isian harus milik tier itu; kelengkapan hanya isian tier itu;
--   ★ Tier 2: temuan dari Δ sejenis / Δ ambien.
CREATE OR REPLACE FUNCTION public.kirim_inspeksi_gardu_isi(p_isi JSONB)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_isian JSONB := p_isi->'isian';
  v_jur   INT   := NULLIF(p_isi->>'jumlah_jurusan', '')::int;
  v_tier  TEXT  := COALESCE(p_isi->>'tier', '');   -- ★
  h       JSONB;
  v_id    UUID;
  it      public.igardu_isian_ref;
  x       JSONB;
  r       TEXT;
  j       TEXT;
  kunci   TEXT[];
  n_tem   INT;
  n_rinci INT;
  n_suhu  INT := 0;                                  -- ★
  bt      public.igardu_pengaturan;                  -- ★
  v_amb   NUMERIC;                                   -- ★
BEGIN
  IF v_tier NOT IN ('1', '2') OR jsonb_typeof(v_isian) IS DISTINCT FROM 'array' THEN   -- ★
    RETURN public.kirim_inspeksi_gardu(p_isi);
  END IF;

  -- Periksa isian DULU — kunjungan tidak tersimpan setengah.
  FOR x IN SELECT * FROM jsonb_array_elements(v_isian) LOOP
    SELECT * INTO it FROM public.igardu_isian_ref WHERE kode = x->>'item';
    IF NOT FOUND THEN RAISE EXCEPTION 'Isian "%" tidak dikenal — perbarui daftar isian (tarik daftar ke bawah).', x->>'item'; END IF;
    IF it.tier <> v_tier THEN   -- ★
      RAISE EXCEPTION 'Isian % milik Tier %, bukan Tier % — perbarui aplikasi lalu buka ulang catatannya.', it.nama, it.tier, v_tier;
    END IF;
    IF NULLIF(x->>'nilai', '') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.igardu_isian_opsi o WHERE o.item_kode = it.kode AND o.kode = x->>'nilai') THEN
      RAISE EXCEPTION 'Pilihan "%" untuk % tidak dikenal — perbarui daftar isian.', x->>'nilai', it.nama;
    END IF;
    IF COALESCE(x->>'foto', '') <> '' AND x->>'foto' NOT LIKE 'http%' THEN
      RAISE EXCEPTION 'Foto % belum terunggah. Kirim ulang saat sinyal lebih baik.', it.nama;
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM public.igardu_isian_ref WHERE aktif AND per_jurusan AND tier = v_tier)   -- ★
     AND COALESCE(v_jur, 0) NOT BETWEEN 1 AND 4 THEN
    RAISE EXCEPTION 'Jumlah jurusan gardu belum diisi (1–4).';
  END IF;

  -- Kelengkapan: tiap isian aktif yang wajib DI TIER INI, tiap rincian (× jurusan).
  kunci := ARRAY(SELECT (e->>'item') || '|' || COALESCE(NULLIF(e->>'rincian', ''), '-')
                 FROM jsonb_array_elements(v_isian) e
                 WHERE NULLIF(e->>'nilai', '') IS NOT NULL OR NULLIF(e->>'angka', '') IS NOT NULL);
  FOR it IN SELECT * FROM public.igardu_isian_ref WHERE aktif AND wajib AND tier = v_tier ORDER BY urutan LOOP   -- ★
    IF cardinality(it.rincian) = 0 THEN
      IF NOT (it.kode || '|-') = ANY (kunci) THEN RAISE EXCEPTION '% belum diisi.', it.nama; END IF;
    ELSE
      FOREACH r IN ARRAY it.rincian LOOP
        IF it.per_jurusan THEN
          FOREACH j IN ARRAY (ARRAY['1', '2', '3', '4'])[1:v_jur] LOOP
            IF NOT (it.kode || '|' || j || ':' || r) = ANY (kunci) THEN
              RAISE EXCEPTION '% jurusan % fasa % belum diisi.', it.nama, j, r;
            END IF;
          END LOOP;
        ELSIF NOT (it.kode || '|' || r) = ANY (kunci) THEN
          RAISE EXCEPTION '% % belum diisi.', it.nama, r;
        END IF;
      END LOOP;
    END IF;
    IF it.foto AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_isian) e
                   WHERE e->>'item' = it.kode AND e->>'foto' LIKE 'http%') THEN
      RAISE EXCEPTION 'Foto % wajib.', it.nama;
    END IF;
  END LOOP;

  -- Isian berincian (NH fuse) yang memilih pilihan tidak normal di salah satu
  -- sel: foto temuannya wajib (disimpan di rincian '-').
  FOR it IN SELECT DISTINCT i.* FROM public.igardu_isian_ref i
            JOIN jsonb_array_elements(v_isian) e ON e->>'item' = i.kode AND COALESCE(e->>'rincian', '-') <> '-'
            JOIN public.igardu_isian_opsi o ON o.item_kode = i.kode AND o.kode = e->>'nilai' AND NOT o.normal LOOP
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_isian) e
                   WHERE e->>'item' = it.kode AND COALESCE(e->>'rincian', '-') = '-' AND e->>'foto' LIKE 'http%') THEN
      RAISE EXCEPTION 'Foto temuan % wajib.', it.nama;
    END IF;
  END LOOP;

  h := public.kirim_inspeksi_gardu(p_isi);
  IF COALESCE((h->>'sudah_ada')::boolean, false) THEN RETURN h; END IF;
  v_id := (h->>'id')::uuid;

  DELETE FROM public.inspeksi_gardu_isian WHERE inspeksi_id = v_id;
  INSERT INTO public.inspeksi_gardu_isian (inspeksi_id, item_kode, rincian, nilai, angka, foto_url, catatan)
  SELECT DISTINCT ON (e->>'item', COALESCE(NULLIF(e->>'rincian', ''), '-'))
         v_id, e->>'item', COALESCE(NULLIF(e->>'rincian', ''), '-'), NULLIF(e->>'nilai', ''),
         NULLIF(replace(e->>'angka', ',', '.'), '')::numeric, NULLIF(e->>'foto', ''), NULLIF(btrim(COALESCE(e->>'catatan', '')), '')
  FROM jsonb_array_elements(v_isian) e;

  -- Temuan turunan: jawaban pilihan yang TIDAK NORMAL.
  INSERT INTO public.inspeksi_gardu_temuan (inspeksi_id, urutan, kategori, isian_item, uraian, prioritas, foto_url)
  SELECT v_id, 100 + row_number() OVER (ORDER BY i.urutan), 'isian', i.kode,
         o.label || COALESCE(' · ' || a.catatan, ''), o.prioritas,
         CASE WHEN a.foto_url IS NULL THEN '{}'::text[] ELSE ARRAY[a.foto_url] END
  FROM public.inspeksi_gardu_isian a
  JOIN public.igardu_isian_ref i ON i.kode = a.item_kode
  JOIN public.igardu_isian_opsi o ON o.item_kode = a.item_kode AND o.kode = a.nilai AND NOT o.normal
  WHERE a.inspeksi_id = v_id AND a.rincian = '-';
  GET DIAGNOSTICS n_tem = ROW_COUNT;

  -- Isian berincian: SATU temuan per isian.
  INSERT INTO public.inspeksi_gardu_temuan (inspeksi_id, urutan, kategori, isian_item, uraian, prioritas, foto_url)
  SELECT v_id, 100 + n_tem + row_number() OVER (ORDER BY i.urutan), 'isian', i.kode,
         string_agg(DISTINCT o.label, ', ') || ' · '
           || string_agg(CASE WHEN a.rincian LIKE '%:%'
                              THEN 'jurusan ' || split_part(a.rincian, ':', 1) || ' ' || split_part(a.rincian, ':', 2)
                              ELSE a.rincian END, ', ' ORDER BY a.rincian)
           || COALESCE(' · ' || max(f.catatan), ''),
         (ARRAY['Urgent', 'Rawan', 'Biasa'])[min(array_position(ARRAY['Urgent', 'Rawan', 'Biasa'], o.prioritas))],
         CASE WHEN max(f.foto_url) IS NULL THEN '{}'::text[] ELSE ARRAY[max(f.foto_url)] END
  FROM public.inspeksi_gardu_isian a
  JOIN public.igardu_isian_ref i ON i.kode = a.item_kode
  JOIN public.igardu_isian_opsi o ON o.item_kode = a.item_kode AND o.kode = a.nilai AND NOT o.normal
  LEFT JOIN public.inspeksi_gardu_isian f ON f.inspeksi_id = v_id AND f.item_kode = a.item_kode AND f.rincian = '-'
  WHERE a.inspeksi_id = v_id AND a.rincian <> '-'
  GROUP BY i.kode, i.urutan;
  GET DIAGNOSTICS n_rinci = ROW_COUNT;
  n_tem := n_tem + n_rinci;

  -- ★ Tier 2: temuan dari Δ suhu. Satu isian = paling banyak satu temuan,
  --   prioritas = tingkat tertinggi dari Δ sejenis dan Δ ambien. Foto = foto
  --   thermal bagian itu (isian berfoto di bagian yang sama), catatan = catatan
  --   pekerjaan bagian itu.
  IF v_tier = '2' THEN
    SELECT * INTO bt FROM public.igardu_pengaturan WHERE id = 1;
    SELECT a.angka INTO v_amb
    FROM public.inspeksi_gardu_isian a
    JOIN public.igardu_isian_ref i ON i.kode = a.item_kode AND i.peran = 'ambien'
    WHERE a.inspeksi_id = v_id AND a.angka IS NOT NULL
    ORDER BY i.urutan LIMIT 1;

    INSERT INTO public.inspeksi_gardu_temuan
      (inspeksi_id, urutan, kategori, isian_item, uraian, prioritas, foto_url, suhu, suhu_pembanding)
    SELECT v_id, 200 + row_number() OVER (ORDER BY s.urutan), 'isian', s.kode,
           s.nama || ': '
             || concat_ws(' · ',
                  CASE WHEN s.lv_sej > 0 THEN 'Δ sejenis ' || replace(to_char(s.d_sej, 'FM990.0'), '.', ',') || ' °C' END,
                  CASE WHEN s.lv_amb > 0 THEN 'Δ ambien ' || replace(to_char(s.d_amb, 'FM990.0'), '.', ',') || ' °C' END)
             || ' (' || s.rinci || COALESCE('; ambien ' || replace(to_char(v_amb, 'FM990.0'), '.', ','), '') || ')'
             || COALESCE(' · ' || s.catatan, ''),
           (ARRAY['Biasa', 'Rawan', 'Urgent'])[greatest(s.lv_sej, s.lv_amb)],
           COALESCE(s.foto, '{}'::text[]),
           s.maks,
           CASE WHEN s.lv_amb >= s.lv_sej THEN v_amb ELSE s.mins END
    FROM (
      SELECT g.*,
        CASE WHEN g.d_sej >= bt.dt_sejenis_urgent THEN 3 WHEN g.d_sej >= bt.dt_sejenis_rawan THEN 2
             WHEN g.d_sej >= bt.dt_sejenis_biasa THEN 1 ELSE 0 END AS lv_sej,
        CASE WHEN g.d_amb >= bt.dt_ambien_urgent THEN 3 WHEN g.d_amb >= bt.dt_ambien_rawan THEN 2
             WHEN g.d_amb >= bt.dt_ambien_biasa THEN 1 ELSE 0 END AS lv_amb
      FROM (
        SELECT i.kode, i.urutan, i.nama,
               max(a.angka) AS maks, min(a.angka) AS mins,
               CASE WHEN count(a.angka) >= 2 THEN max(a.angka) - min(a.angka) ELSE 0 END AS d_sej,
               COALESCE(max(a.angka) - v_amb, 0) AS d_amb,
               string_agg(CASE WHEN a.rincian = '-' THEN '' ELSE a.rincian || ' ' END || replace(to_char(a.angka, 'FM990.0'), '.', ','),
                          ' · ' ORDER BY array_position(i.rincian, a.rincian)) AS rinci,
               -- Foto & catatan bagian: isian berfoto di bagian yang sama.
               (SELECT ARRAY[f.foto_url] FROM public.inspeksi_gardu_isian f
                  JOIN public.igardu_isian_ref fi ON fi.kode = f.item_kode
                 WHERE f.inspeksi_id = v_id AND fi.tier = '2' AND fi.bagian = i.bagian AND f.foto_url IS NOT NULL
                 ORDER BY fi.urutan LIMIT 1) AS foto,
               (SELECT f.catatan FROM public.inspeksi_gardu_isian f
                  JOIN public.igardu_isian_ref fi ON fi.kode = f.item_kode
                 WHERE f.inspeksi_id = v_id AND fi.tier = '2' AND fi.bagian = i.bagian AND f.catatan IS NOT NULL
                 ORDER BY fi.urutan LIMIT 1) AS catatan
        FROM public.inspeksi_gardu_isian a
        JOIN public.igardu_isian_ref i ON i.kode = a.item_kode AND i.peran = 'suhu'
        WHERE a.inspeksi_id = v_id AND a.angka IS NOT NULL
        GROUP BY i.kode, i.urutan, i.nama, i.bagian, i.rincian
      ) g
    ) s
    WHERE greatest(s.lv_sej, s.lv_amb) > 0;
    GET DIAGNOSTICS n_suhu = ROW_COUNT;
    n_tem := n_tem + n_suhu;
  END IF;

  UPDATE public.inspeksi_gardu
  SET isian = true, jumlah_jurusan = v_jur,
      ada_temuan = EXISTS (SELECT 1 FROM public.inspeksi_gardu_temuan t WHERE t.inspeksi_id = v_id)
  WHERE id = v_id;

  RETURN h || jsonb_build_object('temuan', COALESCE((h->>'temuan')::int, 0) + n_tem, 'temuan_isian', n_tem);
END $fn$;
REVOKE ALL ON FUNCTION public.kirim_inspeksi_gardu_isi(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.kirim_inspeksi_gardu_isi(JSONB) TO authenticated;


-- ── 5. Pengaturan isian: + tier, peran ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.simpan_igardu_isian(p_item JSONB, p_opsi JSONB, p_oleh TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_role  TEXT;
  v_kode  TEXT := lower(btrim(COALESCE(p_item->>'kode', '')));
  v_tipe  TEXT := COALESCE(p_item->>'tipe', 'pilihan');
  v_kol   TEXT := NULLIF(btrim(COALESCE(p_item->>'kolom_master', '')), '');
  v_tier  TEXT := COALESCE(NULLIF(p_item->>'tier', ''), '1');
  v_peran TEXT := NULLIF(p_item->>'peran', '');
  lama    public.igardu_isian_ref;
  o       JSONB;
BEGIN
  SELECT role INTO v_role FROM public.user_roles WHERE user_id = auth.uid();
  IF COALESCE(v_role, '') <> 'UP3' THEN
    RAISE EXCEPTION 'Hanya UP3 yang boleh mengubah isian Inspeksi Gardu (berlaku untuk semua ULP).';
  END IF;
  IF v_kode !~ '^[a-z0-9_]{2,30}$' THEN
    RAISE EXCEPTION 'Kode isian hanya huruf kecil, angka, dan garis bawah (2–30 huruf).';
  END IF;
  IF btrim(COALESCE(p_item->>'nama', '')) = '' OR btrim(COALESCE(p_item->>'bagian', '')) = '' THEN
    RAISE EXCEPTION 'Nama isian dan bagiannya wajib diisi.';
  END IF;
  IF v_tipe NOT IN ('pilihan', 'angka', 'tahanan') THEN RAISE EXCEPTION 'Tipe isian tidak dikenal.'; END IF;
  IF v_tier NOT IN ('1', '2') THEN RAISE EXCEPTION 'Tier harus 1 atau 2.'; END IF;
  IF v_peran IS NOT NULL AND (v_peran NOT IN ('ambien', 'suhu') OR v_tipe <> 'angka') THEN
    RAISE EXCEPTION 'Peran suhu hanya untuk isian berbentuk angka.';
  END IF;
  IF NULLIF(p_item->>'item_tl', '') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.hargardu_item_ref WHERE kode = p_item->>'item_tl') THEN
    RAISE EXCEPTION 'Item Pemeliharaan Gardu "%" tidak ada.', p_item->>'item_tl';
  END IF;
  IF v_kol IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'gardu' AND column_name = v_kol
         AND column_name NOT IN ('id', 'kode', 'ulp', 'lat', 'lng', 'created_at', 'updated_at')) THEN
    RAISE EXCEPTION 'Kolom master gardu "%" tidak ada (atau tidak boleh diubah dari inspeksi).', v_kol;
  END IF;

  SELECT * INTO lama FROM public.igardu_isian_ref WHERE kode = v_kode FOR UPDATE;
  IF lama.kode IS NOT NULL AND EXISTS (SELECT 1 FROM public.inspeksi_gardu_isian WHERE item_kode = v_kode) THEN
    IF lama.tipe <> v_tipe THEN
      RAISE EXCEPTION 'Tipe isian "%" tidak bisa diubah: sudah ada jawabannya. Buat isian baru, nonaktifkan yang lama.', lama.nama;
    END IF;
    IF lama.tier <> v_tier THEN
      RAISE EXCEPTION 'Tier isian "%" tidak bisa diubah: sudah ada jawabannya. Buat isian baru, nonaktifkan yang lama.', lama.nama;
    END IF;
  END IF;

  INSERT INTO public.igardu_isian_ref (kode, tier, peran, bagian, nama, tipe, satuan, rincian, per_jurusan, foto, wajib, item_tl, kolom_master, urutan, aktif, updated_at)
  VALUES (v_kode, v_tier, v_peran, btrim(p_item->>'bagian'), btrim(p_item->>'nama'), v_tipe, NULLIF(btrim(COALESCE(p_item->>'satuan', '')), ''),
          COALESCE(ARRAY(SELECT btrim(v) FROM jsonb_array_elements_text(COALESCE(p_item->'rincian', '[]'::jsonb)) v WHERE btrim(v) <> ''), '{}'),
          COALESCE((p_item->>'per_jurusan')::boolean, false), COALESCE((p_item->>'foto')::boolean, false),
          COALESCE((p_item->>'wajib')::boolean, true), NULLIF(p_item->>'item_tl', ''), v_kol,
          COALESCE(NULLIF(p_item->>'urutan', '')::int, 100), COALESCE((p_item->>'aktif')::boolean, true), now())
  ON CONFLICT (kode) DO UPDATE SET
    tier = EXCLUDED.tier, peran = EXCLUDED.peran,
    bagian = EXCLUDED.bagian, nama = EXCLUDED.nama, tipe = EXCLUDED.tipe, satuan = EXCLUDED.satuan,
    rincian = EXCLUDED.rincian, per_jurusan = EXCLUDED.per_jurusan, foto = EXCLUDED.foto, wajib = EXCLUDED.wajib,
    item_tl = EXCLUDED.item_tl, kolom_master = EXCLUDED.kolom_master, urutan = EXCLUDED.urutan,
    aktif = EXCLUDED.aktif, updated_at = now();

  IF jsonb_typeof(p_opsi) = 'array' THEN
    FOR o IN SELECT * FROM jsonb_array_elements(p_opsi) LOOP
      IF lower(btrim(COALESCE(o->>'kode', ''))) !~ '^[a-z0-9_]{1,30}$' OR btrim(COALESCE(o->>'label', '')) = '' THEN
        RAISE EXCEPTION 'Setiap pilihan perlu kode (huruf kecil/angka/_) dan nama.';
      END IF;
      IF COALESCE(o->>'prioritas', 'Biasa') NOT IN ('Urgent', 'Rawan', 'Biasa') THEN
        RAISE EXCEPTION 'Prioritas pilihan harus Urgent, Rawan, atau Biasa.';
      END IF;
      INSERT INTO public.igardu_isian_opsi (item_kode, kode, label, normal, prioritas, urutan, aktif)
      VALUES (v_kode, lower(btrim(o->>'kode')), btrim(o->>'label'), COALESCE((o->>'normal')::boolean, true),
              COALESCE(o->>'prioritas', 'Biasa'), COALESCE(NULLIF(o->>'urutan', '')::int, 100), COALESCE((o->>'aktif')::boolean, true))
      ON CONFLICT (item_kode, kode) DO UPDATE SET
        label = EXCLUDED.label, normal = EXCLUDED.normal, prioritas = EXCLUDED.prioritas,
        urutan = EXCLUDED.urutan, aktif = EXCLUDED.aktif;
    END LOOP;
    UPDATE public.igardu_isian_opsi SET aktif = false
    WHERE item_kode = v_kode
      AND kode NOT IN (SELECT lower(btrim(e->>'kode')) FROM jsonb_array_elements(p_opsi) e);
  END IF;

  INSERT INTO public.master_audit (entitas, entitas_kode, ulp, field, nilai_lama, nilai_baru, aksi, oleh_uid, oleh_nama)
  VALUES ('igardu_isian_ref', v_kode, '-', CASE WHEN lama.kode IS NULL THEN 'tambah' ELSE 'ubah' END,
          CASE WHEN lama.kode IS NULL THEN NULL ELSE to_jsonb(lama) END, p_item || jsonb_build_object('opsi', p_opsi),
          'sunting_admin', auth.uid(), p_oleh);
END $fn$;
REVOKE ALL ON FUNCTION public.simpan_igardu_isian(JSONB, JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.simpan_igardu_isian(JSONB, JSONB, TEXT) TO authenticated;


-- ── 6. Batas Δ (UP3) ─────────────────────────────────────────────────────────
-- p_batas: {sejenis_biasa, sejenis_rawan, sejenis_urgent, ambien_biasa, ambien_rawan, ambien_urgent}
CREATE OR REPLACE FUNCTION public.simpan_igardu_batas_suhu(p_batas JSONB, p_oleh TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  sb NUMERIC := (p_batas->>'sejenis_biasa')::numeric;
  sr NUMERIC := (p_batas->>'sejenis_rawan')::numeric;
  su NUMERIC := (p_batas->>'sejenis_urgent')::numeric;
  ab NUMERIC := (p_batas->>'ambien_biasa')::numeric;
  ar NUMERIC := (p_batas->>'ambien_rawan')::numeric;
  au NUMERIC := (p_batas->>'ambien_urgent')::numeric;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'UP3') THEN
    RAISE EXCEPTION 'Hanya UP3 yang boleh mengubah batas Δ suhu (berlaku untuk semua ULP).';
  END IF;
  IF sb IS NULL OR sr IS NULL OR su IS NULL OR ab IS NULL OR ar IS NULL OR au IS NULL THEN
    RAISE EXCEPTION 'Semua batas wajib diisi.';
  END IF;
  IF NOT (0 < sb AND sb < sr AND sr < su) OR NOT (0 < ab AND ab < ar AND ar < au) THEN
    RAISE EXCEPTION 'Batas harus naik: Biasa < Rawan < Urgent, dan lebih dari 0.';
  END IF;
  UPDATE public.igardu_pengaturan SET
    dt_sejenis_biasa = sb, dt_sejenis_rawan = sr, dt_sejenis_urgent = su,
    dt_ambien_biasa = ab, dt_ambien_rawan = ar, dt_ambien_urgent = au,
    updated_at = now(), updated_oleh = p_oleh
  WHERE id = 1;
END $fn$;
REVOKE ALL ON FUNCTION public.simpan_igardu_batas_suhu(JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.simpan_igardu_batas_suhu(JSONB, TEXT) TO authenticated;
