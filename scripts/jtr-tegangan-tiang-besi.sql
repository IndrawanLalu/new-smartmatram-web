-- =============================================================================
-- Inspeksi JTR: cek tegangan tiang BESI dengan testpen (7 Des 2026).
--
-- HP: di halaman Tiang, jenis = Besi (tiang JTR sendiri maupun batang JTM yang
-- ditumpangi — satu tabel `tiang`) → wajib "Tidak bertegangan / Bertegangan"
-- + foto (`foto_temuan.tegTiang`); angka V opsional bila bertegangan.
-- Bertegangan = temuan JTR "Tiang besi bertegangan".
-- HP tidak mewarisi hasil cek dari master: tiap inspeksi dicek ulang.
-- HP lama (belum OTA) tidak mengirim kuncinya → hasil cek lama tetap.
-- =============================================================================


-- ── 1. Kolom ─────────────────────────────────────────────────────────────────
ALTER TABLE public.tiang
  ADD COLUMN IF NOT EXISTS teg_tiang   TEXT CHECK (teg_tiang IN ('Ya', 'Tidak')),
  ADD COLUMN IF NOT EXISTS teg_tiang_v NUMERIC;

COMMENT ON COLUMN public.tiang.teg_tiang IS 'Cek tegangan tiang besi (testpen) terakhir: Ya = bertegangan (temuan), Tidak. NULL = bukan besi / belum dicek.';
COMMENT ON COLUMN public.tiang.teg_tiang_v IS 'Tegangan terukur di tiang besi (V), opsional.';


