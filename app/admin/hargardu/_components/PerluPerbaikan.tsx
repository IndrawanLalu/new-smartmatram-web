"use client";

import { useMemo, useState } from "react";
import {
  ChevronLeft, ChevronRight, ClipboardList, Inbox, Loader2, Search, TriangleAlert, X,
} from "lucide-react";
import { type CurrentUser, canSeeAllUnits, UNITS } from "@/lib/roles";
import { useWoPermissions } from "@/app/admin/work-order/_hooks/useWoPermissions";
import { BTN_GHOST, CARD, CHIP, CHIP_OFF, CHIP_ON, EYEBROW, FIELD } from "@/app/admin/_ui";
import {
  usePerluPerbaikan, kunciBaris, statusTemuan, type BarisPerbaikan, type SaringPerbaikan,
} from "../_hooks/usePerluPerbaikan";
import JadikanWoModal from "./JadikanWoModal";
import RincianTemuanModal from "./RincianTemuanModal";
import TandaiNormalModal from "./TandaiNormalModal";
import IkonKolom from "@/app/admin/_kit/IkonKolom";

const PER_HALAMAN = 20;

const PILIHAN_WO = [
  { nilai: "belum", label: "Belum di-WO" },
  { nilai: "sudah", label: "Sudah di-WO" },
  // Tetap terlihat sesudah dikerjakan, lewat WO Pemeliharaan maupun WO Perbaikan (hargardu-temuan-wo.sql).
  { nilai: "dikerjakan", label: "Sudah dikerjakan" },
  // Ditandai normal admin — bukan temuan (hargardu-tandai-normal.sql).
  { nilai: "normal", label: "Dinyatakan normal" },
  { nilai: "semua", label: "Semua" },
] as const;

const PILIHAN_SUMBER = [
  { nilai: "", label: "Semua asal" },
  { nilai: "pemeliharaan", label: "Pemeliharaan Gardu" },
  { nilai: "inspeksi_gardu", label: "Inspeksi Gardu" },
  { nilai: "pengukuran", label: "Pengukuran Gardu" },
] as const;

/** Nama jalur WO di layar. */
export const NAMA_JALUR: Record<string, string> = {
  perbaikan: "WO Perbaikan",
  wo_har: "WO Pemeliharaan",
  wo_tugas: "WO Tindak Lanjut",
  normal: "Ditandai normal",
  tugas: "Ditugaskan ke regu",
};

const tgl = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })
    : "—";

