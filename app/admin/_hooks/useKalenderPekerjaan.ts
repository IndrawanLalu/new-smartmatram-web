"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";

/**
 * Kalender pekerjaan per penyulang (rencana-kalender-pekerjaan.md). Satu
 * panggilan RPC; dikelompokkan di sini. Bentuk JSON-nya sama untuk semua jenis:
 *   perabasan  → perabasan_kalender (dirabas = DIVERIFIKASI, bulan mulai rabas)
 *   jtm/jtm2/jtr, igardu1/igardu2/hargardu → kalender_pekerjaan (dikerjakan =
 *   bulan DIKIRIM, sama Rekap Kinerja; objek gardu ber-id "ULP|KODE")
 * Usulan WO bulan terpilih = objek yang sudah lewat siklus ULP-nya (diatur
 * manual per ULP), tidak sedang dipegang WO, dan tidak dalam masa garansi.
 *
 * Satu baris = penyulang × SUMBER segmen. Jalur yang sama bisa tercatat dari
 * penitikan dan dari impor/tempelan; menjumlah km-nya membuat penyulang yang
 * sudah dirabas tampil 50%.
 */

export type KunciKalender = "perabasan" | "jtm" | "jtm2" | "jtr" | "igardu1" | "igardu2" | "hargardu";

export interface SegmenKalender {
  id: string;
  ulp: string;
  penyulang: string;
  nama: string;
  km: number | null;
  /** null = objek bukan segmen (gardu). */
  sumber: string | null;
  /** Jumlah tiang yang sudah dititik di segmen ini. */
  tiang: number;
  /** Panjang = angka ketikan, belum dari titik. */
  ketik: boolean;
  terakhir: string | null;
  terakhir_regu: string | null;
  /** Bulan (1–12) tahun terpilih objek ini dikerjakan (nama kunci JSON dari perabasan). */
  rabas: number[];
  /** Bulan WO tahun terpilih yang belum diverifikasi. */
  wo: number[];
  wo_aktif: string | null;
  garansi_sampai: string | null;
  /** Diturunkan di sini. */
  usulan: boolean;
}

export interface PenyulangKalender {
  kunci: string;
  ulp: string;
  penyulang: string;
  sumber: string | null;
  /** Penyulang ini juga punya segmen dari sumber lain. */
  campur: boolean;
  km: number;
  segmen: SegmenKalender[];
  /** % km yang dirabas per bulan (indeks 0 = Januari). */
  persen: number[];
  /** Ada segmen yang di-WO-kan di bulan itu tapi belum diverifikasi. */
  adaWo: boolean[];
  terakhir: string | null;
  usulan: SegmenKalender[];
  usulanKm: number;
}

/** Segmen tanpa titik yang sudah DIGANTIKAN segmen bertitik (padanan-segmen.sql). */
export interface Padanan {
  id: string;
  ulp: string;
  penyulang: string;
  nama: string;
  sumber: string;
  km: number | null;
  baru: string[];
  sejak: string;
  oleh: string | null;
}

interface Jawab {
  bulan_wo: string;
  /** Siklus bila ULP belum mengatur (perabasan_kalender belum mengirimnya → 2). */
  bawaan?: number;
  siklus: Record<string, number>;
  padanan: Padanan[];
  segmen: Omit<SegmenKalender, "usulan">[];
}

const angkaBulan = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7));
const bulat = (v: number) => Math.round(v * 100) / 100;

