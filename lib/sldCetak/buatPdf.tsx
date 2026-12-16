import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ElementType } from "react";
import sharp from "sharp";
import {
  ClipPath, Defs, Document, Font, G, Image, Line, LinearGradient, Page, Polygon, Polyline, Rect, Stop, Svg, Text, Tspan, View,
  renderToBuffer,
} from "@react-pdf/renderer";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { ELEMEN_WEB } from "@/app/peta/sld-cetak/_components/alatWeb";
import type { AlatGambar } from "./gambar/alat";
import Lembar, { VIEWBOX } from "./gambar/Lembar";
import { PUDAR, pakaiUbin, urlUbin, type Latar } from "./gambar/tema";
import { muatDataSld, type DataSld, type PenyulangSld } from "./muatData";
import type { Ubin } from "./proyeksi";

/**
 * PDF SLD A3 (vektor: garis, simbol, label tetap tajam saat diperbesar) untuk
 * WA #SLD dan Tanya AI. Gambarnya komponen yang SAMA dengan pratinjau web
 * (`gambar/Lembar.tsx`), hanya elemennya elemen @react-pdf/renderer.
 *
 * Ubin latar diambil server sekali per permintaan (disimpan di memori proses),
 * dipudarkan di sini untuk "Peta jalan pudar" — PDF tidak mengenal filter SVG.
 */

const DIR = path.join(process.cwd(), "public", "gambar-laporan");
/** A3 mendatar dalam point PDF. */
const HALAMAN = { w: 1190.55, h: 841.89 };
const UA = "SMART-Mataram-SLD/1.0";

const HURUF: [string, number, string][] = [
  ["Barlow", 500, "Barlow-Medium.ttf"],
  ["Barlow", 600, "Barlow-SemiBold.ttf"],
  ["Barlow", 700, "Barlow-Bold.ttf"],
  ["Barlow", 800, "Barlow-ExtraBold.ttf"],
  ["Barlow Condensed", 800, "BarlowCondensed-ExtraBold.ttf"],
];

let hurufTerdaftar = false;
function daftarHuruf() {
  if (hurufTerdaftar) return;
  for (const keluarga of new Set(HURUF.map((h) => h[0]))) {
    Font.register({
      family: keluarga,
      fonts: HURUF.filter((h) => h[0] === keluarga).map(([, fontWeight, berkas]) => ({ src: path.join(DIR, berkas), fontWeight })),
    });
  }
  hurufTerdaftar = true;
}

let logo: Promise<{ pln: string; smart: string }> | null = null;
const dataUri = async (berkas: string) => `data:image/png;base64,${(await readFile(path.join(DIR, berkas))).toString("base64")}`;
const bacaLogo = () => (logo ??= Promise.all([dataUri("logo-pln.png"), dataUri("logo-smart.png")]).then(([pln, smart]) => ({ pln, smart })));

/** Ubin yang sudah diolah, per latar/z/x/y — dipakai ulang antar-permintaan selama proses hidup. */
const SIMPANAN_UBIN = new Map<string, string>();
const BATAS_SIMPANAN = 4000;
const kunciUbin = (l: Latar, u: Ubin) => `${l}/${u.z}/${u.x}/${u.y}`;

async function ambilUbin(latar: Latar, u: Ubin): Promise<void> {
  const kunci = kunciUbin(latar, u);
  if (SIMPANAN_UBIN.has(kunci)) return;
  try {
    const res = await fetch(urlUbin(latar, u.z, u.x, u.y), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return;
    let olah = sharp(Buffer.from(await res.arrayBuffer()));
    // Sama dengan filter peta: abu-abu, dibalik, digelapkan (tema.ts PUDAR).
    if (latar === "pudar") olah = olah.greyscale().linear(-PUDAR.kali, (PUDAR.kali + PUDAR.tambah) * 255);
    const jpg = await olah.jpeg({ quality: 72 }).toBuffer();
    if (SIMPANAN_UBIN.size >= BATAS_SIMPANAN) SIMPANAN_UBIN.delete(SIMPANAN_UBIN.keys().next().value!);
    SIMPANAN_UBIN.set(kunci, `data:image/jpeg;base64,${jpg.toString("base64")}`);
  } catch {
    // Ubin gagal → petak itu kosong (warna dasar panel), SLD tetap jadi.
  }
}

/** Semua ubin semua lembar, paling banyak 4 unduhan sekaligus (sopan ke penyedia peta). */
async function siapkanUbin(d: DataSld, latar: Latar) {
  if (!pakaiUbin(latar)) return;
  const semua = d.dok.lembar.flatMap((l) => l.panel.flatMap((p) => p.ubin));
  const unik = [...new Map(semua.map((u) => [kunciUbin(latar, u), u])).values()];
  let i = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (i < unik.length) await ambilUbin(latar, unik[i++]);
    }),
  );
}

