-- =============================================================================
-- LIGA tahap 2 — tugaskan ke regu ULP lain, kembalikan, ikut Selesai (7 Des 2026)
-- Jalankan SESUDAH temuan-penyulang-liga.sql. Idempoten. Belum butuh OTA
-- (menu LIGA di HP = tahap 3).
--
-- Keputusan user:
--   • Di menu LIGA: banyak temuan sekaligus → satu ULP + peran + regu.
--   • Tugas yang sudah ada DITARIK dari regu lama (bukan disalin): baris tugas
--     yang sama (inspeksi / inspeksi_pohon) eksekutornya jadi 'LIGA', tim =
--     "<peran> · <regu> · <ULP>". Semua halaman yang membaca tugas itu
--     (Temuan JTM/JTR, Pemeliharaan Gardu, Temuan per Penyulang) otomatis
--     menampilkan "LIGA · …", dan HP regu lama tidak lagi melihatnya.
--   • Temuan yang belum punya tugas dibuatkan lewat fungsi tugaskan lama
--     (eksekutor 'LIGA'), jadi isinya sama persis dengan tugas biasa.
--   • Temuan gardu di WO HARGAR (WO Pemeliharaan / WO Perbaikan) dilepas dari
--     WO-nya. WO Perbaikan yang jadi kosong ikut Dibatalkan; gardu di WO
--     Pemeliharaan tetap dipelihara seperti jadwalnya.
--   • Regu LIGA menyelesaikan tugas → tugas yang sama Selesai → temuan di ULP
--     asal ikut Selesai (pemicu yang sudah ada), dan LIGA ikut 'Selesai'.
--   • Kembalikan (belum dikerjakan): tugas LIGA dibatalkan → temuan kembali
--     "Belum ditugaskan" dan admin menugaskan ulang seperti biasa.
--
-- Bagian 1 MENAMBAL fungsi live (pola tambal-penanda, kategori-banyak.sql):
-- definisi diambil dari database, bukan disalin di sini, sehingga tambalan
-- langsung yang pernah dibuat tidak hilang.
-- =============================================================================


-- ── 0. Penanda tugas & tujuan LIGA ──────────────────────────────────────────
ALTER TABLE public.temuan_tanda
  ADD COLUMN IF NOT EXISTS tugas_tabel          TEXT,
  ADD COLUMN IF NOT EXISTS tugas_id             UUID,
  ADD COLUMN IF NOT EXISTS liga_ulp             TEXT,
  ADD COLUMN IF NOT EXISTS liga_peran           TEXT,
  ADD COLUMN IF NOT EXISTS liga_regu            TEXT,
  ADD COLUMN IF NOT EXISTS liga_ditugaskan_at   TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS liga_ditugaskan_oleh TEXT;
CREATE INDEX IF NOT EXISTS ix_temuan_tanda_tugas ON public.temuan_tanda (tugas_id) WHERE tugas_id IS NOT NULL;
-- HP tahap 3: "tugas LIGA untuk ULP + peran saya".
CREATE INDEX IF NOT EXISTS ix_temuan_tanda_tujuan ON public.temuan_tanda (liga_ulp, liga_peran) WHERE liga;