/** bulanWo = "YYYY-MM-01". */
export function useKalenderPekerjaan(jenis: KunciKalender, ulp: string, tahun: number, bulanWo: string) {
  const [nonce, setNonce] = useState(0);
  const kunci = `${jenis}|${ulp}|${tahun}|${bulanWo}`;
  // Jawaban dicap kunci permintaannya: ganti bulan → jawaban lama tidak
  // tampil sebagai usulan bulan yang baru.
  const [hasil, setHasil] = useState<{ kunci: string; jawab: Jawab | null; galat: string | null } | null>(null);

  useEffect(() => {
    let hidup = true;
    const arg = { p_ulp: ulp, p_tahun: tahun, p_bulan_wo: bulanWo };
    const panggil = jenis === "perabasan"
      ? supabaseBrowser.rpc("perabasan_kalender", arg)
      : supabaseBrowser.rpc("kalender_pekerjaan", { ...arg, p_kunci: jenis });
    panggil.then(({ data, error }) => {
      if (hidup) setHasil({ kunci, jawab: error ? null : (data as Jawab), galat: error?.message ?? null });
    });
    return () => { hidup = false; };
  }, [kunci, jenis, ulp, tahun, bulanWo, nonce]);

  const segar = hasil?.kunci === kunci ? hasil : null;
  const jawab = segar?.jawab ?? null;
  const galat = segar?.galat ?? null;

  const siklusUlp = useCallback((u: string) => jawab?.siklus[u] ?? jawab?.bawaan ?? 2, [jawab]);

  const penyulang = useMemo<PenyulangKalender[]>(() => {
    if (!jawab) return [];
    const tujuan = angkaBulan(jawab.bulan_wo);
    const kelompok = new Map<string, PenyulangKalender>();
    const sumberPenyulang = new Map<string, Set<string | null>>();
    for (const s0 of jawab.segmen) {
      const usulan = !s0.wo_aktif && !s0.garansi_sampai &&
        (!s0.terakhir || tujuan - angkaBulan(s0.terakhir) >= siklusUlp(s0.ulp));
      const s: SegmenKalender = { ...s0, km: s0.km === null ? null : Number(s0.km), usulan };
      const kp = `${s.ulp}|${s.penyulang}`;
      const k = `${kp}|${s.sumber}`;
      const p = kelompok.get(k) ?? {
        kunci: k, ulp: s.ulp, penyulang: s.penyulang, sumber: s.sumber, campur: false,
        km: 0, segmen: [], persen: [], adaWo: [], terakhir: null, usulan: [], usulanKm: 0,
      };
      p.segmen.push(s);
      p.km += s.km ?? 0;
      if (s.terakhir && (!p.terakhir || s.terakhir > p.terakhir)) p.terakhir = s.terakhir;
      if (usulan) { p.usulan.push(s); p.usulanKm += s.km ?? 0; }
      kelompok.set(k, p);
      sumberPenyulang.set(kp, (sumberPenyulang.get(kp) ?? new Set()).add(s.sumber));
    }
    return [...kelompok.values()].map((p) => ({
      ...p,
      campur: sumberPenyulang.get(`${p.ulp}|${p.penyulang}`)!.size > 1,
      km: bulat(p.km),
      usulanKm: bulat(p.usulanKm),
      persen: Array.from({ length: 12 }, (_, i) => {
        const kena = p.segmen.filter((s) => s.rabas.includes(i + 1));
        // Segmen tanpa panjang tetap terhitung: pakai jumlah segmen bila km nol.
        return p.km > 0
          ? Math.round((kena.reduce((a, s) => a + (s.km ?? 0), 0) / p.km) * 100)
          : Math.round((kena.length / p.segmen.length) * 100);
      }),
      adaWo: Array.from({ length: 12 }, (_, i) => p.segmen.some((s) => s.wo.includes(i + 1))),
    }));
  }, [jawab, siklusUlp]);

  /** Mutasi lalu muat ulang kalender — padanan mengubah banyak baris sekaligus. */
  const jalankan = async (fn: string, args: Record<string, unknown>) => {
    const { error } = await supabaseBrowser.rpc(fn, args);
    if (error) throw new Error(error.message);
    setNonce((n) => n + 1);
  };
  const simpanSiklus = (u: string, bulan: number, oleh: string) =>
    jalankan("simpan_siklus_pekerjaan", { p_kunci: jenis, p_ulp: u, p_bulan: bulan, p_oleh: oleh });
  const padankan = (lama: string, baru: string[], oleh: string) =>
    jalankan("padankan_segmen", { p_lama: lama, p_baru: baru, p_oleh: oleh });
  const batalkanPadanan = (lama: string, oleh: string) =>
    jalankan("batalkan_padanan_segmen", { p_lama: lama, p_oleh: oleh });

  return { loading: !segar, galat, penyulang, padanan: jawab?.padanan ?? [], siklusUlp, simpanSiklus, padankan, batalkanPadanan };
}
