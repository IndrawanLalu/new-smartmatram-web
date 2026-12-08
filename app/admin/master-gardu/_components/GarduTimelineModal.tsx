"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { X, Zap, Wrench, AlertTriangle, CheckCircle2, FileText, History, ClipboardCheck, ExternalLink } from "lucide-react";
import { CHIP, CHIP_OFF, CHIP_ON } from "@/app/admin/_ui";
import { useGarduTimeline, type GarduMasterState, type TimelineEvent } from "@/app/admin/_hooks/useGarduStatus";
import DataGarduPanel from "./DataGarduPanel";
import { detectAnomali, type AnomalySettings } from "@/lib/anomaliGardu";
import { HIGH_TEMP_C, OVERLOAD_PCT } from "@/lib/garduAmbang";
import type { JurusanData } from "@/lib/garduAmbang";

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(s: string) {
  const [y, m, d] = s.split("-");
  return `${d}-${m}-${y}`;
}

function pctCls(pct: number) {
  if (pct >= OVERLOAD_PCT) return "text-red-600 font-bold";
  if (pct >= 60)           return "text-amber-600 font-semibold";
  return "text-green-700 font-semibold";
}

function BebanBar({ pct }: { pct: number }) {
  const barCls = pct >= OVERLOAD_PCT ? "bg-red-500" : pct >= 60 ? "bg-amber-500" : "bg-green-500";
  return (
    <div className="flex items-center gap-2">
      <div className="w-28 bg-surface rounded-full h-1.5">
        <div className={`h-1.5 rounded-full ${barCls}`} style={{ width: `${Math.min(pct, 100)}%` }} />
      </div>
      <span className={`text-sm font-bold ${pctCls(pct)}`}>{Math.round(pct)}%</span>
    </div>
  );
}

function DataItem({ label, value, cls }: { label: string; value: React.ReactNode; cls?: string }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wide text-ink-muted mb-1">{label}</p>
      <div className={`text-sm font-mono ${cls ?? "text-ink-soft"}`}>{value}</div>
    </div>
  );
}

// ── Props ─────────────────────────────────────────────────────────────────────

interface Props {
  gardu: GarduMasterState | null;
  onClose: () => void;
  settings: AnomalySettings;
}

// ── Event Cards ───────────────────────────────────────────────────────────────

