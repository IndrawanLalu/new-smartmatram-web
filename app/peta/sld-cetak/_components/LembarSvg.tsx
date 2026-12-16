import { batangSkala } from "@/lib/sldCetak/proyeksi";
import { KERTAS, type DokumenSld, type Lembar, type SimbolPanel } from "@/lib/sldCetak/susunLembar";
import type { Penanda } from "../../_hooks/usePenandaJtm";
import PanelSvg, { Simbol } from "./PanelSvg";
import TabelSvg from "./TabelSvg";
import { ATRIBUSI, C, HURUF_SVG, MATRIKS_PUDAR, warnaSection, type Latar } from "./tema";

/**
 * Satu lembar A3 mendatar (viewBox dalam mm), berbingkai seperti Gambar
 * Laporan (`lib/gambar/Bingkai.tsx`): kepala navy + blok PLN miring + judul
 * beraksen kuning, kaki navy dengan SMART Mataram.
 */

const { A3, TEPI, KOTAK_PETA } = KERTAS;
const TINGGI_KEPALA = 20;
const YKAKI = KOTAK_PETA.y + KOTAK_PETA.h;
const Y_PITA = A3.h - 6;
const HURUF = "Barlow, Arial, Helvetica, sans-serif";
const HURUF_JUDUL = "'Barlow Condensed', 'Arial Narrow', Arial, sans-serif";

interface Props {
  dok: DokumenSld;
  lembar: Lembar;
  nomor: number;
  ulp: string;
  latar: Latar;
  penanda: Map<string, Penanda>;
}

function Kepala({ dok, nomor, ulp, judul }: { dok: DokumenSld; nomor: number; ulp: string; judul: string }) {
  const tgl = new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  const meta = `${dok.km.toFixed(2).replace(".", ",")} kms  ·  ${dok.jumlahGardu} gardu  ·  ${dok.totalKva.toLocaleString("id-ID")} kVA  ·  ${dok.seksi.length || "-"} section`;
  const [awal, aksen] = judul.split(dok.penyulang);
  return (
    <g>
      <defs>
        <linearGradient id="kepala" x1="0" x2="1">
          <stop offset="0" stopColor={C.navyTua} />
          <stop offset="1" stopColor={C.navy} />
        </linearGradient>
        <linearGradient id="blokPln" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={C.biru} />
          <stop offset="1" stopColor={C.navy} />
        </linearGradient>
      </defs>
      <rect x={0} y={0} width={A3.w} height={TINGGI_KEPALA} fill="url(#kepala)" />
      <polygon points={`0,0 98,0 92,${TINGGI_KEPALA} 0,${TINGGI_KEPALA}`} fill="url(#blokPln)" />
      <polygon points={`98,0 99.6,0 93.6,${TINGGI_KEPALA} 92,${TINGGI_KEPALA}`} fill={C.biruTerang} />
      <image href="/gambar-laporan/logo-pln.png" x={TEPI} y={4} width={12} height={12} />
      <text x={TEPI + 15} y={12.4} fontSize={7} fontWeight={800} fill="#fff" letterSpacing={1.2}>PLN</text>
      <rect x={TEPI + 34} y={4.5} width={0.3} height={11} fill="#fff" opacity={0.55} />
      <text x={TEPI + 37} y={10} fontFamily={HURUF_JUDUL} fontSize={5.4} fontWeight={800} fill="#fff">ULP {ulp}</text>
      <text x={TEPI + 37} y={14.2} fontSize={2.3} fontWeight={600} fill="#fff" opacity={0.9}>UP3 Mataram</text>

      <text x={104} y={10.5} fontFamily={HURUF_JUDUL} fontSize={8.5} fontWeight={800} fill="#fff">
        {awal}
        {aksen !== undefined && <tspan fill={C.kuning}>{dok.penyulang}</tspan>}
        {aksen}
      </text>
      <text x={104} y={16} fontSize={2.9} fontWeight={600} fill="#fff" opacity={0.92}>{meta}</text>

      <text x={A3.w - TEPI} y={9} fontSize={2.7} fontWeight={700} fill="#fff" textAnchor="end">Halaman {nomor}/{dok.lembar.length}</text>
      <text x={A3.w - TEPI} y={13.5} fontSize={2.4} fontWeight={500} fill="#fff" opacity={0.85} textAnchor="end">Dicetak {tgl}</text>
      <rect x={0} y={TINGGI_KEPALA} width={A3.w} height={0.8} fill={C.kuning} />
    </g>
  );
}

function Kaki({ latar }: { latar: Latar }) {
  return (
    <g>
      <rect x={0} y={Y_PITA} width={A3.w} height={A3.h - Y_PITA} fill={C.navyTua} />
      <polygon points={`300,${Y_PITA} 303,${Y_PITA} 299,${A3.h} 296,${A3.h}`} fill={C.biruTerang} />
      <polygon points={`304.5,${Y_PITA} 307,${Y_PITA} 303,${A3.h} 300.5,${A3.h}`} fill={C.kuning} />
      <polygon points={`308.5,${Y_PITA} ${A3.w},${Y_PITA} ${A3.w},${A3.h} 304.5,${A3.h}`} fill={C.navy} />
      <text x={TEPI} y={A3.h - 2.2} fontSize={2.2} fontWeight={500} fill="#fff" opacity={0.85}>
        Label gardu: kode · kVA. Warna garis = section (sama dengan lapisan Section di peta).{ATRIBUSI[latar] && `  ·  ${ATRIBUSI[latar]}`}
      </text>
      <image href="/gambar-laporan/logo-smart.png" x={A3.w - TEPI - 31} y={Y_PITA + 0.8} width={4.4} height={4.4} />
      <text x={A3.w - TEPI} y={A3.h - 2} fontSize={3} fontWeight={800} fill="#fff" textAnchor="end">SMART Mataram</text>
    </g>
  );
}

