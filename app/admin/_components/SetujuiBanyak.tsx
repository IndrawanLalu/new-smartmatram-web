"use client";

import { useState, type ReactNode } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import ConfirmDialog from "@/app/admin/_components/ConfirmDialog";
import { useToast } from "@/app/admin/_components/Toast";
import { BTN_PRIMARY } from "@/app/admin/_ui";

/**
 * "Setujui sekaligus" di atas daftar persetujuan (saringan Menunggu
 * persetujuan): kotak centang per baris + bilah ini. Hanya menyetujui —
 * mengembalikan tetap lewat detail karena wajib beralasan. Dipakai
 * Pemeliharaan Gardu, Inspeksi Gardu, Inspeksi JTR; fungsi server
 * `setujui_*_banyak` melewati baris yang belum boleh dan menyebut sebabnya.
 */

/** Jawaban fungsi `setujui_*_banyak`. */
export interface HasilSetujuiBanyak {
  disetujui: number;
  /** Inspeksi JTR: usulan titik gardu < 20 m yang ikut disetujui. */
  titik?: number;
  dilewati: { kode: string; sebab: string }[];
}

interface Props {
  jumlah: number;
  /** Kata benda di pesan, mis. "pemeliharaan", "inspeksi JTR". */
  satuan: string;
  /** Isi dialog konfirmasi: apa artinya menyetujui di modul ini. */
  keterangan: string;
  /** Catatan kecil di bilah, mis. "2 punya koreksi master — setujui lewat detail." */
  catatan?: string | null;
  onBatalPilih: () => void;
  onSetujui: () => Promise<HasilSetujuiBanyak>;
}

export default function SetujuiBanyak({ jumlah, satuan, keterangan, catatan, onBatalPilih, onSetujui }: Props) {
  const toast = useToast();
  const [tanya, setTanya] = useState(false);
  const [sibuk, setSibuk] = useState(false);

  const jalankan = async () => {
    setTanya(false);
    setSibuk(true);
    try {
      const h = await onSetujui();
      if (h.disetujui > 0) toast.success(`${h.disetujui} ${satuan} disetujui${h.titik ? `, ${h.titik} titik gardu < 20 m ikut disetujui` : ""}.`);
      if (h.dilewati.length > 0) {
        toast.error(`${h.dilewati.length} dilewati — ${h.dilewati.map((d) => `${d.kode}: ${d.sebab}`).join(" · ")}`);
      }
      onBatalPilih();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal menyetujui.");
    } finally {
      setSibuk(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-navy-200 bg-navy-50/60 px-4 py-2.5 text-sm">
        {jumlah > 0 ? (
          <>
            <span className="text-ink"><b className="tabular-nums">{jumlah}</b> {satuan} dipilih</span>
            <button onClick={onBatalPilih} disabled={sibuk} className="text-xs text-ink-soft hover:text-ink">Batal pilih</button>
          </>
        ) : (
          <span className="text-ink-soft">Centang {satuan} untuk disetujui sekaligus.</span>
        )}
        {catatan && <span className="text-xs text-ink-muted">{catatan}</span>}
        <button onClick={() => setTanya(true)} disabled={jumlah === 0 || sibuk} className={`${BTN_PRIMARY} ml-auto`}>
          {sibuk ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} Setujui ({jumlah})
        </button>
      </div>

      {tanya && (
        <ConfirmDialog
          title={`Setujui ${jumlah} ${satuan}?`}
          message={keterangan}
          confirmLabel="Setujui"
          onConfirm={() => void jalankan()}
          onClose={() => setTanya(false)}
        />
      )}
    </>
  );
}

/** Pilihan baris untuk tabel; tidak diberikan = tabel tanpa kotak centang. */
export interface PilihanBaris<T> {
  aktif: Set<string>;
  bisa: (d: T) => boolean;
  ubah: (ids: string[], pilih: boolean) => void;
}

/** Set id terpilih + pengubahnya — dipakai halaman pemilik tabel. */
export function ubahSet(p: Set<string>, ids: string[], aktif: boolean) {
  const b = new Set(p);
  for (const id of ids) if (aktif) b.add(id); else b.delete(id);
  return b;
}

/** Kotak "pilih semua di halaman ini" untuk kepala tabel. */
export function KepalaPilih({ ids, aktif, ubah, className }: { ids: string[]; aktif: Set<string>; ubah: PilihanBaris<unknown>["ubah"]; className: string }) {
  const semua = ids.length > 0 && ids.every((id) => aktif.has(id));
  return (
    <th className={`${className} w-8`}>
      <input
        type="checkbox"
        checked={semua}
        disabled={ids.length === 0}
        onChange={() => ubah(ids, !semua)}
        className="accent-navy-600"
        aria-label="Pilih semua di halaman ini yang bisa disetujui sekaligus"
      />
    </th>
  );
}

/** Sel kotak centang satu baris; klik di sel tidak membuka detail. */
export function SelPilih({ id, label, bisa, aktif, ubah, lain, className }: {
  id: string;
  label: string;
  bisa: boolean;
  aktif: Set<string>;
  ubah: PilihanBaris<unknown>["ubah"];
  /** Tampil bila tidak bisa dicentang, mis. "detail". */
  lain?: ReactNode;
  className: string;
}) {
  return (
    <td className={className} onClick={(e) => e.stopPropagation()}>
      {bisa ? (
        <input
          type="checkbox"
          checked={aktif.has(id)}
          onChange={(e) => ubah([id], e.target.checked)}
          className="accent-navy-600"
          aria-label={`Pilih ${label}`}
        />
      ) : lain ?? null}
    </td>
  );
}
