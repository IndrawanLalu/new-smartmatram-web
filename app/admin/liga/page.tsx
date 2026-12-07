"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, Send, TriangleAlert, Undo2 } from "lucide-react";
import { useCurrentUser } from "@/app/admin/_context/UserContext";
import { useToast } from "@/app/admin/_components/Toast";
import { BTN_GHOST, BTN_PRIMARY, CARD, CHIP, CHIP_OFF, CHIP_ON } from "@/app/admin/_ui";
import IsiTopbar from "@/app/admin/_kit/IsiTopbar";
import { KotakCari } from "@/app/admin/_kit/Field";
import { PilihUlp } from "@/app/admin/_kit/Saringan";
import { tglAman } from "@/app/admin/_components/KepalaUrut";
import { STATUS_LIGA, tidakBisa, useLiga } from "./_hooks/useLiga";
import { DetailLiga, KeluarkanBanyak } from "./_components/ModalLiga";
import TugaskanLigaModal from "./_components/TugaskanLigaModal";

/**
 * LIGA (7 Des 2026) — temuan yang diteruskan dari Monitoring Inspeksi ›
 * Temuan per Penyulang, untuk dikerjakan regu dari ULP lain.
 * Pilih banyak → tugaskan ke satu regu ULP lain (juga pindah regu), atau
 * keluarkan / kembalikan. Yang Selesai tidak bisa dipilih.
 */

const PAGE_SIZE = 20;
const JENIS = [["JTM", "JTM"], ["GARDU", "Gardu"], ["ROW", "ROW"], ["JTR", "JTR"]] as const;
const UNIT = ["SEMUA", "AMPENAN", "CAKRANEGARA", "GERUNG", "TANJUNG"];
const TH = "px-3 py-2.5 text-left text-[11px] font-semibold text-ink-soft border-b border-line whitespace-nowrap";
const TD = "px-3 py-2.5 border-b border-line align-top";
const NADA: Record<string, string> = {
  Menunggu: "bg-amber-50 text-amber-800 border-amber-200",
  Ditugaskan: "bg-sky-50 text-sky-700 border-sky-200",
  Selesai: "bg-green-50 text-green-700 border-green-200",
};