-- ── 2. kirim_tiang_jtr: simpan hasil cek tegangan tiang besi ─────────────────
-- Disalin dari definisi HIDUP (pg_get_functiondef, 7 Des 2026). Yang baru
-- hanya blok "★ 7 Des" sesudah koreksi_tiang. koreksi_tiang TIDAK diubah:
-- hasil cek ditulis langsung ke tiang. Kunci tidak dikirim (HP lama / tiang
-- tidak dicek ulang) = hasil cek terakhir tetap.
CREATE OR REPLACE FUNCTION public.kirim_tiang_jtr(p_isi jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_role  TEXT;
  v_unit  TEXT;
  v_gardu TEXT := upper(btrim(COALESCE(p_isi->>'gardu_kode', '')));
  v_ulp   TEXT := upper(btrim(COALESCE(p_isi->>'ulp', '')));
  v_nama  TEXT := NULLIF(btrim(COALESCE(p_isi->>'nama', '')), '');
  v_insp  UUID;
  v_stat  TEXT;
  peta    JSONB := '{}'::jsonb;   -- id_lokal → tiang_id
  hasil   JSONB := '[]'::jsonb;
  r       JSONB;
  b       JSONB;
  k       JSONB;
  kol     JSONB;
  kabel   JSONB;
  v_lokal UUID;
  v_tiang UUID;
  v_induk UUID;
  v_pinjam BOOLEAN;
  v_kode  TEXT;
  v_lat  DOUBLE PRECISION;
  v_lng   DOUBLE PRECISION;
  radius  NUMERIC;
  d_id    UUID;
  d_kode  TEXT;
  d_m     DOUBLE PRECISION;
  sisa    INT := 0;
  e       JSONB;   -- ★
BEGIN
  SELECT role, unit INTO v_role, v_unit FROM public.user_roles WHERE user_id = auth.uid();
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Sesi tidak dikenali server. Keluar lalu masuk lagi, kemudian kirim ulang — isian tetap tersimpan di HP.';
  END IF;
  IF v_gardu = '' OR v_ulp = '' THEN RAISE EXCEPTION 'Gardu tidak disebut — perbarui aplikasi lalu kirim ulang.'; END IF;
  IF v_role <> 'UP3' AND upper(COALESCE(v_unit, '')) <> v_ulp THEN
    RAISE EXCEPTION 'Gardu ini milik ULP %, akun ini ULP %.', v_ulp, COALESCE(v_unit, '-');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('inspeksi-jtr|' || v_gardu || '|' || v_ulp));
  radius := (public.jtm_ambang(v_ulp)).radius_tumpang_m;

  -- Foto temuan harus sudah terunggah.
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(p_isi->'tiang', '[]'::jsonb)) t,
         LATERAL (
           SELECT value FROM jsonb_each_text(COALESCE(t->'kolom'->'foto_temuan', '{}'::jsonb))
           UNION ALL
           SELECT f.value FROM jsonb_array_elements(COALESCE(t->'konduktor', '[]'::jsonb)) c,
                  jsonb_each_text(COALESCE(c->'foto_temuan', '{}'::jsonb)) f
         ) foto
    WHERE foto.value NOT LIKE 'http%'
  ) THEN
    RAISE EXCEPTION 'Foto temuan belum terunggah. Kirim ulang saat sinyal lebih baik.';
  END IF;

  -- Inspeksi terakhir gardu ini.
  SELECT id, status INTO v_insp, v_stat FROM public.inspeksi_jtr
  WHERE upper(gardu_kode) = v_gardu AND upper(ulp) = v_ulp AND status <> 'Dibatalkan'
  ORDER BY created_at DESC LIMIT 1;

  IF v_stat = 'Selesai' THEN
    -- Kiriman "selesai" yang jawabannya hilang di jalan: semua tiang baru &
    -- pinjaman sudah tercatat → anggap berhasil. Selain itu: sudah dikirim.
    FOR r IN SELECT * FROM jsonb_array_elements(COALESCE(p_isi->'tiang', '[]'::jsonb)) LOOP
      v_lokal := NULLIF(r->>'id_lokal', '')::uuid;
      IF (jsonb_typeof(r->'baru') = 'object' AND NOT EXISTS (SELECT 1 FROM public.tiang WHERE id_hp = v_lokal))
         OR (jsonb_typeof(r->'tumpang') = 'object' AND NOT EXISTS (SELECT 1 FROM public.tiang_jtr_tumpang WHERE id_hp = v_lokal))
         -- ★ jurusan_lain yang ber-id_lokal juga harus sudah tercatat.
         OR EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r->'jurusan_lain') = 'array' THEN r->'jurusan_lain' ELSE '[]'::jsonb END) e2
                    WHERE NULLIF(e2->>'id_lokal', '') IS NOT NULL
                      AND NOT EXISTS (SELECT 1 FROM public.tiang_kode_jurusan WHERE id_hp = (e2->>'id_lokal')::uuid)) THEN
        sisa := sisa + 1;
      END IF;
    END LOOP;
    IF sisa = 0 AND COALESCE((p_isi->>'selesai')::boolean, false) THEN
      RETURN jsonb_build_object('inspeksi_id', v_insp, 'sudah_ada', true, 'tiang', '[]'::jsonb);
    END IF;
    RAISE EXCEPTION 'Inspeksi gardu % sudah dikirim dan menunggu persetujuan — tidak bisa ditambah. Minta admin mengembalikannya bila perlu.', v_gardu;
  END IF;

  IF v_stat = 'Ditolak' THEN
    -- Dikembalikan admin: inspeksi yang SAMA dibuka lagi, bukan lahir baru.
    UPDATE public.inspeksi_jtr SET status = 'Dalam Proses', tgl_selesai = NULL, updated_at = now()
    WHERE id = v_insp;
  ELSIF v_stat IS NULL OR v_stat = 'Diverifikasi' THEN
    -- Belum ada yang berjalan: kepala Dalam Proses — kiriman sementara pun
    -- terlihat di web dan di HP tim lain.
    INSERT INTO public.inspeksi_jtr (gardu_kode, ulp, penyulang, tgl_mulai, status, inspektor_uid, inspektor_nama, petugas_2)
    VALUES (v_gardu, v_ulp, NULLIF(p_isi->>'penyulang', ''), (now() AT TIME ZONE 'Asia/Makassar')::date,
            'Dalam Proses', auth.uid(), v_nama, NULLIF(p_isi->>'petugas_2', ''))
    RETURNING id INTO v_insp;
  END IF;

  -- Putaran 1: tiang baru & pinjaman (idempoten lewat id_hp).
  FOR r IN SELECT * FROM jsonb_array_elements(COALESCE(p_isi->'tiang', '[]'::jsonb)) LOOP
    v_lokal := NULLIF(r->>'id_lokal', '')::uuid;

    IF jsonb_typeof(r->'baru') = 'object' THEN
      b := r->'baru';
      SELECT id INTO v_tiang FROM public.tiang WHERE id_hp = v_lokal;
      IF v_tiang IS NULL THEN
        v_induk := COALESCE(NULLIF(b->>'induk_id', '')::uuid, public.jtr_id_lokal(peta, b->>'induk_lokal'));
        v_lat := NULLIF(b->>'lat', '')::double precision;
        v_lng := NULLIF(b->>'lng', '')::double precision;

        -- Satu batang tidak boleh lahir dua kali — kecuali regu menyatakan
        -- memang batang lain (JTR di sebelah JTM bisa berjarak 0,2 m).
        d_id := NULL;
        SELECT t.id, t.kode, public.jarak_meter(v_lat, v_lng, t.lat, t.lng)
          INTO d_id, d_kode, d_m
        FROM public.tiang t
        WHERE t.status_hidup = 'aktif' AND t.lat IS NOT NULL AND t.lng IS NOT NULL
          AND upper(COALESCE(t.ulp, '')) = v_ulp
        -- Kotak radius tumpang (jtr-kirim-cepat.sql): indeks koordinat, hasil sama.
        AND t.lat BETWEEN (v_lat - (radius + 1) / 111000.0)::numeric AND (v_lat + (radius + 1) / 111000.0)::numeric
        AND t.lng BETWEEN (v_lng - (radius + 1) / (111000.0 * greatest(cos(radians(v_lat)), 0.2)))::numeric
                          AND (v_lng + (radius + 1) / (111000.0 * greatest(cos(radians(v_lat)), 0.2)))::numeric
        ORDER BY public.jarak_meter(v_lat, v_lng, t.lat, t.lng)
        LIMIT 1;
        IF d_id IS NOT NULL AND d_m <= radius AND NOT COALESCE((b->>'batang_beda')::boolean, false) THEN
          RAISE EXCEPTION 'Tiang % sudah berdiri % m dari titik tiang baru. Pilih "menumpang tiang itu", atau nyatakan dua batang berbeda.',
            d_kode, round(d_m::numeric, 1);
        END IF;

        IF v_induk IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM public.jtr_tiang
          WHERE id = v_induk AND upper(gardu_kode) = v_gardu AND upper(ulp) = v_ulp AND status_hidup = 'aktif') THEN
          RAISE EXCEPTION 'Tiang induk bukan bagian jaringan gardu % — tumpangi dulu tiang itu.', v_gardu;
        END IF;

        -- Induk tiang JTR gardu ini sendiri → induk_id; induk batang pinjaman
        -- → induk_jtr_id (pohon pemilik batang tidak ketambahan anak).
        v_pinjam := v_induk IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM public.tiang WHERE id = v_induk AND upper(gardu_kode) = v_gardu AND upper(ulp) = v_ulp);

        INSERT INTO public.tiang
          (gardu_kode, ulp, jurusan, induk_id, induk_jtr_id, lat, lng, status_hidup, sumber, dikonfirmasi_at, dikonfirmasi_oleh, id_hp,
           beda_dari_tiang_id, beda_dari_jarak_m)
        VALUES (v_gardu, v_ulp, NULLIF(b->>'jurusan', ''),
                CASE WHEN v_pinjam THEN NULL ELSE v_induk END,
                CASE WHEN v_pinjam THEN v_induk END,
                v_lat, v_lng,
                'aktif', 'lapangan', now(), v_nama, v_lokal,
                CASE WHEN d_m <= radius THEN d_id END,
                CASE WHEN d_m <= radius THEN round(d_m::numeric, 1) END)
        RETURNING id INTO v_tiang;
      END IF;
      peta := peta || jsonb_build_object(r->>'id_lokal', v_tiang);

    ELSIF jsonb_typeof(r->'tumpang') = 'object' THEN
      b := r->'tumpang';
      v_tiang := NULLIF(b->>'tiang_id', '')::uuid;
      PERFORM public.tumpangi_tiang_jtr(
        v_gardu, v_ulp, NULLIF(b->>'jurusan', ''), v_tiang,
        COALESCE(NULLIF(b->>'induk_id', '')::uuid, public.jtr_id_lokal(peta, b->>'induk_lokal')),
        v_nama, v_lokal);
      peta := peta || jsonb_build_object(r->>'id_lokal', v_tiang);
    END IF;

    -- ★ Jurusan lain yang lewat tiang ini (HP F3, `jurusan_lain`):
    --   [{ jurusan, induk_id | induk_lokal (kosong = langsung dari gardu), id_lokal }]
    --   Di putaran yang SAMA dengan lahirnya tiang, urut kiriman = urut regu
    --   berjalan: nama deret jurusan itu lahir berurutan (B2, B3 …), dan tiang
    --   sesudahnya sudah melihat induknya dilewati jurusan itu. Sebelum kabel:
    --   kabel jurusan B butuh keanggotaan B.
    IF jsonb_typeof(r->'jurusan_lain') = 'array' THEN
      v_tiang := COALESCE(NULLIF(r->>'tiang_id', '')::uuid, NULLIF(peta->>(r->>'id_lokal'), '')::uuid);
      FOR e IN SELECT * FROM jsonb_array_elements(r->'jurusan_lain') LOOP
        PERFORM public.lewatkan_jurusan_jtr(
          v_tiang, v_gardu, e->>'jurusan',
          COALESCE(NULLIF(e->>'induk_id', '')::uuid, public.jtr_id_lokal(peta, e->>'induk_lokal')),
          v_nama, NULLIF(e->>'id_lokal', '')::uuid);
      END LOOP;
    END IF;
  END LOOP;

  -- Putaran 2: isian & kabel (tiang baru, pinjaman, maupun lama).
  FOR r IN SELECT * FROM jsonb_array_elements(COALESCE(p_isi->'tiang', '[]'::jsonb)) LOOP
    v_tiang := COALESCE(NULLIF(r->>'tiang_id', '')::uuid, NULLIF(peta->>(r->>'id_lokal'), '')::uuid);
    IF v_tiang IS NULL THEN
      RAISE EXCEPTION 'Satu tiang di kiriman ini tidak punya id — perbarui aplikasi lalu kirim ulang.';
    END IF;
    kol := COALESCE(r->'kolom', '{}'::jsonb);

    -- Isian fisik menulis MASTER — satu batang, satu data, dari JTR maupun JTM.
    PERFORM public.koreksi_tiang(
      v_tiang,
      NULLIF(kol->>'jenis', ''),
      NULLIF(kol->>'tinggi', '')::numeric,
      NULLIF(kol->>'kondisi', ''),
      NULLIF(r->'titik'->>'lat', '')::double precision,
      NULLIF(r->'titik'->>'lng', '')::double precision,
      v_nama,
      NULL,
      jsonb_strip_nulls(jsonb_build_object(
        'andongan', kol->'andongan', 'tarikan_sr', kol->'tarikan_sr',
        'arde_kondisi', kol->'arde_kondisi', 'arde_nilai_ohm', kol->'arde_nilai_ohm',
        'stay_jenis', kol->'stay_jenis', 'stay_kondisi', kol->'stay_kondisi',
        'rawan_row', kol->'rawan_row', 'jamperan', kol->'jamperan',
        'underbuild_tm', kol->'underbuild_tm', 'catatan_perbaikan', kol->'catatan_perbaikan',
        'foto_temuan', kol->'foto_temuan',
        -- ★ Ada JTR gardu lain di tiang ini. Kode kosong dikirim sebagai ""
        --   (bukan null) supaya kode lama bisa dihapus — strip_nulls membuang null.
        'jtr_gardu_lain', kol->'jtr_gardu_lain', 'jtr_gardu_lain_kode', kol->'jtr_gardu_lain_kode')));

    -- ★ 7 Des 2026: cek tegangan tiang besi (testpen). "" = bukan besi →
    --   hasil lama dihapus; kunci tidak ada = hasil terakhir tetap.
    IF kol ? 'teg_tiang' THEN
      UPDATE public.tiang
      SET teg_tiang   = NULLIF(kol->>'teg_tiang', ''),
          teg_tiang_v = CASE WHEN kol->>'teg_tiang' = 'Ya' THEN NULLIF(kol->>'teg_tiang_v', '')::numeric END
      WHERE id = v_tiang;
    END IF;

    -- ★ Tiang ini DINILAI pada inspeksi ini. Dulu tidak ada catatannya sama
    --   sekali, dan "Selesai" mendaftar SEMUA tiang aktif sebagai "cocok" —
    --   termasuk yang tidak pernah dibuka regu.
    INSERT INTO public.inspeksi_jtr_titik (inspeksi_id, tiang_id, hasil_periksa, lat, lng)
    SELECT v_insp, t.id,
           CASE WHEN jsonb_typeof(r->'baru') = 'object' THEN 'baru' ELSE 'cocok' END,
           t.lat, t.lng
    FROM public.tiang t WHERE t.id = v_tiang
    ON CONFLICT (inspeksi_id, tiang_id) WHERE tiang_id IS NOT NULL DO NOTHING;

    IF jsonb_typeof(r->'konduktor') = 'array' THEN
      kabel := '[]'::jsonb;
      FOR k IN SELECT * FROM jsonb_array_elements(r->'konduktor') LOOP
        kabel := kabel || jsonb_build_array(k || jsonb_build_object(
          'hulu_id', COALESCE(NULLIF(k->>'hulu_id', '')::uuid, public.jtr_id_lokal(peta, k->>'hulu_lokal'))));
      END LOOP;
      PERFORM public.simpan_konduktor_tiang(v_tiang, kabel, v_nama, v_gardu);
    END IF;

    -- Nama JTR di gardu ini (untuk batang pinjaman: nama pinjamannya).
    SELECT kode INTO v_kode FROM public.jtr_tiang
    WHERE id = v_tiang AND upper(gardu_kode) = v_gardu AND status_hidup = 'aktif'
    ORDER BY menumpang LIMIT 1;
    hasil := hasil || jsonb_build_object('id_lokal', r->>'id_lokal', 'tiang_id', v_tiang, 'kode', v_kode);
  END LOOP;

  -- Tutup: fungsi yang sudah ada (mendaftar semua tiang aktif & menutup).
  IF COALESCE((p_isi->>'selesai')::boolean, false) THEN
    v_insp := public.selesaikan_inspeksi_jtr(
      v_gardu, v_ulp, NULLIF(p_isi->>'penyulang', ''), v_nama,
      NULLIF(p_isi->>'petugas_2', ''), NULLIF(btrim(COALESCE(p_isi->>'catatan_selesai', '')), ''));
  END IF;

  RETURN jsonb_build_object('inspeksi_id', v_insp, 'sudah_ada', false, 'tiang', hasil);
