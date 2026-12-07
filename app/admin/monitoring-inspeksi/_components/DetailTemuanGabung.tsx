"use client";

import { MapPin } from "lucide-react";
import ModalShell from "@/app/admin/_components/ModalShell";
import { BTN_GHOST, EYEBROW } from "@/app/admin/_ui";
import { tglAman } from "@/app/admin/_components/KepalaUrut";
import type { TemuanGabung } from "../_hooks/useTemuanPenyulang";

/** Rincian satu temuan di tab Temuan per Penyulang. */

function Nilai({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className={EYEBROW}>{label}</p>
      <div className="text-sm text-ink mt-0.5">{children}</div>
    </div>
  );
}

export default function DetailTemuanGabung({ x, onTutup }: { x: TemuanGabung; onTutup: () => void }) {
  return (
    <ModalShell
      title={`${x.jenis === "GARDU" ? "Gardu" : x.jenis} · ${x.objek}`}
      subtitle={`${x.penyulang} · ${x.ulp} · ${x.label}`}
      maxWidth="max-w-2xl"
      onClose={onTutup}
      footer={<button onClick={onTutup} className={BTN_GHOST}>Tutup</button>}
    >
      <div className="flex gap-3">
        {x.foto && (
          <a href={x.foto} target="_blank" rel="noreferrer" title="Foto temuan" className="shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element -- foto Supabase Storage */}
            <img src={x.foto} alt="Foto temuan" className="w-40 h-40 object-cover rounded-xl border border-line" />
          </a>
        )}
        <div className="grid grid-cols-2 gap-3 content-start">
          <div className="col-span-2"><Nilai label="Temuan">{x.uraian}</Nilai></div>
          <Nilai label="Kategori">{x.kategori ?? "—"}</Nilai>
          <Nilai label="Ditemukan">{tglAman(x.ditemukan)}</Nilai>
          <Nilai label="Status">{x.status}{x.liga ? ` · LIGA ${x.liga}` : ""}</Nilai>
          <Nilai label="Penerima">{x.penerima ?? "—"}</Nilai>
          <Nilai label="Lokasi">{x.lokasi ?? "—"}</Nilai>
          <Nilai label="Paket gerebek">{x.paket ?? "—"}</Nilai>
        </div>
      </div>
      {x.lat !== null && x.lng !== null && (
        <a href={`https://www.google.com/maps?q=${x.lat},${x.lng}`} target="_blank" rel="noreferrer"
          className="flex w-fit items-center gap-1 text-xs font-semibold text-navy-600 hover:text-navy-500">
          <MapPin size={12} /> {x.lat}, {x.lng}
        </a>
      )}
    </ModalShell>
  );
}
