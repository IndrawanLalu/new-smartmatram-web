import { supabaseBrowser } from "@/lib/supabase-browser";
import { fetchAllRows } from "@/lib/supabasePaginate";

/**
 * Penyulang gardu menurut penitikan JTM (view gardu_penyulang_tiang,
 * scripts/gardu-penyulang-tiang.sql). Penitikan lapangan MENANG atas
 * NAMA PENYULANG ekspor AMG (rencana-kalender-pekerjaan.md bagian G).
 */

interface Baris { ulp: string; kode: string; penyulang: string[]; utama: string | null }

/** Kunci "ULP|KODE" → penyulang tiang. */
export type PetaTiang = Map<string, Baris>;

export const kunciGardu = (ulp: string | null | undefined, kode: string) =>
  `${(ulp ?? "").toUpperCase()}|${kode.trim().toUpperCase()}`;

export async function muatPenyulangTiang(ulp?: string): Promise<PetaTiang> {
  const baris = await fetchAllRows<Baris>(() => {
    const q = supabaseBrowser.from("gardu_penyulang_tiang").select("ulp,kode,penyulang,utama");
    return (ulp ? q.eq("ulp", ulp.toUpperCase()) : q).order("ulp").order("kode");
  });
  return new Map(baris.map((b) => [kunciGardu(b.ulp, b.kode), b]));
}

/**
 * null = gardu belum ditemukan di tiang JTM mana pun.
 * sesuai = penyulang master termasuk pemikul tiangnya (tiang bersama boleh salah satu).
 */
export function cekPenyulangTiang(peta: PetaTiang, ulp: string | null | undefined, kode: string, feeder: string | null | undefined) {
  const t = peta.get(kunciGardu(ulp, kode));
  if (!t) return null;
  return { sesuai: t.penyulang.includes((feeder ?? "").trim().toUpperCase()), utama: t.utama };
}