END $function$;


-- ── 3. View inspeksi_jtr_temuan: temuan "Tiang besi bertegangan" ─────────────
-- Disalin dari definisi HIDUP (pg_get_viewdef, 7 Des 2026). Yang baru:
-- teg_tiang/teg_tiang_v di CTE dasar + satu cabang UNION ALL (setelah catatan
-- perbaikan). Kolom keluaran tidak berubah.
CREATE OR REPLACE VIEW public.inspeksi_jtr_temuan AS
 WITH dasar AS (
         SELECT i.id AS inspeksi_id,
            i.gardu_kode,
            i.ulp,
            i.penyulang,
            i.tgl_mulai,
            t.id AS tiang_id,
            COALESCE(a.kode, t.kode) AS tiang_kode,
            COALESCE(a.jurusan, t.jurusan) AS jurusan,
            t.kondisi,
            t.arde_kondisi,
            t.andongan,
            t.rawan_row,
            t.stay_kondisi,
            t.jamperan,
            t.catatan_perbaikan,
            t.foto_temuan,
            t.teg_tiang,
            t.teg_tiang_v
           FROM inspeksi_jtr i
             JOIN inspeksi_jtr_titik x ON x.inspeksi_id = i.id
             JOIN tiang t ON t.id = x.tiang_id
             LEFT JOIN jtr_tiang a ON a.id = x.tiang_id AND upper(a.gardu_kode) = upper(i.gardu_kode) AND upper(a.ulp) = upper(i.ulp)
          WHERE i.status <> 'Dibatalkan'::text
        ), kabel AS (
         SELECT d.inspeksi_id,
            d.gardu_kode,
            d.ulp,
            d.penyulang,
            d.tgl_mulai,
            d.tiang_id,
            k.jurusan,
                CASE
                    WHEN u.ke = 1 THEN COALESCE(n.kode, d.tiang_kode)
                    ELSE (COALESCE(n.kode, d.tiang_kode) || '.'::text) || u.ke
                END AS tiang_kode,
            k.id AS konduktor_id,
            k.kondisi AS kabel_kondisi,
            k.aks_suspension,
            k.aks_large_angle,
            k.aks_dead_end,
            k.foto_temuan
           FROM dasar d
             JOIN jtr_kabel k ON k.tiang_id = d.tiang_id AND k.gardu = upper(d.gardu_kode)
             LEFT JOIN LATERAL ( SELECT j.kode
                   FROM jtr_tiang_jurusan j
                  WHERE j.id = d.tiang_id AND j.gardu_kode = k.gardu AND j.jurusan = k.jurusan
                  ORDER BY (j.status_hidup = 'aktif'::text) DESC, j.utama DESC
                 LIMIT 1) n ON true
             CROSS JOIN LATERAL ( SELECT count(*) + 1 AS ke
                   FROM jtr_kabel k2
                  WHERE k2.tiang_id = k.tiang_id AND k2.gardu = k.gardu AND NOT k2.jurusan IS DISTINCT FROM k.jurusan AND k2.nomor < k.nomor) u
        )
 SELECT inspeksi_id,
    tiang_id,
    tiang_kode,
    gardu_kode,
    ulp,
    penyulang,
    jurusan,
    tgl_mulai,
    temuan,
    urgensi,
    foto_url,
    kunci_bagian
   FROM ( SELECT dasar.inspeksi_id,
            dasar.tiang_id,
            dasar.tiang_kode,
            dasar.gardu_kode,
            dasar.ulp,
            dasar.penyulang,
            dasar.jurusan,
            dasar.tgl_mulai,
            'Tiang '::text || lower(dasar.kondisi) AS temuan,
                CASE
                    WHEN dasar.kondisi = 'Miring'::text THEN 'Sedang'::text
                    ELSE 'Tinggi'::text
                END AS urgensi,
            dasar.foto_temuan ->> 'kondisi'::text AS foto_url,
            'tiang'::text AS kunci_bagian
           FROM dasar
          WHERE dasar.kondisi IS NOT NULL AND NOT jtr_normal('kondisi_tiang'::text, dasar.kondisi)
        UNION ALL
         SELECT dasar.inspeksi_id,
            dasar.tiang_id,
            dasar.tiang_kode,
            dasar.gardu_kode,
            dasar.ulp,
            dasar.penyulang,
            dasar.jurusan,
            dasar.tgl_mulai,
            'Arde '::text || lower(dasar.arde_kondisi),
            'Tinggi'::text AS text,
            dasar.foto_temuan ->> 'ardeKondisi'::text,
            'tiang'::text AS kunci_bagian
           FROM dasar
          WHERE dasar.arde_kondisi IS NOT NULL AND NOT jtr_normal('kondisi_arde'::text, dasar.arde_kondisi)
        UNION ALL
         SELECT dasar.inspeksi_id,
            dasar.tiang_id,
            dasar.tiang_kode,
            dasar.gardu_kode,
            dasar.ulp,
            dasar.penyulang,
            dasar.jurusan,
            dasar.tgl_mulai,
            'Andongan '::text || lower(dasar.andongan),
            'Sedang'::text AS text,
            dasar.foto_temuan ->> 'andongan'::text,
            'tiang'::text AS kunci_bagian
           FROM dasar
          WHERE dasar.andongan IS NOT NULL AND NOT jtr_normal('kondisi_andongan'::text, dasar.andongan)
        UNION ALL
         SELECT dasar.inspeksi_id,
            dasar.tiang_id,
            dasar.tiang_kode,
            dasar.gardu_kode,
            dasar.ulp,
            dasar.penyulang,
            dasar.jurusan,
            dasar.tgl_mulai,
            'Stay '::text || lower(dasar.stay_kondisi),
            'Sedang'::text AS text,
            dasar.foto_temuan ->> 'stayKondisi'::text,
            'tiang'::text AS kunci_bagian
           FROM dasar
          WHERE dasar.stay_kondisi IS NOT NULL AND NOT jtr_normal('kondisi_stay'::text, dasar.stay_kondisi)
        UNION ALL
         SELECT dasar.inspeksi_id,
            dasar.tiang_id,
            dasar.tiang_kode,
            dasar.gardu_kode,
            dasar.ulp,
            dasar.penyulang,
            dasar.jurusan,
            dasar.tgl_mulai,
            'Rawan ROW: '::text || lower(r.r),
            'Sedang'::text AS text,
            dasar.foto_temuan ->> 'rawanRow'::text,
            'tiang'::text AS kunci_bagian
           FROM dasar,
            LATERAL unnest(dasar.rawan_row) r(r)
          WHERE r.r IS NOT NULL AND r.r <> ''::text AND NOT jtr_normal('rawan_row'::text, r.r)
        UNION ALL
         SELECT dasar.inspeksi_id,
            dasar.tiang_id,
            dasar.tiang_kode,
            dasar.gardu_kode,
            dasar.ulp,
            dasar.penyulang,
            dasar.jurusan,
            dasar.tgl_mulai,
            'Jamperan '::text || lower(j.value ->> 'kondisi'::text),
            'Sedang'::text AS text,
            dasar.foto_temuan ->> 'jamperanKondisi'::text,
            'tiang'::text AS kunci_bagian
           FROM dasar,
            LATERAL jsonb_array_elements(dasar.jamperan) j(value)
          WHERE (j.value ->> 'kondisi'::text) IS NOT NULL AND NOT jtr_normal('kondisi_jamperan'::text, j.value ->> 'kondisi'::text)
        UNION ALL
         SELECT dasar.inspeksi_id,
            dasar.tiang_id,
            dasar.tiang_kode,
            dasar.gardu_kode,
            dasar.ulp,
            dasar.penyulang,
            dasar.jurusan,
            dasar.tgl_mulai,
            'Ada catatan perbaikan'::text AS text,
            'Sedang'::text AS text,
            NULL::text AS text,
            'tiang'::text AS kunci_bagian
           FROM dasar
          WHERE btrim(COALESCE(dasar.catatan_perbaikan, ''::text)) <> ''::text
        UNION ALL
         -- ★ 7 Des 2026: tiang besi bertegangan (cek testpen di Inspeksi JTR).
         SELECT dasar.inspeksi_id,
            dasar.tiang_id,
            dasar.tiang_kode,
            dasar.gardu_kode,
            dasar.ulp,
            dasar.penyulang,
            dasar.jurusan,
            dasar.tgl_mulai,
            'Tiang besi bertegangan'::text || COALESCE(' ('::text || trim_scale(dasar.teg_tiang_v)::text || ' V)'::text, ''::text),
            'Tinggi'::text AS text,
            dasar.foto_temuan ->> 'tegTiang'::text,
            'tiang'::text AS kunci_bagian
           FROM dasar
          WHERE dasar.teg_tiang = 'Ya'::text
        UNION ALL
         SELECT kabel.inspeksi_id,
            kabel.tiang_id,
            kabel.tiang_kode,
            kabel.gardu_kode,
            kabel.ulp,
            kabel.penyulang,
            kabel.jurusan,
            kabel.tgl_mulai,
            'Konduktor '::text || lower(kabel.kabel_kondisi),
                CASE
                    WHEN kabel.kabel_kondisi = 'Putus'::text THEN 'Tinggi'::text
                    ELSE 'Sedang'::text
                END AS "case",
            kabel.foto_temuan ->> 'konduktorKondisi'::text,
            'kabel:'::text || kabel.konduktor_id AS kunci_bagian
           FROM kabel
          WHERE kabel.kabel_kondisi IS NOT NULL AND NOT jtr_normal('kondisi_kabel'::text, kabel.kabel_kondisi)
        UNION ALL
         SELECT kabel.inspeksi_id,
            kabel.tiang_id,
            kabel.tiang_kode,
            kabel.gardu_kode,
            kabel.ulp,
            kabel.penyulang,
            kabel.jurusan,
            kabel.tgl_mulai,
            'Suspension '::text || lower(kabel.aks_suspension),
            'Sedang'::text AS text,
            kabel.foto_temuan ->> 'aksSuspension'::text,
            'kabel:'::text || kabel.konduktor_id AS kunci_bagian
           FROM kabel
          WHERE kabel.aks_suspension IS NOT NULL AND NOT jtr_normal('kondisi_aksesoris'::text, kabel.aks_suspension)
        UNION ALL
         SELECT kabel.inspeksi_id,
            kabel.tiang_id,
            kabel.tiang_kode,
            kabel.gardu_kode,
            kabel.ulp,
            kabel.penyulang,
            kabel.jurusan,
            kabel.tgl_mulai,
            'Large angle '::text || lower(kabel.aks_large_angle),
            'Sedang'::text AS text,
            kabel.foto_temuan ->> 'aksLargeAngle'::text,
            'kabel:'::text || kabel.konduktor_id AS kunci_bagian
           FROM kabel
          WHERE kabel.aks_large_angle IS NOT NULL AND NOT jtr_normal('kondisi_aksesoris'::text, kabel.aks_large_angle)
        UNION ALL
         SELECT kabel.inspeksi_id,
            kabel.tiang_id,
            kabel.tiang_kode,
            kabel.gardu_kode,
            kabel.ulp,
            kabel.penyulang,
            kabel.jurusan,
            kabel.tgl_mulai,
            'Dead end '::text || lower(kabel.aks_dead_end),
            'Sedang'::text AS text,
            kabel.foto_temuan ->> 'aksDeadEnd'::text,
            'kabel:'::text || kabel.konduktor_id AS kunci_bagian
           FROM kabel
          WHERE kabel.aks_dead_end IS NOT NULL AND NOT jtr_normal('kondisi_aksesoris'::text, kabel.aks_dead_end)) s;


