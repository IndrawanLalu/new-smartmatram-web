import { supabaseBrowser } from "@/lib/supabase-browser";
import { fetchAllRows } from "@/lib/supabasePaginate";

/**
 * Tegangan ujung per gardu — dari `pengukuran_tegangan_ujung` (diukur di ujung
 * JTR, bertitik + foto), BUKAN tegangan panel di pengukuran beban.
 *
 * Yang dihitung: status 'Terkirim' (Menunggu verifikasi + Disetujui).
 * Dikembalikan & Dibatalkan tidak. Tiap gardu + jurusan diambil pengukuran
 * TERAKHIR-nya, lalu gardu diwakili jurusan yang tegangannya paling rendah.
 */

/** Batas warna (V, fasa-netral). < 198 = di bawah standar (220 V −10%). */
export const BATAS_MERAH = 198;
export const BATAS_KUNING = 207;

export type NadaUjung = "merah" | "kuning" | "hijau";
export const nadaUjung = (v: number): NadaUjung => (v < BATAS_MERAH ? "merah" : v < BATAS_KUNING ? "kuning" : "hijau");
export const WARNA_NADA: Record<NadaUjung, string> = { merah: "#EF4444", kuning: "#F59E0B", hijau: "#22C55E" };

export interface UjungGardu {
  /** Tegangan fasa-netral terendah dari jurusan terburuk (V). */
  vMin: number;
  jurusan: string;
  /** Tanggal ukur jurusan terburuk (YYYY-MM-DD). */
  tgl: string;
  /** Ada jurusan (pengukuran terakhir) yang belum disetujui admin. */
  menunggu: boolean;
  jumlahJurusan: number;
}

/** Kunci gardu — huruf besar, karena kode datang dari HP, bukan dari master. */
export const kunciUjung = (kode: string, ulp: string) => `${kode.trim().toUpperCase()}|${ulp.trim().toUpperCase()}`;

interface BarisUjung {
  id: string;
  gardu_kode: string;
  ulp: string;
  jurusan: string;
  v_rn: number;
  v_sn: number;
  v_tn: number;
  tgl_ukur: string;
  jam_ukur: string | null;
  verified_at: string | null;
}

const waktu = (b: BarisUjung) => `${b.tgl_ukur}T${b.jam_ukur ?? ""}`;

/** Baca dan ringkas tegangan ujung per gardu. `unit` kosong = semua ULP. */
export async function muatUjungGardu(unit: string): Promise<Map<string, UjungGardu>> {
  const rows = await fetchAllRows<BarisUjung>(() => {
    const q = supabaseBrowser
      .from("pengukuran_tegangan_ujung")
      .select("id,gardu_kode,ulp,jurusan,v_rn,v_sn,v_tn,tgl_ukur,jam_ukur,verified_at")
      .eq("status", "Terkirim");
    return (unit ? q.ilike("ulp", unit) : q).order("id");
  });

  const perJurusan = new Map<string, BarisUjung>();
  for (const r of rows) {
    const k = `${kunciUjung(r.gardu_kode, r.ulp)}|${r.jurusan}`;
    const lama = perJurusan.get(k);
    if (!lama || waktu(r) > waktu(lama)) perJurusan.set(k, r);
  }

  const hasil = new Map<string, UjungGardu>();
  for (const r of perJurusan.values()) {
    const k = kunciUjung(r.gardu_kode, r.ulp);
    const v = Math.min(Number(r.v_rn), Number(r.v_sn), Number(r.v_tn));
    const lama = hasil.get(k);
    const menunggu = r.verified_at === null || !!lama?.menunggu;
    if (!lama || v < lama.vMin) {
      hasil.set(k, { vMin: v, jurusan: r.jurusan, tgl: r.tgl_ukur, menunggu, jumlahJurusan: (lama?.jumlahJurusan ?? 0) + 1 });
    } else {
      hasil.set(k, { ...lama, menunggu, jumlahJurusan: lama.jumlahJurusan + 1 });
    }
  }
  return hasil;
}

/** Saringan angka tegangan ujung. Semua kosong = tidak menyaring. */
export interface SaringanUjung {
  min: number | null;
  max: number | null;
  /** Ikutkan gardu yang belum pernah diukur tegangan ujungnya. */
  belum: boolean;
}

export const SARINGAN_UJUNG_KOSONG: SaringanUjung = { min: null, max: null, belum: false };

export const saringanUjungAktif = (s: SaringanUjung) => s.belum || s.min !== null || s.max !== null;

/** Lolos bila belum diukur & `belum` dicentang, ATAU angkanya di rentang. */
export function lolosUjung(u: UjungGardu | undefined | null, s: SaringanUjung): boolean {
  if (!saringanUjungAktif(s)) return true;
  if (!u) return s.belum;
  if (s.min === null && s.max === null) return false;
  return (s.min === null || u.vMin >= s.min) && (s.max === null || u.vMin <= s.max);
}

const fmtTgl = (s: string) => s.slice(0, 10).split("-").reverse().join("-");
const fmtV = (v: number) => v.toLocaleString("id-ID", { maximumFractionDigits: 1 });

/** Teks ringkas untuk tabel/Excel, mis. "194 V · jurusan B · 12-11-2026". */
export const teksUjung = (u: UjungGardu | undefined | null) =>
  u ? `${fmtV(u.vMin)} V · jurusan ${u.jurusan} · ${fmtTgl(u.tgl)}` : "Belum diukur";

/** Kolom keterangan Excel: nilai, jurusan, tanggal, status. */
export const kolomEksporUjung = (u: UjungGardu | undefined | null): (string | number)[] =>
  u ? [u.vMin, u.jurusan, fmtTgl(u.tgl), u.menunggu ? "Menunggu verifikasi" : "Disetujui"] : ["", "", "", "Belum diukur"];
