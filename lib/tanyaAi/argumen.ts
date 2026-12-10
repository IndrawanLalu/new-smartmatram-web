/**
 * Merapikan argumen alat dari model.
 *
 * Model kecil maupun besar sering mengirim `"bulan": "Juli"` atau `"limit": "10"`.
 * Groq bahkan menolak seluruh permintaan kalau tipenya meleset dari skema, jadi
 * skema alat sengaja menerima angka ATAU string, lalu dirapikan di sini.
 * Satu tempat; fungsi alat tetap menerima tipe yang ketat.
 */

export const ULP_VALID = ["AMPENAN", "CAKRANEGARA", "GERUNG", "TANJUNG"] as const;

export const BULAN_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

export function toStr(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

export function toNum(v: unknown): number | undefined {
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v !== "string") return undefined;
  const n = Number(v.replace(/[%\s]/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : undefined;
}

export function toInt(v: unknown): number | undefined {
  const n = toNum(v);
  return n === undefined ? undefined : Math.trunc(n);
}

/** Awalan nama bulan ID + EN — model tidak selalu menjawab dalam bahasa prompt. */
const BULAN_PREFIX = ["jan", "feb", "mar", "apr", "mei|may", "jun", "jul", "ag|au", "sep", "o[kc]t", "nov", "de[sc]"];

/** "7" · 7 · "Juli" · "juli 2026" · "July" → 7. Di luar 1–12 = dianggap tak disebut. */
export function toBulan(v: unknown): number | undefined {
  const n = toInt(v);
  if (n !== undefined) return n >= 1 && n <= 12 ? n : undefined;
  const s = toStr(v)?.toLowerCase();
  if (!s) return undefined;
  const idx = BULAN_PREFIX.findIndex((p) => new RegExp(`^(${p})`).test(s));
  return idx >= 0 ? idx + 1 : undefined;
}

export function toBool(v: unknown): boolean | undefined {
  if (typeof v === "boolean") return v;
  const s = toStr(v)?.toLowerCase();
  if (s === "true" || s === "ya" || s === "1") return true;
  if (s === "false" || s === "tidak" || s === "0") return false;
  return undefined;
}

/** "cakra" / "Cakranegara" / "ampenan " → nama ULP baku; selain itu null. */
export function normUlp(v: unknown): string | null {
  const s = toStr(v)?.toUpperCase();
  if (!s) return null;
  if (s.startsWith("CAKRA")) return "CAKRANEGARA";
  return (ULP_VALID as readonly string[]).includes(s) ? s : null;
}

/** "2026-12-10" atau "10/12/2026" → "2026-12-10"; selain itu undefined. */
export function toTanggal(v: unknown): string | undefined {
  const s = toStr(v);
  if (!s) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : undefined;
}

/** Tanggal hari ini menurut WITA, YYYY-MM-DD. Server berjalan di UTC. */
export const hariIniWita = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);

/** Tahun & bulan berjalan menurut WITA. */
export function bulanIniWita(): { tahun: number; bulan: number } {
  const [t, b] = hariIniWita().split("-").map(Number);
  return { tahun: t, bulan: b };
}

export interface Periode {
  tahun: number;
  /** 0 = seluruh tahun. */
  bulan: number;
  label: string;
}

/**
 * Periode dari argumen alat:
 *  - bulan disebut → bulan itu (tahun bawaan tahun berjalan);
 *  - hanya tahun disebut → seluruh tahun itu;
 *  - tidak ada → `bawaan` ("bulan" = bulan berjalan, "tahun" = tahun berjalan).
 */
export function periode(args: Record<string, unknown>, bawaan: "bulan" | "tahun"): Periode {
  const kini = bulanIniWita();
  const tahunArg = toInt(args.tahun);
  const tahun = tahunArg ?? kini.tahun;
  const bulan = toBulan(args.bulan) ?? (tahunArg !== undefined || bawaan === "tahun" ? 0 : kini.bulan);
  return { tahun, bulan, label: bulan ? `${BULAN_ID[bulan - 1]} ${tahun}` : `tahun ${tahun}` };
}

/** Rentang tanggal [awal, akhir) periode, YYYY-MM-DD. */
export function rentang(p: Periode): { awal: string; akhir: string } {
  const pad = (n: number) => String(n).padStart(2, "0");
  if (!p.bulan) return { awal: `${p.tahun}-01-01`, akhir: `${p.tahun + 1}-01-01` };
  return {
    awal: `${p.tahun}-${pad(p.bulan)}-01`,
    akhir: p.bulan === 12 ? `${p.tahun + 1}-01-01` : `${p.tahun}-${pad(p.bulan + 1)}-01`,
  };
}

/** Pembulatan 1 desimal — presisi lebih tidak berarti di laporan dan memboroskan token. */
export const satuDesimal = (n: number) => Math.round(n * 10) / 10;
