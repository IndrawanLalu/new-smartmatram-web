"use client";

import { useState, useMemo } from "react";
import { ChevronLeft, ChevronRight, CircleDashed, CheckCircle2 } from "lucide-react";
import { LABEL_ALASAN, type AlasanWo } from "../_lib/kandidatWo";
import LencanaGaransi from "@/app/admin/_components/LencanaGaransi";
import { useGaransiItem } from "@/app/admin/_hooks/useGaransi";
import IkonKolom from "@/app/admin/_kit/IkonKolom";

// ── Bentuk baris ──────────────────────────────────────────────────────────────

/**
 * Satu baris tabel — bentuk bersama untuk dua keadaan.
 *
 * Pratinjau kandidat dan WO yang sudah terbit ditampilkan oleh tabel yang SAMA,
 * dibedakan hanya oleh `tgl_wo` (null = belum terbit). Tanpa penyatuan ini akan
 * ada dua tabel yang harus dijaga sejajar kolomnya, dan yang satu pasti
 * ketinggalan saat yang lain diubah.
 */
export interface BarisTampil {
  kode_gardu: string;
  ulp: string;
  nama: string | null;
  alamat: string | null;
  penyulang: string | null;
  kva_master: number | null;
  alasan: AlasanWo;
  tgl_ukur_terakhir: string | null;
  umur_bulan: number | null;
  /** NULL = pratinjau, WO-nya belum diterbitkan. */
  tgl_wo: string | null;
  tgl_realisasi: string | null;
  petugas_nama: string | null;
  /** Id baris WO — hanya ada untuk yang sudah terbit. */
  id?: string;
  /** Sudah diukur = tidak boleh keluar dari WO. */
  dikerjakan?: boolean;
  /** Tunggakan WO bulan lalu — tampil di sini, dihitung di bulan WO-nya (lib/woTunggakan). */
  lalu?: string | null;
  /** WO bulan ini yang baru dikerjakan sesudah bulannya: "Selesai di November". */
  susulan?: string | null;
  /** Tuntas menurut Rekap Kinerja (beban + tegangan ujung bila wajib). undefined = pratinjau. */
  tuntas?: boolean;
}

const PAGE_SIZE = 20;

const TH = "px-3 py-2.5 text-xs font-semibold text-accent-deep whitespace-nowrap";
const TD = "px-3 py-2.5 text-sm text-ink";
const KOSONG = <span className="text-ink-muted">—</span>;

/** YYYY-MM-DD → DD-MM-YYYY. */
function fmtTgl(s: string | null) {
  if (!s) return null;
  const [y, m, d] = s.slice(0, 10).split("-");
  return `${d}-${m}-${y}`;
}

// ── Tabel ─────────────────────────────────────────────────────────────────────

interface TabelWoPengukuranProps {
  rows: BarisTampil[];
  /** Kolom ULP hanya berguna kalau yang tampil lebih dari satu ULP. */
  tampilkanUlp: boolean;
  /** Diisi = ada kolom centang untuk mengeluarkan gardu dari WO. */
  pilih?: Set<string>;
  onPilih?: (id: string[], aktif: boolean) => void;
}

/** Yang bisa dicentang: sudah terbit dan belum diukur. */
const bisaPilih = (r: BarisTampil) => !!r.id && !r.dikerjakan;

