"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, Send, Trophy, TriangleAlert } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { fetchAllRows } from "@/lib/supabasePaginate";
import { canSeeAllUnits, type CurrentUser } from "@/lib/roles";
import { BTN_PRIMARY, CARD, CHIP, CHIP_OFF, CHIP_ON, FIELD } from "@/app/admin/_ui";
import { KotakCari } from "@/app/admin/_kit/Field";
import { tglAman } from "@/app/admin/_components/KepalaUrut";
import TugaskanTemuanModal from "@/app/admin/_components/TugaskanTemuanModal";
import { JENIS_TEMUAN, STATUS_TEMUAN, useTemuanPenyulang, type TemuanGabung } from "../_hooks/useTemuanPenyulang";
import TeruskanLigaModal from "./TeruskanLigaModal";
import DetailTemuanGabung from "./DetailTemuanGabung";
import PanelSegmen from "./PanelSegmen";

/**
 * Tab "Temuan per Penyulang" (7 Des 2026): semua temuan satu penyulang di satu
 * tabel — untuk gerebek saat pemadaman. Tugaskan (fungsi tugaskan tiap
 * sumber) atau Teruskan ke LIGA (menu LIGA, regu ULP lain).
 */

const PAGE_SIZE = 20;
const TH = "px-3 py-2.5 text-left text-[11px] font-semibold text-ink-soft border-b border-line whitespace-nowrap";
const TD = "px-3 py-2.5 border-b border-line align-top";
const LABEL_JENIS: Record<string, string> = { JTM: "JTM", JTR: "JTR", GARDU: "Gardu", ROW: "ROW" };
const NADA_STATUS: Record<string, string> = {
  "Belum ditugaskan": "bg-red-50 text-red-700 border-red-200",
  Ditugaskan: "bg-sky-50 text-sky-700 border-sky-200",
  Selesai: "bg-green-50 text-green-700 border-green-200",
};

interface Props {
  user: CurrentUser;
  /** ULP global halaman (UP3); "" = semua. */
  filterUlp: string;
}

