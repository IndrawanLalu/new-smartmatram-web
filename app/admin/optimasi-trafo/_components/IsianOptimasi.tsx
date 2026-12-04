"use client";

import { EYEBROW, FIELD } from "@/app/admin/_ui";
import type { AlasanRef, KoreksiOptimasi } from "../_hooks/useOptimasiTrafo";

/**
 * Isian inti pekerjaan optimasi — dipakai bersama oleh Koreksi dan
 * Input di luar WO, supaya dua formulir itu tidak pernah berbeda isian.
 */

const ULP = ["AMPENAN", "CAKRANEGARA", "GERUNG", "TANJUNG"];

/** Nilai mentah formulir (teks, sebagaimana diketik). */
export interface NilaiIsian {
  kvaLama: string;
  kvaBaru: string;
  noSeriLama: string;
  seriLamaTakTerbaca: boolean;
  noSeriBaru: string;
  merkBaru: string;
  tahunBaru: string;
  asal: KoreksiOptimasi["asal"];
  asalKode: string;
  asalUlp: string;
  tujuan: KoreksiOptimasi["tujuan"];
  tujuanKode: string;
  tujuanUlp: string;
  alasan: string;
  tglOperasi: string;
  catatan: string;
}

export const keIsian = (v: NilaiIsian): KoreksiOptimasi => ({
  kvaLama: Number(v.kvaLama),
  kvaBaru: Number(v.kvaBaru),
  noSeriLama: v.seriLamaTakTerbaca ? null : v.noSeriLama.trim() || null,
  seriLamaTakTerbaca: v.seriLamaTakTerbaca,
  noSeriBaru: v.noSeriBaru.trim(),
  merkBaru: v.merkBaru.trim() || null,
  tahunBaru: v.tahunBaru ? Number(v.tahunBaru) : null,
  asal: v.asal,
  asalKode: v.asal === "GARDU" ? v.asalKode.trim().toUpperCase() : null,
  asalUlp: v.asal === "GARDU" ? v.asalUlp : null,
  tujuan: v.tujuan,
  tujuanKode: v.tujuan === "GARDU" ? v.tujuanKode.trim().toUpperCase() : null,
  tujuanUlp: v.tujuan === "GARDU" ? v.tujuanUlp : null,
  alasan: v.alasan,
  tglOperasi: v.tglOperasi,
  catatan: v.catatan.trim() || null,
});

export function Kolom({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold text-ink-soft">{label}</span>
      {children}
    </label>
  );
}

interface Props {
  v: NilaiIsian;
  ubah: (p: Partial<NilaiIsian>) => void;
  pilihanAlasan: AlasanRef[];
  /** Batas tanggal pekerjaan (YYYY-MM-DD) — hanya untuk input baru. */
  tglMin?: string;
  tglMax?: string;
  keteranganTgl?: string;
}

export default function IsianOptimasi({ v, ubah, pilihanAlasan, tglMin, tglMax, keteranganTgl }: Props) {
  return (
    <>
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="flex flex-col gap-3">
          <p className={EYEBROW}>Trafo lama</p>
          <Kolom label="kVA">
            <input type="number" min={1} required value={v.kvaLama} onChange={(e) => ubah({ kvaLama: e.target.value })} className={FIELD} />
          </Kolom>
          <Kolom label="No. seri">
            <input
              value={v.noSeriLama}
              disabled={v.seriLamaTakTerbaca}
              required={!v.seriLamaTakTerbaca}
              onChange={(e) => ubah({ noSeriLama: e.target.value })}
              className={`${FIELD} font-mono disabled:bg-surface`}
            />
          </Kolom>
          <label className="flex items-center gap-2 text-xs text-ink-soft">
            <input
              type="checkbox"
              checked={v.seriLamaTakTerbaca}
              onChange={(e) => ubah({ seriLamaTakTerbaca: e.target.checked, noSeriLama: e.target.checked ? "" : v.noSeriLama })}
            />
            Papan nama tidak terbaca
          </label>
        </div>

        <div className="flex flex-col gap-3">
          <p className={EYEBROW}>Trafo baru</p>
          <Kolom label="kVA">
            <input type="number" min={1} required value={v.kvaBaru} onChange={(e) => ubah({ kvaBaru: e.target.value })} className={FIELD} />
          </Kolom>
          <Kolom label="No. seri">
            <input required value={v.noSeriBaru} onChange={(e) => ubah({ noSeriBaru: e.target.value })} className={`${FIELD} font-mono`} />
          </Kolom>
          <div className="grid grid-cols-[1fr_100px] gap-2">
            <Kolom label="Merk">
              <input value={v.merkBaru} onChange={(e) => ubah({ merkBaru: e.target.value })} className={FIELD} />
            </Kolom>
            <Kolom label="Tahun">
              <input
                inputMode="numeric"
                value={v.tahunBaru}
                onChange={(e) => ubah({ tahunBaru: e.target.value.replace(/\D/g, "").slice(0, 4) })}
                className={FIELD}
              />
            </Kolom>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="flex flex-col gap-2">
          <p className={EYEBROW}>Trafo baru berasal dari</p>
          <select value={v.asal} onChange={(e) => ubah({ asal: e.target.value as NilaiIsian["asal"] })} className={FIELD}>
            <option value="GUDANG">Gudang</option>
            <option value="GARDU">Gardu lain</option>
          </select>
          {v.asal === "GARDU" && (
            <div className="grid grid-cols-2 gap-2">
              <input required placeholder="Kode gardu" value={v.asalKode} onChange={(e) => ubah({ asalKode: e.target.value })} className={FIELD} />
              <select value={v.asalUlp} onChange={(e) => ubah({ asalUlp: e.target.value })} className={FIELD}>
                {ULP.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <p className={EYEBROW}>Trafo lama dibawa ke</p>
          <select value={v.tujuan} onChange={(e) => ubah({ tujuan: e.target.value as NilaiIsian["tujuan"] })} className={FIELD}>
            <option value="GUDANG">Gudang</option>
            <option value="GARDU">Gardu lain</option>
            <option value="PERBAIKAN">Perbaikan</option>
          </select>
          {v.tujuan === "GARDU" && (
            <div className="grid grid-cols-2 gap-2">
              <input required placeholder="Kode gardu" value={v.tujuanKode} onChange={(e) => ubah({ tujuanKode: e.target.value })} className={FIELD} />
              <select value={v.tujuanUlp} onChange={(e) => ubah({ tujuanUlp: e.target.value })} className={FIELD}>
                {ULP.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
          )}
        </div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Kolom label="Alasan">
          <select required value={v.alasan} onChange={(e) => ubah({ alasan: e.target.value })} className={FIELD}>
            {!v.alasan && <option value="">— pilih alasan —</option>}
            {pilihanAlasan.map((a) => <option key={a.kode} value={a.kode}>{a.label}</option>)}
          </select>
        </Kolom>
        <Kolom label="Tanggal pekerjaan">
          <input
            type="date"
            required
            min={tglMin}
            max={tglMax}
            value={v.tglOperasi}
            onChange={(e) => ubah({ tglOperasi: e.target.value })}
            className={FIELD}
          />
          {keteranganTgl && <span className="text-[11px] text-ink-muted">{keteranganTgl}</span>}
        </Kolom>
      </section>

      <Kolom label="Catatan">
        <textarea
          rows={2}
          value={v.catatan}
          onChange={(e) => ubah({ catatan: e.target.value })}
          className="rounded-xl border border-line bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-500/15"
        />
      </Kolom>
    </>
  );
}
