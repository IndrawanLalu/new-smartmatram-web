-- =============================================================================
-- Gardu khusus usulan petugas TETAP terhitung realisasi WO Inspeksi Gardu
-- (30 Nov 2026). Jalankan SESUDAH gardu-khusus.sql & jam-tier2.sql. Idempoten.
--
-- Keputusan user 30 Nov: gardu yang SUDAH masuk WO lalu ditetapkan gardu
-- khusus atas usulan petugas dari HP tetap terhitung realisasi — petugas sudah
-- ke lokasi. Dulu item WO-nya dibatalkan (target turun, realisasi tidak).
--
-- Caranya: usulan petugas (foto, koordinat, jam, nama) dicatat sebagai
-- kunjungan Inspeksi Gardu berstatus Diverifikasi untuk item WO itu, ditandai
-- kolom `gardu_khusus_usulan`. Semua hitungan realisasi (capaian WO, Rekap
-- Kinerja, Realisasi Harian, tunggakan) membaca kunjungan, jadi ikut tanpa
-- diubah satu per satu.
--
-- Yang TIDAK berubah:
--   • gardu khusus yang ditetapkan admin di web TANPA usulan petugas → item
--     WO tetap dibatalkan (tidak ada yang ke lokasi);
--   • WO bulan depan → tetap dibatalkan, WO baru tetap tidak memuatnya;
--   • Inspeksi JTR & Pemeliharaan Gardu.
-- Bagian 5 memulihkan item yang sudah telanjur dibatalkan (Ampenan: 15).
-- =============================================================================