export default function TemuanPenyulangTab({ user, filterUlp }: Props) {
  const oleh = user.name ?? user.email ?? "";
  const semuaUnit = canSeeAllUnits(user.role);
  const [daftarPeny, setDaftarPeny] = useState<{ penyulang: string; ulp: string }[]>([]);
  const [pilihPeny, setPilihPeny] = useState("");
  const [halaman, setHalaman] = useState(1);
  const [pilih, setPilih] = useState<Set<string>>(new Set());
  const [modal, setModal] = useState<"tugaskan" | "liga" | null>(null);
  const [detail, setDetail] = useState<TemuanGabung | null>(null);

  const ulpSaring = semuaUnit ? filterUlp : (user.unit ?? "");
  useEffect(() => {
    let hidup = true;
    fetchAllRows<{ penyulang: string; ulp: string }>(() => {
      const q = supabaseBrowser.from("penyulang_ref").select("penyulang,ulp").order("penyulang").order("ulp");
      return ulpSaring ? q.ilike("ulp", ulpSaring) : q;
    }).then((d) => { if (hidup) setDaftarPeny(d); }, () => {});
    return () => { hidup = false; };
  }, [ulpSaring]);

  const [peny, ulp] = pilihPeny ? pilihPeny.split("|") : ["", ""];
  const o = useTemuanPenyulang(ulp.toUpperCase(), peny, oleh);

  const total = Math.max(1, Math.ceil(o.baris.length / PAGE_SIZE));
  const hal = Math.min(halaman, total);
  const tampil = o.baris.slice((hal - 1) * PAGE_SIZE, hal * PAGE_SIZE);
  const dipilih = o.baris.filter((x) => pilih.has(x.kunci));
  const bisaTugaskan = dipilih.filter((x) => x.status === "Belum ditugaskan");
  const bisaLiga = dipilih.filter((x) => x.status !== "Selesai");
  const semuaHalIni = tampil.length > 0 && tampil.every((x) => pilih.has(x.kunci));
  const balik = (ks: string[], nyala: boolean) =>
    setPilih((p) => { const n = new Set(p); ks.forEach((k) => (nyala ? n.add(k) : n.delete(k))); return n; });
  const namaSegmen = new Map(o.segmen.map((g) => [g.id, g.nama]));
  const ubahStatus = (s: (typeof STATUS_TEMUAN)[number]) =>
    o.setStatus((p) => { const n = new Set(p); if (n.has(s)) n.delete(s); else n.add(s); return n; });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={pilihPeny}
          onChange={(e) => { setPilihPeny(e.target.value); setPilih(new Set()); setHalaman(1); }}
          aria-label="Penyulang"
          className={`${FIELD} min-w-60`}
        >
          <option value="">{daftarPeny.length ? "Pilih penyulang…" : "Memuat penyulang…"}</option>
          {daftarPeny.map((p) => (
            <option key={`${p.penyulang}|${p.ulp}`} value={`${p.penyulang}|${p.ulp}`}>
              {p.penyulang}{semuaUnit && !ulpSaring ? ` · ${p.ulp}` : ""}
            </option>
          ))}
        </select>
        {pilihPeny && <KotakCari nilai={o.cari} onUbah={(v) => { o.setCari(v); setHalaman(1); }} placeholder="Cari tiang / gardu / temuan / paket" lebar="w-[260px]" />}
        {dipilih.length > 0 && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <button onClick={() => setPilih(new Set())} className="text-xs font-semibold text-ink-soft hover:text-ink">Batal pilih ({dipilih.length})</button>
            <button onClick={() => setModal("tugaskan")} disabled={!bisaTugaskan.length} className={BTN_PRIMARY}
              title={bisaTugaskan.length ? "" : "Hanya temuan yang belum ditugaskan"}>
              <Send size={14} /> Tugaskan {bisaTugaskan.length}
            </button>
            <button onClick={() => setModal("liga")} disabled={!bisaLiga.length}
              className="inline-flex items-center gap-2 h-9 px-4 rounded-xl bg-amber-500 text-white text-[13px] font-semibold shadow-sm hover:bg-amber-600 disabled:opacity-40">
              <Trophy size={14} /> Teruskan {bisaLiga.length} ke LIGA
            </button>
          </div>
        )}
      </div>

      {!pilihPeny ? (
        <div className={`${CARD} border-dashed p-10 text-center text-sm text-ink-soft`}>
          Pilih penyulang untuk melihat semua temuannya — JTM, JTR, Gardu, dan ROW — dalam satu daftar.
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => o.setJenis("SEMUA")} className={`${CHIP} ${o.jenis === "SEMUA" ? CHIP_ON : CHIP_OFF}`}>Semua jenis</button>
            {JENIS_TEMUAN.map((j) => (
              <button key={j} onClick={() => { o.setJenis(j); setHalaman(1); }} className={`${CHIP} ${o.jenis === j ? CHIP_ON : CHIP_OFF}`}>
                {LABEL_JENIS[j]} <span className="opacity-70">{o.loading ? "" : (o.hitungJenis[j] ?? 0)}</span>
              </button>
            ))}
            <span className="w-px h-5 bg-line mx-1" />
            {STATUS_TEMUAN.map((s) => (
              <button key={s} onClick={() => { ubahStatus(s); setHalaman(1); }} className={`${CHIP} ${o.status.has(s) ? CHIP_ON : CHIP_OFF}`}>
                {s} <span className="opacity-70">{o.loading ? "" : (o.hitungStatus[s] ?? 0)}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-col xl:flex-row gap-3 items-start">
          {!o.loading && !o.galat && (
            <PanelSegmen segmen={o.segmen} hitung={o.hitungSegmen} pilih={o.pilihSegmen}
              onUbah={(n) => { o.setPilihSegmen(n); setHalaman(1); }} />
          )}
          <div className="flex-1 min-w-0 w-full">
          {o.loading ? (
            <div className={`${CARD} p-8 flex items-center justify-center gap-2 text-sm text-ink-soft`}><Loader2 size={16} className="animate-spin" /> Memuat temuan…</div>
          ) : o.galat ? (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm">
              <TriangleAlert size={17} className="mt-0.5 shrink-0 text-amber-600" />
              <div>
                <p className="font-semibold text-amber-800">Temuan gagal dimuat</p>
                <p className="mt-0.5 text-amber-700">{o.galat} — kosongnya tabel bukan berarti tidak ada temuan.</p>
                <button onClick={o.muat} className="mt-2 font-semibold text-navy-600 hover:text-navy-500">Muat ulang</button>
              </div>
            </div>
          ) : o.baris.length === 0 ? (
            <p className={`${CARD} p-8 text-center text-sm text-ink-soft`}>Tidak ada temuan dengan saringan ini.</p>
          ) : (
            <div className={`${CARD} overflow-hidden`}>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead className="bg-surface">
                    <tr>
                      <th className={`${TH} w-8`}>
                        <input type="checkbox" aria-label="Pilih semua di halaman ini" className="w-4 h-4 accent-navy-600"
                          checked={semuaHalIni} onChange={(e) => balik(tampil.map((x) => x.kunci), e.target.checked)} />
                      </th>
                      <th className={TH}>Jenis</th>
                      <th className={TH}>Segmen</th>
                      <th className={TH}>Tiang / Gardu</th>
                      <th className={TH}>Temuan</th>
                      <th className={TH}>Kategori</th>
                      <th className={TH}>Ditemukan</th>
                      <th className={TH}>Asal</th>
                      <th className={TH}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tampil.map((x) => (
                      <tr key={x.kunci} onClick={() => setDetail(x)} className="cursor-pointer hover:bg-navy-50/60 transition-colors">
                        <td className={TD} onClick={(e) => e.stopPropagation()}>
                          <input type="checkbox" aria-label="Pilih temuan" className="w-4 h-4 accent-navy-600"
                            checked={pilih.has(x.kunci)} onChange={(e) => balik([x.kunci], e.target.checked)} />
                        </td>
                        <td className={TD}>
                          <span className="px-2 py-0.5 rounded-md bg-navy-50 border border-navy-200 text-[11px] font-bold text-navy-700">{LABEL_JENIS[x.jenis]}</span>
                        </td>
                        <td className={`${TD} text-xs text-ink-soft max-w-48`}>
                          <p className="line-clamp-2">{x.segmenId ? (namaSegmen.get(x.segmenId) ?? "—") : <span className="text-ink-muted">—</span>}</p>
                        </td>
                        <td className={`${TD} font-semibold text-ink whitespace-nowrap`}>{x.objek}</td>
                        <td className={`${TD} text-xs max-w-72`}>
                          <p className="line-clamp-2 text-ink">{x.uraian}</p>
                          {x.paket && <p className="text-[11px] text-ink-muted">Paket: {x.paket}</p>}
                        </td>
                        <td className={`${TD} text-xs text-ink-soft whitespace-nowrap`}>{x.kategori ?? "—"}</td>
                        <td className={`${TD} text-xs text-ink-soft whitespace-nowrap`}>{tglAman(x.ditemukan)}</td>
                        <td className={`${TD} text-xs text-ink-soft whitespace-nowrap`}>{x.label}</td>
                        <td className={TD}>
                          <div className="flex flex-wrap items-center gap-1">
                            <span className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-semibold whitespace-nowrap ${NADA_STATUS[x.status]}`}>{x.status}</span>
                            {x.liga && <span className="inline-block px-2 py-0.5 rounded-full border border-amber-300 bg-amber-50 text-[10px] font-bold text-amber-800">LIGA · {x.liga}</span>}
                          </div>
                          {x.penerima && <p className="mt-0.5 text-[11px] text-ink-muted">{x.penerima}</p>}
                        </td>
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
          </div>
          </div>
        </>
      )}

      {modal === "tugaskan" && (
        <TugaskanTemuanModal
          daftar={bisaTugaskan.map((x) => ({ kunci: x.kunci, judul: `${LABEL_JENIS[x.jenis]} ${x.objek}`, keterangan: x.uraian }))}
          regu={{ ulp: ulp || null }}
          denganPaket
          keterangan={
            <p className="text-xs text-ink-soft">
              Tiap temuan ditugaskan lewat jalurnya sendiri (Temuan JTM/JTR, Pemeliharaan Gardu, Inspeksi Jaringan/Pohon) dan masuk HP eksekutornya.
              Temuan gardu ke HARGAR tetap lewat “Jadikan WO” di Pemeliharaan Gardu.
            </p>
          }
          onTutup={() => setModal(null)}
          tugaskan={(p) => o.tugaskan(bisaTugaskan, { ...p, paket: p.paket ?? "" })}
          onSelesai={() => setPilih(new Set())}
        />
      )}
      {modal === "liga" && (
        <TeruskanLigaModal
          pilih={bisaLiga}
          onTutup={() => { setModal(null); setPilih(new Set()); }}
          teruskan={o.teruskanLiga}
        />
      )}
      {detail && <DetailTemuanGabung x={detail} onTutup={() => setDetail(null)} />}
    </div>
  );
}
