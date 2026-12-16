import { KERTAS, type PanelSld, type SimbolPanel } from "../susunLembar";
import type { Penanda } from "@/app/peta/_hooks/usePenandaJtm";
import { WARNA_PENANDA_BAWAAN } from "@/lib/penandaJtm";
import type { AlatGambar } from "./alat";
import { C, dasarPanel, latarGelap, pakaiUbin, warnaSection, type Latar } from "./tema";

/**
 * Satu panel peta SLD, bersatuan mm. Urutan gambar = urutan lapisan:
 * ubin → garis → garis penunjuk → simbol → label → wilayah Detail.
 * Simbol mengikuti bentuk & warna penanda di Pengaturan JTM (`jtm_ref`).
 */

/** Teks dipaksa selebar kotaknya — hanya di web (`textLength`); PDF memakai ukuran huruf apa adanya. */
const peregang = (a: AlatGambar, w: number) => (a.web ? { textLength: w, lengthAdjust: "spacingAndGlyphs" } : {});

interface SimbolProps {
  a: AlatGambar;
  s: SimbolPanel;
  penanda: Map<string, Penanda>;
}

export function Simbol({ a, s, penanda }: SimbolProps) {
  const { G, Rect, Text, Polygon } = a.E;
  if (s.jenis === "pangkal") {
    return (
      <G>
        <Rect x={s.x - 2} y={s.y - 2} width={4} height={4} rx={0.6} fill={C.navyTua} stroke="#fff" strokeWidth={0.35} />
        <Text x={s.x} y={s.y + 1} fontFamily={a.huruf} fontSize={2.6} fontWeight={700} fill="#fff" textAnchor="middle">P</Text>
      </G>
    );
  }
  const p = penanda.get(s.penanda ?? "");
  const w = p?.warna ?? WARNA_PENANDA_BAWAAN;
  const r = s.jenis === "gardu" ? 1.1 : 1.5;
  const garis = { fill: w, stroke: "#fff", strokeWidth: 0.3 };
  switch (p?.bentuk) {
    case "segitiga":
      return <Polygon points={`${s.x},${s.y - r * 1.2} ${s.x + r * 1.1},${s.y + r * 0.8} ${s.x - r * 1.1},${s.y + r * 0.8}`} {...garis} />;
    case "belah":
      return <Polygon points={`${s.x},${s.y - r * 1.2} ${s.x + r * 1.2},${s.y} ${s.x},${s.y + r * 1.2} ${s.x - r * 1.2},${s.y}`} {...garis} />;
    case "bulat":
      // Lingkaran sebagai poligon 16 sisi — sama persis di web dan PDF.
      return (
        <Polygon
          points={Array.from({ length: 16 }, (_, i) => `${s.x + r * Math.cos((i * Math.PI) / 8)},${s.y + r * Math.sin((i * Math.PI) / 8)}`).join(" ")}
          {...garis}
        />
      );
    default:
      return <Rect x={s.x - r} y={s.y - r} width={2 * r} height={2 * r} {...garis} />;
  }
}

interface Props {
  a: AlatGambar;
  panel: PanelSld;
  latar: Latar;
  penanda: Map<string, Penanda>;
  /** ClipPath panel ini — didefinisikan Lembar di <Defs> teratas (react-pdf hanya membaca Defs langsung di bawah Svg). */
  idKlip: string;
}

export default function Panel({ a, panel, latar, penanda, idKlip }: Props) {
  const { G, Rect, Text, Line, Polyline, Gambar } = a.E;
  const k = panel.kotak;
  const gelap = latarGelap(latar);
  // Tiap panel Detail berskala sendiri — skalanya ikut di judul.
  const judul = `${panel.judul} · 1 mm ≈ ${Math.round(panel.meterPerMm)} m`;
  return (
    <G>
      <Rect x={k.x} y={k.y} width={k.w} height={k.h} fill={dasarPanel(latar)} />
      <G clipPath={`url(#${idKlip})`}>
        {pakaiUbin(latar) && (
          <G {...(a.filterPudar && latar === "pudar" ? { filter: "url(#pudar)" } : {})}>
            {panel.ubin.map((u) => {
              const src = a.ubin(u);
              return src && (
                <Gambar
                  key={`${u.z}-${u.x}-${u.y}`}
                  src={src}
                  x={u.kotak.x} y={u.kotak.y}
                  width={u.kotak.w + 0.05} height={u.kotak.h + 0.05}
                />
              );
            })}
          </G>
        )}
        {panel.garis.map((g, i) => (
          <Polyline
            key={i}
            points={g.titik.map(([x, y]) => `${x},${y}`).join(" ")}
            fill="none" stroke={warnaSection(g.seksi, latar)} strokeWidth={0.7} strokeLinecap="round" strokeLinejoin="round"
          />
        ))}
        {panel.label.filter((l) => l.tarik).map((l) => (
          <Line key={`p-${l.id}`} x1={l.dari[0]} y1={l.dari[1]} x2={l.ujung[0]} y2={l.ujung[1]} stroke={gelap ? "#CBD5E1" : "#334155"} strokeWidth={0.18} />
        ))}
        {panel.simbol.map((s) => <Simbol key={s.id} a={a} s={s} penanda={penanda} />)}
        {panel.label.map((l) => {
          const f = l.jenis === "gardu" ? KERTAS.HURUF_GARDU : KERTAS.HURUF_KEYPOINT;
          return (
            <G key={`l-${l.id}`}>
              <Rect
                x={l.kotak.x} y={l.kotak.y} width={l.kotak.w} height={l.kotak.h} rx={0.4}
                fill="#fff" fillOpacity={0.94} stroke={l.jenis === "gardu" ? "#94A3B8" : C.navy} strokeWidth={0.15}
              />
              <Text
                x={l.kotak.x + 0.7} y={l.kotak.y + l.kotak.h * 0.74}
                fontFamily={a.huruf} fontSize={f} fontWeight={l.jenis === "gardu" ? 600 : 700} fill={C.tinta}
                {...peregang(a, l.kotak.w - 1.4)}
              >
                {l.teks}
              </Text>
            </G>
          );
        })}
        {panel.detail.map((d) => (
          <G key={`d-${d.nomor}`}>
            <Rect x={d.kotak.x} y={d.kotak.y} width={d.kotak.w} height={d.kotak.h} fill="none" stroke={C.kuning} strokeWidth={0.45} strokeDasharray="1.2 0.8" />
            <Rect x={d.lencana.x} y={d.lencana.y} width={d.lencana.w} height={d.lencana.h} rx={0.6} fill={C.kuning} stroke={C.navyTua} strokeWidth={0.15} />
            <Text x={d.lencana.x + 0.7} y={d.lencana.y + 2.5} fontFamily={a.huruf} fontSize={2.4} fontWeight={800} fill={C.navyTua}
              {...peregang(a, d.lencana.w - 1.4)}>
              {`Detail ${d.nomor}`}
            </Text>
          </G>
        ))}
      </G>
      <Rect x={k.x} y={k.y} width={k.w} height={k.h} fill="none" stroke={C.navy} strokeWidth={0.35} />
      {panel.judul && (
        <G>
          <Rect x={k.x} y={k.y} width={judul.length * 1.75 + 4} height={5} fill={C.navy} />
          <Rect x={k.x} y={k.y + 5} width={judul.length * 1.75 + 4} height={0.6} fill={C.kuning} />
          <Text x={k.x + 2} y={k.y + 3.6} fontFamily={a.huruf} fontSize={3} fontWeight={700} fill="#fff">{judul}</Text>
        </G>
      )}
    </G>
  );
}
