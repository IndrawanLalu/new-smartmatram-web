"use client";

import { useEffect, useState } from "react";
import { FIELD } from "@/app/admin/_ui";
import { supabaseBrowser } from "@/lib/supabase-browser";

/**
 * Buat Tugas: tiang JTM / gardu terdekat dari titik, HANYA penyulang tugas
 * (`terdekat_penyulang`, scripts/harjar-tugas-foto-tiang.sql) — seperti
 * PilihTerdekat di koreksi pekerjaan. Tidak wajib.
 */

const RADIUS_M = 200;

export interface TiangTerpilih {
  tiangId: string | null;
  gardu: string | null;
  /** Teks untuk Lokasi bila masih kosong. */
  label: string;
}

interface Pilihan extends TiangTerpilih {
  kunci: string;
  teks: string;
}

interface Props {
  lat: number | null;
  lng: number | null;
  penyulang: string;
  kunci: string;
  onPilih: (p: TiangTerpilih | null) => void;
}

const meter = (m: number) => `${Math.round(m)} m`;

/** "lintang, bujur" → angka; selain itu null. */
export const bacaTitik = (s: string): { lat: number; lng: number } | null => {
  const m = s.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
};

export default function PilihTiangTugas({ lat, lng, penyulang, kunci, onPilih }: Props) {
  const [pilihan, setPilihan] = useState<Pilihan[] | null>(null);
  const siap = lat !== null && lng !== null && !!penyulang;

  useEffect(() => {
    if (lat === null || lng === null || !penyulang) return;
    let hidup = true;
    // Ketik titik → tunggu sebentar supaya tidak memanggil server tiap huruf.
    const jeda = setTimeout(() => {
      setPilihan(null);
      supabaseBrowser
        .rpc("terdekat_penyulang", { p_lat: lat, p_lng: lng, p_penyulang: penyulang, p_radius_m: RADIUS_M })
        .then(({ data, error }) => {
          if (!hidup) return;
          if (error || !data) { setPilihan([]); return; }
          const d = data as {
            jtm: { tiang_id: string; kode: string; segmen: string | null; jarak: number }[];
            gardu: { kode: string; jarak: number }[];
          };
          setPilihan([
            ...d.jtm.map((t) => ({
              kunci: `t|${t.tiang_id}`,
              teks: `Tiang ${t.kode}${t.segmen ? ` · ${t.segmen}` : ""} · ${meter(t.jarak)}`,
              label: `Tiang ${t.kode}${t.segmen ? ` (${t.segmen})` : ""}`,
              tiangId: t.tiang_id, gardu: null,
            })),
            ...d.gardu.map((g) => ({
              kunci: `g|${g.kode}`,
              teks: `Gardu ${g.kode} · ${meter(g.jarak)}`,
              label: `Gardu ${g.kode}`,
              tiangId: null, gardu: g.kode,
            })),
          ]);
        });
    }, 400);
    return () => { hidup = false; clearTimeout(jeda); };
  }, [lat, lng, penyulang]);

  const daftar = siap ? pilihan : [];

  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold text-ink-soft">Tiang / gardu terdekat (tidak wajib)</span>
      <select
        value={kunci}
        disabled={!siap || daftar === null}
        onChange={(e) => onPilih(daftar?.find((x) => x.kunci === e.target.value) ?? null)}
        className={FIELD}
      >
        <option value="">Tidak dipilih</option>
        {daftar?.map((p) => <option key={p.kunci} value={p.kunci}>{p.teks}</option>)}
      </select>
      <span className="text-[11px] text-ink-soft">
        {!penyulang
          ? "Pilih penyulang dulu."
          : lat === null
            ? "Isi titik dulu — daftar tiang muncul sendiri."
            : daftar === null
              ? `Mencari tiang ${penyulang} dalam ${RADIUS_M} m…`
              : daftar.length === 0
                ? `Tidak ada tiang JTM atau gardu ${penyulang} dalam ${RADIUS_M} m.`
                : `Hanya tiang & gardu ${penyulang}.`}
      </span>
    </label>
  );
}
