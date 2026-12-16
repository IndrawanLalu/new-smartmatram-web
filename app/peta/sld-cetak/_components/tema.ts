import { C } from "@/lib/gambar/gaya";
import { WARNA_SECTION } from "../../_lib/warnaSld";
import type { Latar } from "../../_hooks/useLatarPeta";

/**
 * Tema SLD cetak = tema Gambar Laporan (`lib/gambar/gaya.ts`: navy, aksen
 * kuning, huruf Barlow). Latar peta = pilihan yang sama dengan /peta.
 */

export { C };
export type { Latar };

/** Latar gelap: garis memakai warna section PERSIS seperti di peta. */
export const latarGelap = (l: Latar) => l === "kosong" || l === "pudar" || l === "citra";

/** Pasangan gelap tiap warna section peta (urutan & rona sama) — untuk latar terang. */
const WARNA_SECTION_TERANG = ["#DB2777", "#059669", "#2563EB", "#D97706", "#7C3AED", "#DC2626", "#0D9488", "#EA580C", "#65A30D", "#C026D3"];

export const warnaSection = (n: number, l: Latar) => {
  const palet = latarGelap(l) ? WARNA_SECTION : WARNA_SECTION_TERANG;
  return palet[n % palet.length];
};

/** Warna dasar panel — sama dengan `warnaDasar` peta. */
export const dasarPanel = (l: Latar) => (latarGelap(l) ? "#0b1220" : "#F8FAFC");

export const ATRIBUSI: Record<Latar, string> = {
  kosong: "",
  terang: "",
  pudar: "Peta © OpenStreetMap contributors",
  jalan: "Peta © OpenStreetMap contributors",
  citra: "Citra © Esri, Maxar, Earthstar Geographics",
};

export const urlUbin = (l: Latar, z: number, x: number, y: number) =>
  l === "citra"
    ? `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`
    : `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;

/**
 * "Peta jalan pudar" = filter yang sama dengan /peta
 * (grayscale(1) invert(1) brightness(0.55) contrast(0.9)), ditulis sebagai satu
 * feColorMatrix supaya ikut juga di PDF: v = 0,545 − 0,495 × luminans.
 */
const L = [0.2126, 0.7152, 0.0722].map((k) => (-0.495 * k).toFixed(5)).join(" ");
export const MATRIKS_PUDAR = `${L} 0 0.545  ${L} 0 0.545  ${L} 0 0.545  0 0 0 1 0`;

/** Huruf Gambar Laporan, dari public/gambar-laporan. */
export const HURUF_SVG = `
@font-face { font-family: Barlow; font-weight: 500; src: url(/gambar-laporan/Barlow-Medium.ttf); }
@font-face { font-family: Barlow; font-weight: 600; src: url(/gambar-laporan/Barlow-SemiBold.ttf); }
@font-face { font-family: Barlow; font-weight: 700; src: url(/gambar-laporan/Barlow-Bold.ttf); }
@font-face { font-family: Barlow; font-weight: 800; src: url(/gambar-laporan/Barlow-ExtraBold.ttf); }
@font-face { font-family: "Barlow Condensed"; font-weight: 800; src: url(/gambar-laporan/BarlowCondensed-ExtraBold.ttf); }
`;