-- ── 1. Tambal fungsi live ───────────────────────────────────────────────────
-- a. Fungsi tugaskan menerima eksekutor 'LIGA' HANYA bila dipanggil dari
--    tugaskan_liga (penanda transaksi smart.liga; tidak bisa diset lewat API).
-- b. Pemicu notifikasi HP diam untuk eksekutor 'LIGA' (belum ada penerimanya —
--    menu LIGA HP tahap 3; tanpa ini nama regu yang sama di ULP asal bisa
--    menerima pemberitahuan palsu).
DO $tambal$
DECLARE
  r   RECORD;
  def TEXT;
  n   INT;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('public.tugaskan_temuan_jtm(uuid,text,text,uuid,text,text,text,text,text)',
     'IF NOT EXISTS (SELECT 1 FROM public.roles WHERE code = p_eksekutor AND is_eksekutor) THEN',
     'IF NOT (p_eksekutor = ''LIGA'' AND current_setting(''smart.liga'', true) = ''1'') AND NOT EXISTS (SELECT 1 FROM public.roles WHERE code = p_eksekutor AND is_eksekutor) THEN'),
    ('public.tugaskan_temuan_jtr(uuid,text,text,text,text,text,text)',
     'IF NOT EXISTS (SELECT 1 FROM public.roles WHERE code = p_eksekutor AND is_eksekutor) THEN',
     'IF NOT (p_eksekutor = ''LIGA'' AND current_setting(''smart.liga'', true) = ''1'') AND NOT EXISTS (SELECT 1 FROM public.roles WHERE code = p_eksekutor AND is_eksekutor) THEN'),
    ('public.teruskan_temuan_gardu(jsonb,text,text,text,text)',
     'IF NOT EXISTS (SELECT 1 FROM public.roles WHERE upper(code) = v_peran AND is_eksekutor) THEN',
     'IF NOT (v_peran = ''LIGA'' AND current_setting(''smart.liga'', true) = ''1'') AND NOT EXISTS (SELECT 1 FROM public.roles WHERE upper(code) = v_peran AND is_eksekutor) THEN'),
    ('public.teruskan_temuan_gardu(jsonb,text,text,text,text)',
     'SELECT code INTO v_peran FROM public.roles WHERE upper(code) = v_peran LIMIT 1;',
     'IF v_peran <> ''LIGA'' THEN SELECT code INTO v_peran FROM public.roles WHERE upper(code) = v_peran LIMIT 1; END IF;')
  ) v(fn, lama, baru)
  LOOP
    def := pg_get_functiondef(r.fn::regprocedure);
    IF position(r.baru IN def) > 0 THEN CONTINUE; END IF;  -- sudah ditambal
    n := (length(def) - length(replace(def, r.lama, ''))) / length(r.lama);
    IF n <> 1 THEN
      RAISE EXCEPTION 'Penanda di % ditemukan % kali (harus 1) — definisi live berubah, hentikan dan kabari.', r.fn, n;
    END IF;
    EXECUTE replace(def, r.lama, r.baru);
  END LOOP;

  FOR r IN SELECT unnest(ARRAY['public.notify_on_wo_assignment()', 'public.notify_on_wo_assignment_pohon()']) AS fn LOOP
    def := pg_get_functiondef(r.fn::regprocedure);
    IF position('<> ''LIGA''' IN def) > 0 THEN CONTINUE; END IF;
    n := regexp_count(def, 'IF \(\s*\(NEW\.team_name');
    IF n <> 1 THEN
      RAISE EXCEPTION 'Penanda di % ditemukan % kali (harus 1) — hentikan dan kabari.', r.fn, n;
    END IF;
    EXECUTE regexp_replace(def, 'IF \((\s*)\(NEW\.team_name',
                           'IF COALESCE(NEW.eksekutor, '''') <> ''LIGA'' AND (\1(NEW.team_name');
  END LOOP;
END $tambal$;


-- ── 2. Cari / buat tugas sebuah temuan LIGA (dalaman) ───────────────────────
-- Tugas aktif yang ada dipakai apa adanya (nanti DITARIK ke LIGA). Bila belum
-- ada, dibuat lewat fungsi tugaskan lama dengan eksekutor 'LIGA'.
CREATE OR REPLACE FUNCTION public._liga_siapkan_tugas(t public.temuan_tanda, p_catatan TEXT, p_oleh TEXT)
RETURNS TABLE (tabel TEXT, id UUID)
LANGUAGE plpgsql SET search_path = public AS $fn$
DECLARE
  a    TEXT[] := string_to_array(t.kunci, '|');
  j    RECORD;
  tl   RECORD;
  gp   JSONB;
  h    JSONB;
  v_id UUID;
BEGIN
  PERFORM set_config('smart.liga', '1', true);

  IF t.asal IN ('inspeksi', 'inspeksi_pohon') THEN
    -- Temuan manual: barisnya sendiri adalah tugasnya.
    RETURN QUERY SELECT t.asal, a[2]::uuid;
    RETURN;
  END IF;

  IF t.asal = 'jtm' THEN
    SELECT k.tugas_id, k.tugas_status, k.status_tugas INTO j
    FROM public.jtm_temuan k
    WHERE k.tiang_id = a[2]::uuid AND k.item_kode = a[3]
      AND k.bagian IS NOT DISTINCT FROM NULLIF(a[4], '')
      AND k.sirkit_segmen_id IS NOT DISTINCT FROM NULLIF(a[5], '')::uuid
    LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'Temuan ini tidak ada lagi — inspeksi terakhir mencatatnya normal.'; END IF;
    IF j.status_tugas = 'Selesai' THEN RAISE EXCEPTION 'Temuan ini sudah dikerjakan.'; END IF;
    IF j.status_tugas = 'Ditugaskan' THEN
      v_id := j.tugas_id;
    ELSE
      v_id := public.tugaskan_temuan_jtm(a[2]::uuid, a[3], NULLIF(a[4], ''), NULLIF(a[5], '')::uuid,
                                         'LIGA', 'Normal', p_catatan, p_oleh, NULL)::uuid;
    END IF;
    RETURN QUERY SELECT CASE WHEN EXISTS (SELECT 1 FROM public.inspeksi i WHERE i.id = v_id) THEN 'inspeksi' ELSE 'inspeksi_pohon' END, v_id;
    RETURN;
  END IF;

  IF t.asal = 'jtr' THEN
    -- jtr|tiang_id|tiang_kode|temuan|tgl — temuan bisa memuat '|'.
    SELECT k.tugas_id, k.status_tugas INTO j
    FROM public.jtr_temuan k
    WHERE k.tiang_id = a[2]::uuid AND k.tiang_kode = a[3]
      AND k.temuan = array_to_string(a[4:cardinality(a) - 1], '|')
    LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'Temuan ini tidak ada lagi — inspeksi terakhir mencatatnya normal.'; END IF;
    IF j.status_tugas = 'Selesai' THEN RAISE EXCEPTION 'Temuan ini sudah dikerjakan.'; END IF;
    IF j.status_tugas = 'Ditugaskan' THEN
      v_id := j.tugas_id;
    ELSE
      v_id := public.tugaskan_temuan_jtr(a[2]::uuid, a[3], array_to_string(a[4:cardinality(a) - 1], '|'),
                                         'LIGA', 'Normal', p_catatan, p_oleh)::uuid;
    END IF;
    RETURN QUERY SELECT 'inspeksi'::text, v_id;
    RETURN;
  END IF;

  IF t.asal = 'gardu' THEN
    -- gardu|kode|ulp|item|bagian|tgl
    SELECT * INTO tl FROM public.tindak_lanjut_gardu x
    WHERE upper(x.gardu_kode) = upper(a[2]) AND upper(x.ulp) = upper(a[3])
      AND x.item_kode = a[4] AND x.bagian = a[5];
    IF FOUND AND tl.status IN ('Di-WO', 'Belum bisa') THEN
      IF tl.jalur = 'tugas' AND tl.tugas_id IS NOT NULL THEN
        RETURN QUERY SELECT tl.tugas_tabel, tl.tugas_id;
        RETURN;
      END IF;
      -- WO HARGAR (WO Pemeliharaan / WO Perbaikan / WO lama): temuan dilepas.
      DELETE FROM public.tindak_lanjut_gardu x WHERE x.id = tl.id;
      IF tl.perbaikan_id IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM public.tindak_lanjut_gardu x WHERE x.perbaikan_id = tl.perbaikan_id) THEN
        UPDATE public.wo_perbaikan_gardu w SET status = 'Dibatalkan', updated_at = now()
        WHERE w.id = tl.perbaikan_id AND w.status = 'Terbuka';
      END IF;
    END IF;

    SELECT to_jsonb(g) INTO gp FROM public.gardu_perlu_perbaikan g
    WHERE g.ulp = a[3] AND g.gardu_kode = a[2] AND g.item_kode = a[4] AND g.bagian = a[5]
    LIMIT 1;
    IF gp IS NULL THEN RAISE EXCEPTION 'Temuan gardu ini tidak ada lagi di Perlu Perbaikan.'; END IF;

    h := public.teruskan_temuan_gardu(jsonb_build_array(gp), 'LIGA', NULL, p_catatan, p_oleh);
    IF jsonb_array_length(COALESCE(h->'ditolak', '[]')) > 0 THEN
      RAISE EXCEPTION 'Gardu %: %', a[2], h->'ditolak'->0->>'sebab';
    END IF;
    RETURN QUERY
      SELECT x.tugas_tabel, x.tugas_id FROM public.tindak_lanjut_gardu x
      WHERE upper(x.gardu_kode) = upper(a[2]) AND upper(x.ulp) = upper(a[3])
        AND x.item_kode = a[4] AND x.bagian = a[5] AND x.jalur = 'tugas';
    RETURN;
  END IF;

  RAISE EXCEPTION 'Asal temuan % tidak dikenal.', t.asal;
END $fn$;
REVOKE ALL ON FUNCTION public._liga_siapkan_tugas(public.temuan_tanda, TEXT, TEXT) FROM PUBLIC, anon, authenticated;


-- ── 3. Tugaskan ke regu LIGA (juga pindah regu) ─────────────────────────────
-- Banyak temuan → satu ULP + peran (+ regu). Per temuan: gagal satu tidak
-- membatalkan yang lain. Hasil: {berhasil, gagal: [{kunci, objek, sebab}]}.
CREATE OR REPLACE FUNCTION public.tugaskan_liga(
  p_kunci TEXT[], p_ulp TEXT, p_peran TEXT, p_regu TEXT, p_catatan TEXT, p_oleh TEXT
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_ulp   TEXT := upper(btrim(COALESCE(p_ulp, '')));
  v_regu  TEXT := NULLIF(btrim(COALESCE(p_regu, '')), '');
  v_cat   TEXT := NULLIF(btrim(COALESCE(p_catatan, '')), '');
  v_peran TEXT;
  v_tim   TEXT;
  k       TEXT;
  t       public.temuan_tanda;
  v_tabel TEXT;
  v_id    UUID;
  v_st    TEXT;
  n_ok    INT := 0;
  gagal   JSONB := '[]'::jsonb;
BEGIN
  IF COALESCE(cardinality(p_kunci), 0) = 0 THEN RAISE EXCEPTION 'Belum ada temuan yang dipilih.'; END IF;
  PERFORM set_config('smart.liga', '1', true);  -- lolos _liga_kunci_tugas (liga-kunci-eksekusi.sql)
  SELECT code INTO v_peran FROM public.roles
  WHERE upper(code) = upper(btrim(COALESCE(p_peran, ''))) AND is_eksekutor LIMIT 1;
  IF v_peran IS NULL THEN RAISE EXCEPTION 'Peran % tidak dikenal atau bukan regu pelaksana.', COALESCE(p_peran, '-'); END IF;
  IF v_ulp = '' OR NOT EXISTS (SELECT 1 FROM public.petugas WHERE upper(ulp) = v_ulp) THEN
    RAISE EXCEPTION 'ULP tujuan % tidak dikenal.', COALESCE(p_ulp, '-');
  END IF;
  IF upper(v_peran) IN ('PERABASAN', 'K3') AND v_regu IS NULL THEN
    RAISE EXCEPTION 'Pilih regu %: tugasnya diterima per regu.', v_peran;
  END IF;
  IF v_regu IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.petugas pt
    WHERE upper(COALESCE(pt.group_name, '')) = upper(v_peran) AND upper(COALESCE(pt.ulp, '')) = v_ulp
      AND pt.nama = v_regu AND lower(COALESCE(pt.status, 'aktif')) = 'aktif'
  ) THEN
    RAISE EXCEPTION 'Regu "%" tidak terdaftar aktif di grup % ULP %.', v_regu, v_peran, v_ulp;
  END IF;
  v_tim := concat_ws(' · ', v_peran, v_regu, v_ulp);

  FOREACH k IN ARRAY p_kunci LOOP
    BEGIN
      PERFORM pg_advisory_xact_lock(hashtext('liga|' || k));
      SELECT * INTO t FROM public.temuan_tanda WHERE kunci = k FOR UPDATE;
      IF NOT FOUND OR NOT t.liga OR t.liga_status NOT IN ('Menunggu', 'Ditugaskan') THEN
        RAISE EXCEPTION 'Tidak ada lagi di LIGA (sudah dikeluarkan atau selesai).';
      END IF;
      PERFORM public.wajib_boleh_ulp(t.ulp);

      v_tabel := NULL; v_id := NULL; v_st := NULL;
      IF t.tugas_id IS NOT NULL AND t.tugas_tabel IN ('inspeksi', 'inspeksi_pohon') THEN
        EXECUTE format('SELECT status FROM public.%I WHERE id = $1', t.tugas_tabel) INTO v_st USING t.tugas_id;
        IF v_st IS NOT NULL AND v_st NOT IN ('Batal', 'Dibatalkan') THEN
          v_tabel := t.tugas_tabel; v_id := t.tugas_id;   -- pindah regu
        END IF;
      END IF;
      IF v_id IS NULL THEN
        SELECT s.tabel, s.id INTO v_tabel, v_id FROM public._liga_siapkan_tugas(t, v_cat, p_oleh) s;
        IF v_id IS NULL THEN RAISE EXCEPTION 'Tugasnya tidak terbentuk.'; END IF;
        EXECUTE format('SELECT status FROM public.%I WHERE id = $1', v_tabel) INTO v_st USING v_id;
      END IF;
      IF v_st = 'Selesai' THEN RAISE EXCEPTION 'Sudah dikerjakan — tidak dipindah.'; END IF;

      -- ★ Ditarik dari regu lama: baris tugas yang SAMA pindah ke LIGA.
      EXECUTE format(
        'UPDATE public.%I SET eksekutor = ''LIGA'', team_name = $2, status = ''Ditugaskan'', assigned_at = now(), updated_by = $3 WHERE id = $1',
        v_tabel) USING v_id, v_tim, p_oleh;
      UPDATE public.tindak_lanjut_gardu SET tugas_regu = 'LIGA · ' || v_tim
      WHERE tugas_tabel = v_tabel AND tugas_id = v_id;

      UPDATE public.temuan_tanda SET
        tugas_tabel = v_tabel, tugas_id = v_id,
        liga_ulp = v_ulp, liga_peran = v_peran, liga_regu = v_regu,
        liga_status = 'Ditugaskan', liga_ditugaskan_at = now(), liga_ditugaskan_oleh = p_oleh,
        liga_catatan = COALESCE(v_cat, liga_catatan), diubah_at = now()
      WHERE kunci = k;
      n_ok := n_ok + 1;
    EXCEPTION WHEN OTHERS THEN
      gagal := gagal || jsonb_build_array(jsonb_build_object('kunci', k, 'objek', t.objek, 'sebab', SQLERRM));
    END;
  END LOOP;

  RETURN jsonb_build_object('berhasil', n_ok, 'gagal', gagal);
END $fn$;
REVOKE ALL ON FUNCTION public.tugaskan_liga(TEXT[], TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tugaskan_liga(TEXT[], TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;


-- ── 4. Keluarkan / kembalikan dari LIGA (banyak sekaligus) ──────────────────
-- Menunggu   → keluar dari LIGA, penugasan lama tidak disentuh.
-- Ditugaskan → tugas LIGA dibatalkan (temuan manual: kosong lagi) → temuan
--              kembali "Belum ditugaskan", admin menugaskan seperti biasa.
-- Selesai tidak bisa dikembalikan.
CREATE OR REPLACE FUNCTION public.kembalikan_liga(p_kunci TEXT[], p_oleh TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  k     TEXT;
  t     public.temuan_tanda;
  v_st  TEXT;
  n_ok  INT := 0;
  gagal JSONB := '[]'::jsonb;
BEGIN
  IF COALESCE(cardinality(p_kunci), 0) = 0 THEN RAISE EXCEPTION 'Belum ada temuan yang dipilih.'; END IF;
  PERFORM set_config('smart.liga', '1', true);  -- lolos _liga_kunci_tugas (liga-kunci-eksekusi.sql)
  FOREACH k IN ARRAY p_kunci LOOP
    BEGIN
      PERFORM pg_advisory_xact_lock(hashtext('liga|' || k));
      SELECT * INTO t FROM public.temuan_tanda WHERE kunci = k FOR UPDATE;
      IF NOT FOUND OR NOT t.liga THEN RAISE EXCEPTION 'Tidak ada di LIGA.'; END IF;
      PERFORM public.wajib_boleh_ulp(t.ulp);
      IF t.liga_status = 'Selesai' THEN RAISE EXCEPTION 'Sudah dikerjakan regu LIGA — tidak bisa dikembalikan.'; END IF;

      IF t.liga_status = 'Ditugaskan' AND t.tugas_id IS NOT NULL AND t.tugas_tabel IN ('inspeksi', 'inspeksi_pohon') THEN
        EXECUTE format('SELECT status FROM public.%I WHERE id = $1 FOR UPDATE', t.tugas_tabel) INTO v_st USING t.tugas_id;
        IF v_st = 'Selesai' THEN RAISE EXCEPTION 'Sudah dikerjakan regu LIGA — tidak bisa dikembalikan.'; END IF;
        IF t.asal IN ('inspeksi', 'inspeksi_pohon') THEN
          EXECUTE format(
            'UPDATE public.%I SET eksekutor = '''', team_name = NULL, status = ''Temuan'', updated_by = $2 WHERE id = $1 AND eksekutor = ''LIGA''',
            t.tugas_tabel) USING t.tugas_id, p_oleh;
        ELSE
          -- Batal: view temuan JTM/JTR membacanya "Belum ditugaskan"; pemicu
          -- gardu menghapus tindak lanjutnya → kembali ke Perlu Perbaikan.
          EXECUTE format(
            'UPDATE public.%I SET status = ''Batal'', updated_by = $2 WHERE id = $1 AND eksekutor = ''LIGA''',
            t.tugas_tabel) USING t.tugas_id, p_oleh;
        END IF;
      END IF;

      UPDATE public.temuan_tanda SET
        liga = false,
        liga_status = CASE WHEN t.liga_status = 'Ditugaskan' THEN 'Dikembalikan' END,
        tugas_tabel = NULL, tugas_id = NULL,
        liga_catatan = concat_ws(' · ', liga_catatan,
          CASE WHEN t.liga_status = 'Ditugaskan' THEN 'dikembalikan ' ELSE 'dikeluarkan ' END || COALESCE(p_oleh, '-')),
        diubah_at = now()
      WHERE kunci = k;
      n_ok := n_ok + 1;
    EXCEPTION WHEN OTHERS THEN
      gagal := gagal || jsonb_build_array(jsonb_build_object('kunci', k, 'objek', t.objek, 'sebab', SQLERRM));
    END;
  END LOOP;
  RETURN jsonb_build_object('berhasil', n_ok, 'gagal', gagal);