export default function PerluPerbaikan({ user }: { user: CurrentUser }) {
  // Terbuka pada "Belum di-WO": daftar ini dibuka untuk menugaskan pekerjaan,
  // bukan untuk membaca ulang yang sudah ditugaskan.
  const [saring, setSaring] = useState<SaringPerbaikan>({
    ulp: "", item: "", kondisi: "", sumber: "", wo: "belum", cari: "",
  });
  const [rincian, setRincian] = useState<BarisPerbaikan | null>(null);
  const [halaman, setHalaman] = useState(1);
  const [terpilih, setTerpilih] = useState<Set<string>>(new Set());
  const [modal, setModal] = useState(false);
  /** Ditugaskan satu per satu dari rincian temuan, tanpa mencentang daftar. */
  const [tugasSatu, setTugasSatu] = useState<BarisPerbaikan | null>(null);
  const [normalSatu, setNormalSatu] = useState<BarisPerbaikan | null>(null);

  const { daftar, semua, pilihanItem, pilihanKondisi, hitungStatus, belumWo, loading, error, muat, tandaiSudahWo, tandaiNormal } =
    usePerluPerbaikan(user, saring);
  const { canManage } = useWoPermissions(null);

  const ubah = (patch: Partial<SaringPerbaikan>) => {
    setSaring((s) => ({ ...s, ...patch }));
    setHalaman(1);
  };

  const totalHalaman = Math.max(1, Math.ceil(daftar.length / PER_HALAMAN));
  const hal = Math.min(halaman, totalHalaman);
  const tampil = useMemo(
    () => daftar.slice((hal - 1) * PER_HALAMAN, hal * PER_HALAMAN),
    [daftar, hal],
  );

  // Baris terpilih diambil dari SELURUH data, bukan dari yang sedang tampil:
  // saringan yang berubah tidak boleh diam-diam membuang pilihan orang.
  const barisTerpilih = useMemo(
    () => semua.filter((b) => terpilih.has(kunciBaris(b))),
    [semua, terpilih],
  );

  // Belum di-WO, atau regu menyatakan "belum bisa" (boleh ditugaskan ulang).
  const bisaPilih = (b: BarisPerbaikan) => !b.dikerjakan && (!b.sudah_di_wo || b.tl_status === "Belum bisa");
  const bisaDipilih = tampil.filter(bisaPilih);
  const semuaHalamanTerpilih =
    bisaDipilih.length > 0 && bisaDipilih.every((b) => terpilih.has(kunciBaris(b)));

  const alihkan = (k: string) =>
    setTerpilih((s) => {
      const baru = new Set(s);
      if (baru.has(k)) baru.delete(k);
      else baru.add(k);
      return baru;
    });

  const alihkanHalaman = () =>
    setTerpilih((s) => {
      const baru = new Set(s);
      for (const b of bisaDipilih) {
        if (semuaHalamanTerpilih) baru.delete(kunciBaris(b));
        else baru.add(kunciBaris(b));
      }
      return baru;
    });

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 gap-2 text-ink-soft text-sm">
        <Loader2 size={18} className="animate-spin" /> Memuat pekerjaan tertunda…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* ── Saringan ── */}
      <div className={`${CARD} p-4 space-y-3`}>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[240px]">
            <label className={EYEBROW}>Cari</label>
            <div className="relative mt-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
              <input
                value={saring.cari}
                onChange={(e) => ubah({ cari: e.target.value })}
                placeholder="Gardu, penyulang, temuan, atau keterangan regu"
                className={`${FIELD} w-full pl-9 pr-8`}
              />
              {saring.cari && (
                <button
                  onClick={() => ubah({ cari: "" })}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
                  aria-label="Kosongkan pencarian"
                >
                  <X size={15} />
                </button>
              )}
            </div>
          </div>

          <div>
            <label className={EYEBROW}>Temuan</label>
            <select
              value={saring.item}
              onChange={(e) => ubah({ item: e.target.value, kondisi: "" })}
              className={`${FIELD} mt-1 block max-w-[220px]`}
            >
              <option value="">Semua item</option>
              {pilihanItem.map((i) => (
                <option key={i.kode} value={i.kode}>
                  {i.nama}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={EYEBROW}>Kondisi</label>
            <select
              value={saring.kondisi}
              onChange={(e) => ubah({ kondisi: e.target.value })}
              className={`${FIELD} mt-1 block max-w-[220px]`}
            >
              <option value="">Semua kondisi</option>
              {pilihanKondisi.map((k) => (
                <option key={k} value={k}>{k}</option>
              ))}
            </select>
          </div>

          {canSeeAllUnits(user.role) && (
            <div>
              <label className={EYEBROW}>ULP</label>
              <select
                value={saring.ulp}
                onChange={(e) => ubah({ ulp: e.target.value })}
                className={`${FIELD} mt-1 block`}
              >
                <option value="">Semua ULP</option>
                {UNITS.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button onClick={() => void muat()} className={BTN_GHOST}>
            Muat ulang
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {PILIHAN_WO.map((p) => (
            <button
              key={p.nilai}
              onClick={() => ubah({ wo: p.nilai })}
              className={`${CHIP} ${saring.wo === p.nilai ? CHIP_ON : CHIP_OFF}`}
            >
              {p.label}
              {p.nilai !== "semua" && <span className="ml-1 tabular-nums opacity-70">{hitungStatus[p.nilai]}</span>}
            </button>
          ))}
          <span className="h-5 w-px bg-line mx-1" aria-hidden />
          {PILIHAN_SUMBER.map((p) => (
            <button
              key={p.nilai || "semua"}
              onClick={() => ubah({ sumber: p.nilai })}
              className={`${CHIP} ${saring.sumber === p.nilai ? CHIP_ON : CHIP_OFF}`}
            >
              {p.label}
            </button>
          ))}
          <span className="text-xs text-ink-muted ml-1">
            {daftar.length.toLocaleString("id-ID")} baris ·{" "}
            <b className="text-attention">{belumWo.toLocaleString("id-ID")}</b> belum di-WO dari{" "}
            {semua.length.toLocaleString("id-ID")} temuan menggantung
          </span>
        </div>
      </div>

      {/* ── Daftar ── */}
      <div className={`${CARD} overflow-hidden`}>
        {daftar.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center px-6">
            <Inbox size={32} className="text-ink-muted" />
            <p className="text-sm text-ink-soft max-w-md">
              {semua.length === 0
                ? "Belum ada temuan menggantung. Daftar ini diturunkan dari pemeliharaan yang sudah disetujui — bukan dicatat manual."
                : "Tidak ada baris yang cocok dengan saringan ini."}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="kepala-kit">
                  <tr className="bg-surface text-left text-ink-soft">
                    {canManage && (
                      <th className="px-3 py-2.5 w-10">
                        <input
                          type="checkbox"
                          checked={semuaHalamanTerpilih}
                          onChange={alihkanHalaman}
                          disabled={bisaDipilih.length === 0}
                          aria-label="Pilih semua di halaman ini"
                          className="accent-navy-600"
                        />
                      </th>
                    )}
                    <th className="px-4 py-2.5 font-semibold"><IkonKolom teks="Gardu" />Gardu</th>
                    <th className="px-4 py-2.5 font-semibold"><IkonKolom teks="Temuan" />Temuan</th>
                    <th className="px-4 py-2.5 font-semibold"><IkonKolom teks="Keterangan" />Keterangan</th>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap"><IkonKolom teks="Ditemukan" />Ditemukan</th>
                    <th className="px-4 py-2.5 font-semibold"><IkonKolom teks="Work Order" />Work Order</th>
                  </tr>
                </thead>
                <tbody>
                  {tampil.map((b) => (
                    <Baris
                      key={kunciBaris(b)}
                      b={b}
                      pilihAktif={canManage}
                      bisaPilih={bisaPilih(b)}
                      terpilih={terpilih.has(kunciBaris(b))}
                      onPilih={() => alihkan(kunciBaris(b))}
                      onRincian={() => setRincian(b)}
                      tampilUlp={canSeeAllUnits(user.role) && !saring.ulp}
                    />
                  ))}
                </tbody>
              </table>
            </div>

            {totalHalaman > 1 && (
              <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-line">
                <p className="text-xs text-ink-muted">
                  Halaman {hal} dari {totalHalaman}
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={() => setHalaman(hal - 1)}
                    disabled={hal <= 1}
                    className={BTN_GHOST}
                  >
                    <ChevronLeft size={15} /> Sebelumnya
                  </button>
                  <button
                    onClick={() => setHalaman(hal + 1)}
                    disabled={hal >= totalHalaman}
                    className={BTN_GHOST}
                  >
                    Berikutnya <ChevronRight size={15} />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}

      {/* ── Bilah aksi, muncul hanya saat ada yang dipilih ── */}
      {canManage && barisTerpilih.length > 0 && (
        <div className="sticky bottom-4 z-20 flex justify-center">
          <div className="flex items-center gap-3 rounded-2xl bg-navy-600 text-white px-4 py-2.5 shadow-lg">
            <span className="text-sm font-semibold">
              {barisTerpilih.length} temuan dipilih
            </span>
            <button
              onClick={() => setTerpilih(new Set())}
              className="text-xs text-white/70 hover:text-white"
            >
              Kosongkan
            </button>
            {/* Kelasnya ditulis penuh, bukan BTN_PRIMARY yang ditimpa: dua kelas
                latar untuk properti yang sama dimenangkan urutan di stylesheet,
                bukan urutan di string — dan itu tidak bisa diandalkan. */}
            <button
              onClick={() => setModal(true)}
              className="inline-flex items-center gap-2 h-9 px-4 rounded-xl text-sm font-semibold bg-white text-navy-700 hover:bg-navy-50 transition-colors"
            >
              <ClipboardList size={15} /> Jadikan WO
            </button>
          </div>
        </div>
      )}

      {rincian && (
        <RincianTemuanModal
          b={rincian}
          onTutup={() => setRincian(null)}
          onTugaskan={canManage && bisaPilih(rincian) ? () => { setTugasSatu(rincian); setRincian(null); } : undefined}
          onTandaiNormal={canManage && bisaPilih(rincian) ? () => { setNormalSatu(rincian); setRincian(null); } : undefined}
        />
      )}

      {normalSatu && (
        <TandaiNormalModal
          b={normalSatu}
          oleh={user.name ?? user.email ?? ""}
          onTutup={() => setNormalSatu(null)}
          onSelesai={(h) => tandaiNormal(kunciBaris(normalSatu), h)}
        />
      )}

      {(modal || tugasSatu) && (
        <JadikanWoModal
          baris={tugasSatu ? [tugasSatu] : barisTerpilih}
          onTutup={() => { setModal(false); setTugasSatu(null); }}
          onSelesai={(kunci, pada, patch) => {
            tandaiSudahWo(kunci, pada, patch);
            if (!tugasSatu) setTerpilih(new Set());
          }}
          onGagal={() => {
            if (!tugasSatu) setTerpilih(new Set());
            void muat();
          }}
        />
      )}
    </div>
  );
}

interface BarisProps {
  b: BarisPerbaikan;
  pilihAktif: boolean;
  bisaPilih: boolean;
  terpilih: boolean;
  onPilih: () => void;
  onRincian: () => void;
  tampilUlp: boolean;
}

function Baris({ b, pilihAktif, bisaPilih, terpilih, onPilih, onRincian, tampilUlp }: BarisProps) {
  const st = statusTemuan(b);
  const catatan = [b.catatan, b.pr_keterangan, b.catatan_perbaikan]
    .filter((t) => t && t.trim())
    .join(" · ");

  return (
    <tr onClick={onRincian} className={`border-t border-line cursor-pointer hover:bg-navy-50/40 ${terpilih ? "bg-navy-50" : ""}`}>
      {pilihAktif && (
        <td className="px-3 py-2.5 align-top" onClick={(e) => e.stopPropagation()}>
          <input
            type="checkbox"
            checked={terpilih}
            onChange={onPilih}
            disabled={!bisaPilih}
            aria-label={`Pilih ${b.gardu_kode} ${b.item_nama}`}
            title={!bisaPilih ? (st === "dikerjakan" ? "Sudah dikerjakan" : st === "normal" ? "Dinyatakan normal" : "Sudah masuk Work Order") : ""}
            className="accent-navy-600 disabled:opacity-30"
          />
        </td>
      )}

      <td className="px-4 py-2.5 align-top">
        <p className="font-semibold text-ink">{b.gardu_kode}</p>
        {b.gardu_nama && <p className="text-xs text-ink-soft">{b.gardu_nama}</p>}
        <p className="text-[11px] text-ink-muted">
          {[tampilUlp ? b.ulp : null, b.penyulang].filter(Boolean).join(" · ")}
        </p>
      </td>

      <td className="px-4 py-2.5 align-top">
        <p className="text-ink flex items-center gap-1.5">
          <TriangleAlert size={13} className="text-attention shrink-0" />
          {b.item_nama}
          {b.bagian && b.bagian !== "-" && (
            <span className="text-[11px] text-ink-muted">({b.bagian})</span>
          )}
        </p>
        <p className="text-xs text-attention font-medium">{b.nilai_label ?? b.nilai ?? "—"}</p>
        {b.sumber === "inspeksi_gardu" && (
          <span className="mt-0.5 inline-block text-[10px] px-1.5 rounded bg-sky-50 text-sky-700">Inspeksi Gardu</span>
        )}
        {b.sumber === "pengukuran" && (
          <span className="mt-0.5 inline-block text-[10px] px-1.5 rounded bg-violet-50 text-violet-700">Pengukuran Gardu</span>
        )}
      </td>

      <td className="px-4 py-2.5 align-top max-w-[280px]">
        <p className="text-xs text-ink-soft line-clamp-2">{catatan || "—"}</p>
      </td>

      <td className="px-4 py-2.5 align-top whitespace-nowrap text-xs text-ink-soft">
        {tgl(b.ditemukan_pada)}
      </td>

      <td className="px-4 py-2.5 align-top">
        {st === "normal" ? (
          <span className="inline-flex flex-col text-xs">
            <span className="px-2 py-0.5 rounded-full bg-slate-600 text-white w-fit">Dinyatakan normal {tgl(b.dikerjakan?.pada ?? null)}</span>
            <span className="text-[11px] text-ink-muted mt-0.5 line-clamp-2">{b.dikerjakan?.oleh ?? ""}{b.hasil_catatan ? ` · ${b.hasil_catatan}` : ""}</span>
          </span>
        ) : st === "dikerjakan" ? (
          <span className="inline-flex flex-col text-xs">
            <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white w-fit">Sudah dikerjakan {tgl(b.dikerjakan?.pada ?? null)}</span>
            <span className="text-[11px] text-ink-muted mt-0.5">{NAMA_JALUR[b.jalur ?? ""] ?? "—"}{b.dikerjakan?.oleh ? ` · ${b.dikerjakan.oleh}` : ""}</span>
          </span>
        ) : b.tl_status === "Belum bisa" ? (
          <span className="inline-flex flex-col text-xs">
            <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 w-fit">Belum bisa dikerjakan</span>
            {b.hasil_catatan && <span className="text-[11px] text-ink-muted mt-0.5 line-clamp-2">{b.hasil_catatan}</span>}
          </span>
        ) : b.sudah_di_wo ? (
          <span className="inline-flex flex-col text-xs">
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 w-fit">
              {b.jalur === "tugas" ? "Ditugaskan" : "Sudah di-WO"} {tgl(b.ditugaskan_pada)}
            </span>
            <span className="text-[11px] text-ink-muted mt-0.5">
              {b.jalur === "tugas" ? `Regu ${b.tugas_regu ?? "—"}` : NAMA_JALUR[b.jalur ?? ""] ?? "WO Tindak Lanjut"}
            </span>
          </span>
        ) : (
          <span className="text-xs text-ink-muted">Belum ditugaskan</span>
        )}
      </td>
    </tr>
  );
}