export default function TabelWoPengukuran({ rows, tampilkanUlp, pilih, onPilih }: TabelWoPengukuranProps) {
  const [page, setPage] = useState(1);
  // Gardu yang di-WO-kan selagi pengukuran sebelumnya masih bergaransi.
  const garansi = useGaransiItem("pengukuran", "");
  const [rowsTerakhir, setRowsTerakhir] = useState(rows);

  // Daftar berganti saat periode/ULP/saringan berubah, dan halaman 7 dari daftar
  // lama hampir pasti kosong di daftar baru. Disesuaikan saat render, bukan lewat
  // useEffect: efek akan menampilkan halaman lama satu frame lebih dulu, lalu
  // memaksa render kedua.
  if (rows !== rowsTerakhir) {
    setRowsTerakhir(rows);
    setPage(1);
  }

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const halaman = useMemo(
    () => rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [rows, page],
  );

  const bisaDiHal = halaman.filter(bisaPilih).map((r) => r.id!);
  const semuaHal = !!pilih && bisaDiHal.length > 0 && bisaDiHal.every((id) => pilih.has(id));

  if (rows.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-line shadow-card p-10 text-center">
        <CircleDashed size={28} className="mx-auto text-ink-muted mb-2" />
        <p className="text-sm text-ink-soft">Tidak ada gardu yang cocok.</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-line shadow-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1100px]">
          <thead className="kepala-kit bg-accent-tint">
            <tr>
              {onPilih && (
                <th className={`${TH} w-8`}>
                  <input
                    type="checkbox"
                    checked={semuaHal}
                    disabled={bisaDiHal.length === 0}
                    onChange={() => onPilih(bisaDiHal, !semuaHal)}
                    className="accent-navy-600"
                    aria-label="Pilih semua gardu di halaman ini yang belum diukur"
                  />
                </th>
              )}
              <th className={`${TH} text-center w-12`}>No</th>
              <th className={`${TH} text-left`}><IkonKolom teks="Kode" />Kode</th>
              <th className={`${TH} text-left`}><IkonKolom teks="Nama / Alamat" />Nama / Alamat</th>
              <th className={`${TH} text-left`}><IkonKolom teks="Penyulang" />Penyulang</th>
              <th className={`${TH} text-right`}><IkonKolom teks="kVA" />kVA</th>
              {tampilkanUlp && <th className={`${TH} text-left`}><IkonKolom teks="ULP" />ULP</th>}
              <th className={`${TH} text-center`}><IkonKolom teks="Terakhir Diukur" />Terakhir Diukur</th>
              <th className={`${TH} text-center`}><IkonKolom teks="Umur" />Umur</th>
              <th className={`${TH} text-left`}><IkonKolom teks="Alasan" />Alasan</th>
              <th className={`${TH} text-center`}><IkonKolom teks="Tgl WO" />Tgl WO</th>
              <th className={`${TH} text-center`}><IkonKolom teks="Tgl Realisasi" />Tgl Realisasi</th>
              <th className={`${TH} text-left`}><IkonKolom teks="Petugas" />Petugas</th>
              <th className={`${TH} text-center`}><IkonKolom teks="Status" />Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {halaman.map((r, i) => (
              <tr
                key={`${r.ulp}|${r.kode_gardu}|${r.tgl_wo ?? ""}`}
                className={r.id && pilih?.has(r.id) ? "bg-navy-50/70" : "hover:bg-surface transition-colors"}
              >
                {onPilih && (
                  <td className={TD}>
                    {bisaPilih(r) && (
                      <input
                        type="checkbox"
                        checked={pilih?.has(r.id!) ?? false}
                        onChange={(e) => onPilih([r.id!], e.target.checked)}
                        className="accent-navy-600"
                        aria-label={`Pilih ${r.kode_gardu}`}
                      />
                    )}
                  </td>
                )}
                <td className={`${TD} text-center text-ink-muted`}>{(page - 1) * PAGE_SIZE + i + 1}</td>
                <td className={`${TD} font-semibold whitespace-nowrap`}>
                  {r.kode_gardu}
                  {r.lalu && <p className="mt-1 text-[11px] font-medium text-amber-700 whitespace-nowrap">{r.lalu}</p>}
                  {r.id && garansi.get(r.id) && <div className="mt-1 font-normal"><LencanaGaransi g={garansi.get(r.id)!} namaWoGardu="WO Pengukuran" /></div>}
                </td>
                <td className={`${TD} max-w-[260px]`}>
                  <p className="truncate">{r.nama || r.alamat || KOSONG}</p>
                  {r.nama && r.alamat && r.alamat !== r.nama && (
                    <p className="text-[11px] text-ink-muted truncate">{r.alamat}</p>
                  )}
                </td>
                <td className={`${TD} whitespace-nowrap`}>{r.penyulang || KOSONG}</td>
                <td className={`${TD} text-right tabular-nums`}>
                  {r.kva_master ?? KOSONG}
                </td>
                {tampilkanUlp && <td className={`${TD} whitespace-nowrap`}>{r.ulp}</td>}
                <td className={`${TD} text-center whitespace-nowrap tabular-nums`}>
                  {fmtTgl(r.tgl_ukur_terakhir) ?? KOSONG}
                </td>
                <td className={`${TD} text-center tabular-nums`}>
                  {r.umur_bulan === null ? KOSONG : `${r.umur_bulan} bln`}
                </td>
                <td className={TD}>
                  <span
                    className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap ${
                      r.alasan === "belum_pernah"
                        ? "bg-amber-50 text-amber-700"
                        : "bg-navy-50 text-navy-600"
                    }`}
                  >
                    {LABEL_ALASAN[r.alasan]}
                  </span>
                </td>
                <td className={`${TD} text-center whitespace-nowrap tabular-nums`}>
                  {fmtTgl(r.tgl_wo) ?? <span className="text-ink-muted italic">pratinjau</span>}
                </td>
                <td className={`${TD} text-center whitespace-nowrap tabular-nums`}>
                  {fmtTgl(r.tgl_realisasi) ?? KOSONG}
                </td>
                <td className={`${TD} max-w-[150px]`}>
                  <span className="block truncate">{r.petugas_nama || KOSONG}</span>
                </td>
                <td className={`${TD} text-center`}>
                  {r.tgl_realisasi && r.tuntas === false ? (
                    <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-700 whitespace-nowrap"
                      title="Beban sudah diukur; tegangan ujung belum terkirim atau belum disetujui — belum terhitung realisasi">
                      Tinggal tegangan ujung
                    </span>
                  ) : r.tgl_realisasi ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-green-50 text-green-700">
                      <CheckCircle2 size={11} />
                      Selesai
                    </span>
                  ) : r.susulan ? (
                    <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-700 whitespace-nowrap">
                      {r.susulan}
                    </span>
                  ) : (
                    <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-medium bg-gray-100 text-gray-500">
                      Belum
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-line">
          <p className="text-xs text-ink-muted">
            {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, rows.length)} dari {rows.length} gardu
          </p>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="h-8 w-8 grid place-items-center rounded-lg border border-line text-ink-soft hover:bg-surface disabled:opacity-40 transition-colors"
              aria-label="Halaman sebelumnya"
            >
              <ChevronLeft size={15} />
            </button>
            <span className="text-xs text-ink-soft tabular-nums px-1">
              {page} / {totalPages}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="h-8 w-8 grid place-items-center rounded-lg border border-line text-ink-soft hover:bg-surface disabled:opacity-40 transition-colors"
              aria-label="Halaman berikutnya"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
