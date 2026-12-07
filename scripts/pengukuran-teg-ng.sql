-- =============================================================================
-- Tegangan netral–ground di Pengukuran Gardu (7 Des 2026).
--
-- HP: isian wajib "Tegangan Netral–Ground (V)" sesudah Suhu Trafo.
-- Di atas batas ULP (anomali_settings.max_teg_ng_v, bawaan 15 V) = temuan
-- gardu di Pemeliharaan Gardu → Perlu Perbaikan, item grd_netral, sumber
-- 'pengukuran'. Batas DIBEKUKAN saat kirim (teg_ng_batas): mengubah batas
-- tidak mengubah temuan lama. Temuan hilang bila ditindaklanjuti ATAU
-- pengukuran N–G berikutnya di gardu itu sudah tidak melebihi batasnya.
--
-- Boleh dijalankan sekaligus di SQL Editor (tanpa CONCURRENTLY).
-- HP lama (belum OTA) tetap bisa kirim: teg_ng kosong = tidak ada temuan.
-- =============================================================================


-- ── 1. Kolom + batas per ULP ─────────────────────────────────────────────────
ALTER TABLE public.pengukuran_gardu
  ADD COLUMN IF NOT EXISTS teg_ng       NUMERIC,
  ADD COLUMN IF NOT EXISTS teg_ng_batas NUMERIC;

COMMENT ON COLUMN public.pengukuran_gardu.teg_ng IS 'Tegangan netral–ground (V), diukur di gardu.';
COMMENT ON COLUMN public.pengukuran_gardu.teg_ng_batas IS 'Batas N–G ULP saat dikirim (V). teg_ng > teg_ng_batas = temuan gardu.';

ALTER TABLE public.anomali_settings
  ADD COLUMN IF NOT EXISTS max_teg_ng_v NUMERIC;

COMMENT ON COLUMN public.anomali_settings.max_teg_ng_v IS 'Batas tegangan netral–ground (V). NULL = tidak jadi temuan.';

INSERT INTO public.anomali_settings (ulp, max_teg_ng_v)
VALUES ('AMPENAN', 15), ('CAKRANEGARA', 15), ('GERUNG', 15), ('TANJUNG', 15)
ON CONFLICT (ulp) DO UPDATE SET max_teg_ng_v = COALESCE(public.anomali_settings.max_teg_ng_v, EXCLUDED.max_teg_ng_v);

-- Pengukuran N–G terakhir per gardu (dipakai view temuan).
CREATE INDEX IF NOT EXISTS ix_pengukuran_gardu_teg_ng
  ON public.pengukuran_gardu (upper(no_gardu), upper(petugas_unit), tanggal_pengukuran DESC, jam_pengukuran DESC)
  INCLUDE (teg_ng, teg_ng_batas)
  WHERE teg_ng IS NOT NULL AND dikembalikan_at IS NULL;


