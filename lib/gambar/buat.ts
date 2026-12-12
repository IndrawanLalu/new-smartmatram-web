import type { ImageResponse } from "next/og";
import { buatGambarLmMingguan } from "./buatLmMingguan";
import { buatGambarRatingYantek } from "./buatRatingYantek";
import { buatGambarRealisasiHarian } from "./buatRealisasiHarian";
import { buatGambarRekapKinerja } from "./buatRekapKinerja";
import type { JenisLaporan, Permintaan } from "./laporan";
import { buatGrafikBebanGardu } from "@/lib/grafik/BebanGardu";
import { buatGrafikCapaianKinerja } from "@/lib/grafik/CapaianKinerja";
import { buatGrafikLmMingguan } from "@/lib/grafik/LmMingguanGrafik";
import { buatGrafikPerformaYantek } from "@/lib/grafik/PerformaYantek";
import { buatGrafikTrenGangguan } from "@/lib/grafik/TrenGangguan";

/**
 * Pembuat PNG per jenis laporan. Pemanggil yang menjaga hak akses ULP —
 * pembuatnya membaca dengan service role. Dipisah dari route supaya pengirim
 * otomatis (WA) bisa memakainya tanpa lewat HTTP.
 */

/** Grafik memakai null untuk UP3 (semua ULP). */
const ulpAtauSemua = (ulp: string) => (ulp === "SEMUA" ? null : ulp);

type Pembuat = (p: Permintaan) => Promise<{ gambar: ImageResponse; jumlahHalaman: number }>;

export const JENIS_BUAT: Record<JenisLaporan, Pembuat> = {
  "rekap-kinerja": (p) => buatGambarRekapKinerja(p.ulp, p.tahun, p.bulan),
  "rating-yantek": (p) => buatGambarRatingYantek(p.ulp, p.tahun, p.bulan, p.halaman),
  "lm-mingguan": (p) => buatGambarLmMingguan(p.ulp, p.tahun, p.bulan, p.sistem ?? "tetap", p.halaman),
  "realisasi-harian": (p) => buatGambarRealisasiHarian(p.tgl),
  "grafik-gangguan": (p) => buatGrafikTrenGangguan(ulpAtauSemua(p.ulp), p.tahun, p.penyulang),
  "grafik-kinerja": (p) => buatGrafikCapaianKinerja(ulpAtauSemua(p.ulp), p.tahun, p.bulan),
  "grafik-lm-mingguan": (p) => buatGrafikLmMingguan(p.ulp, p.tahun, p.bulan, p.sistem ?? "tetap"),
  "grafik-yantek": (p) => buatGrafikPerformaYantek(ulpAtauSemua(p.ulp), p.tahun, p.bulan),
  "grafik-gardu": (p) => buatGrafikBebanGardu(ulpAtauSemua(p.ulp)),
};
