"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Loader2, Plus, Save, X, Zap } from "lucide-react";
import { useToast } from "@/app/admin/_components/Toast";
import { BTN_PRIMARY, CARD, EYEBROW, FIELD } from "@/app/admin/_ui";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { fetchAllRows } from "@/lib/supabasePaginate";
import type { PadamLiga } from "../_hooks/useLiga";

/**
 * Penyulang padam + section-nya untuk satu paket LIGA (keputusan user 8 Des):
 * pilihan dari sistem (penyulang_ref, section), tetap bisa diubah / diketik.
 * Belum pernah disimpan → penyulang temuan paket ini jadi isian awal.
 * Tampil di WO PDF di bawah Regu pelaksana. Accordion: tertutup = satu baris
 * ringkasan (hemat tempat), dibuka untuk mengubah.
 */

interface Props {
  paket: string;
  tersimpan: PadamLiga[] | undefined;
  /** Penyulang temuan paket ini — isian awal. */
  penyulangTemuan: string[];
  simpan: (isi: PadamLiga[]) => Promise<void>;
}

const CHIP = "inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold";

export default function PadamPaket({ paket, tersimpan, penyulangTemuan, simpan }: Props) {
  const toast = useToast();
  const awal = () => tersimpan ?? penyulangTemuan.map((p) => ({ penyulang: p, section: [] }));
  const [isi, setIsi] = useState<PadamLiga[]>(awal);
  const [ubah, setUbah] = useState(false);
  const [buka, setBuka] = useState(false);
  const [sibuk, setSibuk] = useState(false);
  const [daftarPenyulang, setDaftarPenyulang] = useState<string[]>([]);
  const [sectionOf, setSectionOf] = useState<Record<string, string[]>>({});
  const [lain, setLain] = useState<Record<number, string>>({});

  useEffect(() => {
    fetchAllRows<{ penyulang: string }>(() => supabaseBrowser.from("penyulang_ref").select("penyulang").order("penyulang"))
      .then((d) => setDaftarPenyulang([...new Set(d.map((x) => x.penyulang.toUpperCase()))]), () => setDaftarPenyulang([]));
  }, []);

  // Section dari sistem untuk tiap penyulang yang tertulis (sekali per nama).
  const kunciPenyulang = isi.map((r) => r.penyulang.trim().toUpperCase()).filter(Boolean).join("|");
  useEffect(() => {
    for (const p of kunciPenyulang.split("|").filter(Boolean)) {
      if (sectionOf[p]) continue;
      supabaseBrowser.from("section").select("nama").ilike("penyulang", p).order("urutan")
        .then(({ data }) => setSectionOf((x) => ({ ...x, [p]: [...new Set((data ?? []).map((s) => s.nama as string))] })));
    }
  }, [kunciPenyulang, sectionOf]);

  const ganti = (i: number, f: (r: PadamLiga) => PadamLiga) => { setUbah(true); setIsi((x) => x.map((r, j) => (j === i ? f(r) : r))); };
  const balikSection = (i: number, s: string) =>
    ganti(i, (r) => ({ ...r, section: r.section.includes(s) ? r.section.filter((x) => x !== s) : [...r.section, s] }));
  const tambahLain = (i: number) => {
    const s = (lain[i] ?? "").trim();
    if (!s) return;
    ganti(i, (r) => (r.section.includes(s) ? r : { ...r, section: [...r.section, s] }));
    setLain((x) => ({ ...x, [i]: "" }));
  };

  const jalan = async () => {
    setSibuk(true);
    try {
      await simpan(isi.filter((r) => r.penyulang.trim()));
      setUbah(false);
      setBuka(false);
      toast.success(`Penyulang padam paket ${paket} tersimpan.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      setSibuk(false);
    }
  };

  return (
    <div className={`${CARD} flex flex-col`}>
      <datalist id="padam-penyulang">{daftarPenyulang.map((p) => <option key={p} value={p} />)}</datalist>
      <button onClick={() => setBuka((b) => !b)} aria-expanded={buka}
        className="flex items-center gap-2 px-4 py-2.5 text-left hover:bg-surface/60 rounded-2xl">
        <Zap size={15} className="shrink-0 text-amber-600" />
        <span className="text-sm font-semibold text-ink shrink-0">Penyulang padam</span>
        <span className={`text-xs truncate flex-1 ${tersimpan ? "text-ink-soft" : "text-amber-700"}`}>
          {!tersimpan
            ? "Belum disimpan — klik untuk mengisi"
            : tersimpan.length === 0
              ? "Tidak ada"
              : tersimpan.map((x) => `${x.penyulang}${x.section.length ? ` (${x.section.join(", ")})` : ""}`).join(" · ")}
          {ubah ? " · ada perubahan belum disimpan" : ""}
        </span>
        <ChevronDown size={16} className={`shrink-0 text-ink-soft transition-transform ${buka ? "rotate-180" : ""}`} />
      </button>
      {buka && (
      <div className="px-4 pb-4 pt-1 flex flex-col gap-3 border-t border-line">

      {isi.map((r, i) => {
        const sistem = sectionOf[r.penyulang.trim().toUpperCase()] ?? [];
        const tambahan = r.section.filter((s) => !sistem.includes(s));
        return (
          <div key={i} className="rounded-xl border border-line p-3 flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <input list="padam-penyulang" value={r.penyulang} placeholder="Nama penyulang"
                onChange={(e) => ganti(i, () => ({ penyulang: e.target.value.toUpperCase(), section: [] }))}
                className={`${FIELD} w-64`} />
              <button onClick={() => { setUbah(true); setIsi((x) => x.filter((_, j) => j !== i)); }}
                className="p-1.5 rounded-lg text-ink-soft hover:bg-red-50 hover:text-red-600" aria-label="Hapus penyulang"><X size={14} /></button>
            </div>
            <div>
              <p className={EYEBROW}>Section padam {sistem.length ? "— klik untuk memilih" : ""}</p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {sistem.map((s) => (
                  <button key={s} onClick={() => balikSection(i, s)}
                    className={`${CHIP} ${r.section.includes(s) ? "bg-amber-500 border-amber-500 text-white" : "bg-white border-slate-300 text-ink-soft hover:border-amber-400"}`}>{s}</button>
                ))}
                {tambahan.map((s) => (
                  <span key={s} className={`${CHIP} bg-amber-500 border-amber-500 text-white`}>
                    {s}<button onClick={() => balikSection(i, s)} aria-label={`Hapus ${s}`}><X size={11} /></button>
                  </span>
                ))}
                <input value={lain[i] ?? ""} onChange={(e) => setLain((x) => ({ ...x, [i]: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === "Enter") tambahLain(i); }} onBlur={() => tambahLain(i)}
                  placeholder={sistem.length ? "atau ketik section lain…" : "ketik nama section…"} className={`${FIELD} h-7 py-0 text-xs w-44`} />
              </div>
            </div>
          </div>
        );
      })}
      <button onClick={() => { setUbah(true); setIsi((x) => [...x, { penyulang: "", section: [] }]); }}
        className="self-start inline-flex items-center gap-1 text-xs font-semibold text-navy-600 hover:text-navy-500"><Plus size={13} /> Penyulang</button>
      <div className="flex items-center justify-end gap-2">
        {!tersimpan && !ubah && <span className="text-[11px] text-amber-700">Isian awal dari penyulang temuan paket {paket}.</span>}
        <button onClick={() => void jalan()} disabled={sibuk || (!ubah && !!tersimpan)} className={BTN_PRIMARY}>
          {sibuk ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Simpan
        </button>
      </div>
      </div>
      )}
    </div>
  );
}
