/**
 * Batas tanggal pekerjaan yang dicatat/dikoreksi admin (4 Des 2026): boleh
 * mundur sampai TANGGAL 1 BULAN LALU, tidak boleh melewati hari ini — WITA.
 * Ini kenyamanan di formulir; penjaganya `_optimasi_cek_tgl_admin` di server.
 */

const tglIso = (d: Date) => d.toISOString().slice(0, 10);

/** Hari ini menurut WITA (UTC+8), apa pun zona waktu komputernya. */
export const hariIniWita = () => tglIso(new Date(Date.now() + 8 * 3600 * 1000));

export const awalBulanLalu = (hariIni: string) => {
  const [t, b] = hariIni.split("-").map(Number);
  return tglIso(new Date(Date.UTC(t, b - 2, 1)));
};

export const tampilTgl = (iso: string) => iso.split("-").reverse().join("-");

/** Pesan galat kalau tanggal di luar rentang, null kalau aman. */
export const cekTglAdmin = (tgl: string, min: string, maks: string) =>
  tgl > maks
    ? `Tanggal pekerjaan tidak boleh melewati hari ini (${tampilTgl(maks)}).`
    : tgl < min
      ? `Tanggal pekerjaan paling lama mundur sampai ${tampilTgl(min)} (awal bulan lalu).`
      : null;
