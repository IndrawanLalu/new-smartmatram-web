import type { Alat } from "../jenis";
import { gangguanPelanggan, gangguanTerkini, risikoBesok, statistikGangguan, topPenyulang } from "./gangguan";
import { realisasiHarian, rekapKinerja } from "./kinerja";
import { performaYantek } from "./yantek";
import { temuanTerbuka } from "./temuan";
import { dataGardu } from "./gardu";
import { cariStandar } from "./standar";
import { gambarLaporan } from "./gambar";
import { sldPenyulang } from "./sld";

/** Semua alat Tanya AI. Alat baru: satu berkas di folder ini + daftarkan di sini. */
export const ALAT: Alat[] = [
  rekapKinerja, realisasiHarian, performaYantek,
  statistikGangguan, topPenyulang, gangguanTerkini, gangguanPelanggan, risikoBesok,
  temuanTerbuka, dataGardu, cariStandar, gambarLaporan, sldPenyulang,
];

export const alatMenurutNama = new Map(ALAT.map((a) => [a.nama, a]));

/** Bentuk `tools` OpenAI-compatible (Ollama / Groq / Gemini menerima sama). */
export const SKEMA_ALAT = ALAT.map((a) => ({
  type: "function" as const,
  function: { name: a.nama, description: a.deskripsi, parameters: a.parameter },
}));