-- ── 4. View jtr_tiang_lengkap (web Hasil Inspeksi + Excel): + teg_tiang ──────
-- Disalin dari definisi HIDUP (7 Des 2026); dua kolom baru DI AKHIR (syarat
-- CREATE OR REPLACE VIEW).
CREATE OR REPLACE VIEW public.jtr_tiang_lengkap AS
 SELECT j.id,
    j.kode,
    j.gardu_kode,
    j.ulp,
    j.jurusan,
    j.induk_id,
    j.lat,
    j.lng,
    j.status_hidup,
    j.created_at,
    j.jenis,
    j.tinggi,
    j.kondisi,
    j.jamperan,
    j.andongan,
    j.tarikan_sr,
    j.arde_kondisi,
    j.arde_nilai_ohm,
    j.stay_jenis,
    j.stay_kondisi,
    j.rawan_row,
    j.underbuild_tm,
    j.catatan_perbaikan,
    j.foto_temuan,
    j.dikonfirmasi_at,
    t.dikonfirmasi_oleh,
    t.aktif_sampai,
    j.menumpang,
    j.tumpang_id,
    COALESCE(( SELECT jsonb_agg(jsonb_build_object('nomor', k.nomor, 'jenis', k.jenis, 'ukuran', k.ukuran, 'kondisi', k.kondisi, 'jurusan', k.jurusan, 'induk_tiang_id', k.induk_tiang_id, 'aks_suspension', k.aks_suspension, 'aks_large_angle', k.aks_large_angle, 'aks_dead_end', k.aks_dead_end, 'foto_temuan', k.foto_temuan) ORDER BY k.nomor) AS jsonb_agg
           FROM jtr_kabel k
          WHERE k.tiang_id = j.id AND k.gardu = upper(j.gardu_kode)), '[]'::jsonb) AS tiang_konduktor,
    t.teg_tiang,
    t.teg_tiang_v
   FROM jtr_tiang j
     JOIN tiang t ON t.id = j.id;


-- ── Periksa ──────────────────────────────────────────────────────────────────
--   SELECT teg_tiang, count(*) FROM tiang GROUP BY 1;
--   SELECT * FROM inspeksi_jtr_temuan WHERE temuan LIKE 'Tiang besi%' LIMIT 20;