-- ── 1. Penanda kunjungan dari usulan gardu khusus ────────────────────────────
ALTER TABLE public.inspeksi_gardu
  ADD COLUMN IF NOT EXISTS gardu_khusus_usulan UUID REFERENCES public.master_usulan (id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS inspeksi_gardu_gk_item_unik
  ON public.inspeksi_gardu (gardu_khusus_usulan, wo_item_id) WHERE gardu_khusus_usulan IS NOT NULL;


-- ── 2. Penjaga jam Tier 2 tidak berlaku untuk kunjungan ini ──────────────────
-- Jamnya = saat petugas mengirim usulan; usulan gardu khusus tidak terikat jam
-- kerja Tier 2, dan menolaknya berarti item tetap tidak terhitung.
CREATE OR REPLACE FUNCTION public.jaga_jam_tier2_gardu()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NEW.gardu_khusus_usulan IS NOT NULL THEN RETURN NEW; END IF;
  IF NEW.tier = '2' AND (TG_OP = 'INSERT' OR NEW.tgl IS DISTINCT FROM OLD.tgl OR NEW.tier IS DISTINCT FROM OLD.tier) THEN
    PERFORM public._cek_jam_tier2(NEW.ulp, NEW.tgl);
  END IF;
  RETURN NEW;
END $fn$;


-- ── 3. Satu item WO → kunjungan dari usulan ──────────────────────────────────
-- Hanya item WO bulan ini atau sebelumnya (tunggakan), WO tidak dibatalkan,
-- dan belum punya kunjungan. TRUE = item terealisasi.
CREATE OR REPLACE FUNCTION public._igardu_item_dari_gardu_khusus(p_item UUID, p_usulan UUID, p_oleh TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  i  RECORD;
  u  public.master_usulan;
  g  RECORD;
  bl DATE := (date_trunc('month', now() AT TIME ZONE 'Asia/Makassar') + interval '1 month')::date;
BEGIN
  SELECT it.id, it.tier, it.ulp, it.gardu_kode, it.penyulang INTO i
  FROM public.wo_igardu_item it JOIN public.wo_igardu w ON w.id = it.wo_id
  WHERE it.id = p_item AND w.status <> 'Dibatalkan' AND w.tgl_wo < bl
  FOR UPDATE OF it;
  IF NOT FOUND OR public._igardu_item_dikerjakan(p_item) THEN RETURN false; END IF;

  SELECT * INTO u FROM public.master_usulan WHERE id = p_usulan AND sumber_modul = 'gardu_khusus';
  IF NOT FOUND THEN RETURN false; END IF;

  SELECT gg.lat, gg.lng, gg.feeder INTO g FROM public.gardu gg
  WHERE gg.kode = i.gardu_kode AND gg.ulp = i.ulp LIMIT 1;

  INSERT INTO public.inspeksi_gardu (
    id, gardu_kode, ulp, penyulang, tier, wo_item_id, tgl, lat, lng, akurasi, jarak_m,
    foto_gardu_url, ada_temuan, status, petugas_uid, petugas_nama, catatan,
    verified_at, verified_by, gardu_khusus_usulan)
  VALUES (
    gen_random_uuid(), i.gardu_kode, i.ulp, COALESCE(i.penyulang, g.feeder), i.tier, i.id,
    u.diusulkan_at, u.bukti_lat, u.bukti_lng, u.bukti_akurasi,
    CASE WHEN g.lat IS NOT NULL AND u.bukti_lat IS NOT NULL
         THEN round(public.jarak_meter(g.lat::float8, g.lng::float8, u.bukti_lat, u.bukti_lng)::numeric, 1) END,
    u.bukti_foto[1], false, 'Diverifikasi', u.pengusul_uid, u.pengusul_nama,
    'Gardu khusus — ' || COALESCE(u.nilai_baru->>'keterangan', u.catatan, 'diusulkan petugas'),
    now(), p_oleh, u.id)
  ON CONFLICT DO NOTHING;

  UPDATE public.wo_igardu_item
  SET status = 'Selesai', catatan = 'Gardu khusus (usulan petugas)', updated_at = now()
  WHERE id = i.id;
  RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public._igardu_item_dari_gardu_khusus(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;


-- ── 4. Penetapan gardu khusus: item terbuka dicatat dulu, baru dikeluarkan ───
-- Usulan = yang sedang diputuskan, atau (penetapan web) usulan HP yang masih
-- menunggu untuk gardu itu. Sisa item (bulan depan) tetap dibatalkan.
CREATE OR REPLACE FUNCTION public._gardu_khusus_simpan(
  p_kode TEXT, p_ulp TEXT, p_alasan TEXT[], p_keterangan TEXT, p_foto TEXT, p_foto_lain TEXT[],
  p_sumber TEXT, p_usulan UUID, p_oleh TEXT
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_usulan UUID := p_usulan;
  it       RECORD;
BEGIN
  INSERT INTO public.gardu_khusus
    (kode, ulp, alasan, keterangan, foto_url, foto_lain, sumber, usulan_id, ditetapkan_uid, ditetapkan_oleh)
  VALUES (p_kode, p_ulp, p_alasan, NULLIF(btrim(COALESCE(p_keterangan, '')), ''), p_foto,
          COALESCE(p_foto_lain, '{}'), p_sumber, p_usulan, auth.uid(), p_oleh);

  INSERT INTO public.master_audit
    (entitas, entitas_kode, ulp, field, nilai_lama, nilai_baru, aksi, usulan_id, oleh_uid, oleh_nama)
  VALUES ('gardu', p_kode, p_ulp, 'khusus', 'false'::jsonb,
          jsonb_build_object('alasan', to_jsonb(p_alasan), 'keterangan', p_keterangan),
          CASE WHEN p_usulan IS NULL THEN 'sunting_admin' ELSE 'disetujui' END, p_usulan, auth.uid(), p_oleh);

  IF v_usulan IS NULL THEN
    SELECT m.id INTO v_usulan FROM public.master_usulan m
    WHERE m.sumber_modul = 'gardu_khusus' AND m.status = 'menunggu'
      AND m.entitas_kode = p_kode AND m.ulp = p_ulp
    ORDER BY m.diusulkan_at DESC LIMIT 1;
  END IF;
  IF v_usulan IS NOT NULL THEN
    FOR it IN SELECT i.id FROM public.wo_igardu_item i
              WHERE upper(btrim(i.gardu_kode)) = upper(btrim(p_kode)) AND upper(btrim(i.ulp)) = upper(btrim(p_ulp))
                AND i.status = 'Terbuka' LOOP
      PERFORM public._igardu_item_dari_gardu_khusus(it.id, v_usulan, p_oleh);
    END LOOP;
  END IF;

  RETURN public._gardu_khusus_keluarkan_wo(p_kode, p_ulp, p_oleh);
END $fn$;
REVOKE ALL ON FUNCTION public._gardu_khusus_simpan(TEXT, TEXT, TEXT[], TEXT, TEXT, TEXT[], TEXT, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;


-- ── 5. Pulihkan item yang sudah telanjur dibatalkan ─────────────────────────
-- Hanya gardu khusus dari usulan petugas, item WO bulan ini atau sebelumnya.
DO $do$
DECLARE
  r RECORD;
  n INT := 0;
BEGIN
  FOR r IN
    SELECT i.id, k.usulan_id, k.ditetapkan_oleh
    FROM public.wo_igardu_item i
    JOIN public.gardu_khusus k ON k.kode = upper(btrim(i.gardu_kode)) AND k.ulp = upper(btrim(i.ulp))
    WHERE i.status = 'Dibatalkan' AND i.catatan = 'Dikeluarkan: gardu khusus' AND k.usulan_id IS NOT NULL
  LOOP
    IF public._igardu_item_dari_gardu_khusus(r.id, r.usulan_id, r.ditetapkan_oleh) THEN n := n + 1; END IF;
  END LOOP;
  RAISE NOTICE 'Item WO Inspeksi Gardu dipulihkan & terhitung: %', n;
END $do$;

NOTIFY pgrst, 'reload schema';


-- ── Periksa ──────────────────────────────────────────────────────────────────
--   SELECT gardu_kode, tier, tgl, petugas_nama, catatan FROM inspeksi_gardu
--   WHERE gardu_khusus_usulan IS NOT NULL ORDER BY gardu_kode;
--   SELECT tier, item, item_terkirim FROM wo_igardu_capaian
--   WHERE ulp = 'AMPENAN' AND tgl_wo = '2026-11-01';