export default function LigaPage() {
  const user = useCurrentUser();
  const toast = useToast();
  const oleh = user.name ?? user.email ?? "";
  const o = useLiga(user);
  const [pilih, setPilih] = useState<Set<string>>(new Set());
  const [tanya, setTanya] = useState(false);
  const [tugas, setTugas] = useState(false);
  const [halaman, setHalaman] = useState(1);
  const [idDetail, setIdDetail] = useState<string | null>(null);
  const detail = idDetail ? (o.semua.find((t) => t.kunci === idDetail) ?? null) : null;
  const total = Math.max(1, Math.ceil(o.baris.length / PAGE_SIZE));
  const hal = Math.min(halaman, total);
  const tampil = o.baris.slice((hal - 1) * PAGE_SIZE, hal * PAGE_SIZE);
  // Yang Selesai tidak bisa dipilih; pilihan ikut saringan yang tampil.
  const bisa = o.baris.filter((t) => t.status !== "Selesai");
  const dipilih = bisa.filter((t) => pilih.has(t.kunci));
  const bisaHalIni = tampil.filter((t) => t.status !== "Selesai");
  const semuaHalIni = bisaHalIni.length > 0 && bisaHalIni.every((t) => pilih.has(t.kunci));
  const balik = (ks: string[], nyala: boolean) =>
    setPilih((p) => { const n = new Set(p); ks.forEach((k) => (nyala ? n.add(k) : n.delete(k))); return n; });
  const keluarkan = async () => {
    try {
      const h = await o.kembalikan(dipilih.map((t) => t.kunci), oleh);
      if (h.berhasil) toast.success(`${h.berhasil} temuan dikeluarkan / dikembalikan dari LIGA.`);
      if (h.gagal.length) toast.error(`${h.gagal.length} gagal — ${h.gagal[0]}`);
      setPilih(new Set());
      setTanya(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal.");
    }
  };

  return (
    <div className="text-ink flex flex-col gap-4">
      <IsiTopbar>
        <PilihUlp nilai={o.ulp} onUbah={(v) => { o.setUlp(v); setHalaman(1); }} daftar={o.semuaUnit ? UNIT : [o.ulp]} />
        <KotakCari nilai={o.cari} onUbah={(v) => { o.setCari(v); setHalaman(1); }} placeholder="Cari penyulang, tiang, gardu, paket" lebar="w-[260px]" />
      </IsiTopbar>

      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => o.setJenis("SEMUA")} className={`${CHIP} ${o.jenis === "SEMUA" ? CHIP_ON : CHIP_OFF}`}>Semua jenis</button>
        {JENIS.map(([j, l]) => (
          <button key={j} onClick={() => { o.setJenis(j); setHalaman(1); }} className={`${CHIP} ${o.jenis === j ? CHIP_ON : CHIP_OFF}`}>
            {l} <span className="opacity-70">{o.loading ? "" : (o.hitungJenis[j] ?? 0)}</span>
          </button>
        ))}
        <span className="w-px h-5 bg-line mx-1" />
        <button onClick={() => o.setStatus("SEMUA")} className={`${CHIP} ${o.status === "SEMUA" ? CHIP_ON : CHIP_OFF}`}>Semua</button>
        {STATUS_LIGA.map((s) => (
          <button key={s} onClick={() => { o.setStatus(s); setHalaman(1); }} className={`${CHIP} ${o.status === s ? CHIP_ON : CHIP_OFF}`}>
            {s} <span className="opacity-70">{o.loading ? "" : (o.hitung[s] ?? 0)}</span>
          </button>
        ))}
        {bisa.length > 0 && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {dipilih.length < bisa.length && (
              <button onClick={() => balik(bisa.map((t) => t.kunci), true)} className="text-xs font-semibold text-navy-600 hover:text-navy-500">
                Pilih semua {bisa.length} yang belum selesai
              </button>
            )}
            {dipilih.length > 0 && (
              <>
                <button onClick={() => setPilih(new Set())} className="text-xs font-semibold text-ink-soft hover:text-ink">Batal pilih</button>
                <button onClick={() => setTanya(true)} className={BTN_GHOST}><Undo2 size={14} /> Keluarkan {dipilih.length}</button>
                <button onClick={() => setTugas(true)} className={BTN_PRIMARY}><Send size={14} /> Tugaskan {dipilih.length} ke regu</button>
              </>
            )}
          </div>
        )}
      </div>

      {o.loading ? (
        <div className={`${CARD} p-8 flex items-center justify-center gap-2 text-sm text-ink-soft`}><Loader2 size={16} className="animate-spin" /> Memuat…</div>
      ) : o.galat ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm">
          <TriangleAlert size={17} className="mt-0.5 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold text-amber-800">LIGA gagal dimuat</p>
            <p className="mt-0.5 text-amber-700">{o.galat}</p>
            <button onClick={o.muat} className="mt-2 font-semibold text-navy-600 hover:text-navy-500">Muat ulang</button>
          </div>
        </div>
      ) : o.baris.length === 0 ? (
        <div className={`${CARD} p-10 text-center`}>
          <p className="text-sm font-semibold text-ink">Belum ada temuan di LIGA</p>
          <p className="text-xs text-ink-soft mt-1.5">Teruskan dari Monitoring Inspeksi › Temuan per Penyulang.</p>
        </div>
      ) : (
        <div className={`${CARD} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-surface">
                <tr>
                  <th className={`${TH} w-8`}>
                    <input type="checkbox" aria-label="Pilih semua di halaman ini" className="w-4 h-4 accent-navy-600"
                      checked={semuaHalIni} disabled={!bisaHalIni.length} onChange={(e) => balik(bisaHalIni.map((t) => t.kunci), e.target.checked)} />
                  </th>
                  {["Diteruskan", "ULP asal", "Penyulang", "Jenis", "Tiang / Gardu", "Temuan", "Paket", "Regu LIGA", "Status"].map((h) => <th key={h} className={TH}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {tampil.map((t) => (
                  <tr key={t.kunci} onClick={() => setIdDetail(t.kunci)} className="cursor-pointer hover:bg-navy-50/60 transition-colors">
                    <td className={TD} onClick={(e) => e.stopPropagation()}>
                      {t.status !== "Selesai" && (
                        <input type="checkbox" aria-label="Pilih temuan" className="w-4 h-4 accent-navy-600"
                          checked={pilih.has(t.kunci)} onChange={(e) => balik([t.kunci], e.target.checked)} />
                      )}
                    </td>
                    <td className={`${TD} text-xs whitespace-nowrap`}>{tglAman(t.pada)}</td>
                    <td className={`${TD} text-xs`}>{t.ulp}</td>
                    <td className={`${TD} font-semibold text-ink`}>{t.penyulang ?? "—"}</td>
                    <td className={TD}><span className="px-2 py-0.5 rounded-md bg-navy-50 border border-navy-200 text-[11px] font-bold text-navy-700">{t.jenis === "GARDU" ? "Gardu" : t.jenis}</span></td>
                    <td className={`${TD} whitespace-nowrap`}>{t.objek ?? "—"}</td>
                    <td className={`${TD} text-xs max-w-72`}><p className="line-clamp-2">{t.uraian}</p></td>
                    <td className={`${TD} text-xs text-ink-soft`}>{t.paket ?? "—"}</td>
                    <td className={`${TD} text-xs whitespace-nowrap`}>
                      {t.tujuan ?? <span className="text-ink-muted">Belum</span>}
                      {tidakBisa(t) && <p className="text-[10px] font-semibold text-red-600">Tidak bisa dikerjakan</p>}
                    </td>
                    <td className={TD}><span className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-semibold ${NADA[t.status]}`}>{t.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs text-ink-soft">
            <span>{(hal - 1) * PAGE_SIZE + 1}–{Math.min(hal * PAGE_SIZE, o.baris.length)} dari {o.baris.length}</span>
            <div className="flex items-center gap-1">
              <button onClick={() => setHalaman(hal - 1)} disabled={hal <= 1} className="p-1.5 rounded-lg hover:bg-surface disabled:opacity-30" aria-label="Halaman sebelumnya"><ChevronLeft size={15} /></button>
              <span>{hal} / {total}</span>
              <button onClick={() => setHalaman(hal + 1)} disabled={hal >= total} className="p-1.5 rounded-lg hover:bg-surface disabled:opacity-30" aria-label="Halaman berikutnya"><ChevronRight size={15} /></button>
            </div>
          </div>
        </div>
      )}

      {tanya && <KeluarkanBanyak n={dipilih.length} ditugaskan={dipilih.filter((t) => t.status === "Ditugaskan" || tidakBisa(t)).length} onTutup={() => setTanya(false)} jalan={keluarkan} />}
      {tugas && (
        <TugaskanLigaModal n={dipilih.length} onTutup={() => setTugas(false)}
          tugaskan={async (x) => { const h = await o.tugaskan(dipilih.map((t) => t.kunci), x, oleh); setPilih(new Set()); return h; }} />
      )}
      {detail && <DetailLiga t={detail} oleh={oleh} onTutup={() => setIdDetail(null)} kembalikan={o.kembalikan} />}
    </div>
  );
}
