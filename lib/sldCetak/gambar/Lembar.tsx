import { batangSkala } from "../proyeksi";
import { KERTAS, type DokumenSld, type Lembar as LembarSld, type SimbolPanel } from "../susunLembar";
import type { Penanda } from "@/app/peta/_hooks/usePenandaJtm";
import type { AlatGambar } from "./alat";
import Panel, { Simbol } from "./Panel";
import { ATRIBUSI, C, HURUF_SVG, MATRIKS_PUDAR, warnaSection, type Latar } from "./tema";

/**
 * Satu lembar A3 mendatar (viewBox dalam mm), berbingkai seperti Gambar
 * Laporan (`lib/gambar/Bingkai.tsx`): kepala navy + blok PLN miring + judul
 * beraksen kuning, kaki navy dengan SMART Mataram. Dipakai web (SVG) dan PDF.
 */

const { A3, TEPI, KOTAK_PETA } = KERTAS;
const TINGGI_KEPALA = 20;
const YKAKI = KOTAK_PETA.y + KOTAK_PETA.h;
const Y_PITA = A3.h - 6;

export const VIEWBOX = `0 0 ${A3.w} ${A3.h}`;

interface Props {
  a: AlatGambar;
  dok: DokumenSld;
  lembar: LembarSld;
  nomor: number;
  ulp: string;
  latar: Latar;
  penanda: Map<string, Penanda>;
}

interface BagianProps {
  a: AlatGambar;
}

const tanggalCetak = () =>
  new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Makassar" });

function Kepala({ a, dok, nomor, ulp, judul }: BagianProps & { dok: DokumenSld; nomor: number; ulp: string; judul: string }) {
  const { G, Rect, Text, Tspan, Polygon, Gambar } = a.E;
  const meta = `${dok.km.toFixed(2).replace(".", ",")} kms  ·  ${dok.jumlahGardu} gardu  ·  ${dok.totalKva.toLocaleString("id-ID")} kVA  ·  ${dok.seksi.length || "-"} section`;
  const [awal, akhir] = judul.split(dok.penyulang);
  return (
    <G>
      <Rect x={0} y={0} width={A3.w} height={TINGGI_KEPALA} fill="url(#kepala)" />
      <Polygon points={`0,0 98,0 92,${TINGGI_KEPALA} 0,${TINGGI_KEPALA}`} fill="url(#blokPln)" />
      <Polygon points={`98,0 99.6,0 93.6,${TINGGI_KEPALA} 92,${TINGGI_KEPALA}`} fill={C.biruTerang} />
      <Gambar src={a.logoPln} x={TEPI} y={4} width={12} height={12} />
      <Text x={TEPI + 15} y={12.4} fontFamily={a.huruf} fontSize={7} fontWeight={800} fill="#fff">P L N</Text>
      <Rect x={TEPI + 34} y={4.5} width={0.3} height={11} fill="#fff" opacity={0.55} />
      <Text x={TEPI + 37} y={10} fontFamily={a.hurufJudul} fontSize={5.4} fontWeight={800} fill="#fff">{`ULP ${ulp}`}</Text>
      <Text x={TEPI + 37} y={14.2} fontFamily={a.huruf} fontSize={2.3} fontWeight={600} fill="#fff" opacity={0.9}>UP3 Mataram</Text>

      <Text x={104} y={10.5} fontFamily={a.hurufJudul} fontSize={8.5} fontWeight={800} fill="#fff">
        <Tspan fill="#fff">{awal.trimEnd()}</Tspan>
        {/* Spasi tak-putus: penggambar SVG membuang spasi di ujung tspan. */}
        {akhir !== undefined && <Tspan fill={C.kuning}>{`\u00A0${dok.penyulang}`}</Tspan>}
        {akhir ? <Tspan fill="#fff">{akhir}</Tspan> : null}
      </Text>
      <Text x={104} y={16} fontFamily={a.huruf} fontSize={2.9} fontWeight={600} fill="#fff" opacity={0.92}>{meta}</Text>

      <Text x={A3.w - TEPI} y={9} fontFamily={a.huruf} fontSize={2.7} fontWeight={700} fill="#fff" textAnchor="end">
        {`Halaman ${nomor}/${dok.lembar.length}`}
      </Text>
      <Text x={A3.w - TEPI} y={13.5} fontFamily={a.huruf} fontSize={2.4} fontWeight={500} fill="#fff" opacity={0.85} textAnchor="end">
        {`Dicetak ${tanggalCetak()}`}
      </Text>
      <Rect x={0} y={TINGGI_KEPALA} width={A3.w} height={0.8} fill={C.kuning} />
    </G>
  );
}

function Kaki({ a, latar }: BagianProps & { latar: Latar }) {
  const { G, Rect, Text, Polygon, Gambar } = a.E;
  const atribusi = ATRIBUSI[latar] ? `  ·  ${ATRIBUSI[latar]}` : "";
  return (
    <G>
      <Rect x={0} y={Y_PITA} width={A3.w} height={A3.h - Y_PITA} fill={C.navyTua} />
      <Polygon points={`300,${Y_PITA} 303,${Y_PITA} 299,${A3.h} 296,${A3.h}`} fill={C.biruTerang} />
      <Polygon points={`304.5,${Y_PITA} 307,${Y_PITA} 303,${A3.h} 300.5,${A3.h}`} fill={C.kuning} />
      <Polygon points={`308.5,${Y_PITA} ${A3.w},${Y_PITA} ${A3.w},${A3.h} 304.5,${A3.h}`} fill={C.navy} />
      <Text x={TEPI} y={A3.h - 2.2} fontFamily={a.huruf} fontSize={2.2} fontWeight={500} fill="#fff" opacity={0.85}>
        {`Label gardu: kode · kVA. Warna garis = section (sama dengan lapisan Section di peta).${atribusi}`}
      </Text>
      <Gambar src={a.logoSmart} x={A3.w - TEPI - 31} y={Y_PITA + 0.8} width={4.4} height={4.4} />
      <Text x={A3.w - TEPI} y={A3.h - 2} fontFamily={a.huruf} fontSize={3} fontWeight={800} fill="#fff" textAnchor="end">SMART Mataram</Text>
    </G>
  );
}

