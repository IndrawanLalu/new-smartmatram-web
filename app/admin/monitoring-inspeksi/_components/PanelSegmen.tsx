"use client";

import { useRef } from "react";
import { CARD } from "@/app/admin/_ui";
import { TANPA_SEGMEN, type SegmenPenyulang } from "../_hooks/useTemuanPenyulang";

/**
 * Saringan segmen tab Temuan per Penyulang — urut section hulu → hilir.
 * Klik = pilih/lepas satu segmen; Shift+klik = rentang "dari segmen ini sampai
 * segmen itu" (padam biasanya satu rentang). Kosong = semua segmen.
 */

const LENCANA: { jenis: string; label: string; nada: string }[] = [
  { jenis: "JTM", label: "JTM", nada: "bg-navy-50 text-navy-700" },
  { jenis: "GARDU", label: "Grd", nada: "bg-violet-50 text-violet-700" },
  { jenis: "ROW", label: "ROW", nada: "bg-emerald-50 text-emerald-700" },
  { jenis: "JTR", label: "JTR", nada: "bg-amber-50 text-amber-800" },
];

interface Props {
  segmen: SegmenPenyulang[];
  hitung: Map<string, Record<string, number>>;
  pilih: Set<string>;
  onUbah: (s: Set<string>) => void;
}

function Lencana({ h }: { h: Record<string, number> | undefined }) {
  if (!h) return <span className="text-[10px] text-ink-muted">—</span>;
  return (
    <span className="flex flex-wrap justify-end gap-1">
      {LENCANA.filter((l) => h[l.jenis]).map((l) => (
        <span key={l.jenis} className={`px-1.5 rounded text-[10px] font-bold tabular-nums ${l.nada}`}>{l.label} {h[l.jenis]}</span>
      ))}
    </span>
  );
}

export default function PanelSegmen({ segmen, hitung, pilih, onUbah }: Props) {
  const terakhir = useRef<number | null>(null);
  const urut = [...segmen.map((g) => g.id), TANPA_SEGMEN];

  const klik = (i: number, shift: boolean) => {
    const n = new Set(pilih);
    if (shift && terakhir.current !== null) {
      const [a, b] = [Math.min(terakhir.current, i), Math.max(terakhir.current, i)];
      // Rentang tidak memuat "Belum masuk segmen" (bukan bagian dari jalur).
      for (let k = a; k <= b; k++) if (urut[k] !== TANPA_SEGMEN) n.add(urut[k]);
    } else if (n.has(urut[i])) n.delete(urut[i]);
    else n.add(urut[i]);
    terakhir.current = i;
    onUbah(n);
  };

  const baris = (id: string, i: number, nama: string) => (
    <button
      key={id}
      onClick={(e) => klik(i, e.shiftKey)}
      className={`w-full flex items-start gap-2 px-3 py-1.5 text-left text-xs transition-colors select-none ${
        pilih.has(id) ? "bg-navy-50 text-navy-800" : hitung.has(id) ? "text-ink hover:bg-surface" : "text-ink-muted hover:bg-surface"
      }`}
    >
      <input type="checkbox" readOnly checked={pilih.has(id)} tabIndex={-1} className="mt-0.5 w-3.5 h-3.5 accent-navy-600 pointer-events-none" />
      <span className="flex-1 min-w-0 truncate" title={nama}>{nama}</span>
      <Lencana h={hitung.get(id)} />
    </button>
  );

  return (
    <aside className={`${CARD} w-full xl:w-80 shrink-0 overflow-hidden xl:sticky xl:top-4 self-start`}>
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-line">
        <p className="text-xs font-semibold text-ink">Segmen <span className="font-normal text-ink-muted">{pilih.size ? `· ${pilih.size} dipilih` : "· semua"}</span></p>
        {pilih.size > 0 && <button onClick={() => onUbah(new Set())} className="text-[11px] font-semibold text-navy-600 hover:text-navy-500">Semua segmen</button>}
      </div>
      <p className="px-3 py-1.5 text-[10px] text-ink-muted border-b border-line">Klik pilih · Shift+klik pilih rentang (dari segmen … sampai …)</p>
      <div className="max-h-[60vh] xl:max-h-[calc(100vh-14rem)] overflow-y-auto py-1">
        {segmen.length === 0 && <p className="px-3 py-2 text-[11px] text-ink-muted">Penyulang ini belum punya segmen bertiang.</p>}
        {segmen.map((g, i) => {
          const kepala = i === 0 || g.section !== segmen[i - 1].section;
          return (
            <div key={g.id}>
              {kepala && g.section && <p className="px-3 pt-2 pb-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-muted truncate" title={g.section}>{g.section}</p>}
              {baris(g.id, i, g.nama)}
            </div>
          );
        })}
        <div className="border-t border-line mt-1 pt-1">{baris(TANPA_SEGMEN, segmen.length, "Belum masuk segmen")}</div>
      </div>
    </aside>
  );
}
