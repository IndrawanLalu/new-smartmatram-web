"use client";

import { useEffect, useState } from "react";
import { Loader2, Send } from "lucide-react";
import ModalShell from "@/app/admin/_components/ModalShell";
import { useToast } from "@/app/admin/_components/Toast";
import { BTN_GHOST, BTN_PRIMARY, CHIP, CHIP_OFF, CHIP_ON, EYEBROW, FIELD } from "@/app/admin/_ui";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { fetchAllRows } from "@/lib/supabasePaginate";
import { Isian, PilihFoto } from "@/app/admin/pemeliharaan-jaringan/_components/InputPekerjaanModal";
import { PRIORITAS_TUGAS } from "@/app/admin/pemeliharaan-jaringan/_hooks/useTugasHarjar";
import { JENIS_PDKB, type JenisPdkb } from "../_hooks/usePdkb";
import type { IsianTemuanPdkb } from "../_hooks/useTugasPdkb";

/**
 * Temuan baru dari web → tugas PDKB (7 Des 2026, `buat_tugas_pdkb`). Muncul di
 * Belum Selesai / Temuan Ditugaskan; "Catat hasil" menutupnya seperti temuan
 * dari inspeksi. Foto temuan + foto lokasi WAJIB (keputusan user).
 */

const ID_FORM = "form-temuan-pdkb";

interface Props {
  /** ULP terpilih di halaman; "SEMUA" = penyulang semua ULP (UP3). */
  ulp: string;
  onTutup: () => void;
  onBuat: (v: IsianTemuanPdkb) => Promise<void>;
}