END $fn$;
REVOKE ALL ON FUNCTION public.kembalikan_liga(TEXT[], TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.kembalikan_liga(TEXT[], TEXT) TO authenticated;


-- ── 5. Tugas LIGA Selesai → LIGA Selesai (dan sebaliknya) ───────────────────
-- Temuan di ULP asal ikut Selesai lewat jalur yang sudah ada (view temuan JTM/
-- JTR membaca status tugas; pemicu _tugas_temuan_gardu_ikut untuk gardu).
CREATE OR REPLACE FUNCTION public._liga_ikut_tugas()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  UPDATE public.temuan_tanda
  SET liga_status = CASE WHEN NEW.status = 'Selesai' THEN 'Selesai' ELSE 'Ditugaskan' END, diubah_at = now()
  WHERE tugas_tabel = TG_TABLE_NAME AND tugas_id = NEW.id AND liga AND liga_status IN ('Ditugaskan', 'Selesai');
  RETURN NULL;
END $fn$;
DROP TRIGGER IF EXISTS trg_liga_ikut_tugas ON public.inspeksi;
CREATE TRIGGER trg_liga_ikut_tugas AFTER UPDATE OF status ON public.inspeksi
  FOR EACH ROW WHEN (NEW.eksekutor = 'LIGA' AND (NEW.status = 'Selesai') IS DISTINCT FROM (OLD.status = 'Selesai'))
  EXECUTE FUNCTION public._liga_ikut_tugas();
DROP TRIGGER IF EXISTS trg_liga_ikut_tugas ON public.inspeksi_pohon;
CREATE TRIGGER trg_liga_ikut_tugas AFTER UPDATE OF status ON public.inspeksi_pohon
  FOR EACH ROW WHEN (NEW.eksekutor = 'LIGA' AND (NEW.status = 'Selesai') IS DISTINCT FROM (OLD.status = 'Selesai'))
  EXECUTE FUNCTION public._liga_ikut_tugas();

NOTIFY pgrst, 'reload schema';


-- ── Periksa ──────────────────────────────────────────────────────────────────
--   SELECT position('smart.liga' IN pg_get_functiondef('public.tugaskan_temuan_jtm(uuid,text,text,uuid,text,text,text,text,text)'::regprocedure)) > 0;  -- true
--   SELECT position('''LIGA''' IN pg_get_functiondef('public.notify_on_wo_assignment()'::regprocedure)) > 0;                                       -- true
--   SELECT kunci, liga_status, liga_ulp, liga_peran, liga_regu, tugas_tabel, tugas_id FROM temuan_tanda WHERE liga;
