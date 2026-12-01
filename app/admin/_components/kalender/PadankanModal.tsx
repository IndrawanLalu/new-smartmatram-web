"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import ModalShell from "@/app/admin/_components/ModalShell";
import ConfirmDialog from "@/app/admin/_components/ConfirmDialog";
import { BTN_GHOST, BTN_PRIMARY, EYEBROW } from "@/app/admin/_ui";
import { labelSumber } from "@/lib/sumberSegmen";
import type { Padanan, SegmenKalender } from "@/app/admin/_hooks/useKalenderPekerjaan";
import { km, tglPendek } from "./BarisKalender";

/**
 * K2 Padankan segmen (rencana-kalender-pekerjaan.md): segmen TANPA titik
 * (impor/tempelan) digantikan segmen yang SUDAH dititik di penyulang yang
 * sama. Segmen lama tidak aktif lagi; riwayat pekerjaannya diwariskan. Penjaga
 * sebenarnya di server (padankan_segmen) — layar hanya menyaring pilihan.
 */

const BARIS = "flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-surface";

interface Props {
  ulp: string;
  penyulang: string;
  segmen: SegmenKalender[];
  padanan: Padanan[];
  onPadankan: (lama: string, baru: string[]) => Promise<boolean>;
  onBatal: (lama: string) => Promise<boolean>;
  onClose: () => void;
}

export default function PadankanModal({ ulp, penyulang, segmen, padanan, onPadankan, onBatal, onClose }: Props) {
  const tanpaTitik = segmen.filter((s) => s.tiang === 0);
  const bertitik = segmen.filter((s) => s.tiang > 0);
  const [lama, setLama] = useState<string | null>(null);
  const [baru, setBaru] = useState<Set<string>>(new Set());
  const [sibuk, setSibuk] = useState(false);
  const [batal, setBatal] = useState<Padanan | null>(null);
  const segLama = tanpaTitik.find((s) => s.id === lama) ?? null;

  const tukarBaru = (id: string) => setBaru((b) => { const n = new Set(b); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const simpan = async () => {
    if (!lama) return;
    setSibuk(true);
    if (await onPadankan(lama, [...baru])) { setLama(null); setBaru(new Set()); }
    setSibuk(false);
  };

  return (
    <ModalShell
      title={`Padankan segmen · ${penyulang}`}
      subtitle={`${ulp} — segmen tanpa titik digantikan segmen yang sudah dititik`}
      maxWidth="max-w-4xl"
      onClose={onClose}
      footer={
        <div className="flex items-center gap-3">
          <p className="text-xs text-ink-muted mr-auto">
            {segLama
              ? `${segLama.nama} tidak aktif lagi; riwayat pekerjaannya (rabas, inspeksi) pindah ke ${baru.size} segmen. Realisasi bulan-bulan sebelumnya tidak berubah.`
              : "Pilih segmen lama, lalu centang segmen yang menggantikannya."}
          </p>
          <button onClick={onClose} className={BTN_GHOST}>Tutup</button>
          <button onClick={() => void simpan()} disabled={!lama || baru.size === 0 || sibuk} className={BTN_PRIMARY}>
            {sibuk && <Loader2 size={15} className="animate-spin" />} Padankan
          </button>
        </div>
      }
    >
      <div className="grid gap-4 md:grid-cols-2">
        <section>
          <p className={EYEBROW}>1 · Segmen lama (tanpa titik)</p>
          <div className="mt-2 space-y-0.5">
            {tanpaTitik.map((s) => (
              <label key={s.id} className={`${BARIS} ${s.wo_aktif ? "opacity-50" : "cursor-pointer"}`}>
                <input type="radio" name="lama" checked={lama === s.id} disabled={!!s.wo_aktif} onChange={() => setLama(s.id)} className="accent-navy-600" />
                <span className="flex-1">{s.nama} <span className="text-[10px] text-ink-muted">{labelSumber(s.sumber)}</span></span>
                <span className="tabular-nums text-ink-soft">{s.km === null ? "—" : km(s.km)}</span>
                {s.wo_aktif && <span className="text-[11px] text-amber-700">di {s.wo_aktif}</span>}
              </label>
            ))}
            {tanpaTitik.length === 0 && <p className="text-xs text-ink-muted">Semua segmen penyulang ini sudah dititik.</p>}
          </div>
        </section>
        <section>
          <p className={EYEBROW}>2 · Digantikan oleh (sudah dititik)</p>
          <div className="mt-2 space-y-0.5">
            {bertitik.map((s) => (
              <label key={s.id} className={`${BARIS} cursor-pointer`}>
                <input type="checkbox" checked={baru.has(s.id)} onChange={() => tukarBaru(s.id)} className="accent-navy-600" />
                <span className="flex-1">{s.nama} <span className="text-[10px] text-ink-muted">{labelSumber(s.sumber)} · {s.tiang} tiang</span></span>
                <span className="tabular-nums text-ink-soft">{s.km === null ? "—" : km(s.km)}</span>
              </label>
            ))}
          </div>
          {segLama && baru.size > 0 && (
            <p className="mt-2 text-xs text-ink-soft">
              {km(segLama.km ?? 0)} km lama ↔ {km(bertitik.filter((s) => baru.has(s.id)).reduce((a, s) => a + (s.km ?? 0), 0))} km pengganti
            </p>
          )}
        </section>
      </div>

      {padanan.length > 0 && (
        <section className="mt-5 border-t border-line pt-4">
          <p className={EYEBROW}>Sudah digantikan</p>
          <div className="mt-2 space-y-1">
            {padanan.map((x) => (
              <div key={x.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-ink-soft line-through">{x.nama}</span>
                <span className="text-ink-muted">→ {x.baru.join(", ")}</span>
                <span className="text-[11px] text-ink-muted">{tglPendek(x.sejak.slice(0, 10))}{x.oleh ? ` · ${x.oleh}` : ""}</span>
                <button onClick={() => setBatal(x)} className="ml-auto text-xs font-semibold text-red-700 hover:underline">Batalkan padanan</button>
              </div>
            ))}
          </div>
        </section>
      )}

      {batal && (
        <ConfirmDialog
          title={`Batalkan padanan ${batal.nama}?`}
          message="Segmen ini aktif lagi dan riwayat pekerjaannya kembali hanya miliknya. Realisasi tidak berubah."
          confirmLabel="Batalkan padanan"
          tone="danger"
          onConfirm={() => { const x = batal; setBatal(null); void onBatal(x.id); }}
          onClose={() => setBatal(null)}
        />
      )}
    </ModalShell>
  );
}
