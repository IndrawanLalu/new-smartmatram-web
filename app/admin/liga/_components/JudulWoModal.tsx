"use client";

import { useState } from "react";
import { FileDown } from "lucide-react";
import ModalShell from "@/app/admin/_components/ModalShell";
import { BTN_GHOST, BTN_PRIMARY, EYEBROW, FIELD } from "@/app/admin/_ui";

/**
 * Cetak WO LIGA: judul di blok judul lembar bisa disunting dulu (permintaan
 * user 8 Des). Judul per paket tersimpan di database (liga_paket.judul_wo).
 */

interface Props {
  /** Judul tersimpan untuk paket ini; null = pakai bawaan. */
  tersimpan: string | null;
  bawaan: string;
  n: number;
  onBuat: (judul: string) => void;
  onTutup: () => void;
}

export default function JudulWoModal({ tersimpan, bawaan, n, onBuat, onTutup }: Props) {
  const [judul, setJudul] = useState(tersimpan ?? bawaan);
  const buat = () => onBuat(judul.trim() || bawaan);
  return (
    <ModalShell
      title="Cetak WO LIGA"
      subtitle={`${n} pekerjaan terpilih`}
      maxWidth="max-w-xl"
      onClose={onTutup}
      footer={
        <>
          <button onClick={onTutup} className={BTN_GHOST}>Batal</button>
          <button onClick={buat} className={BTN_PRIMARY}><FileDown size={14} /> Buat PDF</button>
        </>
      }
    >
      <div>
        <label className={EYEBROW} htmlFor="judul-wo">Judul di lembar WO</label>
        <input id="judul-wo" value={judul} autoFocus onChange={(e) => setJudul(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") buat(); }} className={`${FIELD} mt-1 block w-full`} />
        <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-ink-muted">
          <span>Tampil di blok judul bawah peta.</span>
          {judul !== bawaan && (
            <button onClick={() => setJudul(bawaan)} className="font-semibold text-navy-600 hover:text-navy-500">Kembalikan judul bawaan</button>
          )}
        </div>
      </div>
    </ModalShell>
  );
}
