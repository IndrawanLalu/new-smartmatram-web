/**
 * Asal segmen (`segmen.sumber`). Satu jalur bisa tercatat dari dua asal
 * (penitikan + impor/tempelan), jadi km dari asal berbeda tidak dijumlah
 * (rencana-kalender-pekerjaan.md).
 */
export const LABEL_SUMBER: Record<string, string> = {
  lapangan: "Penitikan JTM",
  impor: "Impor",
  tempelan: "Tempelan",
  manual: "Manual",
};

export const labelSumber = (s: string | null | undefined) => (s ? (LABEL_SUMBER[s] ?? s) : "—");
