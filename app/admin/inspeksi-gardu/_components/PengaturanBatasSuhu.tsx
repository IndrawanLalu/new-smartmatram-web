"use client";

import { useState } from "react";
import { Loader2, Save } from "lucide-react";
import { useToast } from "@/app/admin/_components/Toast";
import { BTN_PRIMARY, EYEBROW, FIELD } from "@/app/admin/_ui";
import type { BatasSuhu } from "../_hooks/useIsianIgardu";

/**
 * Batas Δ suhu Inspeksi Gardu Tier 2 (6 Des 2026) — berlaku semua ULP, UP3
 * saja. Isian suhu yang melewati batas jadi temuan saat dikirim, prioritas
 * mengikuti tingkat tertinggi yang terlewati.
 */

interface Props {
  batas: BatasSuhu;
  bolehUbah: boolean;
  oleh: string;
  onSimpan: (b: BatasSuhu, oleh: string) => Promise<void>;
}

const TINGKAT = [
  { label: "Biasa", warna: "text-ink-soft" },
  { label: "Rawan", warna: "text-amber-700" },
  { label: "Urgent", warna: "text-red-700" },
];

const BARIS: { kunci: keyof BatasSuhu; judul: string; arti: string }[] = [
  { kunci: "sejenis", judul: "Δ sejenis", arti: "suhu tertinggi − terendah antar titik sejenis (fasa R/S/T, dua ujung inlet/outlet)" },
  { kunci: "ambien", judul: "Δ ambien", arti: "suhu titik tertinggi − suhu ambien" },
];

export default function PengaturanBatasSuhu({ batas, bolehUbah, oleh, onSimpan }: Props) {
  const toast = useToast();
  const [v, setV] = useState(() => ({
    sejenis: batas.sejenis.map(String),
    ambien: batas.ambien.map(String),
  }));
  const [sibuk, setSibuk] = useState(false);

  const ubah = (k: keyof BatasSuhu, i: number, nilai: string) =>
    setV((x) => ({ ...x, [k]: x[k].map((y, j) => (j === i ? nilai.replace(/[^\d.,]/g, "") : y)) }));

  const simpan = async () => {
    const angka = (a: string[]) => a.map((y) => Number(y.replace(",", "."))) as [number, number, number];
    setSibuk(true);
    try {
      await onSimpan({ sejenis: angka(v.sejenis), ambien: angka(v.ambien) }, oleh);
      toast.success("Batas Δ tersimpan — berlaku untuk kiriman Tier 2 berikutnya.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      setSibuk(false);
    }
  };

  return (
    <div className="rounded-xl border border-line p-4 flex flex-col gap-3">
      <div>
        <p className={EYEBROW}>Batas Δ suhu Tier 2</p>
        <p className="text-xs text-ink-soft mt-1 max-w-2xl">
          Isian suhu yang Δ-nya mencapai batas otomatis jadi temuan dan masuk Perlu Perbaikan. Satu isian paling banyak
          satu temuan, prioritasnya tingkat tertinggi yang terlewati. Berlaku untuk kiriman berikutnya, bukan yang sudah masuk.
          {!bolehUbah && " Hanya UP3 yang bisa mengubah."}
        </p>
      </div>
      <table className="text-sm w-fit">
        <thead>
          <tr className="text-[11px] text-ink-muted text-left">
            <th className="pr-4 font-normal" />
            {TINGKAT.map((t) => <th key={t.label} className={`pr-3 font-semibold ${t.warna}`}>≥ {t.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {BARIS.map((b) => (
            <tr key={b.kunci}>
              <td className="pr-4 py-1">
                <b className="text-ink">{b.judul}</b>
                <span className="block text-[11px] text-ink-muted max-w-[260px]">{b.arti}</span>
              </td>
              {v[b.kunci].map((y, i) => (
                <td key={i} className="pr-3 py-1">
                  <div className="flex items-center gap-1">
                    <input
                      value={y}
                      inputMode="decimal"
                      disabled={!bolehUbah}
                      onChange={(e) => ubah(b.kunci, i, e.target.value)}
                      className={`${FIELD} w-16 text-right disabled:opacity-60`}
                    />
                    <span className="text-xs text-ink-muted">°C</span>
                  </div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {bolehUbah && (
        <button onClick={() => void simpan()} disabled={sibuk} className={`${BTN_PRIMARY} w-fit`}>
          {sibuk ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Simpan batas
        </button>
      )}
    </div>
  );
}
