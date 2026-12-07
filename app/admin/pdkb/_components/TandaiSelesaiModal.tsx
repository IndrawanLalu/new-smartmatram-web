"use client";

import { useState } from "react";
import { CheckCheck, Loader2 } from "lucide-react";
import ModalShell from "@/app/admin/_components/ModalShell";
import { useToast } from "@/app/admin/_components/Toast";
import { BTN_GHOST, BTN_PRIMARY, FIELD } from "@/app/admin/_ui";
import { Isian } from "@/app/admin/pemeliharaan-jaringan/_components/InputPekerjaanModal";
import type { TugasPdkb } from "../_hooks/useTugasPdkb";

/**
 * Tandai banyak tugas PDKB sudah dikerjakan sekaligus (7 Des 2026) — untuk
 * temuan yang sudah lama dikerjakan tapi belum dicatat. Tiap tugas jadi satu
 * catatan pekerjaan TANPA FOTO dengan tanggal, tim, dan catatan yang sama.
 * Gagal satu tidak menghentikan yang lain; yang gagal ditampilkan dan tetap
 * terbuka (bisa lewat "Catat hasil").
 */

const ID_FORM = "form-tandai-pdkb";
const hariIni = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

export interface IsiTandai {
  tgl: string;
  pelaksana: string;
  catatan: string;
}

interface Props {
  tugas: TugasPdkb[];
  onTutup: () => void;
  /** Catat satu tugas; lempar galat bila gagal. */
  simpanSatu: (t: TugasPdkb, isi: IsiTandai) => Promise<void>;
  /** Sesudah semua dicoba — muat ulang daftar sekali. */
  onSelesai: () => void;
}

const judulTugas = (t: TugasPdkb) => `${t.jenis === "GARDU" ? t.garduKode ?? "Gardu" : t.penyulang} — ${t.uraian}`;

export default function TandaiSelesaiModal({ tugas, onTutup, simpanSatu, onSelesai }: Props) {
  const toast = useToast();
  const [isi, setIsi] = useState<IsiTandai>({ tgl: "", pelaksana: "PDKB", catatan: "" });
  const [maju, setMaju] = useState<number | null>(null);
  const [gagal, setGagal] = useState<{ judul: string; pesan: string }[]>([]);
  const ubah = (p: Partial<IsiTandai>) => setIsi((x) => ({ ...x, ...p }));
  const siap = !!isi.tgl && !!isi.pelaksana.trim() && !!isi.catatan.trim();
  const jalan = maju !== null;

  const kirim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!siap || jalan) return;
    const salah: { judul: string; pesan: string }[] = [];
    for (let i = 0; i < tugas.length; i++) {
      setMaju(i + 1);
      try {
        await simpanSatu(tugas[i], { tgl: isi.tgl, pelaksana: isi.pelaksana.trim(), catatan: isi.catatan.trim() });
      } catch (err) {
        salah.push({ judul: judulTugas(tugas[i]), pesan: err instanceof Error ? err.message : "Gagal menyimpan." });
      }
    }
    setMaju(null);
    onSelesai();
    const ok = tugas.length - salah.length;
    if (salah.length === 0) {
      toast.success(`${ok} tugas ditandai selesai.`);
      onTutup();
    } else {
      setGagal(salah);
      toast.error(`${ok} berhasil, ${salah.length} gagal — lihat daftarnya.`);
    }
  };

  return (
    <ModalShell
      title={`Tandai ${tugas.length} tugas sudah dikerjakan`}
      subtitle="Dicatat tanpa foto · menyimpan = tugas Selesai · dihitung LM bulan tanggal pekerjaan"
      maxWidth="max-w-2xl"
      onClose={jalan ? () => {} : onTutup}
      footer={
        <>
          <button onClick={onTutup} className={BTN_GHOST} disabled={jalan}>{gagal.length ? "Tutup" : "Batal"}</button>
          {!gagal.length && (
            <button type="submit" form={ID_FORM} className={BTN_PRIMARY} disabled={!siap || jalan}>
              {jalan ? <Loader2 size={14} className="animate-spin" /> : <CheckCheck size={14} />}
              {jalan ? `Menyimpan ${maju}/${tugas.length}…` : "Tandai selesai"}
            </button>
          )}
        </>
      }
    >
      {gagal.length ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-ink">Tugas berikut <b>belum</b> tercatat dan tetap terbuka — catat lewat “Catat hasil”:</p>
          <ul className="flex flex-col gap-1.5 max-h-80 overflow-y-auto">
            {gagal.map((g, i) => (
              <li key={i} className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs">
                <p className="font-semibold text-ink">{g.judul}</p>
                <p className="text-red-700">{g.pesan}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <form id={ID_FORM} onSubmit={(e) => void kirim(e)} className="flex flex-col gap-4">
          <ul className="flex flex-col gap-1 max-h-40 overflow-y-auto rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink-soft">
            {tugas.map((t) => <li key={`${t.tabel}:${t.id}`} className="truncate">• {judulTugas(t)}</li>)}
          </ul>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Isian label="Tanggal dikerjakan" wajib>
              <input type="date" value={isi.tgl} max={hariIni()} onChange={(e) => ubah({ tgl: e.target.value })} className={FIELD} />
            </Isian>
            <Isian label="Tim pelaksana" wajib>
              <input value={isi.pelaksana} onChange={(e) => ubah({ pelaksana: e.target.value })} className={FIELD} placeholder="mis. PDKB TM 1" />
            </Isian>
          </div>
          <Isian label="Catatan" wajib>
            <textarea value={isi.catatan} onChange={(e) => ubah({ catatan: e.target.value })} rows={2} className={`${FIELD} h-auto py-2`}
              placeholder="mis. Dikerjakan Oktober bersama pekerjaan PDKB lain, foto tidak terdokumentasi" />
          </Isian>
          <p className="text-[11px] text-ink-muted">
            Tanggal berlaku untuk semua tugas yang dipilih. Kalau tanggalnya berbeda-beda, tandai per kelompok tanggal.
          </p>
        </form>
      )}
    </ModalShell>
  );
}
