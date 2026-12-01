"use client";

import { Fragment, type ReactNode } from "react";
import { ChevronDown, ChevronRight, TriangleAlert } from "lucide-react";
import { labelSumber } from "@/lib/sumberSegmen";
import type { PenyulangKalender, SegmenKalender } from "@/app/admin/_hooks/useKalenderPekerjaan";

const TD = "px-2 py-1.5 border-b border-line";
const SEL = "inline-flex min-w-9 justify-center rounded px-1 py-0.5 font-semibold";
const SEL_WO = `${SEL} text-[10px] border border-amber-500 text-amber-700`;
const TAG = "ml-1.5 rounded-full border px-1.5 py-px text-[10px] font-semibold";

export const tglPendek = (iso: string | null) =>
  iso ? new Date(`${iso}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "2-digit" }) : "Belum tercatat";
export const km = (v: number) => v.toLocaleString("id-ID", { maximumFractionDigits: 2 });

/** Warna sel menurut % km dikerjakan — angka tetap ditulis, warna bukan satu-satunya pembawa arti. */
const nadaPersen = (p: number) =>
  p >= 100 ? "bg-emerald-600 text-white" : p >= 50 ? "bg-emerald-300 text-emerald-950" : "bg-emerald-100 text-emerald-900";

function SelPenyulang({ persen, adaWo }: { persen: number; adaWo: boolean }) {
  if (persen > 0) return <span className={`${SEL} text-[11px] tabular-nums ${nadaPersen(persen)} ${adaWo ? "ring-1 ring-amber-500" : ""}`}>{persen}%</span>;
  return adaWo ? <span className={SEL_WO}>WO</span> : null;
}

function SelSegmen({ s, bulan }: { s: SegmenKalender; bulan: number }) {
  if (s.rabas.includes(bulan)) return <span className={`${SEL} text-[11px] bg-emerald-600 text-white`}>✓</span>;
  return s.wo.includes(bulan) ? <span className={SEL_WO}>WO</span> : null;
}

interface Props {
  p: PenyulangKalender;
  terbuka: boolean;
  onTukar: () => void;
  tampilUlp: boolean;
  tampilSumber: boolean;
  /** Singkatan satuan di kolom usulan — "seg" / "gardu". */
  satuan: string;
  /** false = objek gardu tanpa km (Inspeksi/Pemeliharaan Gardu): hanya jumlah. */
  pakaiKm: boolean;
  /** Tanda di samping nama objek (G3: penyulang menurut tiang JTM). */
  tanda?: (s: SegmenKalender) => ReactNode;
  /** null = baris ini tidak bisa dipilih (bukan hak, atau ULP lain sedang dipilih). */
  pilih: Set<string> | null;
  onPilih: (id: string[], aktif: boolean) => void;
  /** Diisi = penyulang ini bisa dipadankan (dua sumber / sudah ada padanan). */
  onPadankan?: () => void;
}

export default function BarisKalender({ p, terbuka, onTukar, tampilUlp, tampilSumber, satuan, pakaiKm, tanda, pilih, onPilih, onPadankan }: Props) {
  const Panah = terbuka ? ChevronDown : ChevronRight;
  const idUsulan = p.usulan.map((s) => s.id);
  const nUsulanDipilih = pilih ? idUsulan.filter((id) => pilih.has(id)).length : 0;
  const semua = idUsulan.length > 0 && nUsulanDipilih === idUsulan.length;
  return (
    <Fragment>
      <tr onClick={onTukar} className="cursor-pointer hover:bg-navy-50/50">
        <td className={`${TD} w-8 text-center`} onClick={(e) => e.stopPropagation()}>
          {pilih && idUsulan.length > 0 && (
            <input
              type="checkbox"
              checked={semua}
              ref={(el) => { if (el) el.indeterminate = nUsulanDipilih > 0 && !semua; }}
              onChange={() => onPilih(idUsulan, !semua)}
              className="accent-navy-600"
              aria-label={`Pilih ${idUsulan.length} usulan ${p.penyulang}`}
            />
          )}
        </td>
        <td className={`${TD} font-semibold text-ink whitespace-nowrap`}>
          <Panah size={13} className="inline -mt-0.5 mr-1 text-ink-muted" />
          {p.penyulang}
          {tampilUlp && <span className="ml-1.5 text-[10px] font-normal text-ink-muted">{p.ulp}</span>}
          {tampilSumber && <span className={`${TAG} border-line bg-surface text-ink-soft`}>{labelSumber(p.sumber)}</span>}
          {p.campur && (
            <span title="Penyulang ini juga punya segmen dari sumber lain — jalur yang sama mungkin tercatat dua kali, km-nya tidak dijumlah"
              className="ml-1 inline-flex align-middle text-amber-600"><TriangleAlert size={12} /></span>
          )}
          {onPadankan && (
            <button onClick={(e) => { e.stopPropagation(); onPadankan(); }}
              className="ml-2 text-[10px] font-semibold text-brand-600 hover:underline">Padankan</button>
          )}
        </td>
        <td className={`${TD} text-right text-ink-soft whitespace-nowrap tabular-nums`}>{p.segmen.length}{pakaiKm && ` · ${km(p.km)}`}</td>
        {p.persen.map((x, i) => <td key={i} className={`${TD} text-center`}><SelPenyulang persen={x} adaWo={p.adaWo[i]} /></td>)}
        <td className={`${TD} whitespace-nowrap text-ink-soft`}>{tglPendek(p.terakhir)}</td>
        <td className={`${TD} text-right whitespace-nowrap tabular-nums ${idUsulan.length > 0 ? "font-semibold text-attention" : "text-ink-muted"}`}>
          {idUsulan.length > 0 ? `${idUsulan.length} ${satuan}${pakaiKm ? ` · ${km(p.usulanKm)} km` : ""}` : "—"}
        </td>
      </tr>
      {terbuka && p.segmen.map((s) => (
        <tr key={s.id} className="bg-surface/60">
          <td className={`${TD} text-center`}>
            {pilih && !s.wo_aktif && (
              <input type="checkbox" checked={pilih.has(s.id)} onChange={(e) => onPilih([s.id], e.target.checked)}
                className="accent-navy-600" aria-label={`Pilih ${s.nama}`} />
            )}
          </td>
          <td className={`${TD} pl-8 text-ink-soft`}>
            {s.nama}
            {tanda?.(s)}
            {s.tiang > 0 && s.sumber !== "lapangan" && <span className={`${TAG} border-emerald-200 bg-emerald-50 text-emerald-700`}>dititik {s.tiang} tiang</span>}
          </td>
          <td className={`${TD} text-right text-ink-muted tabular-nums whitespace-nowrap`}>
            {!pakaiKm ? "" : s.km === null ? "—" : km(s.km)}
            {s.ketik && <span className="text-amber-600" title="Panjang masih angka ketikan, belum dari titik"> ✎</span>}
          </td>
          {p.persen.map((_, i) => <td key={i} className={`${TD} text-center`}><SelSegmen s={s} bulan={i + 1} /></td>)}
          <td className={`${TD} whitespace-nowrap text-ink-muted`}>
            {tglPendek(s.terakhir)}{s.terakhir_regu ? ` · ${s.terakhir_regu}` : ""}
          </td>
          <td className={`${TD} text-right whitespace-nowrap`}>
            {s.wo_aktif ? <span className="text-amber-700">Di {s.wo_aktif}</span>
              : s.garansi_sampai ? <span className="text-ink-muted">Garansi s.d. {tglPendek(s.garansi_sampai)}</span>
              : s.usulan ? <span className="font-semibold text-attention">Usulan</span> : <span className="text-ink-muted">—</span>}
          </td>
        </tr>
      ))}
    </Fragment>
  );
}
