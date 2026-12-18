/**
 * Tanggal realisasi segmen perabasan WO — sama dengan fungsi database
 * `perabasan_tgl_realisasi` (scripts/perabasan-realisasi-tgl-selesai.sql):
 * tanggal SELESAI (dikirim) sejak 1 Des 2026; sebelumnya tanggal mulai
 * dirabas, supaya angka Okt–Nov yang sudah dilaporkan tidak bergeser.
 */
export const AWAL_TGL_SELESAI = "2026-12-01";

export function tglRealisasiPerabasan(mulai: string | null, selesai: string | null): string | null {
  if (selesai && selesai >= AWAL_TGL_SELESAI) return selesai;
  return mulai ?? selesai;
}