function Skala({ meterPerMm }: { meterPerMm: number }) {
  const s = batangSkala(meterPerMm);
  const x = A3.w - TEPI - s.mm;
  const y = YKAKI + 3;
  return (
    <g>
      <rect x={x} y={y} width={s.mm / 2} height={1.2} fill={C.navyTua} />
      <rect x={x + s.mm / 2} y={y} width={s.mm / 2} height={1.2} fill="#fff" stroke={C.navyTua} strokeWidth={0.2} />
      <text x={x} y={y + 4} fontSize={2.4} fill={C.tintaLembut}>0</text>
      <text x={x + s.mm} y={y + 4} fontSize={2.4} fill={C.tintaLembut} textAnchor="end">
        {s.meter >= 1000 ? `${s.meter / 1000} km` : `${s.meter} m`}
      </text>
      <text x={A3.w - TEPI} y={y + 8} fontSize={2.2} fill={C.tintaLembut} textAnchor="end">
        1 mm ≈ {Math.round(meterPerMm)} m · Utara ke atas
      </text>
    </g>
  );
}

/** Simbol yang benar-benar ada di penyulang ini — legenda tidak memuat yang tak tergambar. */
function legenda(dok: DokumenSld, penanda: Map<string, Penanda>) {
  const ada = new Map<string, { kunci: string; jenis: SimbolPanel["jenis"]; penanda: string | null; label: string }>();
  for (const s of dok.lembar[0].panel[0]?.simbol ?? []) {
    const kunci = s.jenis === "pangkal" ? "pangkal" : s.penanda ?? s.jenis;
    if (ada.has(kunci)) continue;
    const label = s.jenis === "pangkal" ? "Pangkal" : penanda.get(s.penanda ?? "")?.label ?? kunci;
    ada.set(kunci, { kunci, jenis: s.jenis, penanda: s.penanda, label });
  }
  return [...ada.values()].slice(0, 10);
}

/** Section mengalir ke kanan, paling banyak dua baris; sisanya "+n lainnya". */
function Section({ nama, latar }: { nama: string[]; latar: Latar }) {
  const batas = A3.w - TEPI - 60;
  const isi: { x: number; y: number; teks: string; n: number }[] = [];
  let x = TEPI + 19;
  let baris = 0;
  for (let i = 0; i < nama.length; i++) {
    const w = nama[i].length * 1.5 + 10;
    if (x + w > batas) {
      if (++baris > 1) break;
      x = TEPI + 19;
    }
    isi.push({ x, y: YKAKI + 8.8 + baris * 4.2, teks: nama[i], n: i });
    x += w;
  }
  return (
    <g>
      <text x={TEPI} y={YKAKI + 8.8} fontSize={2.4} fontWeight={700} fill={C.navy}>Section</text>
      {isi.map((s) => (
        <g key={s.n}>
          <rect x={s.x - 1} y={s.y - 1.6} width={5} height={1.3} rx={0.3} fill={warnaSection(s.n, latar)} />
          <text x={s.x + 5} y={s.y} fontSize={2.3} fontWeight={600} fill={C.tinta}>{s.teks}</text>
        </g>
      ))}
      {isi.length < nama.length && (
        <text x={batas} y={YKAKI + 13} fontSize={2.2} fill={C.tintaLembut} textAnchor="end">+{nama.length - isi.length} lainnya</text>
      )}
    </g>
  );
}

export default function LembarSvg({ dok, lembar, nomor, ulp, latar, penanda }: Props) {
  return (
    <svg viewBox={`0 0 ${A3.w} ${A3.h}`} className="w-full h-auto bg-white shadow-md" fontFamily={HURUF}>
      <defs>
        <style>{HURUF_SVG}</style>
        <filter id="pudar" colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values={MATRIKS_PUDAR} />
        </filter>
      </defs>

      <rect x={0} y={0} width={A3.w} height={A3.h} fill="#fff" />
      <Kepala dok={dok} nomor={nomor} ulp={ulp} judul={lembar.judul} />

      {lembar.jenis === "tabel" ? (
        <TabelSvg baris={lembar.baris} />
      ) : (
        lembar.panel.map((p, i) => (
          <PanelSvg key={i} panel={p} latar={latar} penanda={penanda} idKlip={`klip-${nomor}-${i}`} />
        ))
      )}

      {lembar.jenis !== "tabel" && (
        <g>
          <text x={TEPI} y={YKAKI + 4.4} fontSize={2.4} fontWeight={700} fill={C.navy}>Simbol</text>
          {legenda(dok, penanda).map((l, i) => {
            const x = TEPI + 20 + i * 30;
            const y = YKAKI + 4.4;
            return (
              <g key={l.kunci}>
                <Simbol s={{ id: l.kunci, x, y: y - 0.8, jenis: l.jenis, penanda: l.penanda }} penanda={penanda} />
                <text x={x + 3} y={y} fontSize={2.3} fontWeight={600} fill={C.tinta}>{l.label}</text>
              </g>
            );
          })}
          {dok.seksi.length > 0 && <Section nama={dok.seksi} latar={latar} />}
          {lembar.jenis === "utama" && <Skala meterPerMm={lembar.panel[0].meterPerMm} />}
        </g>
      )}
      <Kaki latar={latar} />
    </svg>
  );
}
