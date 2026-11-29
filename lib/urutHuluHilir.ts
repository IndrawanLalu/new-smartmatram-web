/** Dipakai pohon segmen di /peta dan Rekap Data Master Penyulang. */

/**
 * Hulu → hilir: segmen yang induknya di luar daftar ini (pangkal section)
 * dulu, lalu cabangnya menurut sambungan `induk_segmen_id`. Sesudah Pecah,
 * potongan pangkal tetap di atas potongan hilirnya. Saudara urut nama.
 */
export function urutHuluHilir<T extends { id: string }>(daftar: T[], induk: Map<string, string | null>): T[] {
  const ada = new Set(daftar.map((s) => s.id));
  const anak = new Map<string, T[]>();
  const akar: T[] = [];
  for (const s of daftar) {
    const i = induk.get(s.id);
    if (i && i !== s.id && ada.has(i)) {
      const a = anak.get(i);
      if (a) a.push(s); else anak.set(i, [s]);
    } else akar.push(s);
  }
  const hasil: T[] = [];
  const sudah = new Set<string>();
  const kunjungi = (s: T) => {
    if (sudah.has(s.id)) return;   // penjaga lingkaran data rusak
    sudah.add(s.id);
    hasil.push(s);
    for (const c of anak.get(s.id) ?? []) kunjungi(c);
  };
  for (const s of akar) kunjungi(s);
  // Lingkaran tanpa akar tetap tampil.
  for (const s of daftar) kunjungi(s);
  return hasil;
}