function Skala({ a, meterPerMm }: BagianProps & { meterPerMm: number }) {
  const { G, Rect, Text } = a.E;
  const s = batangSkala(meterPerMm);
  const x = A3.w - TEPI - s.mm;
  const y = YKAKI + 3;
  const teks = { fontFamily: a.huruf, fill: C.tintaLembut };
  return (
    <G>
      <Rect x={x} y={y} width={s.mm / 2} height={1.2} fill={C.navyTua} />
      <Rect x={x + s.mm / 2} y={y} width={s.mm / 2} height={1.2} fill="#fff" stroke={C.navyTua} strokeWidth={0.2} />
      <Text x={x} y={y + 4} fontSize={2.4} {...teks}>0</Text>
      <Text x={x + s.mm} y={y + 4} fontSize={2.4} textAnchor="end" {...teks}>
        {s.meter >= 1000 ? `${s.meter / 1000} km` : `${s.meter} m`}
      </Text>
      <Text x={A3.w - TEPI} y={y + 8} fontSize={2.2} textAnchor="end" {...teks}>
        {`1 mm ≈ ${Math.round(meterPerMm)} m · Utara ke atas`}
      </Text>
    </G>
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
function Section({ a, nama, latar }: BagianProps & { nama: string[]; latar: Latar }) {
  const { G, Rect, Text } = a.E;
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
    <G>
      <Text x={TEPI} y={YKAKI + 8.8} fontFamily={a.huruf} fontSize={2.4} fontWeight={700} fill={C.navy}>Section</Text>
      {isi.map((s) => (
        <G key={s.n}>
          <Rect x={s.x - 1} y={s.y - 1.6} width={5} height={1.3} rx={0.3} fill={warnaSection(s.n, latar)} />
          <Text x={s.x + 5} y={s.y} fontFamily={a.huruf} fontSize={2.3} fontWeight={600} fill={C.tinta}>{s.teks}</Text>
        </G>
      ))}
      {isi.length < nama.length && (
        <Text x={batas} y={YKAKI + 13} fontFamily={a.huruf} fontSize={2.2} fill={C.tintaLembut} textAnchor="end">
          {`+${nama.length - isi.length} lainnya`}
        </Text>
      )}
    </G>
  );
}

/** Isi satu lembar (tanpa elemen Svg luar) — pemanggil yang membungkusnya. */
export default function Lembar({ a, dok, lembar, nomor, ulp, latar, penanda }: Props) {
  const { G, Rect, Text, Defs, ClipPath, LinearGradient, Stop } = a.E;
  const klip = (i: number) => `klip-${nomor}-${i}`;
  return (
    <>
      <Defs>
        {a.web && <style>{HURUF_SVG}</style>}
        {a.filterPudar && (
          <filter id="pudar" colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={MATRIKS_PUDAR} />
          </filter>
        )}
        <LinearGradient id="kepala" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={C.navyTua} />
          <Stop offset="1" stopColor={C.navy} />
        </LinearGradient>
        <LinearGradient id="blokPln" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={C.biru} />
          <Stop offset="1" stopColor={C.navy} />
        </LinearGradient>
        {lembar.panel.map((p, i) => (
          <ClipPath key={i} id={klip(i)}>
            <Rect x={p.kotak.x} y={p.kotak.y} width={p.kotak.w} height={p.kotak.h} />
          </ClipPath>
        ))}
      </Defs>

      <Rect x={0} y={0} width={A3.w} height={A3.h} fill="#fff" />
      <Kepala a={a} dok={dok} nomor={nomor} ulp={ulp} judul={lembar.judul} />

      {lembar.panel.map((p, i) => (
        <Panel key={i} a={a} panel={p} latar={latar} penanda={penanda} idKlip={klip(i)} />
      ))}

      <G>
        <Text x={TEPI} y={YKAKI + 4.4} fontFamily={a.huruf} fontSize={2.4} fontWeight={700} fill={C.navy}>Simbol</Text>
        {legenda(dok, penanda).map((l, i) => {
          const x = TEPI + 20 + i * 30;
          const y = YKAKI + 4.4;
          return (
            <G key={l.kunci}>
              <Simbol a={a} s={{ id: l.kunci, x, y: y - 0.8, jenis: l.jenis, penanda: l.penanda }} penanda={penanda} />
              <Text x={x + 3} y={y} fontFamily={a.huruf} fontSize={2.3} fontWeight={600} fill={C.tinta}>{l.label}</Text>
            </G>
          );
        })}
        {dok.seksi.length > 0 && <Section a={a} nama={dok.seksi} latar={latar} />}
        {lembar.jenis === "utama" && <Skala a={a} meterPerMm={lembar.panel[0].meterPerMm} />}
      </G>
      <Kaki a={a} latar={latar} />
    </>
  );
}