export default function BuatTemuanPdkbModal({ ulp, onTutup, onBuat }: Props) {
  const toast = useToast();
  const [penyulang, setPenyulang] = useState<{ penyulang: string; ulp: string }[]>([]);
  const [jenis, setJenis] = useState<JenisPdkb | "">("");
  const [v, setV] = useState({ penyulang: "", gardu: "", uraian: "", lokasi: "", koordinat: "", prioritas: "Normal", catatan: "", section: "", underbuild: "" });
  const [daftarSection, setDaftarSection] = useState<string[]>([]);
  const [foto, setFoto] = useState<{ temuan: File | null; lokasi: File | null }>({ temuan: null, lokasi: null });
  const [sibuk, setSibuk] = useState(false);
  const ubah = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));

  useEffect(() => {
    let hidup = true;
    fetchAllRows<{ penyulang: string; ulp: string }>(() => {
      const q = supabaseBrowser.from("penyulang_ref").select("penyulang,ulp").order("penyulang").order("ulp");
      return ulp === "SEMUA" ? q : q.ilike("ulp", ulp);
    }).then((d) => { if (hidup) setPenyulang(d); }, () => {});
    return () => { hidup = false; };
  }, [ulp]);

  // Section penyulang terpilih — pilihan dari sistem, tetap bisa diketik/diubah.
  useEffect(() => {
    let hidup = true;
    if (!v.penyulang) { setDaftarSection([]); return; }
    supabaseBrowser.from("section").select("nama").ilike("penyulang", v.penyulang).order("urutan")
      .then(({ data }) => { if (hidup) setDaftarSection([...new Set((data ?? []).map((r) => r.nama as string))]); });
    return () => { hidup = false; };
  }, [v.penyulang]);

  const gardu = jenis === "GARDU";
  const siap =
    jenis !== "" && (gardu ? !!v.gardu.trim() : !!v.penyulang && !!v.lokasi.trim()) &&
    !!v.uraian.trim() && !!foto.temuan && !!foto.lokasi;

  const kirim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!siap || !foto.temuan || !foto.lokasi) return;
    setSibuk(true);
    try {
      await onBuat({
        jenis,
        penyulang: gardu ? "" : v.penyulang,
        gardu: gardu ? v.gardu.trim().toUpperCase() : "",
        uraian: v.uraian.trim(),
        lokasi: v.lokasi.trim(),
        koordinat: v.koordinat.trim(),
        prioritas: v.prioritas,
        catatan: v.catatan.trim(),
        section: gardu ? "" : v.section.trim(),
        underbuild: gardu ? [] : v.underbuild.split(",").map((x) => x.trim()).filter(Boolean),
        fotoTemuan: foto.temuan,
        fotoLokasi: foto.lokasi,
      });
      toast.success("Temuan dibuat dan ditugaskan ke PDKB.");
      onTutup();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal membuat temuan.");
    } finally {
      setSibuk(false);
    }
  };

  return (
    <ModalShell
      title="Temuan baru untuk PDKB"
      subtitle="Dibuat admin dari web · langsung ditugaskan ke PDKB"
      maxWidth="max-w-3xl"
      onClose={onTutup}
      footer={
        <>
          <button onClick={onTutup} className={BTN_GHOST} disabled={sibuk}>Batal</button>
          <button type="submit" form={ID_FORM} className={BTN_PRIMARY} disabled={!siap || sibuk}>
            {sibuk ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Tugaskan ke PDKB
          </button>
        </>
      }
    >
      <form id={ID_FORM} onSubmit={(e) => void kirim(e)} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1">
            <span className={EYEBROW}>Jenis <span className="text-red-500">*</span></span>
            <div className="flex gap-2">
              {JENIS_PDKB.map((j) => (
                <button key={j} type="button" onClick={() => setJenis(j)} className={`${CHIP} ${jenis === j ? CHIP_ON : CHIP_OFF}`}>
                  {j === "GARDU" ? "Gardu" : j}
                </button>
              ))}
            </div>
          </div>
          {gardu ? (
            <Isian label="Kode gardu" wajib>
              <input value={v.gardu} onChange={(e) => ubah({ gardu: e.target.value })} className={FIELD} placeholder="mis. AM136" />
            </Isian>
          ) : (
            <Isian label="Penyulang" wajib>
              <select value={v.penyulang} onChange={(e) => ubah({ penyulang: e.target.value })} className={FIELD}>
                <option value="">{penyulang.length ? "Pilih penyulang" : "Memuat…"}</option>
                {penyulang.map((p) => (
                  <option key={`${p.penyulang}|${p.ulp}`} value={p.penyulang}>
                    {p.penyulang}{ulp === "SEMUA" ? ` · ${p.ulp}` : ""}
                  </option>
                ))}
              </select>
            </Isian>
          )}
        </div>

        {!gardu && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Isian label="Section (pilih atau ketik)">
              <input value={v.section} onChange={(e) => ubah({ section: e.target.value })} className={FIELD} list="pdkb-section"
                placeholder={v.penyulang ? (daftarSection.length ? "Pilih dari daftar atau ketik" : "Ketik nama section") : "Pilih penyulang dulu"} />
              <datalist id="pdkb-section">{daftarSection.map((s) => <option key={s} value={s} />)}</datalist>
            </Isian>
            <Isian label="Underbuild (penyulang lain di tiang itu, pisahkan koma)">
              <input value={v.underbuild} onChange={(e) => ubah({ underbuild: e.target.value })} className={FIELD} list="pdkb-penyulang"
                placeholder="Kosongkan bila tidak ada" />
              <datalist id="pdkb-penyulang">
                {[...new Set(penyulang.map((p) => p.penyulang))].filter((p) => p !== v.penyulang).map((p) => <option key={p} value={p} />)}
              </datalist>
            </Isian>
          </div>
        )}

        <Isian label="Uraian temuan" wajib>
          <input value={v.uraian} onChange={(e) => ubah({ uraian: e.target.value })} className={FIELD}
            placeholder="mis. Isolator tumpu retak, konektor panas, cross arm miring" />
        </Isian>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Isian label={gardu ? "Lokasi (tidak wajib — bawaan alamat gardu)" : "Lokasi"} wajib={!gardu}>
            <input value={v.lokasi} onChange={(e) => ubah({ lokasi: e.target.value })} className={FIELD}
              placeholder="Tiang, gardu terdekat, atau alamat yang bisa dicari regu" />
          </Isian>
          <Isian label="Titik (tidak wajib)">
            <input value={v.koordinat} onChange={(e) => ubah({ koordinat: e.target.value })} className={FIELD}
              placeholder="Tempel dari Google Maps, mis. -8.5833, 116.1167" />
          </Isian>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Isian label="Prioritas">
            <select value={v.prioritas} onChange={(e) => ubah({ prioritas: e.target.value })} className={FIELD}>
              {PRIORITAS_TUGAS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </Isian>
          <Isian label="Catatan untuk PDKB">
            <input value={v.catatan} onChange={(e) => ubah({ catatan: e.target.value })} className={FIELD}
              placeholder="Keterangan tambahan, material, kontak warga" />
          </Isian>
        </div>

        <div className="flex flex-wrap gap-3">
          <PilihFoto label="Foto temuan" wajib onFile={(f) => setFoto((x) => ({ ...x, temuan: f }))} />
          <PilihFoto label="Foto lokasi" wajib onFile={(f) => setFoto((x) => ({ ...x, lokasi: f }))} />
        </div>
      </form>
    </ModalShell>
  );
}
