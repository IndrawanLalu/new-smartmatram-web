import type { ElementType } from "react";
import type { Ubin } from "../proyeksi";

/**
 * Lembar SLD digambar SEKALI (Lembar.tsx / Panel.tsx) untuk dua tujuan:
 * SVG di browser dan PDF (@react-pdf/renderer). Yang berbeda hanya elemennya
 * dan beberapa kemampuan — dikumpulkan di sini, dipilih pemanggil.
 *
 * Elemen `Gambar` menerima `src`, `x`, `y`, `width`, `height` (react-pdf
 * memakai `src`; versi web meneruskannya sebagai `href`).
 */
export interface Elemen {
  Svg: ElementType;
  G: ElementType;
  Rect: ElementType;
  Text: ElementType;
  Tspan: ElementType;
  Line: ElementType;
  Polyline: ElementType;
  Polygon: ElementType;
  Defs: ElementType;
  ClipPath: ElementType;
  LinearGradient: ElementType;
  Stop: ElementType;
  Gambar: ElementType;
}

export interface AlatGambar {
  E: Elemen;
  /** true = SVG (browser / gambar pratinjau): @font-face dan `textLength` berlaku. PDF tidak mengenal keduanya. */
  web: boolean;
  /** true = ubin "pudar" dipudarkan filter SVG; false = ubinnya sudah dipudarkan di server (PDF, pratinjau). */
  filterPudar: boolean;
  /** Satu nama keluarga (PDF) atau daftar cadangan CSS (web). */
  huruf: string;
  hurufJudul: string;
  logoPln: string;
  logoSmart: string;
  /** Sumber satu ubin latar; null = tidak digambar. */
  ubin: (u: Ubin) => string | null;
}
