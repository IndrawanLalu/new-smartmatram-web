import { ImageResponse } from "next/og";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { ambilRentang } from "@/lib/yantekStore";
import {
  buildStats, extractNama, extractPrefix, p0PerPetugas, POSKO_MAP, toDateStr, type P0Row, type YantekRow,
} from "@/app/admin/yantek/_lib/yantek";
import { muatAset } from "./aset";
import { G_LEBAR, G_TINGGI } from "./gaya";
import { siapkanIkon } from "./ikon";
import { BARIS_PER_HALAMAN, RekapRating, type PetugasRating } from "./RekapRating";
import { GagalLaporan } from "./laporan";
import { kiniWita } from "./buatDataGardu";

/**
 * PNG Rekap Performa Yantek (dulu Rekap Rating) satu ULP, satu bulan. Barisnya
 * SAMA dengan tab Rekap di Analisis Yantek: bulan dari `waktu_lapor`, ULP dari
 * prefix `personil_yantek`, hitungan `buildStats`. Yang berbeda hanya urutannya —
 * ★5 terbanyak dulu, mengikuti patokan gambar (Promt.md).
 *
 * 2 Des 2026: + WO/Hari, P0 (Penugasan Khusus, yantek_khusus_harian) dan
 * P0/Hari — dibagi hari bertugas yang sama dengan tab SLA & Durasi (hari
 * petugas itu punya WO gangguan). P0 hanya untuk petugas yang ada di WO gangguan.
 */

export async function buatGambarRatingYantek(ulp: string, tahun: number, bulan: number, halaman: number) {
  const periode = `${tahun}-${String(bulan).padStart(2, "0")}`;
  const kode = POSKO_MAP.find((p) => p.ulp === ulp)?.kode;
  if (!kode) throw new GagalLaporan(`ULP tidak dikenal: ${ulp}`);

  const [isi, isiP0, aset] = await Promise.all([
    ambilRentang(supabaseAdmin, `${periode}-01`, `${periode}-31`),
    ambilRentang(supabaseAdmin, `${periode}-01`, `${periode}-31`, "khusus"),
    muatAset(),
  ]);
  const rows = isi
    .flatMap((x) => x.rows as YantekRow[])
    .filter((r) => r.waktu_lapor && toDateStr(r.waktu_lapor).startsWith(periode) && extractPrefix(r.personil_yantek ?? "") === kode);
  if (!rows.length) throw new GagalLaporan(`Belum ada data yantek ULP ${ulp} untuk ${periode}.`);

  const barisP0 = isiP0
    .flatMap((x) => x.rows as P0Row[])
    .filter((r) => r.waktu_catat && toDateStr(r.waktu_catat).startsWith(periode) && extractPrefix(r.personil_yantek ?? "") === kode);
  const p0 = p0PerPetugas(barisP0);
  // Hari bertugas = tanggal berbeda petugas itu punya WO gangguan (sama dengan jumlahHariBerdata).
  const hari = new Map<string, Set<string>>();
  for (const r of rows) {
    const nama = extractNama(r.personil_yantek ?? "—");
    (hari.get(nama) ?? hari.set(nama, new Set()).get(nama)!).add(toDateStr(r.waktu_lapor!));
  }

  const petugas: PetugasRating[] = buildStats(rows)
    .map((s) => ({ nama: s.petugas, totalWO: s.totalWO, r: s.r, p0: p0.get(s.petugas) ?? 0, hari: hari.get(s.petugas)?.size ?? 0 }))
    .sort((a, b) => b.r[5] - a.r[5] || b.totalWO - a.totalWO || a.nama.localeCompare(b.nama));

  const jumlahHalaman = Math.ceil(petugas.length / BARIS_PER_HALAMAN);
  if (halaman > jumlahHalaman) throw new GagalLaporan(`Halaman ${halaman} tidak ada — hanya ${jumlahHalaman}.`);

  const tanggal = rows.map((r) => toDateStr(r.waktu_lapor!)).sort();
  // Baris TOTAL = nomor UNIK (keputusan user 2 Des): satu kode G/P bisa
  // dikerjakan beberapa petugas, jadi jumlah per petugas melebihi gangguan yang ditangani.
  const unik = (no: (string | undefined)[]) => new Set(no.map((x, i) => x ?? `tanpa-nomor-${i}`)).size;
  // Rating melekat di kode G (sama di semua baris petugasnya — diperiksa 2 Des: 0 beda).
  const ratingG = new Map<string, number>();
  const petugasG = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!r.no_laporan) continue;
    if (typeof r.rating === "number") ratingG.set(r.no_laporan, r.rating);
    (petugasG.get(r.no_laporan) ?? petugasG.set(r.no_laporan, new Set()).get(r.no_laporan)!).add(extractNama(r.personil_yantek ?? "—"));
  }
  const lapor = new Map(rows.map((r) => [r.no_laporan, r.waktu_lapor ?? ""]));
  // Daftar rating negatif (kartu kanan), urut waktu lapor.
  const negatif = [...ratingG]
    .filter(([, v]) => v >= 1 && v <= 2)
    .map(([no, rating]) => ({ no, rating, tgl: toDateStr(lapor.get(no) ?? ""), petugas: [...(petugasG.get(no) ?? [])] }))
    .sort((a, b) => a.tgl.localeCompare(b.tgl) || a.no.localeCompare(b.no));
  const nilai = [...ratingG.values()];
  const total = {
    wo: unik(rows.map((r) => r.no_laporan)),
    p0: unik(barisP0.map((r) => r.no_tugas)),
    // Keputusan user 2 Des: negatif = bintang 1–2, positif = bintang 3–5.
    positif: nilai.filter((v) => v >= 3).length,
    negatif: nilai.filter((v) => v >= 1 && v <= 2).length,
  };
  const el = (
    <RekapRating
      gambar={aset.gambar}
      ulp={ulp}
      dari={tanggal[0]}
      sampai={tanggal.at(-1)!}
      petugas={petugas}
      total={total}
      negatif={negatif}
      dibuat={kiniWita()}
      halaman={halaman}
      jumlahHalaman={jumlahHalaman}
    />
  );
  await siapkanIkon(el);
  return { gambar: new ImageResponse(el, { width: G_LEBAR, height: G_TINGGI, fonts: aset.fonts }), jumlahHalaman };
}