async function alatServer(latar: Latar, E: AlatGambar["E"], web: boolean): Promise<AlatGambar> {
  const l = await bacaLogo();
  return {
    E,
    web,
    filterPudar: false,
    huruf: web ? "Barlow, Arial, sans-serif" : "Barlow",
    hurufJudul: web ? "'Barlow Condensed', 'Arial Narrow', sans-serif" : "Barlow Condensed",
    logoPln: l.pln,
    logoSmart: l.smart,
    ubin: (u) => SIMPANAN_UBIN.get(kunciUbin(latar, u)) ?? null,
  };
}

interface GambarPdfProps {
  src: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Tipe Image react-pdf tidak memuat x/y, padahal di dalam Svg keduanya dipakai penggambarnya. */
const ImageSvg = Image as unknown as ElementType;

/** Gambar di dalam Svg react-pdf: ukurannya dibaca dari `style`, bukan dari atribut width/height. */
function GambarPdf({ src, x, y, width, height }: GambarPdfProps) {
  return <ImageSvg src={src} x={x} y={y} style={{ width, height }} />;
}

const ELEMEN_PDF: AlatGambar["E"] = {
  Svg, G, Rect, Text, Tspan, Line, Polyline, Polygon, Defs, ClipPath, LinearGradient, Stop, Gambar: GambarPdf,
};

/**
 * react-pdf hanya memuat huruf yang dipakai di luar SVG (`style.fontFamily`);
 * teks kecil tak terlihat ini memaksanya memuat semua ketebalan.
 */
function PemuatHuruf() {
  return (
    <View style={{ position: "absolute", top: 0, left: 0, opacity: 0 }}>
      {HURUF.map(([fontFamily, fontWeight]) => (
        <Text key={`${fontFamily}-${fontWeight}`} style={{ fontFamily, fontWeight, fontSize: 1 }}>.</Text>
      ))}
    </View>
  );
}

export interface HasilSld {
  penyulang: string;
  ulp: string;
  jumlahGardu: number;
  jumlahLembar: number;
  pdf: Buffer;
}

export async function buatPdfSld(p: PenyulangSld, latar: Latar): Promise<HasilSld & { data: DataSld }> {
  daftarHuruf();
  const data = await muatDataSld(supabaseAdmin, p);
  if (!data.dok.lembar[0].panel[0]?.simbol.length) throw new Error(`Penyulang ${p.penyulang} belum punya jaringan JTM yang dititik.`);
  await siapkanUbin(data, latar);
  const a = await alatServer(latar, ELEMEN_PDF, false);
  const pdf = await renderToBuffer(
    <Document title={`SLD Penyulang ${p.penyulang}`} author="SMART Mataram" creator="SMART Mataram">
      {data.dok.lembar.map((l, i) => (
        <Page key={i} size="A3" orientation="landscape">
          {i === 0 && <PemuatHuruf />}
          <Svg viewBox={VIEWBOX} width={HALAMAN.w} height={HALAMAN.h - 1} style={{ position: "absolute", top: 0, left: 0 }}>
            <Lembar a={a} dok={data.dok} lembar={l} nomor={i + 1} ulp={p.ulp} latar={latar} penanda={data.penanda} />
          </Svg>
        </Page>
      ))}
    </Document>,
  );
  return { ...p, jumlahGardu: data.dok.jumlahGardu, jumlahLembar: data.dok.lembar.length, pdf, data };
}

/** Gambar PNG lembar pertama — pratinjau di jendela Tanya AI (yang hanya menampilkan gambar). */
export async function buatPratinjauSld(p: PenyulangSld, latar: Latar, data: DataSld): Promise<Buffer> {
  const { renderToStaticMarkup } = await import("react-dom/server");
  const a = await alatServer(latar, ELEMEN_WEB, true);
  const svg = renderToStaticMarkup(
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={VIEWBOX} width={2520} height={1782}>
      <Lembar a={a} dok={data.dok} lembar={data.dok.lembar[0]} nomor={1} ulp={p.ulp} latar={latar} penanda={data.penanda} />
    </svg>,
  );
  return sharp(Buffer.from(svg)).png({ compressionLevel: 8 }).toBuffer();
}
