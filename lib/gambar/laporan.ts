/**
 * Daftar jenis gambar laporan — satu sumber untuk endpoint
 * `/api/gambar/[jenis]` dan pilihan di halaman Gambar Laporan.
 * Jenis baru: tambahkan di sini + di `JENIS_BUAT` (`buat.ts`).
 *
 * `per`: "bulan" = satu ULP satu bulan; "tanggal" = semua ULP satu tanggal
 * (hanya UP3 — isinya keempat ULP).
 */

export const JENIS_LAPORAN = [
  { kunci: "rekap-kinerja", label: "Rekap Kinerja Pelayanan Teknik", keterangan: "11 jenis pekerjaan: WO, SLA, realisasi, capaian.", per: "bulan" },
  // Kunci tetap "rating-yantek" (tautan lama); nama tampil "Rekap Performa" sejak 2 Des 2026.
  { kunci: "rating-yantek", label: "Rekap Performa Yantek per Petugas", keterangan: "WO gangguan, Penugasan Khusus (P0), rata-rata per hari, dan rating bintang 1–5 per petugas, dari data APKT.", per: "bulan" },
  // `semua`: UP3 boleh memilih "Semua ULP" (baris LM Mingguan milik UP3). `minggu`: pakai sistem minggu.
  { kunci: "lm-mingguan", label: "Realisasi LM Mingguan", keterangan: "Baris LM Mingguan × M1–M4: realisasi, target SLA, capaian.", per: "bulan", semua: true, minggu: true },
  { kunci: "realisasi-harian", label: "Realisasi Harian SMART Mataram", keterangan: "11 jenis pekerjaan × 4 ULP: hari itu dan total bulan berjalan.", per: "tanggal" },
  // Grafik manajemen (lib/grafik, 12 Des 2026). "Semua ULP" = UP3.
  { kunci: "grafik-gangguan", label: "Grafik · Tren Gangguan Penyulang", keterangan: "Kejadian per bulan Jan–Des tahun bulan terpilih, dibanding tahun lalu, penyebab & penyulang terbanyak.", per: "bulan", semua: true },
  { kunci: "grafik-kinerja", label: "Grafik · Capaian Kinerja", keterangan: "Capaian SLA tiap jenis pekerjaan terhadap laju hari berjalan, peringkat ULP.", per: "bulan", semua: true },
  { kunci: "grafik-lm-mingguan", label: "Grafik · LM Mingguan", keterangan: "Satu kartu per baris LM: realisasi M1–M4, target minggu, capaian.", per: "bulan", semua: true, minggu: true },
  { kunci: "grafik-yantek", label: "Grafik · Performa Yantek", keterangan: "Peta kecepatan × produktivitas petugas, SLA response, rating, WO per hari.", per: "bulan", semua: true },
  { kunci: "grafik-gardu", label: "Grafik · Kesehatan Beban Gardu", keterangan: "Sebaran % beban pengukuran terakhir, komposisi per ULP/penyulang, overload belum di-WO. Bulan tidak berpengaruh.", per: "bulan", semua: true },
] as const;

export type JenisLaporan = (typeof JENIS_LAPORAN)[number]["kunci"];

/** Satu permintaan gambar. Jenis "per tanggal" memakai `tgl` (ulp = "SEMUA"); jenis "per bulan" mengosongkannya. */
export interface Permintaan {
  ulp: string;
  tahun: number;
  bulan: number;
  /** YYYY-MM-DD */
  tgl: string;
  halaman: number;
  /** Sistem minggu (LM Mingguan): tetap | senin | iso. */
  sistem?: string;
  /** Grafik Tren Gangguan: saring satu penyulang (dari SMART AI). */
  penyulang?: string;
}

/** Galat yang salahnya ada di permintaan (bulan belum mulai, data belum ada) — dijawab 400, bukan 500. */
export class GagalLaporan extends Error {}