-- ── 2. RPC kirim: simpan teg_ng + batas saat itu ─────────────────────────────
-- Disalin dari definisi HIDUP (pg_get_functiondef, 7 Des 2026). Yang berubah
-- hanya: v_ng/v_batas, dua kolom di INSERT dan ON CONFLICT.
CREATE OR REPLACE FUNCTION public.kirim_pengukuran_gardu(p_isi jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id    TEXT := NULLIF(btrim(p_isi->>'id'), '');
  v_kode  TEXT := upper(btrim(p_isi->>'no_gardu'));
  v_ulp   TEXT := upper(btrim(p_isi->>'ulp'));
  v_nama  TEXT := NULLIF(btrim(p_isi->>'petugas_nama'), '');
  v_tgl   DATE := NULLIF(p_isi->>'tanggal_pengukuran', '')::date;
  v_kva   NUMERIC := NULLIF(p_isi->>'kva_trafo', '')::numeric;
  v_ng    NUMERIC := NULLIF(p_isi->>'teg_ng', '')::numeric;
  v_batas NUMERIC;
  v_role  TEXT;
  v_unit  TEXT;
  hari    DATE := (now() AT TIME ZONE 'Asia/Makassar')::date;
  g       RECORD;
  m       RECORD;
  dobel   RECORD;
  kor     JSONB := p_isi->'koreksi';
  v_sumber UUID;
BEGIN
  IF v_id IS NULL OR v_kode IS NULL OR v_ulp IS NULL OR v_tgl IS NULL THEN
    RAISE EXCEPTION 'Kiriman tidak lengkap: id, gardu, ULP, dan tanggal wajib ada.';
  END IF;

  SELECT role, unit INTO v_role, v_unit FROM public.user_roles WHERE user_id = auth.uid();
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Sesi tidak dikenali server. Keluar lalu masuk lagi, kemudian kirim ulang — isian tetap tersimpan di HP.';
  END IF;
  IF v_role <> 'UP3' AND upper(COALESCE(v_unit, '')) <> v_ulp THEN
    RAISE EXCEPTION 'Akun ini untuk ULP %, bukan %.', COALESCE(v_unit, '-'), v_ulp;
  END IF;

  -- Tanggal dipilih petugas (keputusan user), tapi dijaga.
  IF v_tgl > hari THEN
    RAISE EXCEPTION 'Tanggal ukur % ada di masa depan. Periksa tanggal di formulir.', to_char(v_tgl, 'DD-MM-YYYY');
  END IF;
  -- Batas 7 hari TIDAK berlaku untuk kiriman ulang pengukuran yang
  -- dikembalikan admin: tanggal aslinya bisa sudah lewat seminggu saat
  -- dikembalikan, dan tanpa pengecualian ini ia tidak akan pernah bisa dikirim.
  IF v_tgl < hari - 7 AND NOT EXISTS (
       SELECT 1 FROM public.pengukuran_gardu WHERE id = v_id AND dikembalikan_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Tanggal ukur % lebih dari 7 hari lalu. Minta admin mencatatnya dari web.', to_char(v_tgl, 'DD-MM-YYYY');
  END IF;

  IF v_kva IS NULL OR v_kva <= 0 THEN
    RAISE EXCEPTION 'kVA trafo wajib diisi dan lebih dari nol.';
  END IF;

  SELECT kode, ulp INTO g FROM public.gardu WHERE upper(kode) = v_kode AND upper(ulp) = v_ulp;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gardu % di ULP % tidak ada di master.', v_kode, v_ulp;
  END IF;

  -- Batas N–G ULP saat ini, dibekukan di baris pengukuran.
  IF v_ng IS NOT NULL THEN
    SELECT max_teg_ng_v INTO v_batas FROM public.anomali_settings WHERE upper(ulp) = v_ulp;
  END IF;

  -- Dua regu mengirim gardu yang sama di tanggal yang sama tidak boleh lolos berdua.
  PERFORM pg_advisory_xact_lock(hashtext('kirim-ukur|' || v_kode || '|' || v_ulp || '|' || v_tgl));

  SELECT petugas_nama INTO dobel
  FROM public.pengukuran_gardu
  WHERE upper(no_gardu) = v_kode AND upper(petugas_unit) = v_ulp
    AND tanggal_pengukuran = to_char(v_tgl, 'YYYY-MM-DD')
    AND hasil_penyeimbangan_id IS NULL
    AND dikembalikan_at IS NULL
    AND id <> v_id
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Gardu % sudah diukur % pada % — tidak dikirim dua kali. Buang draf ini atau ubah tanggalnya bila memang pengukuran lain.',
      v_kode, COALESCE(dobel.petugas_nama, 'regu lain'), to_char(v_tgl, 'DD-MM-YYYY');
  END IF;

  SELECT * INTO m FROM public.pengukuran_gardu WHERE id = v_id FOR UPDATE;
  IF FOUND THEN
    -- Baris yang sudah ada hanya boleh diperbarui kalau DIKEMBALIKAN admin,
    -- dan oleh tim pemiliknya (atau admin/UP3).
    IF m.dikembalikan_at IS NULL THEN
      RAISE EXCEPTION 'Pengukuran % sudah dikirim — koreksinya lewat admin "Kembalikan ke petugas".', m.no_gardu;
    END IF;
    IF upper(m.no_gardu) <> v_kode OR upper(m.petugas_unit) <> v_ulp THEN
      RAISE EXCEPTION 'Id pengukuran ini milik gardu %, bukan %.', m.no_gardu, v_kode;
    END IF;
    IF v_role NOT IN ('UP3', 'admin') AND COALESCE(m.petugas_nama, '') <> COALESCE(v_nama, '') THEN
      RAISE EXCEPTION 'Pengukuran ini milik %, hanya tim itu yang bisa mengirim ulang.', COALESCE(m.petugas_nama, 'tim lain');
    END IF;
  END IF;

  -- Baris baru ATAU baris yang dikembalikan: satu pernyataan, seluruh kolom.
  -- Penanda dikembalikan dikosongkan — kiriman ulang = pengukuran sah lagi.
  INSERT INTO public.pengukuran_gardu (
    id, no_gardu, petugas_unit, alamat, penyulang, kva_trafo,
    tanggal_pengukuran, jam_pengukuran,
    total_arus_r, total_arus_s, total_arus_t, total_arus_n,
    total_teg_rn, total_teg_sn, total_teg_tn, total_teg_rs, total_teg_rt, total_teg_st,
    perjurusan, beban_kva, persen_beban, suhu_trafo, teg_ng, teg_ng_batas,
    petugas_nama, petugas_uid, lokasi_lat, lokasi_lng, lokasi_akurasi,
    dikembalikan_at, dikembalikan_alasan, dikembalikan_oleh
  ) VALUES (
    v_id, g.kode, g.ulp, NULLIF(p_isi->>'alamat', ''), NULLIF(p_isi->>'penyulang', ''), v_kva,
    to_char(v_tgl, 'YYYY-MM-DD'), NULLIF(p_isi->>'jam_pengukuran', '')::time,
    NULLIF(p_isi->>'total_arus_r', '')::numeric, NULLIF(p_isi->>'total_arus_s', '')::numeric,
    NULLIF(p_isi->>'total_arus_t', '')::numeric, NULLIF(p_isi->>'total_arus_n', '')::numeric,
    NULLIF(p_isi->>'total_teg_rn', '')::numeric, NULLIF(p_isi->>'total_teg_sn', '')::numeric,
    NULLIF(p_isi->>'total_teg_tn', '')::numeric, NULLIF(p_isi->>'total_teg_rs', '')::numeric,
    NULLIF(p_isi->>'total_teg_rt', '')::numeric, NULLIF(p_isi->>'total_teg_st', '')::numeric,
    COALESCE(p_isi->'perjurusan', '{}'::jsonb),
    NULLIF(p_isi->>'beban_kva', '')::numeric, NULLIF(p_isi->>'persen_beban', '')::numeric,
    NULLIF(p_isi->>'suhu_trafo', '')::numeric, v_ng, v_batas,
    v_nama, auth.uid(),
    NULLIF(p_isi->>'lokasi_lat', '')::double precision, NULLIF(p_isi->>'lokasi_lng', '')::double precision,
    NULLIF(p_isi->>'lokasi_akurasi', '')::numeric,
    NULL, NULL, NULL
  )
  ON CONFLICT (id) DO UPDATE SET
    alamat = EXCLUDED.alamat, penyulang = EXCLUDED.penyulang, kva_trafo = EXCLUDED.kva_trafo,
    tanggal_pengukuran = EXCLUDED.tanggal_pengukuran, jam_pengukuran = EXCLUDED.jam_pengukuran,
    total_arus_r = EXCLUDED.total_arus_r, total_arus_s = EXCLUDED.total_arus_s,
    total_arus_t = EXCLUDED.total_arus_t, total_arus_n = EXCLUDED.total_arus_n,
    total_teg_rn = EXCLUDED.total_teg_rn, total_teg_sn = EXCLUDED.total_teg_sn,
    total_teg_tn = EXCLUDED.total_teg_tn, total_teg_rs = EXCLUDED.total_teg_rs,
    total_teg_rt = EXCLUDED.total_teg_rt, total_teg_st = EXCLUDED.total_teg_st,
    perjurusan = EXCLUDED.perjurusan, beban_kva = EXCLUDED.beban_kva,
    persen_beban = EXCLUDED.persen_beban, suhu_trafo = EXCLUDED.suhu_trafo,
    teg_ng = EXCLUDED.teg_ng, teg_ng_batas = EXCLUDED.teg_ng_batas,
    petugas_nama = COALESCE(EXCLUDED.petugas_nama, public.pengukuran_gardu.petugas_nama),
    petugas_uid = EXCLUDED.petugas_uid,
    lokasi_lat = EXCLUDED.lokasi_lat, lokasi_lng = EXCLUDED.lokasi_lng,
    lokasi_akurasi = EXCLUDED.lokasi_akurasi,
    dikembalikan_at = NULL, dikembalikan_alasan = NULL, dikembalikan_oleh = NULL,
    updated_at = now();

  -- Sumber usulan bertipe UUID; id pengukuran era Firebase bukan UUID →
  -- usulannya tetap dibuat, hanya tanpa penunjuk sumber.
  v_sumber := CASE WHEN v_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                   THEN v_id::uuid END;

  -- Usulan titik gardu (petugas menyatakan titik master salah / kosong).
  IF jsonb_typeof(kor) = 'object' AND NULLIF(kor->>'lat', '') IS NOT NULL THEN
    PERFORM public.koreksi_titik_gardu(
      g.kode, g.ulp,
      (kor->>'lat')::double precision, (kor->>'lng')::double precision,
      NULLIF(kor->>'akurasi', '')::numeric,
      v_nama,
      NULLIF(btrim(kor->>'catatan'), ''),
      'pengukuran',
      v_sumber,
      COALESCE(ARRAY(SELECT jsonb_array_elements_text(kor->'foto')), '{}')
    );
  END IF;

  -- Usulan kVA: fungsinya sendiri yang memutuskan berbeda atau tidak, dan
  -- tidak menggandakan usulan yang sama yang masih menunggu.
  PERFORM public.usul_kva_gardu(g.kode, g.ulp, v_kva, v_nama, NULL, v_sumber, '{}');

  RETURN v_id;
END $function$;


-- ── 3. View gardu_perlu_perbaikan: sumber ketiga 'pengukuran' ────────────────
-- Disalin dari definisi HIDUP (pg_get_viewdef, 7 Des 2026). Yang baru hanya
-- CTE `ng` dan cabang UNION ALL terakhir; dua cabang lama TIDAK diubah.
-- Temuan N–G = pengukuran N–G TERAKHIR per gardu (bukan yang dikembalikan)
-- yang melebihi batasnya saat dikirim. Ukur ulang di bawah batas → hilang.
-- Bagian = "Ukur N–G DD-MM-YY" → satu temuan per pengukuran, kunci
-- tindak_lanjut_gardu tetap (gardu, ulp, item, bagian).
CREATE OR REPLACE VIEW public.gardu_perlu_perbaikan AS
 WITH terakhir AS MATERIALIZED (
         SELECT DISTINCT ON ((upper(pemeliharaan_gardu.gardu_kode)), (upper(pemeliharaan_gardu.ulp))) pemeliharaan_gardu.id,
            pemeliharaan_gardu.gardu_kode,
            pemeliharaan_gardu.ulp,
            pemeliharaan_gardu.tgl_selesai,
            pemeliharaan_gardu.pr_keterangan,
            pemeliharaan_gardu.catatan_perbaikan,
            pemeliharaan_gardu.petugas_nama
           FROM pemeliharaan_gardu
          WHERE pemeliharaan_gardu.status = 'Diverifikasi'::text
          ORDER BY (upper(pemeliharaan_gardu.gardu_kode)), (upper(pemeliharaan_gardu.ulp)), pemeliharaan_gardu.tgl_selesai DESC NULLS LAST, pemeliharaan_gardu.created_at DESC
        ), gd AS MATERIALIZED (
         SELECT DISTINCT ON ((upper(gardu.kode)), (upper(gardu.ulp))) upper(gardu.kode) AS k,
            upper(gardu.ulp) AS u,
            gardu.nama,
            gardu.alamat,
            gardu.feeder
           FROM gardu
          ORDER BY (upper(gardu.kode)), (upper(gardu.ulp)), gardu.kode
        ), tl AS MATERIALIZED (
         SELECT tindak_lanjut_gardu.id,
            tindak_lanjut_gardu.gardu_kode,
            tindak_lanjut_gardu.ulp,
            tindak_lanjut_gardu.item_kode,
            tindak_lanjut_gardu.bagian,
            tindak_lanjut_gardu.wo_item_id,
            tindak_lanjut_gardu.ditugaskan_pada,
            tindak_lanjut_gardu.ditugaskan_oleh,
            tindak_lanjut_gardu.catatan,
            tindak_lanjut_gardu.jalur,
            tindak_lanjut_gardu.status,
            tindak_lanjut_gardu.sumber,
            tindak_lanjut_gardu.temuan_id,
            tindak_lanjut_gardu.item_nama,
            tindak_lanjut_gardu.nilai_label,
            tindak_lanjut_gardu.uraian,
            tindak_lanjut_gardu.foto_url,
            tindak_lanjut_gardu.prioritas,
            tindak_lanjut_gardu.ditemukan_pada,
            tindak_lanjut_gardu.perbaikan_id,
            tindak_lanjut_gardu.wo_har_item_id,
            tindak_lanjut_gardu.dikerjakan_at,
            tindak_lanjut_gardu.dikerjakan_oleh,
            tindak_lanjut_gardu.foto_sesudah_url,
            tindak_lanjut_gardu.hasil_catatan,
            tindak_lanjut_gardu.har_pemeliharaan_id,
            tindak_lanjut_gardu.har_hasil,
            upper(tindak_lanjut_gardu.gardu_kode) AS k,
            upper(tindak_lanjut_gardu.ulp) AS u
           FROM tindak_lanjut_gardu
        ), ng AS MATERIALIZED (
         SELECT DISTINCT ON ((upper(pg.no_gardu)), (upper(pg.petugas_unit))) pg.no_gardu,
            pg.petugas_unit,
            pg.penyulang,
            pg.tanggal_pengukuran,
            pg.jam_pengukuran,
            pg.teg_ng,
            pg.teg_ng_batas,
            pg.petugas_nama,
            'Ukur N–G '::text || to_char(pg.tanggal_pengukuran::date, 'DD-MM-YY'::text) AS bagian
           FROM pengukuran_gardu pg
          WHERE pg.teg_ng IS NOT NULL AND pg.dikembalikan_at IS NULL
          ORDER BY (upper(pg.no_gardu)), (upper(pg.petugas_unit)), pg.tanggal_pengukuran DESC, pg.jam_pengukuran DESC
        )
 SELECT t.gardu_kode,
    t.ulp,
    g.nama AS gardu_nama,
    g.alamat AS gardu_alamat,
    g.feeder AS penyulang,
    p.item_kode,
    i.nama AS item_nama,
    i.kelompok,
    p.bagian,
    p.nilai,
    o.label AS nilai_label,
    p.catatan,
    t.tgl_selesai AS ditemukan_pada,
    t.id AS pemeliharaan_id,
    t.pr_keterangan,
    t.catatan_perbaikan,
    tl.id IS NOT NULL AND tl.status <> 'Dikerjakan'::text AS sudah_di_wo,
    tl.wo_item_id,
    tl.ditugaskan_pada,
    'pemeliharaan'::text AS sumber,
    NULL::uuid AS temuan_id,
        CASE
            WHEN tl.status = 'Dikerjakan'::text THEN NULL::text
            ELSE tl.status
        END AS tl_status,
        CASE
            WHEN tl.status = 'Dikerjakan'::text THEN NULL::text
            ELSE tl.jalur
        END AS jalur,
    tl.perbaikan_id,
    tl.wo_har_item_id,
    COALESCE(( SELECT f.url
           FROM pemeliharaan_gardu_foto f
             JOIN hargardu_foto_ref fr ON fr.kode = f.slot
          WHERE f.pemeliharaan_id = t.id AND fr.kelompok = i.kelompok
          ORDER BY fr.urutan
         LIMIT 1), ( SELECT f.url
           FROM pemeliharaan_gardu_foto f
          WHERE f.pemeliharaan_id = t.id AND f.slot = 'sebelum'::text)) AS foto_url,
    NULL::text AS prioritas,
    t.petugas_nama,
    tl.hasil_catatan
   FROM terakhir t
     JOIN pemeliharaan_gardu_periksa p ON p.pemeliharaan_id = t.id
     JOIN hargardu_opsi_ref o ON o.item_kode = p.item_kode AND o.kode = p.nilai AND NOT o.normal
     JOIN hargardu_item_ref i ON i.kode = p.item_kode
     LEFT JOIN gd g ON g.k = upper(t.gardu_kode) AND g.u = upper(t.ulp)
     LEFT JOIN tl ON tl.k = upper(t.gardu_kode) AND tl.u = upper(t.ulp) AND tl.item_kode = p.item_kode AND tl.bagian = p.bagian
  WHERE NOT COALESCE(tl.status = 'Dikerjakan'::text AND (tl.jalur = ANY (ARRAY['perbaikan'::text, 'normal'::text, 'tugas'::text])) AND tl.dikerjakan_at >= t.tgl_selesai, false)
UNION ALL
 SELECT x.gardu_kode,
    x.ulp,
    g.nama AS gardu_nama,
    g.alamat AS gardu_alamat,
    COALESCE(g.feeder, x.penyulang) AS penyulang,
    COALESCE(ii.item_tl, r.item_kode) AS item_kode,
    COALESCE(ii.nama, ir.nama) AS item_nama,
    ir.kelompok,
    format('Inspeksi T%s %s'::text, x.tier, to_char((x.tgl AT TIME ZONE 'Asia/Makassar'::text), 'DD-MM-YY'::text)) ||
        CASE
            WHEN ii.kode IS NULL THEN ''::text
            ELSE ' · '::text || ii.nama
        END AS bagian,
    t.prioritas AS nilai,
    (t.prioritas || ': '::text) ||
        CASE
            WHEN ii.kode IS NULL THEN r.label
            ELSE t.uraian
        END AS nilai_label,
    t.uraian AS catatan,
    x.tgl AS ditemukan_pada,
    NULL::uuid AS pemeliharaan_id,
    NULL::text AS pr_keterangan,
    NULL::text AS catatan_perbaikan,
    tl.id IS NOT NULL AND tl.status <> 'Dikerjakan'::text AS sudah_di_wo,
    tl.wo_item_id,
    tl.ditugaskan_pada,
    'inspeksi_gardu'::text AS sumber,
    t.id AS temuan_id,
        CASE
            WHEN tl.status = 'Dikerjakan'::text THEN NULL::text
            ELSE tl.status
        END AS tl_status,
        CASE
            WHEN tl.status = 'Dikerjakan'::text THEN NULL::text
            ELSE tl.jalur
        END AS jalur,
    tl.perbaikan_id,
    tl.wo_har_item_id,
    t.foto_url[1] AS foto_url,
    t.prioritas,
    x.petugas_nama,
    tl.hasil_catatan
   FROM inspeksi_gardu_temuan t
     JOIN inspeksi_gardu x ON x.id = t.inspeksi_id
     JOIN igardu_ref r ON r.kode = t.kategori
     LEFT JOIN igardu_isian_ref ii ON ii.kode = t.isian_item
     JOIN hargardu_item_ref ir ON ir.kode = COALESCE(ii.item_tl, r.item_kode)
     LEFT JOIN gd g ON g.k = upper(x.gardu_kode) AND g.u = upper(x.ulp)
     LEFT JOIN tl ON tl.k = upper(x.gardu_kode) AND tl.u = upper(x.ulp) AND tl.item_kode = COALESCE(ii.item_tl, r.item_kode) AND tl.bagian = (format('Inspeksi T%s %s'::text, x.tier, to_char((x.tgl AT TIME ZONE 'Asia/Makassar'::text), 'DD-MM-YY'::text)) ||
        CASE
            WHEN ii.kode IS NULL THEN ''::text
            ELSE ' · '::text || ii.nama
        END)
  WHERE t.status_tl = 'Terbuka'::text AND (x.status = ANY (ARRAY['Selesai'::text, 'Diverifikasi'::text])) AND NOT COALESCE(tl.status = 'Dikerjakan'::text, false) AND NOT (EXISTS ( SELECT 1
           FROM pemeliharaan_gardu pg
          WHERE pg.gardu_kode = x.gardu_kode AND pg.ulp = x.ulp AND pg.status = 'Diverifikasi'::text AND pg.tgl_selesai > x.tgl AND (EXISTS ( SELECT 1
                   FROM pemeliharaan_gardu_periksa p
                  WHERE p.pemeliharaan_id = pg.id AND p.item_kode = COALESCE(ii.item_tl, r.item_kode))) AND NOT (EXISTS ( SELECT 1
                   FROM pemeliharaan_gardu_periksa p
                     LEFT JOIN hargardu_opsi_ref o ON o.item_kode = p.item_kode AND o.kode = p.nilai
                  WHERE p.pemeliharaan_id = pg.id AND p.item_kode = COALESCE(ii.item_tl, r.item_kode) AND NOT COALESCE(o.normal, true)))))
UNION ALL
 SELECT n.no_gardu AS gardu_kode,
    n.petugas_unit AS ulp,
    g.nama AS gardu_nama,
    g.alamat AS gardu_alamat,
    COALESCE(g.feeder, n.penyulang) AS penyulang,
    i.kode AS item_kode,
    i.nama AS item_nama,
    i.kelompok,
    n.bagian,
    'ng_tinggi'::text AS nilai,
    format('Tegangan N–G %s V (batas %s V)', trim_scale(n.teg_ng), trim_scale(n.teg_ng_batas)) AS nilai_label,
    NULL::text AS catatan,
    ((n.tanggal_pengukuran::date + COALESCE(n.jam_pengukuran, '00:00'::time)) AT TIME ZONE 'Asia/Makassar'::text) AS ditemukan_pada,
    NULL::uuid AS pemeliharaan_id,
    NULL::text AS pr_keterangan,
    NULL::text AS catatan_perbaikan,
    tl.id IS NOT NULL AND tl.status <> 'Dikerjakan'::text AS sudah_di_wo,
    tl.wo_item_id,
    tl.ditugaskan_pada,
    'pengukuran'::text AS sumber,
    NULL::uuid AS temuan_id,
        CASE
            WHEN tl.status = 'Dikerjakan'::text THEN NULL::text
            ELSE tl.status
        END AS tl_status,
        CASE
            WHEN tl.status = 'Dikerjakan'::text THEN NULL::text
            ELSE tl.jalur
        END AS jalur,
    tl.perbaikan_id,
    tl.wo_har_item_id,
    NULL::text AS foto_url,
    NULL::text AS prioritas,
    n.petugas_nama,
    tl.hasil_catatan
   FROM ng n
     JOIN hargardu_item_ref i ON i.kode = 'grd_netral'::text
     LEFT JOIN gd g ON g.k = upper(n.no_gardu) AND g.u = upper(n.petugas_unit)
     LEFT JOIN tl ON tl.k = upper(n.no_gardu) AND tl.u = upper(n.petugas_unit) AND tl.item_kode = i.kode AND tl.bagian = n.bagian
  WHERE n.teg_ng_batas IS NOT NULL AND n.teg_ng > n.teg_ng_batas AND NOT COALESCE(tl.status = 'Dikerjakan'::text, false);


-- ── Periksa ──────────────────────────────────────────────────────────────────
--   SELECT ulp, max_teg_ng_v FROM anomali_settings ORDER BY ulp;           -- 15 V tiap ULP
--   SELECT kode, nama, kelompok FROM hargardu_item_ref WHERE kode = 'grd_netral';  -- harus 1 baris
--   SELECT sumber, count(*) FROM gardu_perlu_perbaikan GROUP BY 1;       -- pemeliharaan & inspeksi_gardu sama seperti sebelumnya
