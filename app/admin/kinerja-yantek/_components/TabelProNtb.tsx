"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { CARD } from "@/app/admin/_ui";
import { berumus, C_WO, KOLOM_FORMULA, KOLOM_PRO_NTB, selPro, type BarisPro } from "../_lib/proNtb";
import IkonKolom from "@/app/admin/_kit/IkonKolom";

/**
 * Tabel Copy to PRO NTB — kolom yang disalin saja: TANGGAL, JENIS PEKERJAAN,
 * LOKASI, NAMA TIM, WORK ORDER, REALISASI. Kolom berumus di semua tab tidak
 * ditampilkan; yang berumus hanya di tab tertentu (mis. NAMA TIM HARJAR, WO
 * tab gardu) tampil "rumus" dan tersalin kosong. NAMA TIM diketik di sini
 * (tidak disimpan); kolom Status hanya di layar.
 */

const TH = "px-2.5 py-2 text-left text-[10px] font-semibold text-ink-soft border-b border-line whitespace-nowrap";
const TD = "px-2.5 py-1.5 border-b border-line align-top text-xs";
const PER_HAL = 50;
const BELUM = <span className="text-amber-700 italic">belum diatur</span>;
const TAMPIL = KOLOM_PRO_NTB.map((k, c) => ({ k, c })).filter(({ c }) => !KOLOM_FORMULA.has(c));
const C_JENIS = 4;
const C_LOKASI = 5;
const C_TIM = 6;
const RUMUS = <span className="text-ink-muted italic">rumus</span>;

interface Props {
  baris: BarisPro[];
  timDari: (b: BarisPro) => string;
  onTim: (b: BarisPro, v: string) => void;
}

export default function TabelProNtb({ baris, timDari, onTim }: Props) {
  const [hal, setHal] = useState(1);
  const totalHal = Math.max(1, Math.ceil(baris.length / PER_HAL));
  const halIni = Math.min(hal, totalHal);
  const awal = (halIni - 1) * PER_HAL;

  return (
    <div className={`${CARD} overflow-hidden`}>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead className="kepala-kit bg-surface">
            <tr>
              {TAMPIL.map(({ k }) => <th key={k} className={TH}><IkonKolom teks={k} />{k}</th>)}
              <th className={TH}><IkonKolom teks="Status" />Status</th>
            </tr>
          </thead>
          <tbody>
            {baris.slice(awal, awal + PER_HAL).map((b) => {
              const sel = selPro(b, timDari(b));
              return (
                <tr key={b.id} className="hover:bg-navy-50/40">
                  {TAMPIL.map(({ c }) => {
                    const v = sel[c];
                    if (berumus(b.item.kunci, c)) return <td key={c} className={`${TD} whitespace-nowrap`}>{RUMUS}</td>;
                    return c === C_TIM ? (
                      <td key={c} className={TD}>
                        <input
                          value={v}
                          onChange={(e) => onTim(b, e.target.value)}
                          placeholder="ketik…"
                          className="w-28 rounded-md border border-line px-2 py-1 text-xs focus:outline-none focus:border-navy-400"
                        />
                        {b.item.petugas && <p className="mt-0.5 text-[10px] text-ink-muted truncate max-w-28" title={b.item.petugas}>{b.item.petugas}</p>}
                      </td>
                    ) : (
                      <td key={c} className={`${TD} ${c >= C_WO ? "text-right tabular-nums" : ""} ${c === C_LOKASI ? "min-w-56" : "whitespace-nowrap"}`}>
                        {c === C_JENIS && !b.jenis?.jenis_pekerjaan ? BELUM
                          : c >= C_WO && v === "" ? <span className="text-ink-muted">—</span>
                          : v}
                      </td>
                    );
                  })}

                  <td className={`${TD} whitespace-nowrap`}>
                    {b.item.jalur === "wo" ? <span className="text-ink-muted">belum dikerjakan</span>
                      : b.item.jalur === "sla" ? <span className="text-ink-muted">penyesuaian SLA</span>
                      : b.item.disetujui ? <span className="text-emerald-700">✅</span> : <span className="text-amber-700">⏳ belum disetujui</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {totalHal > 1 && (
        <div className="flex items-center justify-end gap-1 px-4 py-2.5 text-xs text-ink-soft">
          <button onClick={() => setHal(halIni - 1)} disabled={halIni <= 1} className="p-1.5 rounded-lg hover:bg-surface disabled:opacity-30" aria-label="Halaman sebelumnya">
            <ChevronLeft size={15} />
          </button>
          <span>{halIni} / {totalHal}</span>
          <button onClick={() => setHal(halIni + 1)} disabled={halIni >= totalHal} className="p-1.5 rounded-lg hover:bg-surface disabled:opacity-30" aria-label="Halaman berikutnya">
            <ChevronRight size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
