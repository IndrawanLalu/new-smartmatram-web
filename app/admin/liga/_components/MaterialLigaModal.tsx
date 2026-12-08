"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Plus, Save, X } from "lucide-react";
import ModalShell from "@/app/admin/_components/ModalShell";
import { useToast } from "@/app/admin/_components/Toast";
import { BTN_GHOST, BTN_PRIMARY, FIELD } from "@/app/admin/_ui";
import { supabaseBrowser } from "@/lib/supabase-browser";
import type { MaterialLiga, TemuanLiga } from "../_hooks/useLiga";
import { LABEL_JENIS } from "../_lib/woLiga";

/**
 * Isi material temuan LIGA dari tabel (keputusan user 8 Des): boleh lebih dari
 * satu, boleh nihil. Belum diisi = tidak bisa ditugaskan & dicetak WO-nya
 * (liga-material-wajib.sql). Nama material dari `material_nama`; nama
 * pekerjaan dari `pekerjaan_nama` — dipilih → material terakhirnya terisi
 * otomatis, tetap bisa diubah. Keduanya tersimpan otomatis saat dipakai
 * (scripts/liga-wo-material.sql).
 */

const SATUAN = ["bh", "set", "m", "btg", "unit", "kg", "roll", "ls"];

interface Baris { nama: string; satuan: string; jumlah: string }
interface Isian { uraian: string; nihil: boolean; baris: Baris[]; /** Material terisi dari saran nama pekerjaan. */ saran?: boolean }
interface Saran { nama: string; material: MaterialLiga[] }

const dariSaran = (s: Saran, uraian: string): Isian => ({
  uraian, saran: true, nihil: s.material.length === 0,
  baris: s.material.map((x) => ({ nama: x.nama, satuan: x.satuan ?? "", jumlah: String(x.jumlah) })),
});
const cariSaran = (daftar: Saran[], nama: string) => daftar.find((s) => s.nama.toUpperCase() === nama.trim().toUpperCase());

const dariData = (t: TemuanLiga): Isian => {
  const m = t.material;
  return m === null ? { uraian: t.uraian, nihil: false, baris: [] }
    : m.length === 0 ? { uraian: t.uraian, nihil: true, baris: [] }
      : { uraian: t.uraian, nihil: false, baris: m.map((x) => ({ nama: x.nama, satuan: x.satuan ?? "", jumlah: String(x.jumlah) })) };
};
const terisi = (b: Baris[]) => b.filter((x) => x.nama.trim());
const jumlahOk = (b: Baris) => Number(b.jumlah.replace(",", ".")) > 0;
const lengkap = (i: Isian) => !!i.uraian.trim() && (i.nihil || (terisi(i.baris).length > 0 && terisi(i.baris).every(jumlahOk)));
const keData = (i: Isian): MaterialLiga[] =>
  i.nihil ? [] : terisi(i.baris).map((b) => ({ nama: b.nama.trim(), satuan: b.satuan.trim() || null, jumlah: Number(b.jumlah.replace(",", ".")) }));

interface Props {
  temuan: TemuanLiga[];
  simpan: (isi: { kunci: string; uraian: string; material: MaterialLiga[] }[]) => Promise<void>;
  onTutup: () => void;
}

