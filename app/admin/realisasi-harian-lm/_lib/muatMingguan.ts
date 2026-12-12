/**
 * Pembaca data LM Mingguan — dipakai tab LM Mingguan (supabaseBrowser) dan
 * gambar laporan LM Mingguan di server (supabaseAdmin). Lihat `useLmMingguan`.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { ambilBarisLm, ambilItemLm, ambilRefLm } from "@/app/admin/kinerja-yantek/_lib/ambilLm";
import type { BarisLm, ItemLm, Kategori, Tindakan } from "@/app/admin/kinerja-yantek/_lib/lm4dx";
import { bulanDalam, kunciRentang, type PetaSla } from "./barisMingguan";

async function ambilSla(db: SupabaseClient, ulp: string, dari: string, sampai: string, kunci: string[]): Promise<PetaSla> {
  const minta = bulanDalam(dari, sampai).flatMap((bln) => kunci.map((k) => ({ bln, k })));
  const hasil = await Promise.all(minta.map(({ bln, k }) =>
    db.rpc("sla_rekap", {
      p_ulp: ulp === "SEMUA" ? null : ulp, p_kunci: k, p_tahun: Number(bln.slice(0, 4)), p_bulan: Number(bln.slice(5, 7)),
    }),
  ));
  const peta: PetaSla = new Map();
  hasil.forEach(({ data, error }, i) => {
    if (error) throw new Error(`SLA gagal dibaca: ${error.message}`);
    peta.set(`${minta[i].k}|${minta[i].bln}`, data === null ? null : Number(data));
  });
  return peta;
}

export interface DataMingguan {
  baris: BarisLm[];
  kategori: Kategori[];
  tindakan: Tindakan[];
  item: ItemLm[];
  sla: PetaSla;
}

/** Baris, rujukan, pekerjaan (SEMUA status) dan SLA untuk rentang minggu-minggu sebulan. */
export async function muatLmMingguan(db: SupabaseClient, ulp: string, dari: string, sampai: string): Promise<DataMingguan> {
  const [baris, ref] = await Promise.all([ambilBarisLm(db, ulp, "mingguan"), ambilRefLm(db)]);
  const kunciSla = [...new Set(baris.flatMap((b) => b.sla ?? []))];
  const [item, sla] = await Promise.all([
    ambilItemLm(db, ulp, dari, sampai, baris, false, kunciRentang(baris)),
    ambilSla(db, ulp, dari, sampai, kunciSla),
  ]);
  return { baris, kategori: ref.kategori, tindakan: ref.tindakan, item, sla };
}
