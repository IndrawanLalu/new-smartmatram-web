import type { PanelSld, SimbolPanel } from "@/lib/sldCetak/susunLembar";
import { KERTAS } from "@/lib/sldCetak/susunLembar";
import type { Penanda } from "../../_hooks/usePenandaJtm";
import { WARNA_PENANDA_BAWAAN } from "@/lib/penandaJtm";
import { C, dasarPanel, latarGelap, urlUbin, warnaSection, type Latar } from "./tema";

/**
 * Satu panel peta SLD dalam SVG bersatuan mm. Urutan gambar = urutan lapisan:
 * ubin → garis → garis penunjuk → simbol → label → wilayah Detail.
 * Simbol mengikuti bentuk & warna penanda di Pengaturan JTM (`jtm_ref`).
 */

export function Simbol({ s, penanda }: { s: SimbolPanel; penanda: Map<string, Penanda> }) {
  if (s.jenis === "pangkal") {
    return (
      <g>
        <rect x={s.x - 2} y={s.y - 2} width={4} height={4} rx={0.6} fill={C.navyTua} stroke="#fff" strokeWidth={0.35} />
        <text x={s.x} y={s.y + 1} fontSize={2.6} fontWeight={700} fill="#fff" textAnchor="middle">P</text>
      </g>
    );
  }
  const p = penanda.get(s.penanda ?? "");
  const w = p?.warna ?? WARNA_PENANDA_BAWAAN;
  const r = s.jenis === "gardu" ? 1.1 : 1.5;
  const garis = { fill: w, stroke: "#fff", strokeWidth: 0.3 };
  switch (p?.bentuk) {
    case "segitiga":
      return <polygon points={`${s.x},${s.y - r * 1.2} ${s.x + r * 1.1},${s.y + r * 0.8} ${s.x - r * 1.1},${s.y + r * 0.8}`} {...garis} />;
    case "belah":
      return <polygon points={`${s.x},${s.y - r * 1.2} ${s.x + r * 1.2},${s.y} ${s.x},${s.y + r * 1.2} ${s.x - r * 1.2},${s.y}`} {...garis} />;
    case "bulat":
      return <circle cx={s.x} cy={s.y} r={r} {...garis} />;
    default:
      return <rect x={s.x - r} y={s.y - r} width={2 * r} height={2 * r} {...garis} />;
  }
}

interface Props {
  panel: PanelSld;
  latar: Latar;
  penanda: Map<string, Penanda>;
  idKlip: string;
}

export default function PanelSvg({ panel, latar, penanda, idKlip }: Props) {
  const k = panel.kotak;
  const ubin = latar !== "kosong" && latar !== "terang";
  const gelap = latarGelap(latar);
  // Tiap panel Detail berskala sendiri — skalanya ikut di judul.
  const judul = `${panel.judul} · 1 mm ≈ ${Math.round(panel.meterPerMm)} m`;
  return (
    <g>
      <defs>
        <clipPath id={idKlip}>
          <rect x={k.x} y={k.y} width={k.w} height={k.h} />
        </clipPath>
      </defs>
      <rect x={k.x} y={k.y} width={k.w} height={k.h} fill={dasarPanel(latar)} />
      <g clipPath={`url(#${idKlip})`}>
        {ubin && (
          <g filter={latar === "pudar" ? "url(#pudar)" : undefined}>
            {panel.ubin.map((u) => (
              <image
                key={`${u.z}-${u.x}-${u.y}`}
                href={urlUbin(latar, u.z, u.x, u.y)}
                x={u.kotak.x} y={u.kotak.y}
                width={u.kotak.w + 0.05} height={u.kotak.h + 0.05}
                preserveAspectRatio="none"
              />
            ))}
          </g>
        )}
        {panel.garis.map((g, i) => (
          <polyline
            key={i}
            points={g.titik.map(([x, y]) => `${x},${y}`).join(" ")}
            fill="none" stroke={warnaSection(g.seksi, latar)} strokeWidth={0.7} strokeLinecap="round" strokeLinejoin="round"
          />
        ))}
        {panel.label.filter((l) => l.tarik).map((l) => (
          <line key={`p-${l.id}`} x1={l.dari[0]} y1={l.dari[1]} x2={l.ujung[0]} y2={l.ujung[1]} stroke={gelap ? "#CBD5E1" : "#334155"} strokeWidth={0.18} />
        ))}
        {panel.simbol.map((s) => <Simbol key={s.id} s={s} penanda={penanda} />)}
        {panel.label.map((l) => {
          const f = l.jenis === "gardu" ? KERTAS.HURUF_GARDU : KERTAS.HURUF_KEYPOINT;
          return (
            <g key={`l-${l.id}`}>
              <rect
                x={l.kotak.x} y={l.kotak.y} width={l.kotak.w} height={l.kotak.h} rx={0.4}
                fill="#fff" fillOpacity={0.94} stroke={l.jenis === "gardu" ? "#94A3B8" : C.navy} strokeWidth={0.15}
              />
              <text
                x={l.kotak.x + 0.7} y={l.kotak.y + l.kotak.h * 0.74}
                fontSize={f} fontWeight={l.jenis === "gardu" ? 600 : 700} fill={C.tinta}
                textLength={l.kotak.w - 1.4} lengthAdjust="spacingAndGlyphs"
              >
                {l.teks}
              </text>
            </g>
          );
        })}
        {panel.detail.map((d) => (
          <g key={`d-${d.nomor}`}>
            <rect x={d.kotak.x} y={d.kotak.y} width={d.kotak.w} height={d.kotak.h} fill="none" stroke={C.kuning} strokeWidth={0.45} strokeDasharray="1.2 0.8" />
            <rect x={d.lencana.x} y={d.lencana.y} width={d.lencana.w} height={d.lencana.h} rx={0.6} fill={C.kuning} stroke={C.navyTua} strokeWidth={0.15} />
            <text x={d.lencana.x + 0.7} y={d.lencana.y + 2.5} fontSize={2.4} fontWeight={800} fill={C.navyTua}
              textLength={d.lencana.w - 1.4} lengthAdjust="spacingAndGlyphs">
              Detail {d.nomor}
            </text>
          </g>
        ))}
      </g>
      <rect x={k.x} y={k.y} width={k.w} height={k.h} fill="none" stroke={C.navy} strokeWidth={0.35} />
      {panel.judul && (
        <g>
          <rect x={k.x} y={k.y} width={judul.length * 1.75 + 4} height={5} fill={C.navy} />
          <rect x={k.x} y={k.y + 5} width={judul.length * 1.75 + 4} height={0.6} fill={C.kuning} />
          <text x={k.x + 2} y={k.y + 3.6} fontSize={3} fontWeight={700} fill="#fff">{judul}</text>
        </g>
      )}
    </g>
  );
}