export default function MaterialLigaModal({ temuan, simpan, onTutup }: Props) {
  const toast = useToast();
  const [isian, setIsian] = useState<Record<string, Isian>>(() => Object.fromEntries(temuan.map((t) => [t.kunci, dariData(t)])));
  const [katalog, setKatalog] = useState<{ nama: string; satuan: string | null }[]>([]);
  const [saran, setSaran] = useState<Saran[]>([]);
  const [sibuk, setSibuk] = useState(false);

  useEffect(() => {
    supabaseBrowser.from("material_nama").select("nama,satuan").order("dipakai", { ascending: false }).limit(1000)
      .then(({ data }) => setKatalog(data ?? []));
    supabaseBrowser.from("pekerjaan_nama").select("nama,material").order("dipakai", { ascending: false }).limit(1000)
      .then(({ data }) => {
        const d = (data ?? []) as Saran[];
        setSaran(d);
        // Item yang belum diisi & namanya pernah dipakai → material terakhirnya langsung terisi.
        setIsian((p) => Object.fromEntries(Object.entries(p).map(([k, i]) => {
          const s = !i.nihil && i.baris.length === 0 ? cariSaran(d, i.uraian) : undefined;
          return [k, s ? dariSaran(s, i.uraian) : i];
        })));
      });
  }, []);

  const grup = useMemo(() => {
    const per = new Map<string, TemuanLiga[]>();
    for (const t of temuan) {
      const k = t.objek ? `${t.jenis}|${t.penyulang ?? ""}|${t.objek.toUpperCase()}` : t.kunci;
      per.set(k, [...(per.get(k) ?? []), t]);
    }
    return [...per.values()];
  }, [temuan]);
  const nLengkap = temuan.filter((t) => lengkap(isian[t.kunci])).length;

  const ubah = (kunci: string, f: (i: Isian) => Isian) => setIsian((p) => ({ ...p, [kunci]: f(p[kunci]) }));
  /** Nama pekerjaan dipilih dari saran → material terakhirnya ikut terisi. */
  const ubahUraian = (kunci: string, v: string) =>
    ubah(kunci, (i) => {
      const s = cariSaran(saran, v);
      return s && v.trim().toUpperCase() !== i.uraian.trim().toUpperCase() ? dariSaran(s, v) : { ...i, uraian: v };
    });
  const ubahBaris = (kunci: string, n: number, b: Partial<Baris>) =>
    ubah(kunci, (i) => ({
      ...i,
      saran: false,
      baris: i.baris.map((x, j) => {
        if (j !== n) return x;
        const baru = { ...x, ...b };
        // Nama dari daftar → satuannya ikut bila belum diisi.
        const kenal = b.nama !== undefined && !x.satuan ? katalog.find((k) => k.nama.toUpperCase() === b.nama!.trim().toUpperCase()) : null;
        return kenal?.satuan ? { ...baru, satuan: kenal.satuan } : baru;
      }),
    }));

  const jalan = async () => {
    // Simpan yang sudah lengkap saja; yang setengah jalan tidak menimpa data lama.
    const isi = temuan.filter((t) => lengkap(isian[t.kunci])).map((t) => ({ kunci: t.kunci, uraian: isian[t.kunci].uraian.trim(), material: keData(isian[t.kunci]) }));
    setSibuk(true);
    try {
      if (isi.length) await simpan(isi);
      toast.success(`Material ${isi.length} item tersimpan.`);
      onTutup();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Material gagal disimpan.");
    } finally {
      setSibuk(false);
    }
  };

  return (
    <ModalShell
      title="Isi material"
      subtitle={`${grup.length} objek · ${temuan.length} item · ${nLengkap}/${temuan.length} item sudah diisi`}
      maxWidth="max-w-3xl"
      onClose={sibuk ? () => {} : onTutup}
      footer={
        <>
          <button onClick={onTutup} className={BTN_GHOST} disabled={sibuk}>Batal</button>
          <button onClick={() => void jalan()} className={BTN_PRIMARY} disabled={sibuk || nLengkap === 0}>
            {sibuk ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Simpan material
          </button>
        </>
      }
    >
      <datalist id="pekerjaan-nama">{saran.map((k) => <option key={k.nama} value={k.nama} />)}</datalist>
      <datalist id="material-nama">{katalog.map((k) => <option key={k.nama} value={k.nama} />)}</datalist>
      <datalist id="material-satuan">{SATUAN.map((s) => <option key={s} value={s} />)}</datalist>
      <div className="flex flex-col gap-3">
        {grup.map((g) => (
          <div key={g[0].kunci} className="rounded-xl border border-line">
            <p className="px-3 py-2 bg-surface rounded-t-xl text-sm font-semibold text-ink">
              {LABEL_JENIS[g[0].jenis]} {g[0].objek ?? "—"}
              <span className="font-normal text-ink-soft">{g[0].penyulang ? ` · ${g[0].penyulang}` : ""} · {g.length} item</span>
            </p>
            {g.map((t) => {
              const i = isian[t.kunci];
              return (
                <div key={t.kunci} className="px-3 py-2.5 border-t border-line flex flex-col gap-1.5">
                  <div className="flex items-start gap-2">
                    <input list="pekerjaan-nama" value={i.uraian} onChange={(e) => ubahUraian(t.kunci, e.target.value)}
                      aria-label="Nama pekerjaan" placeholder="Nama pekerjaan"
                      className={`${FIELD} flex-1 min-w-0 font-medium ${i.uraian.trim() ? "" : "border-red-400"}`} />
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${lengkap(i) ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-700"}`}>
                      {i.nihil ? "Nihil" : lengkap(i) ? "Terisi" : "Belum diisi"}{i.saran && lengkap(i) ? " · dari saran" : ""}
                    </span>
                  </div>
                  {!i.nihil && i.baris.map((b, n) => (
                    <div key={n} className="flex items-center gap-1.5">
                      <input list="material-nama" value={b.nama} onChange={(e) => ubahBaris(t.kunci, n, { nama: e.target.value })}
                        placeholder="Nama material" className={`${FIELD} flex-1 min-w-0`} />
                      <input inputMode="decimal" value={b.jumlah} onChange={(e) => ubahBaris(t.kunci, n, { jumlah: e.target.value })}
                        placeholder="Jml" className={`${FIELD} w-20 ${b.nama.trim() && !jumlahOk(b) ? "border-red-400" : ""}`} />
                      <input list="material-satuan" value={b.satuan} onChange={(e) => ubahBaris(t.kunci, n, { satuan: e.target.value })}
                        placeholder="Satuan" className={`${FIELD} w-24`} />
                      <button onClick={() => ubah(t.kunci, (x) => ({ ...x, saran: false, baris: x.baris.filter((_, j) => j !== n) }))}
                        className="p-1.5 rounded-lg text-ink-soft hover:bg-red-50 hover:text-red-600" aria-label="Hapus material"><X size={14} /></button>
                    </div>
                  ))}
                  <div className="flex items-center gap-3 text-xs font-semibold">
                    {!i.nihil && (
                      <button onClick={() => ubah(t.kunci, (x) => ({ ...x, baris: [...x.baris, { nama: "", satuan: "", jumlah: "1" }] }))}
                        className="inline-flex items-center gap-1 text-navy-600 hover:text-navy-500"><Plus size={13} /> Material</button>
                    )}
                    <label className="inline-flex items-center gap-1.5 text-ink-soft cursor-pointer">
                      <input type="checkbox" className="w-3.5 h-3.5 accent-navy-600" checked={i.nihil}
                        onChange={(e) => ubah(t.kunci, (x) => ({ ...x, saran: false, nihil: e.target.checked }))} />
                      Nihil (tanpa material)
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </ModalShell>
  );
}
