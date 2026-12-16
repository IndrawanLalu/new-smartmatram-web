import type { SVGProps } from "react";
import type { AlatGambar } from "@/lib/sldCetak/gambar/alat";
import { pakaiUbin, urlUbin, type Latar } from "@/lib/sldCetak/gambar/tema";

/** Lembar SLD sebagai SVG di browser — elemen SVG biasa, ubin langsung dari penyedia peta. */

function Gambar({ src, ...sisa }: SVGProps<SVGImageElement> & { src: string }) {
  return <image href={src} preserveAspectRatio="none" {...sisa} />;
}

export const ELEMEN_WEB: AlatGambar["E"] = {
  Svg: "svg", G: "g", Rect: "rect", Text: "text", Tspan: "tspan", Line: "line", Polyline: "polyline",
  Polygon: "polygon", Defs: "defs", ClipPath: "clipPath", LinearGradient: "linearGradient", Stop: "stop", Gambar,
};

export const alatWeb = (latar: Latar): AlatGambar => ({
  E: ELEMEN_WEB,
  web: true,
  filterPudar: true,
  huruf: "Barlow, Arial, Helvetica, sans-serif",
  hurufJudul: "'Barlow Condensed', 'Arial Narrow', Arial, sans-serif",
  logoPln: "/gambar-laporan/logo-pln.png",
  logoSmart: "/gambar-laporan/logo-smart.png",
  ubin: (u) => (pakaiUbin(latar) ? urlUbin(latar, u.z, u.x, u.y) : null),
});
