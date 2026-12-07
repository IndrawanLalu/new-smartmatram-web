"use client";

import { nadaUjung, WARNA_NADA, type SaringanUjung, type UjungGardu } from "@/lib/teganganUjung";

const NOMOR =
  "w-16 border border-line rounded-lg px-2 py-1.5 text-sm text-ink focus:outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-500/15 bg-white";
const keAngka = (s: string) => (s.trim() === "" || Number.isNaN(Number(s)) ? null : Number(s));
const fmtTgl = (s: string) => s.slice(0, 10).split("-").reverse().join("-");

interface SaringProps {
  nilai: SaringanUjung;
  onUbah: (s: SaringanUjung) => void;
}

/** Saringan angka tegangan ujung di bar filter tab Master gardu. */
export function SaringTeganganUjung({ nilai, onUbah }: SaringProps) {
  return (
    <span className="flex items-center gap-1.5 text-sm text-ink-soft" title="Tegangan ujung terendah (fasa-netral) dari pengukuran terakhir tiap jurusan">
      Teg. ujung
      <input
        type="number" inputMode="decimal" placeholder="dari" aria-label="Tegangan ujung dari (V)"
        value={nilai.min ?? ""} onChange={(e) => onUbah({ ...nilai, min: keAngka(e.target.value) })} className={NOMOR}
      />
      s/d
      <input
        type="number" inputMode="decimal" placeholder="s/d" aria-label="Tegangan ujung sampai (V)"
        value={nilai.max ?? ""} onChange={(e) => onUbah({ ...nilai, max: keAngka(e.target.value) })} className={NOMOR}
      />
      V
      <label className="flex items-center gap-1.5 cursor-pointer select-none ml-1">
        <input
          type="checkbox" checked={nilai.belum}
          onChange={(e) => onUbah({ ...nilai, belum: e.target.checked })}
          className="w-3.5 h-3.5 accent-navy-600"
        />
        <span className="text-ink">Belum diukur</span>
      </label>
    </span>
  );
}

/** Isi kolom "Teg. Ujung": angka berwarna + jurusan & tanggal. */
export function SelUjung({ u }: { u: UjungGardu | undefined }) {
  if (!u) return <span className="text-ink-muted">—</span>;
  return (
    <span className="inline-flex flex-col items-center leading-tight" title={u.menunggu ? "Ada jurusan yang belum disetujui admin" : "Disetujui"}>
      <span className="font-semibold tabular-nums" style={{ color: WARNA_NADA[nadaUjung(u.vMin)] }}>
        {u.vMin.toLocaleString("id-ID", { maximumFractionDigits: 1 })} V{u.menunggu && <span className="text-blue-600">*</span>}
      </span>
      <span className="text-[11px] text-ink-muted">jur. {u.jurusan} · {fmtTgl(u.tgl)}</span>
    </span>
  );
}