function PengukuranCard({ ev, settings }: {
  ev: Extract<TimelineEvent, { type: "pengukuran" }>;
  settings: AnomalySettings;
}) {
  const anomali = detectAnomali(ev, settings);
  const highTemp = ev.suhu_trafo > HIGH_TEMP_C;
  const hasTeg = ev.total_teg_rn || ev.total_teg_sn || ev.total_teg_tn;
  const perjurusanEntries = Object.entries(
    (ev.perjurusan ?? {}) as Record<string, JurusanData>
  ).filter(([, jur]) => jur?.arus);

  return (
    <div className="relative pl-8">
      <div className="absolute left-0 top-3 w-6 h-6 rounded-full bg-navy-50 border-2 border-navy-500 flex items-center justify-center">
        <Zap size={11} className="text-accent-deep" />
      </div>

      <div className="bg-white rounded-xl border border-line p-4">
        {/* Card header */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <span className="text-xs px-2 py-0.5 rounded-full bg-navy-50 text-accent-deep border border-navy-300 font-medium">
              Pengukuran
            </span>
            <span className="text-sm font-semibold text-ink">{fmtDate(ev.date)}</span>
            {ev.petugas_nama && (
              <span className="text-xs text-ink-muted">· {ev.petugas_nama}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {anomali.isAnomali && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-red-50 text-red-600 border border-red-200 font-semibold">
                Anomali
              </span>
            )}
            {ev.wo_sent_at && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-navy-50 text-navy-600 border border-navy-200 font-semibold">
                WO
              </span>
            )}
            {ev.jenis_pemeliharaan && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 font-medium truncate max-w-28">
                {ev.jenis_pemeliharaan}
              </span>
            )}
          </div>
        </div>

        {/* Main data grid — side by side */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {/* Beban */}
          <div className="col-span-2 md:col-span-1">
            <p className="text-[10px] uppercase tracking-wide text-ink-muted mb-1.5">% Beban</p>
            <BebanBar pct={ev.persen_beban} />
            <p className="text-xs text-ink-muted mt-1">{Math.round(ev.beban_kva)} kVA terpakai</p>
          </div>

          {/* Suhu */}
          <DataItem
            label="Suhu Trafo"
            value={<>{ev.suhu_trafo}°C{highTemp && " ⚠"}</>}
            cls={highTemp ? "text-amber-600 font-bold" : "text-ink-soft"}
          />

          {/* Arus total */}
          <DataItem
            label="Arus R / S / T / N (A)"
            value={`${Math.round(ev.total_arus_r)} / ${Math.round(ev.total_arus_s)} / ${Math.round(ev.total_arus_t)} / ${Math.round(ev.total_arus_n)}`}
          />

          {/* Tegangan */}
          {hasTeg ? (
            <DataItem
              label="Tegangan R / S / T (V)"
              value={`${ev.total_teg_rn ?? "—"} / ${ev.total_teg_sn ?? "—"} / ${ev.total_teg_tn ?? "—"}`}
            />
          ) : (
            <DataItem label="Tegangan" value="Tidak diukur" cls="text-ink-muted" />
          )}
        </div>

        {/* Perjurusan table */}
        {perjurusanEntries.length > 0 && (
          <div className="mt-4 border-t border-line pt-3">
            <p className="text-[10px] uppercase tracking-wide text-ink-muted mb-2">Data Perjurusan</p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-ink-muted">
                    <th className="text-left pr-4 pb-1 font-medium">Jurusan</th>
                    <th className="text-center px-3 pb-1 font-medium">R (A)</th>
                    <th className="text-center px-3 pb-1 font-medium">S (A)</th>
                    <th className="text-center px-3 pb-1 font-medium">T (A)</th>
                    <th className="text-center px-3 pb-1 font-medium">N (A)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/50">
                  {perjurusanEntries.map(([nama, jur]) => (
                    <tr key={nama}>
                      <td className="pr-4 py-1.5 font-semibold text-ink">{nama}</td>
                      <td className="text-center px-3 py-1.5 font-mono text-ink-soft">{Math.round(jur.arus?.R ?? 0)}</td>
                      <td className="text-center px-3 py-1.5 font-mono text-ink-soft">{Math.round(jur.arus?.S ?? 0)}</td>
                      <td className="text-center px-3 py-1.5 font-mono text-ink-soft">{Math.round(jur.arus?.T ?? 0)}</td>
                      <td className="text-center px-3 py-1.5 font-mono text-ink-soft">{Math.round(jur.arus?.N ?? 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Anomali reasons */}
        {anomali.reasons.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1">
            {anomali.reasons.map((r, i) => (
              <span key={i} className="text-[10px] px-1.5 py-0.5 rounded bg-red-50 border border-red-200 text-red-700">
                {r}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function PenyeimbanganCard({ ev }: { ev: Extract<TimelineEvent, { type: "penyeimbangan" }> }) {
  const delta = ev.beban_pct_after - ev.beban_pct_before;
  const improved = delta < 0;

  return (
    <div className="relative pl-8">
      <div className="absolute left-0 top-3 w-6 h-6 rounded-full bg-blue-50 border-2 border-blue-200 flex items-center justify-center">
        <Wrench size={11} className="text-blue-700" />
      </div>

      <div className="bg-white rounded-xl border border-blue-200 p-4">
        {/* Card header */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <span className="text-xs px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-medium">
              Penyeimbangan
            </span>
            <span className="text-sm font-semibold text-ink">{fmtDate(ev.date)}</span>
            {ev.petugas_penyeimbang && (
              <span className="text-xs text-ink-muted">· {ev.petugas_penyeimbang}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {improved ? (
              <CheckCircle2 size={14} className="text-green-700" />
            ) : (
              <AlertTriangle size={14} className="text-amber-600" />
            )}
            {ev.jenis_pemeliharaan && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 font-medium truncate max-w-28">
                {ev.jenis_pemeliharaan}
              </span>
            )}
          </div>
        </div>

        {/* Sebelum / Sesudah — side by side */}
        <div className="grid grid-cols-2 gap-6">
          <div>
            <p className="text-[10px] uppercase tracking-wide text-ink-muted mb-2">Sebelum</p>
            <div className="space-y-2">
              <div>
                <BebanBar pct={ev.beban_pct_before} />
              </div>
              <p className="text-xs font-mono text-ink-soft">
                Arus: {Math.round(ev.arus_r_before)}/{Math.round(ev.arus_s_before)}/{Math.round(ev.arus_t_before)} A
              </p>
            </div>
          </div>

          <div>
            <p className="text-[10px] uppercase tracking-wide text-ink-muted mb-2">
              Sesudah
              <span className={`ml-2 font-semibold ${improved ? "text-green-700" : "text-red-600"}`}>
                ({improved ? "" : "+"}{Math.round(delta)}%)
              </span>
            </p>
            <div className="space-y-2">
              <div>
                <BebanBar pct={ev.beban_pct_after} />
              </div>
              <p className="text-xs font-mono text-ink-soft">
                Arus: {Math.round(ev.arus_r_after)}/{Math.round(ev.arus_s_after)}/{Math.round(ev.arus_t_after)} A
              </p>
            </div>
          </div>
        </div>

        {ev.catatan && (
          <div className="mt-3 bg-white rounded-lg px-3 py-2 text-xs text-ink-soft">
            <span className="text-ink-muted mr-1">Catatan:</span>{ev.catatan}
          </div>
        )}
      </div>
    </div>
  );
}

function PemeliharaanCard({ ev, kode }: { ev: Extract<TimelineEvent, { type: "pemeliharaan" }>; kode: string }) {
  const regu = [ev.regu_1, ev.regu_2].filter(Boolean).join(" & ") || ev.petugas_nama;
  return (
    <div className="relative pl-8">
      <div className="absolute left-0 top-3 w-6 h-6 rounded-full bg-emerald-50 border-2 border-emerald-500 flex items-center justify-center">
        <ClipboardCheck size={11} className="text-emerald-700" />
      </div>
      <div className="bg-white rounded-xl border border-line p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium">
              Pemeliharaan Gardu
            </span>
            <span className="text-sm font-semibold text-ink">{ev.date ? fmtDate(ev.date) : "—"}</span>
            <span className="text-xs text-ink-soft">{ev.status}</span>
          </div>
          <Link
            href={`/admin/hargardu?gardu=${encodeURIComponent(kode)}&detail=${ev.id}`}
            target="_blank"
            className="inline-flex items-center gap-1 text-xs font-semibold text-navy-600 hover:text-navy-500"
          >
            Buka rincian pemeliharaan <ExternalLink size={12} />
          </Link>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
          <DataItem label="Regu" value={regu ?? "—"} />
          <DataItem
            label="Item tidak normal"
            value={ev.item_tidak_normal}
            cls={ev.item_tidak_normal > 0 ? "text-red-600 font-bold" : "text-green-700 font-semibold"}
          />
          <DataItem label="Foto" value={ev.jumlah_foto} />
          {ev.sumber && <DataItem label="Sumber" value={ev.sumber} />}
        </div>
        {ev.catatan_perbaikan && (
          <div className="mt-3 bg-surface rounded-lg px-3 py-2 text-xs text-ink-soft">
            <span className="text-ink-muted mr-1">Catatan:</span>{ev.catatan_perbaikan}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Main Modal ────────────────────────────────────────────────────────────────

export default function GarduTimelineModal({ gardu, onClose, settings }: Props) {
  const { events, loading } = useGarduTimeline(gardu?.kode ?? null);
  const [tab, setTab] = useState<"data" | "history">("data");

  // Esc menutup — modal ini tidak memakai ModalShell karena punya kepala sendiri
  // yang cukup khas, tapi perilaku dasarnya tetap harus ada.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!gardu) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-line w-full max-w-6xl h-[92vh] flex flex-col shadow-2xl"
      >

        {/* Header */}
        <div className="flex items-start justify-between px-6 py-4 border-b border-line shrink-0">
          <div className="flex items-start gap-4">
            <div>
              <h2 className="text-lg font-bold text-ink">{gardu.kode}</h2>
              <p className="text-sm text-ink-soft mt-0.5">
                {gardu.penyulang ?? "—"}
                {gardu.kva_master !== null && ` · ${gardu.kva_master} kVA`}
              </p>
            </div>
            {gardu.alamat && (
              <div className="hidden md:block border-l border-line pl-4">
                <p className="text-[11px] uppercase tracking-wide font-medium text-ink-soft">Alamat</p>
                <p className="text-sm text-ink-soft mt-0.5 max-w-60">{gardu.alamat}</p>
              </div>
            )}
            <div className="hidden md:block border-l border-line pl-4">
              <p className="text-[11px] uppercase tracking-wide font-medium text-ink-soft">Kondisi Terkini</p>
              {gardu.persen_beban !== null ? (
                <p className={`text-sm font-bold mt-0.5 ${pctCls(gardu.persen_beban)}`}>
                  {Math.round(gardu.persen_beban)}%
                </p>
              ) : (
                <p className="text-sm font-semibold text-ink-soft mt-0.5">Belum diukur</p>
              )}
            </div>
          </div>
          <button onClick={onClose} className="text-ink-muted hover:text-ink transition-colors shrink-0">
            <X size={20} />
          </button>
        </div>

        {/* Tab */}
        <div className="flex items-center gap-1.5 px-6 py-2.5 border-b border-line shrink-0">
          <button
            onClick={() => setTab("data")}
            className={`${CHIP} ${tab === "data" ? CHIP_ON : CHIP_OFF}`}
          >
            <FileText className="w-3.5 h-3.5" /> Data Gardu
          </button>
          <button
            onClick={() => setTab("history")}
            className={`${CHIP} ${tab === "history" ? CHIP_ON : CHIP_OFF}`}
          >
            <History className="w-3.5 h-3.5" /> History
            {events.length > 0 && (
              <span className={`ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                tab === "history" ? "bg-white/25 text-white" : "bg-navy-50 text-navy-600"
              }`}>
                {events.length}
              </span>
            )}
          </button>
        </div>

        {/* Isi tab */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {tab === "data" && (
            <DataGarduPanel
              kode={gardu.kode}
              ulp={gardu.ulp}
              kvaPengukuran={gardu.kva_pengukuran}
            />
          )}

          {tab === "history" && (
          <>
          {loading && (
            <div className="flex items-center justify-center py-12 gap-2 text-ink-soft text-sm">
              <div className="w-5 h-5 border-4 border-line border-t-navy-600 rounded-full animate-spin" />
              Memuat riwayat...
            </div>
          )}

          {!loading && events.length === 0 && (
            <p className="text-center text-ink-muted py-12 text-sm">Belum ada riwayat untuk gardu ini.</p>
          )}

          {!loading && events.length > 0 && (
            <div className="relative space-y-4">
              <div className="absolute left-3 top-3 bottom-3 w-px bg-line" />
              {events.map((ev) =>
                ev.type === "pengukuran" ? (
                  <PengukuranCard key={`pg-${ev.id}`} ev={ev} settings={settings} />
                ) : ev.type === "pemeliharaan" ? (
                  <PemeliharaanCard key={`pm-${ev.id}`} ev={ev} kode={gardu.kode} />
                ) : (
                  <PenyeimbanganCard key={`ps-${ev.id}`} ev={ev} />
                )
              )}
            </div>
          )}
          </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-line shrink-0 text-xs text-ink-muted flex items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full border-2 border-navy-500 bg-navy-50" />
            Pengukuran ({events.filter(e => e.type === "pengukuran").length})
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full border-2 border-blue-200 bg-blue-50" />
            Penyeimbangan ({events.filter(e => e.type === "penyeimbangan").length})
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full border-2 border-emerald-500 bg-emerald-50" />
            Pemeliharaan ({events.filter(e => e.type === "pemeliharaan").length})
          </span>
          <span className="ml-auto">{events.length} event total</span>
        </div>
      </div>
    </div>
  );
}
