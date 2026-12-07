"use client";

import { useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { fetchAllRows } from "@/lib/supabasePaginate";
import { nadaUjung, type NadaUjung } from "@/lib/teganganUjung";

/**
 * Lapisan tegangan ujung — titik ukur di ujung JTR dari `tegangan_ujung_daftar`,
 * satu bulan tanggal ukur, satu tahun penuh (`bulan` = 0, "Semua bulan"), atau
 * seluruh data (`tahun` = 0, "Semua data"). Selain satu bulan, hanya pengukuran
 * TERAKHIR tiap gardu + jurusan yang
 * dipakai — kondisi terkini, tanpa titik bertumpuk di tiang yang sama. Dibaca hanya saat lapisannya menyala; jumlahnya
 * ratusan per bulan, jadi disaring di sisi layar tanpa kueri ulang.
 */

export { BATAS_MERAH, BATAS_KUNING, nadaUjung, WARNA_NADA, type NadaUjung } from "@/lib/teganganUjung";

export type StatusUjungPeta = "Menunggu verifikasi" | "Disetujui" | "Dikembalikan";
export const STATUS_UJUNG_PETA: StatusUjungPeta[] = ["Menunggu verifikasi", "Disetujui", "Dikembalikan"];

export interface TitikUjungPeta {
  id: string;
  gardu_kode: string;
  ulp: string;
  jurusan: string;
  v_rn: number;
  v_sn: number;
  v_tn: number;
  v_min: number;
  lat: number;
  lng: number;
  foto_url: string;
  tgl_ukur: string;
  petugas_nama: string | null;
  status_tampil: string;
  jarak_rekomendasi_m: number | null;
  /** Garis lurus titik ukur ke gardu (null = gardu belum bertitik). */
  jarak_gardu_m: number | null;
  tiang_rekomendasi_kode: string | null;
  gardu_lat: number | null;
  gardu_lng: number | null;
  /** Alamat gardu dari master (null = kosong / gardu tidak ada di master). */
  gardu_alamat: string | null;
}

export interface SaringUjung {
  nada: Set<NadaUjung>;
  status: Set<StatusUjungPeta>;
  /** Hanya yang diukur lebih jauh dari ini dari ujung terjauh (meter); null = semua. */
  jauhDariUjung: number | null;
}

const KOLOM =
  "id,gardu_kode,ulp,jurusan,v_rn,v_sn,v_tn,v_min,lat,lng,foto_url,tgl_ukur,petugas_nama,status_tampil,jarak_rekomendasi_m,jarak_gardu_m,tiang_rekomendasi_kode,gardu_lat,gardu_lng";

const dua = (n: number) => String(n).padStart(2, "0");

/** `in` masuk ke URL — dipecah supaya tidak menabrak batas panjang URL. */
const POTONG_KODE = 150;
const kunciAlamat = (ulp: string, kode: string) => `${ulp.toUpperCase()}|${kode.toUpperCase()}`;

/** Alamat gardu untuk semua titik — sekali per muat, bukan per titik. */
async function muatAlamat(kodeGardu: string[]): Promise<Map<string, string>> {
  const peta = new Map<string, string>();
  for (let j = 0; j < kodeGardu.length; j += POTONG_KODE) {
    const { data, error } = await supabaseBrowser
      .from("gardu")
      .select("kode,ulp,alamat")
      .in("kode", kodeGardu.slice(j, j + POTONG_KODE));
    if (error) throw new Error(error.message);
    for (const g of data ?? []) {
      if (g.alamat) peta.set(kunciAlamat(String(g.ulp), String(g.kode)), String(g.alamat));
    }
  }
  return peta;
}

/** Sisakan pengukuran terakhir tiap gardu + jurusan. */
const terakhirSaja = (daftar: TitikUjungPeta[]) => {
  const per = new Map<string, TitikUjungPeta>();
  for (const t of daftar) {
    const k = `${t.gardu_kode.toUpperCase()}|${t.jurusan}`;
    const lama = per.get(k);
    if (!lama || t.tgl_ukur > lama.tgl_ukur) per.set(k, t);
  }
  return [...per.values()];
};

export function useUjungPeta(aktif: boolean, ulp: string, tahun: number, bulan: number, saring: SaringUjung) {
  const [semua, setSemua] = useState<TitikUjungPeta[]>([]);
  const [galat, setGalat] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  // "Sibuk" diturunkan: permintaan untuk kunci ini belum selesai.
  const kunci = `${ulp}|${tahun}|${bulan}|${nonce}`;
  const [kunciSelesai, setKunciSelesai] = useState<string | null>(null);
  const sibuk = aktif && kunciSelesai !== kunci;

  useEffect(() => {
    if (!aktif) return;
    let hidup = true;
    const awal = bulan === 0 ? `${tahun}-01-01` : `${tahun}-${dua(bulan)}-01`;
    const akhir = bulan === 0 || bulan === 12 ? `${tahun + 1}-01-01` : `${tahun}-${dua(bulan + 1)}-01`;
    const kerja = async () => {
      try {
        const data = await fetchAllRows<Record<string, unknown>>(() => {
          let q = supabaseBrowser
            .from("tegangan_ujung_daftar")
            .select(KOLOM)
            .neq("status", "Dibatalkan");
          if (tahun !== 0) q = q.gte("tgl_ukur", awal).lt("tgl_ukur", akhir);
          if (ulp) q = q.eq("ulp", ulp);
          return q.order("id");
        });
        if (!hidup) return;
        const alamat = await muatAlamat([...new Set(data.map((r) => String(r.gardu_kode).toUpperCase()))]);
        if (!hidup) return;
        const baris = data.map((r): TitikUjungPeta => ({
            ...(r as unknown as TitikUjungPeta),
            v_rn: Number(r.v_rn), v_sn: Number(r.v_sn), v_tn: Number(r.v_tn), v_min: Number(r.v_min),
            lat: Number(r.lat), lng: Number(r.lng),
            jarak_rekomendasi_m: r.jarak_rekomendasi_m === null ? null : Number(r.jarak_rekomendasi_m),
            jarak_gardu_m: r.jarak_gardu_m === null ? null : Number(r.jarak_gardu_m),
            gardu_lat: r.gardu_lat === null ? null : Number(r.gardu_lat),
            gardu_lng: r.gardu_lng === null ? null : Number(r.gardu_lng),
            gardu_alamat: alamat.get(kunciAlamat(String(r.ulp), String(r.gardu_kode))) ?? null,
        }));
        setSemua(tahun === 0 || bulan === 0 ? terakhirSaja(baris) : baris);
        setGalat(null);
      } catch (e) {
        if (hidup) setGalat(e instanceof Error ? e.message : String(e));
      } finally {
        if (hidup) setKunciSelesai(kunci);
      }
    };
    void kerja();
    return () => { hidup = false; };
  }, [aktif, ulp, tahun, bulan, nonce, kunci]);

  const titik = useMemo(
    () =>
      aktif
        ? semua.filter(
            (t) =>
              saring.nada.has(nadaUjung(t.v_min)) &&
              saring.status.has(t.status_tampil as StatusUjungPeta) &&
              (saring.jauhDariUjung === null ||
                (t.jarak_rekomendasi_m !== null && t.jarak_rekomendasi_m > saring.jauhDariUjung)),
          )
        : [],
    [aktif, semua, saring],
  );

  /** Setelah disetujui dari popup, statusnya ditambal di tempat. */
  const tandaiDisetujui = (id: string) =>
    setSemua((s) => s.map((t) => (t.id === id ? { ...t, status_tampil: "Disetujui" } : t)));
  /** Setelah ditolak (dikembalikan ke petugas). */
  const tandaiDikembalikan = (id: string) =>
    setSemua((s) => s.map((t) => (t.id === id ? { ...t, status_tampil: "Dikembalikan" } : t)));

  return {
    titik, total: aktif ? semua.length : 0, sibuk, galat, muatUlang: () => setNonce((n) => n + 1),
    tandaiDisetujui, tandaiDikembalikan,
  };
}
