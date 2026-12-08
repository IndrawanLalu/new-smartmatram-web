"use client";

import { useState } from "react";
import { Loader2, MapPin, Package, Send, Undo2 } from "lucide-react";
import { useToast } from "@/app/admin/_components/Toast";
import ModalShell from "@/app/admin/_components/ModalShell";
import { BTN_GHOST, BTN_PRIMARY, EYEBROW } from "@/app/admin/_ui";
import { tglAman } from "@/app/admin/_components/KepalaUrut";
import { tidakBisa, type HasilLiga, type TemuanLiga } from "../_hooks/useLiga";

/**
 * Rincian satu temuan LIGA + isi material, tugaskan / pindah regu (material
 * wajib diisi dulu), keluarkan / kembalikan (satu / banyak).
 */

interface DetailProps {
  t: TemuanLiga;
  oleh: string;
  onTutup: () => void;
  kembalikan: (k: string[], o: string) => Promise<HasilLiga>;
  onIsiMaterial: () => void;
  onTugaskan: () => void;
}

export function DetailLiga({ t, oleh, onTutup, kembalikan, onIsiMaterial, onTugaskan }: DetailProps) {
  const bisaUbah = t.status !== "Selesai";
  const toast = useToast();
  const [sibuk, setSibuk] = useState(false);
  const batalkan = async () => {
    setSibuk(true);
    try {
      const h = await kembalikan([t.kunci], oleh);
      if (h.gagal.length) throw new Error(h.gagal[0]);
      toast.success(t.status === "Menunggu" ? "Dikeluarkan dari LIGA — temuan kembali seperti semula." : "Dikembalikan — temuan bisa ditugaskan lagi seperti biasa.");
      onTutup();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal membatalkan.");
    } finally {
      setSibuk(false);
    }
  };
  return (
    <ModalShell
      title={`LIGA · ${t.jenis === "GARDU" ? "Gardu" : t.jenis} ${t.objek ?? ""}`}
      subtitle={`${t.penyulang ?? "-"} · ULP asal ${t.ulp} · diteruskan ${tglAman(t.pada)}${t.oleh ? ` oleh ${t.oleh}` : ""}`}
      maxWidth="max-w-2xl"
      onClose={onTutup}
      footer={
        <>
          <button onClick={onTutup} className={BTN_GHOST}>Tutup</button>
          {bisaUbah && (
            <>
              <button onClick={() => void batalkan()} disabled={sibuk} className={BTN_GHOST}>
                {sibuk ? <Loader2 size={14} className="animate-spin" /> : <Undo2 size={14} />} {t.status === "Menunggu" ? "Keluarkan dari LIGA" : "Kembalikan"}
              </button>
              <button onClick={onTugaskan} disabled={sibuk || t.material === null} className={BTN_PRIMARY}
                title={t.material === null ? "Isi material dulu (boleh Nihil)." : undefined}>
                <Send size={14} /> {t.tujuan ? "Pindah regu" : "Tugaskan ke regu"}
              </button>
            </>
          )}
        </>
      }
    >
      <div className="flex gap-3">
        {t.fotoUrl && (
          <a href={t.fotoUrl} target="_blank" rel="noreferrer" className="shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element -- foto Supabase Storage */}
            <img src={t.fotoUrl} alt="Foto temuan" className="w-40 h-40 object-cover rounded-xl border border-line" />
          </a>
        )}
        <div className="grid grid-cols-2 gap-3 content-start text-sm">
          <div className="col-span-2"><p className={EYEBROW}>Temuan</p><p className="text-ink">{t.uraian}</p></div>
          <div><p className={EYEBROW}>Lokasi</p><p className="text-ink">{t.lokasi ?? "—"}</p></div>
          <div><p className={EYEBROW}>Ditemukan</p><p className="text-ink">{tglAman(t.ditemukanPada)}</p></div>
          <div><p className={EYEBROW}>Paket gerebek</p><p className="text-ink">{t.paket ?? "—"}</p></div>
          <div><p className={EYEBROW}>Catatan</p><p className="text-ink">{t.catatan ?? "—"}</p></div>
          <div className="col-span-2"><p className={EYEBROW}>Regu LIGA</p><p className="text-ink">{t.tujuan ?? "Belum ditugaskan"}</p>
            {t.diambilDari && <p className="text-xs text-ink-muted mt-0.5">Diambil dari {t.diambilDari} via HP · {tglAman(t.diambilPada)}</p>}</div>
          {t.dikerjakanOleh && (
            <div className="col-span-2">
              <p className={EYEBROW}>{tidakBisa(t) ? "Tidak bisa dikerjakan" : "Hasil regu"} · {t.dikerjakanOleh} · {tglAman(t.dikerjakanPada)}</p>
              <p className={tidakBisa(t) ? "text-red-700" : "text-ink"}>{t.hasilCatatan ?? "—"}</p>
            </div>
          )}
        </div>
      </div>
      <div className="rounded-xl border border-line px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className={EYEBROW}>Material</p>
          {bisaUbah && (
            <button onClick={onIsiMaterial} className="inline-flex items-center gap-1 text-xs font-semibold text-navy-600 hover:text-navy-500">
              <Package size={13} /> {t.material === null ? "Isi material" : "Ubah material / nama pekerjaan"}
            </button>
          )}
        </div>
        {t.material === null ? (
          <p className="mt-1 text-sm text-amber-700">Belum diisi — wajib diisi (boleh Nihil) sebelum ditugaskan dan dicetak WO-nya.</p>
        ) : t.material.length === 0 ? (
          <p className="mt-1 text-sm text-ink-soft">Nihil</p>
        ) : (
          <ul className="mt-1 text-sm text-ink">
            {t.material.map((m, i) => <li key={i}>{m.nama} <span className="text-ink-soft">{m.jumlah}{m.satuan ? ` ${m.satuan}` : ""}</span></li>)}
          </ul>
        )}
      </div>
      {t.status === "Selesai" && t.hasilFoto.length > 0 && (
        <div>
          <p className={EYEBROW}>Foto sesudah</p>
          <div className="mt-1 flex gap-2">
            {t.hasilFoto.map((f) => (
              <a key={f} href={f} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element -- foto Supabase Storage */}
                <img src={f} alt="Foto sesudah" className="w-28 h-28 object-cover rounded-xl border border-line" />
              </a>
            ))}
          </div>
        </div>
      )}
      {t.lat !== null && t.lng !== null && (
        <a href={`https://www.google.com/maps?q=${t.lat},${t.lng}`} target="_blank" rel="noreferrer"
          className="flex w-fit items-center gap-1 text-xs font-semibold text-navy-600 hover:text-navy-500">
          <MapPin size={12} /> {t.lat}, {t.lng}
        </a>
      )}
    </ModalShell>
  );
}

