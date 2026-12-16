import { KERTAS, type BarisGardu } from "@/lib/sldCetak/susunLembar";
import { C } from "./tema";

/** Daftar gardu: 3 kolom × 40 baris per lembar A3 (satuan mm). */

const { KOTAK_PETA } = KERTAS;
const BARIS_PER_KOLOM = 40;
const JEDA = 6;
const LEBAR_KOLOM = (KOTAK_PETA.w - 2 * JEDA) / 3;
const TINGGI_BARIS = (KOTAK_PETA.h - 6) / BARIS_PER_KOLOM;
/** [judul, lebar mm, rata kanan] */
const KOLOM: [string, number, boolean][] = [
  ["Kode", 20, false],
  ["Nama / alamat", 52, false],
  ["kVA", 12, true],
  ["Section", 34, false],
  ["Detail", 11, true],
];
const potong = (s: string, mm: number) => {
  const maks = Math.floor(mm / 1.35);
  return s.length > maks ? `${s.slice(0, maks - 1)}…` : s;
};

export default function TabelSvg({ baris }: { baris: BarisGardu[] }) {
  return (
    <g fontSize={2.4} fill={C.tinta}>
      {[0, 1, 2].map((k) => {
        const x0 = KOTAK_PETA.x + k * (LEBAR_KOLOM + JEDA);
        const isi = baris.slice(k * BARIS_PER_KOLOM, (k + 1) * BARIS_PER_KOLOM);
        if (!isi.length) return null;
        return (
          <g key={k}>
            <rect x={x0} y={KOTAK_PETA.y} width={LEBAR_KOLOM} height={6} fill={C.navy} />
            {KOLOM.reduce<{ x: number; el: React.ReactNode[] }>(
              (a, [judul, w, kanan]) => ({
                x: a.x + w,
                el: [...a.el, (
                  <text key={judul} x={kanan ? a.x + w - 1 : a.x + 1} y={KOTAK_PETA.y + 4.1}
                    textAnchor={kanan ? "end" : "start"} fontWeight={700} fill="#fff">{judul}</text>
                )],
              }),
              { x: x0, el: [] },
            ).el}
            {isi.map((b, i) => {
              const y = KOTAK_PETA.y + 6 + i * TINGGI_BARIS;
              const nilai = [b.kode, b.nama ?? "—", b.kva ? String(b.kva) : "—", b.seksi, b.detail ? String(b.detail) : ""];
              let x = x0;
              return (
                <g key={b.kode + i}>
                  {i % 2 === 1 && <rect x={x0} y={y} width={LEBAR_KOLOM} height={TINGGI_BARIS} fill={C.zebra} />}
                  {KOLOM.map(([judul, w, kanan], j) => {
                    const el = (
                      <text key={judul} x={kanan ? x + w - 1 : x + 1} y={y + TINGGI_BARIS * 0.72}
                        textAnchor={kanan ? "end" : "start"} fontWeight={j === 0 ? 700 : 400}>
                        {potong(nilai[j], w - 2)}
                      </text>
                    );
                    x += w;
                    return el;
                  })}
                </g>
              );
            })}
          </g>
        );
      })}
    </g>
  );
}
