"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, Loader2 } from "lucide-react";
import { useCurrentUser } from "@/app/admin/_context/UserContext";
import { canSeeAllUnits } from "@/lib/roles";
import { susunDokumen } from "@/lib/sldCetak/susunLembar";
import { useSld } from "../../_hooks/useSld";
import { usePenandaJtm } from "../../_hooks/usePenandaJtm";
import { PILIHAN_LATAR, type Latar } from "../../_hooks/useLatarPeta";
import { useSectionSld } from "../_hooks/useSectionSld";
import Lembar, { VIEWBOX } from "@/lib/sldCetak/gambar/Lembar";
import { alatWeb } from "./alatWeb";

/**
 * Pratinjau web SLD bergambar peta (A3) — sebelum dijadikan PDF. Data dan
 * ringkasan SLD sama dengan Mode SLD di /peta (`useSld` → `lib/sld.ts`);
 * penataan label di `lib/sldCetak` (dipakai ulang oleh PDF nanti).
 */

const PERBESAR = [1, 1.5, 2, 3];
const PILIH =
  "border border-line rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:border-[#00897B] focus:ring-2 focus:ring-[#00897B]/20";

export default function SldCetak({ awal }: { awal: string | null }) {
  const user = useCurrentUser();
  const { ringkas, memuatDaftar, graf, gardu, memuat, muat } = useSld(canSeeAllUnits(user.role) ? null : user.unit);
  const penanda = usePenandaJtm();
  const [penyulang, setPenyulang] = useState(awal?.toUpperCase() ?? "");
  const [latar, setLatar] = useState<Latar>("pudar");
  const [perbesar, setPerbesar] = useState(1);

  useEffect(() => {
    if (penyulang) void muat(penyulang);
  }, [penyulang, muat]);

  const daftar = useMemo(() => ringkas.filter((r) => r.tiang > 0), [ringkas]);
  const ulp = daftar.find((r) => r.penyulang === penyulang)?.ulp ?? user.unit ?? null;
  const g = graf.get(penyulang);
  const section = useSectionSld(penyulang, ulp);
  const dok = useMemo(
    () => (g && section ? susunDokumen(g, gardu, new Map([...penanda.values()].map((p) => [p.kode, p.label])), section) : null),
    [g, gardu, penanda, section],
  );
  const utama = dok?.lembar[0].panel[0];
  const alat = alatWeb(latar);
  const tarik = utama?.label.filter((l) => l.tarik).length ?? 0;

  return (
    <div className="h-screen flex flex-col">
      <div className="shrink-0 flex flex-wrap items-center gap-3 px-4 py-3 bg-white border-b border-line">
        <Link href="/peta?mode=sld" className="inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink">
          <ArrowLeft size={15} /> Peta
        </Link>
        <h1 className="text-sm font-bold text-ink">SLD bergambar peta (pratinjau A3)</h1>
        <select value={penyulang} onChange={(e) => setPenyulang(e.target.value)} className={PILIH} disabled={memuatDaftar}>
          <option value="">{memuatDaftar ? "Memuat penyulang…" : "Pilih penyulang"}</option>
          {daftar.map((r) => (
            <option key={`${r.ulp}-${r.penyulang}`} value={r.penyulang}>
              {r.penyulang}{canSeeAllUnits(user.role) ? ` (${r.ulp})` : ""}
            </option>
          ))}
        </select>
        <select value={latar} onChange={(e) => setLatar(e.target.value as Latar)} className={PILIH}>
          {PILIHAN_LATAR.map((l) => <option key={l.kode} value={l.kode}>{l.label}</option>)}
        </select>
        <div className="flex items-center gap-1">
          {PERBESAR.map((p) => (
            <button
              key={p}
              onClick={() => setPerbesar(p)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${perbesar === p ? "bg-[#0B3A86] border-[#0B3A86] text-white" : "bg-white border-line text-ink-soft"}`}
            >
              {p * 100}%
            </button>
          ))}
        </div>
        {dok && (
          <a
            href={`/api/sld-pdf?penyulang=${encodeURIComponent(penyulang)}&latar=${latar}`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B3A86] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#071F4E]"
          >
            <Download size={14} /> Unduh PDF
          </a>
        )}
        {dok && utama && (
          <p className="text-xs text-ink-soft ml-auto">
            {utama.simbol.length} simbol · {utama.label.length - tarik} label menempel · {tarik} ditarik ·{" "}
            <span className={utama.detail.length ? "text-amber-700 font-semibold" : ""}>{utama.detail.length} Detail</span> ·{" "}
            {dok.lembar.length} lembar
          </p>
        )}
      </div>

      <div className="flex-1 overflow-auto bg-slate-200 p-6">
        {!penyulang && <p className="text-sm text-ink-soft">Pilih penyulang untuk melihat SLD-nya.</p>}
        {penyulang && (memuat.has(penyulang) || !dok) && (
          <p className="inline-flex items-center gap-2 text-sm text-ink-soft"><Loader2 size={15} className="animate-spin" /> Menyusun SLD…</p>
        )}
        {dok && (
          <div className="mx-auto space-y-6" style={{ width: `${perbesar * 100}%`, maxWidth: perbesar === 1 ? 1400 : undefined }}>
            {dok.lembar.map((l, i) => (
              <svg key={i} viewBox={VIEWBOX} className="w-full h-auto bg-white shadow-md">
                <Lembar a={alat} dok={dok} lembar={l} nomor={i + 1} ulp={ulp ?? "-"} latar={latar} penanda={penanda} />
              </svg>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