interface KeluarkanProps {
  n: number;
  /** Berapa di antaranya yang sudah Ditugaskan ke regu LIGA. */
  ditugaskan: number;
  onTutup: () => void;
  jalan: () => Promise<void>;
}

/** Konfirmasi keluarkan / kembalikan banyak. */
export function KeluarkanBanyak({ n, ditugaskan, onTutup, jalan }: KeluarkanProps) {
  const [sibuk, setSibuk] = useState(false);
  return (
    <ModalShell
      title={`Keluarkan ${n} temuan dari LIGA?`}
      subtitle="Yang sudah dikerjakan tidak bisa dikembalikan"
      maxWidth="max-w-md"
      onClose={sibuk ? () => {} : onTutup}
      footer={
        <>
          <button onClick={onTutup} className={BTN_GHOST} disabled={sibuk}>Batal</button>
          <button onClick={async () => { setSibuk(true); try { await jalan(); } finally { setSibuk(false); } }} disabled={sibuk} className={BTN_PRIMARY}>
            {sibuk ? <Loader2 size={14} className="animate-spin" /> : <Undo2 size={14} />} Keluarkan {n}
          </button>
        </>
      }
    >
      <p className="text-sm text-ink-soft">
        Yang masih Menunggu kembali seperti semula; penugasan lamanya tidak berubah.
        {ditugaskan > 0 && <> <b>{ditugaskan}</b> yang sudah ditugaskan ditarik dari regu LIGA — temuannya kembali <b>Belum ditugaskan</b> dan bisa ditugaskan lagi ke Harjar, PDKB, atau regu lain seperti biasa.</>}
      </p>
    </ModalShell>
  );
}
