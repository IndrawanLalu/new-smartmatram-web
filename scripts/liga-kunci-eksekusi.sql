-- =============================================================================
-- LIGA — tugas LIGA HANYA bisa dikerjakan dari menu LIGA (7 Des 2026)
-- Jalankan SESUDAH liga-tahap2.sql. Idempoten.
--
-- Permintaan user: "pastikan wo yang diterbitkan menjadi liga hanya bisa di
-- eksekusi dari menu liga". RLS inspeksi/inspeksi_pohon membolehkan semua akun
-- mengubah baris (fix-rls-and-roles.sql), jadi penjaganya di PEMICU: baris
-- bereksekutor 'LIGA' menolak perubahan status / eksekutor / tim / foto
-- sesudah / keterangan / tgl eksekusi, dan menolak dihapus — kecuali dari
-- fungsi LIGA (penanda transaksi smart.liga='1', tidak bisa diset lewat API).
-- Akibatnya: layar Tugas HP lama, notifikasi yang membuka tugas, dan layar web
-- (Monitoring Inspeksi, PDKB, Harjar) tidak bisa menutup / memindah tugas LIGA.
-- =============================================================================

CREATE OR REPLACE FUNCTION public._liga_kunci_tugas()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  IF current_setting('smart.liga', true) IS NOT DISTINCT FROM '1' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Tugas LIGA (%) tidak bisa dihapus — keluarkan dulu dari menu LIGA.', COALESCE(OLD.team_name, '-');
  END IF;
  IF (NEW.status, NEW.eksekutor, NEW.team_name, NEW.foto_sesudah_url, NEW.keterangan, NEW.tgl_eksekusi)
     IS DISTINCT FROM (OLD.status, OLD.eksekutor, OLD.team_name, OLD.foto_sesudah_url, OLD.keterangan, OLD.tgl_eksekusi) THEN
    RAISE EXCEPTION 'Tugas ini milik LIGA (%) — hanya bisa dikerjakan dari menu LIGA, atau dikembalikan admin di menu LIGA.',
      COALESCE(OLD.team_name, '-');
  END IF;
  RETURN NEW;
END $fn$;

DROP TRIGGER IF EXISTS trg_liga_kunci_tugas ON public.inspeksi;
CREATE TRIGGER trg_liga_kunci_tugas BEFORE UPDATE OR DELETE ON public.inspeksi
  FOR EACH ROW WHEN (OLD.eksekutor = 'LIGA') EXECUTE FUNCTION public._liga_kunci_tugas();
DROP TRIGGER IF EXISTS trg_liga_kunci_tugas ON public.inspeksi_pohon;
CREATE TRIGGER trg_liga_kunci_tugas BEFORE UPDATE OR DELETE ON public.inspeksi_pohon
  FOR EACH ROW WHEN (OLD.eksekutor = 'LIGA') EXECUTE FUNCTION public._liga_kunci_tugas();

-- Fungsi LIGA sendiri (pindah regu, kembalikan) memasang penandanya di awal.
DO $tambal$
DECLARE
  r   RECORD;
  def TEXT;
  lama TEXT := 'IF COALESCE(cardinality(p_kunci), 0) = 0 THEN RAISE EXCEPTION ''Belum ada temuan yang dipilih.''; END IF;';
  baru TEXT := lama || E'\n  PERFORM set_config(''smart.liga'', ''1'', true);  -- lolos _liga_kunci_tugas';
BEGIN
  FOR r IN SELECT unnest(ARRAY['public.tugaskan_liga(text[],text,text,text,text,text)', 'public.kembalikan_liga(text[],text)']) AS fn LOOP
    def := pg_get_functiondef(r.fn::regprocedure);
    IF position('smart.liga' IN def) > 0 THEN CONTINUE; END IF;
    IF (length(def) - length(replace(def, lama, ''))) / length(lama) <> 1 THEN
      RAISE EXCEPTION 'Penanda di % tidak ditemukan tepat sekali — hentikan dan kabari.', r.fn;
    END IF;
    EXECUTE replace(def, lama, baru);
  END LOOP;
END $tambal$;

-- ── Periksa ──────────────────────────────────────────────────────────────────
--   UPDATE inspeksi SET status = 'Selesai' WHERE eksekutor = 'LIGA' AND false;  -- (contoh) harus ditolak bila barisnya ada
--   SELECT position('smart.liga' IN pg_get_functiondef('public.kembalikan_liga(text[],text)'::regprocedure)) > 0;  -- true
