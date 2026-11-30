-- =============================================================================
-- Inspeksi Gardu: menggugurkan usulan titik MENGEMBALIKAN titik lama (30 Nov 2026)
--
-- Usulan titik dari HP sudah diterapkan langsung ke master (koreksi_titik_gardu).
-- Dulu "Kembalikan ke petugas" & "Salah input" hanya UPDATE status usulan jadi
-- 'ditolak' → gardu tertinggal di titik yang ditolak. Kini lewat
-- putuskan_usulan (pola hargardu-koreksi-titik.sql): titik lama kembali +
-- tercatat di master_audit. Selain itu definisi SAMA dengan inspeksi-gardu.sql.
-- Idempoten.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.kembalikan_inspeksi_gardu(p_id UUID, p_alasan TEXT, p_oleh TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  x public.inspeksi_gardu;
  u RECORD;
BEGIN
  IF btrim(COALESCE(p_alasan, '')) = '' THEN RAISE EXCEPTION 'Alasan wajib diisi.'; END IF;
  SELECT * INTO x FROM public.inspeksi_gardu WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Inspeksi tidak ditemukan.'; END IF;
  PERFORM public.wajib_boleh_ulp(x.ulp);
  IF x.status <> 'Selesai' THEN RAISE EXCEPTION 'Hanya yang menunggu persetujuan yang bisa dikembalikan (status %).', x.status; END IF;
  UPDATE public.inspeksi_gardu
  SET status = 'Dikembalikan', dikembalikan_at = now(), dikembalikan_alasan = btrim(p_alasan),
      dikembalikan_oleh = p_oleh, updated_at = now()
  WHERE id = p_id;
  -- Usulan titik dari kiriman ini gugur — titik master dikembalikan.
  FOR u IN SELECT m.id FROM public.master_usulan m
           WHERE m.sumber_modul = 'inspeksi_gardu' AND m.sumber_id = p_id AND m.status = 'menunggu' LOOP
    PERFORM public.putuskan_usulan(u.id, false, p_oleh, 'Inspeksi gardunya dikembalikan: ' || btrim(p_alasan));
  END LOOP;
END $fn$;

CREATE OR REPLACE FUNCTION public.batalkan_inspeksi_gardu(p_id UUID, p_alasan TEXT, p_oleh TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  x public.inspeksi_gardu;
  u RECORD;
BEGIN
  IF btrim(COALESCE(p_alasan, '')) = '' THEN RAISE EXCEPTION 'Alasan wajib diisi.'; END IF;
  SELECT * INTO x FROM public.inspeksi_gardu WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Inspeksi tidak ditemukan.'; END IF;
  PERFORM public.wajib_boleh_ulp(x.ulp);
  IF x.status = 'Dibatalkan' THEN RAISE EXCEPTION 'Sudah dibatalkan.'; END IF;
  UPDATE public.inspeksi_gardu
  SET status = 'Dibatalkan', batal_alasan = btrim(p_alasan), verified_by = p_oleh, updated_at = now()
  WHERE id = p_id;
  -- Item WO yang sempat tertutup oleh kunjungan ini dibuka lagi.
  IF x.wo_item_id IS NOT NULL THEN
    UPDATE public.wo_igardu_item SET status = 'Terbuka', updated_at = now()
    WHERE id = x.wo_item_id AND status = 'Selesai'
      AND NOT EXISTS (SELECT 1 FROM public.wo_igardu_item o
                      WHERE o.gardu_kode = x.gardu_kode AND o.ulp = x.ulp AND o.tier = x.tier
                        AND o.status = 'Terbuka');
  END IF;
  FOR u IN SELECT m.id FROM public.master_usulan m
           WHERE m.sumber_modul = 'inspeksi_gardu' AND m.sumber_id = p_id AND m.status = 'menunggu' LOOP
    PERFORM public.putuskan_usulan(u.id, false, p_oleh, 'Inspeksi gardunya dibatalkan: ' || btrim(p_alasan));
  END LOOP;
END $fn$;
