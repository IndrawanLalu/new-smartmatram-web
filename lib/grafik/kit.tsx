import type React from "react";
import { C, HURUF_JUDUL } from "@/lib/gambar/gaya";

/**
 * Perangkat grafik untuk gambar PNG (next/og). Gayanya resep grafik pilihan
 * user (memori chart-style-arsir, sama dengan ArsirPattern di web): batang
 * berarsir diagonal bertepi tegas, periode berjalan diarsir lebih rapat,
 * pembanding periode lain = garis putus abu.
 *
 * Bidang grafik = satu <svg> (batang, garis, kisi); semua TEKS ditaruh sebagai
 * <div> berposisi absolut di atasnya — teks di dalam svg tidak memakai huruf
 * Barlow di Satori.
 */

export const ABU = "#64748B";

/**
 * Pola arsir — salin resep ArsirPattern web (opacity 0,14 / jarak 6; berjalan 0,28 / 4).
 * FUNGSI biasa, bukan komponen: Satori tidak menjalankan komponen React di dalam
 * <svg> — seluruh svg-nya hilang tanpa galat (uji 12 Des 2026).
 */
export function arsir(id: string, warna: string, rapat?: boolean) {
  const j = rapat ? 4 : 6;
  return (
    <pattern key={id} id={id} patternUnits="userSpaceOnUse" width={j} height={j} patternTransform="rotate(45)">
      <rect width={j} height={j} fill={warna} fillOpacity={rapat ? 0.28 : 0.14} />
      <line x1={0} y1={0} x2={0} y2={j} stroke={warna} strokeWidth={2} />
    </pattern>
  );
}

/** Batas atas sumbu yang habis dibagi 4 garis kisi dengan angka bulat (rapat, tanpa ruang kosong besar). */
export function skalaAtas(maks: number) {
  if (maks <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(maks));
  for (const k of [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8, 10]) if (k * p >= maks) return k * p;
  return 10 * p;
}

/** Jumlah berjalan sebelum tiap butir: [3, 5, 2] → [0, 3, 8]. */
export const awalKumulatif = (xs: number[]) => xs.map((_, i) => xs.slice(0, i).reduce((a, b) => a + b, 0));

export const fmt = (n: number, desimal = 0) => n.toLocaleString("id-ID", { maximumFractionDigits: desimal });

/** Kepala panel grafik: judul besar + kalimat insight + legenda kanan. */
export function KepalaPanel({ judul, insight, legenda }: { judul: string; insight: string; legenda?: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 10 }}>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ fontFamily: HURUF_JUDUL, fontSize: 38, fontWeight: 800, color: C.navy, lineHeight: 1.05 }}>{judul}</div>
        <div style={{ fontSize: 20, fontWeight: 600, color: C.tintaLembut, marginTop: 4 }}>{insight}</div>
      </div>
      {legenda}
    </div>
  );
}

/** Butir legenda: kotak arsir (batang) atau garis putus (pembanding). */
export function Legenda({ butir }: { butir: { teks: string; warna: string; garis?: boolean }[] }) {
  return (
    <div style={{ display: "flex", gap: 22, marginTop: 8 }}>
      {butir.map((b) => (
        <div key={b.teks} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 17, fontWeight: 700, color: C.tintaLembut }}>
          {b.garis ? (
            <div style={{ width: 30, height: 0, borderTop: `3px dashed ${b.warna}` }} />
          ) : (
            <div style={{ width: 22, height: 16, borderRadius: 4, border: `2px solid ${b.warna}`, background: `${b.warna}33` }} />
          )}
          <span>{b.teks}</span>
        </div>
      ))}
    </div>
  );
}

interface BatangTegakProps {
  id: string;
  lebar: number;
  tinggi: number;
  label: string[];
  nilai: (number | null)[];
  warna: string | string[];
  /** Garis putus abu: periode lain (tahun lalu). */
  pembanding?: (number | null)[];
  /** Penanda target per batang (garis pendek tebal). */
  target?: (number | null)[];
  /** Indeks periode berjalan — diarsir rapat. */
  sorot?: number;
  desimal?: number;
  /** Teks kecil di bawah label sumbu (mis. rentang tanggal). */
  subLabel?: string[];
  /** Cip selisih di bawah label (mis. vs tahun lalu); `baikTurun` = turun berwarna hijau. */
  delta?: (number | null)[];
  baikTurun?: boolean;
  /** Pita penanda di atas satu batang, mis. "PUNCAK". */
  catatan?: { indeks: number; teks: string; warna: string };
  /** Ruang di atas batang (bawaan 58 untuk angka + pita); grafik pita kecil boleh lebih rapat. */
  ruangAtas?: number;
  /** Garis datar putus berlabel, mis. rata-rata harian. */
  garis?: { nilai: number; teks: string; warna: string };
}

const KIRI_SUMBU = 64;
const ATAS = 58;

/** Grafik batang tegak berarsir + garis pembanding + penanda target. */
export function BatangTegak(p: BatangTegakProps) {
  const n = p.label.length;
  const semua = [...p.nilai, ...(p.pembanding ?? []), ...(p.target ?? [])].filter((v): v is number => v !== null);
  const puncak = Math.max(0, ...semua) * 1.08;
  // Cacah kecil: batas atas habis dibagi 4 supaya angka kisi bulat (bukan 2,5 / 7,5).
  const atas = !p.desimal && puncak < 40 ? Math.max(4, Math.ceil(puncak / 4) * 4) : skalaAtas(puncak);
  const w = p.lebar - KIRI_SUMBU;
  const bawahSumbu = 40 + (p.subLabel ? 16 : 0) + (p.delta ? 36 : 0);
  const ruang = p.ruangAtas ?? ATAS;
  const h = p.tinggi - bawahSumbu - ruang;
  const slot = w / n;
  const lb = Math.min(slot * 0.58, 120);
  const y = (v: number) => ruang + h - (v / atas) * h;
  const x = (i: number) => KIRI_SUMBU + slot * i + slot / 2;
  const warna = (i: number) => (Array.isArray(p.warna) ? p.warna[i] : p.warna);
  const angkaAtas = n <= 16;
  const kisi = (h < 140 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((f) => f * atas);
  const titikBanding = (p.pembanding ?? []).map((v, i) => (v === null ? null : `${x(i)},${y(v)}`)).filter(Boolean);
  const warnaUnik = [...new Set(p.label.map((_, i) => warna(i)))];

  return (
    <div style={{ display: "flex", position: "relative", width: p.lebar, height: p.tinggi }}>
      <svg width={p.lebar} height={p.tinggi} viewBox={`0 0 ${p.lebar} ${p.tinggi}`} style={{ position: "absolute", left: 0, top: 0 }}>
        <defs>
          {warnaUnik.map((c, k) => arsir(`${p.id}a${k}`, c))}
          {warnaUnik.map((c, k) => arsir(`${p.id}r${k}`, c, true))}
        </defs>
        {kisi.map((v) => (
          <line key={v} x1={KIRI_SUMBU} x2={p.lebar} y1={y(v)} y2={y(v)} stroke={v === 0 ? "#B8C6DB" : "#E3EAF4"} strokeWidth={v === 0 ? 2 : 1.5} strokeDasharray={v === 0 ? undefined : "6 6"} />
        ))}
        {p.nilai.map((v, i) => {
          if (v === null || v <= 0) return null;
          const k = warnaUnik.indexOf(warna(i));
          const tinggiBatang = Math.max(3, y(0) - y(v));
          return (
            <rect key={i} x={x(i) - lb / 2} y={y(0) - tinggiBatang} width={lb} height={tinggiBatang} rx={8}
              fill={`url(#${p.id}${i === p.sorot ? "r" : "a"}${k})`} stroke={warna(i)} strokeWidth={2.5} />
          );
        })}
        {(p.target ?? []).map((t, i) => (t === null || t <= 0 ? null : (
          <line key={`t${i}`} x1={x(i) - lb / 2 - 8} x2={x(i) + lb / 2 + 8} y1={y(t)} y2={y(t)} stroke={C.navyTua} strokeWidth={4} strokeLinecap="round" />
        )))}
        {p.garis && <line x1={KIRI_SUMBU} x2={p.lebar} y1={y(p.garis.nilai)} y2={y(p.garis.nilai)} stroke={p.garis.warna} strokeWidth={2.5} strokeDasharray="9 6" />}
        {titikBanding.length > 1 && <polyline points={titikBanding.join(" ")} fill="none" stroke={ABU} strokeWidth={3} strokeDasharray="9 7" />}
        {(p.pembanding ?? []).map((v, i) => (v === null ? null : <circle key={`c${i}`} cx={x(i)} cy={y(v)} r={5} fill="#fff" stroke={ABU} strokeWidth={2.5} />))}
      </svg>
      {kisi.map((v) => (
        <div key={v} style={{ position: "absolute", left: 0, width: KIRI_SUMBU - 12, top: y(v) - 11, display: "flex", justifyContent: "flex-end", fontSize: 15, fontWeight: 600, color: C.pudar }}>
          {fmt(v, p.desimal)}
        </div>
      ))}
      {p.label.map((l, i) => (
        <div key={l + i} style={{ position: "absolute", left: x(i) - slot / 2, width: slot, top: ruang + h + 10, display: "flex", flexDirection: "column", alignItems: "center" }}>
          <span style={{ fontSize: n > 12 ? 15 : 18, fontWeight: i === p.sorot ? 800 : 700, color: i === p.sorot ? C.navy : C.tintaLembut }}>{l}</span>
          {p.subLabel && <span style={{ fontSize: 13, fontWeight: 600, color: C.pudar }}>{p.subLabel[i]}</span>}
          {p.delta && p.delta[i] !== null && p.delta[i] !== undefined && <CipDelta n={p.delta[i]!} baikTurun={p.baikTurun} />}
        </div>
      ))}
      {p.garis && (
        <div style={{ position: "absolute", left: p.lebar - 260, width: 260, top: y(p.garis.nilai) - 24, display: "flex", justifyContent: "flex-end" }}>
          <span style={{ fontSize: 13.5, fontWeight: 800, color: p.garis.warna, background: "rgba(255,255,255,0.9)", borderRadius: 6, padding: "0 6px" }}>{p.garis.teks}</span>
        </div>
      )}
      {p.catatan && p.nilai[p.catatan.indeks] ? (
        <div style={{ position: "absolute", left: x(p.catatan.indeks) - 70, width: 140, top: y(p.nilai[p.catatan.indeks]!) - 62, display: "flex", justifyContent: "center" }}>
          <span style={{ fontSize: 13, fontWeight: 800, letterSpacing: 1.5, color: C.putih, background: p.catatan.warna, borderRadius: 8, padding: "2px 9px" }}>{p.catatan.teks}</span>
        </div>
      ) : null}
      {angkaAtas && p.nilai.map((v, i) => (v === null || v <= 0 ? null : (
        <div key={`v${i}`} style={{ position: "absolute", left: x(i) - 60, width: 120, top: Math.min(y(v), p.target?.[i] ? y(p.target[i]!) : 9e9) - 30, display: "flex", justifyContent: "center", fontFamily: HURUF_JUDUL, fontSize: 24, fontWeight: 800, color: warna(i) }}>
          {fmt(v, p.desimal)}
        </div>
      )))}
    </div>
  );
}

/** Cip "+12" / "−5" berwarna dengan panah kecil. */
function CipDelta({ n, baikTurun }: { n: number; baikTurun?: boolean }) {
  const baik = baikTurun ? n < 0 : n > 0;
  const w = n === 0 ? C.pudar : baik ? C.hijau : C.merah;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 3, marginTop: 5, padding: "1px 7px 1px 4px", borderRadius: 9, background: n === 0 ? "#EEF3FA" : baik ? C.hijauMuda : C.merahMuda }}>
      {n !== 0 && <Panah naik={n > 0} warna={w} ukuran={14} />}
      <span style={{ fontSize: 13.5, fontWeight: 800, color: w }}>{n === 0 ? "0" : fmt(Math.abs(n))}</span>
    </div>
  );
}

/** Pita komposisi 100%: satu batang bersegmen berarsir + nama & persen di bawah tiap segmen. */
export function PitaKomposisi({ id, lebar, judul, potong }: { id: string; lebar: number; judul: string; potong: { nama: string; nilai: number; warna: string }[] }) {
  const total = potong.reduce((a, b) => a + b.nilai, 0) || 1;
  const lebarBatang = lebar - 210;
  const lebarSeg = potong.map((s) => (s.nilai / total) * lebarBatang);
  const awal = awalKumulatif(lebarSeg);
  const seg = potong.map((s, i) => ({ ...s, x: awal[i], w: lebarSeg[i], persen: Math.round((s.nilai / total) * 100) }));
  return (
    <div style={{ display: "flex", alignItems: "flex-start", width: lebar, gap: 16 }}>
      <div style={{ width: 194, display: "flex", flexDirection: "column", paddingTop: 4 }}>
        <span style={{ fontSize: 17, fontWeight: 800, color: C.navy }}>{judul}</span>
        <span style={{ fontSize: 14, fontWeight: 600, color: C.pudar }}>{`${fmt(total)} kejadian`}</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", width: lebarBatang }}>
        <svg width={lebarBatang} height={30} viewBox={`0 0 ${lebarBatang} 30`}>
          <defs>{seg.map((s, k) => arsir(`${id}${k}`, s.warna, true))}</defs>
          {seg.map((s, k) => (s.w < 1 ? null : <rect key={k} x={s.x + 1.5} y={2} width={Math.max(s.w - 3, 1)} height={26} rx={7} fill={`url(#${id}${k})`} stroke={s.warna} strokeWidth={2.5} />))}
        </svg>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 16, marginTop: 8 }}>
          {seg.map((s, k) => (
            <div key={k} style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div style={{ width: 11, height: 11, borderRadius: 6, background: s.warna }} />
              <span style={{ fontSize: 14.5, fontWeight: 700, color: C.tintaLembut }}>{s.nama}</span>
              <span style={{ fontSize: 15, fontWeight: 800, color: s.warna }}>{`${s.persen}%`}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export interface BarisMendatar {
  label: string;
  sub?: string;
  /** Panjang batang (0–skala). */
  nilai: number | null;
  warna: string;
  /** Teks besar di ujung kanan, mis. "86%". */
  teks: string;
  /** Teks kecil sesudahnya, mis. "45/52 KMS". */
  teksKecil?: string;
}

/** Peringkat/capaian mendatar: label kiri, batang berarsir, angka kanan; garis acuan opsional. */
export function BatangMendatar({ id, lebar, baris, skala, acuan, lebarLabel = 380, tinggiBaris }: {
  id: string; lebar: number; baris: BarisMendatar[]; skala: number;
  acuan?: { nilai: number; teks: string; warna: string }[]; lebarLabel?: number; tinggiBaris: number;
}) {
  const lebarAngka = 210;
  const lb = lebar - lebarLabel - lebarAngka - 16;
  const tb = Math.min(34, tinggiBaris * 0.58);
  const tinggi = baris.length * tinggiBaris;
  const warnaUnik = [...new Set(baris.map((b) => b.warna))];
  const px = (v: number) => (Math.min(v, skala) / skala) * lb;

  return (
    <div style={{ display: "flex", position: "relative", width: lebar, height: tinggi + 26 }}>
      <svg width={lebar} height={tinggi + 26} viewBox={`0 0 ${lebar} ${tinggi + 26}`} style={{ position: "absolute", left: 0, top: 0 }}>
        <defs>{warnaUnik.map((c, k) => arsir(`${id}${k}`, c))}</defs>
        {baris.map((b, i) => (
          <rect key={`l${i}`} x={lebarLabel} y={i * tinggiBaris + (tinggiBaris - tb) / 2} width={lb} height={tb} rx={tb / 2} fill="#EEF3FA" />
        ))}
        {baris.map((b, i) => (b.nilai === null || b.nilai <= 0 ? null : (
          <rect key={`b${i}`} x={lebarLabel} y={i * tinggiBaris + (tinggiBaris - tb) / 2} width={Math.max(tb, px(b.nilai))} height={tb} rx={tb / 2}
            fill={`url(#${id}${warnaUnik.indexOf(b.warna)})`} stroke={b.warna} strokeWidth={2.5} />
        )))}
        {(acuan ?? []).map((a) => (
          <line key={a.teks} x1={lebarLabel + px(a.nilai)} x2={lebarLabel + px(a.nilai)} y1={0} y2={tinggi} stroke={a.warna} strokeWidth={2.5} strokeDasharray="7 6" />
        ))}
      </svg>
      {baris.map((b, i) => (
        <div key={b.label + i} style={{ position: "absolute", left: 0, top: i * tinggiBaris, height: tinggiBaris, width: lebarLabel - 14, display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <div style={{ display: "block", fontSize: 19, fontWeight: 700, color: C.tinta, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{b.label}</div>
          {b.sub && <div style={{ display: "block", fontSize: 14, fontWeight: 600, color: C.pudar, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{b.sub}</div>}
        </div>
      ))}
      {baris.map((b, i) => (
        <div key={`t${i}`} style={{ position: "absolute", left: lebar - lebarAngka, width: lebarAngka, top: i * tinggiBaris, height: tinggiBaris, display: "flex", alignItems: "baseline", justifyContent: "flex-end", gap: 8, paddingTop: tinggiBaris / 2 - 18 }}>
          <span style={{ fontFamily: HURUF_JUDUL, fontSize: 32, fontWeight: 800, color: b.warna }}>{b.teks}</span>
          {b.teksKecil && <span style={{ fontSize: 14, fontWeight: 600, color: C.pudar }}>{b.teksKecil}</span>}
        </div>
      ))}
      {(acuan ?? []).map((a) => (
        <div key={`a${a.teks}`} style={{ position: "absolute", left: lebarLabel + px(a.nilai) - 90, width: 180, top: tinggi + 2, display: "flex", justifyContent: "center", fontSize: 14, fontWeight: 700, color: a.warna }}>
          {a.teks}
        </div>
      ))}
    </div>
  );
}

/** Cincin porsi (donat) dengan angka besar di tengah. */
export function Donat({ ukuran, potong, tengah, bawah }: {
  ukuran: number; potong: { nilai: number; warna: string }[]; tengah: string; bawah: string;
}) {
  const r = ukuran / 2 - 18;
  const keliling = 2 * Math.PI * r;
  const total = potong.reduce((a, b) => a + b.nilai, 0) || 1;
  const panjang = potong.map((s) => (s.nilai / total) * keliling);
  const awal = awalKumulatif(panjang);
  return (
    <div style={{ display: "flex", position: "relative", width: ukuran, height: ukuran }}>
      <svg width={ukuran} height={ukuran} viewBox={`0 0 ${ukuran} ${ukuran}`} style={{ position: "absolute", left: 0, top: 0 }}>
        <circle cx={ukuran / 2} cy={ukuran / 2} r={r} fill="none" stroke="#EEF3FA" strokeWidth={28} />
        {potong.map((s, i) => {
          const pjg = panjang[i];
          return s.nilai > 0 ? (
            <circle key={i} cx={ukuran / 2} cy={ukuran / 2} r={r} fill="none" stroke={s.warna} strokeWidth={28}
              strokeDasharray={`${Math.max(pjg - 3, 0)} ${keliling}`} strokeDashoffset={-awal[i]}
              transform={`rotate(-90 ${ukuran / 2} ${ukuran / 2})`} />
          ) : null;
        })}
      </svg>
      <div style={{ position: "absolute", left: 0, top: 0, width: ukuran, height: ukuran, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <span style={{ fontFamily: HURUF_JUDUL, fontSize: ukuran * 0.24, fontWeight: 800, color: C.navy, lineHeight: 1 }}>{tengah}</span>
        <span style={{ fontSize: 16, fontWeight: 700, color: C.tintaLembut }}>{bawah}</span>
      </div>
    </div>
  );
}

/** Panah naik/turun (glyph ▲▼ tidak ada di huruf Barlow). */
export function Panah({ naik, warna, ukuran = 30 }: { naik: boolean; warna: string; ukuran?: number }) {
  return (
    <svg width={ukuran} height={ukuran} viewBox="0 0 24 24">
      <path d={naik ? "M12 3 L21 15 H15 V21 H9 V15 H3 Z" : "M12 21 L21 9 H15 V3 H9 V9 H3 Z"} fill={warna} />
    </svg>
  );
}

/** Kartu insight kecil: label, angka besar berwarna, keterangan + panah naik/turun. */
export function KartuInsight({ judul, nilai, ket, warna, tinggi = 118, arah }: { judul: string; nilai: string; ket: string; warna: string; tinggi?: number; arah?: "naik" | "turun" }) {
  return (
    <div style={{ height: tinggi, flexShrink: 0, display: "flex", flexDirection: "column", justifyContent: "center", background: C.putih, border: "2px solid #C6DBF3", borderLeft: `8px solid ${warna}`, borderRadius: 16, padding: "10px 20px" }}>
      <div style={{ fontSize: 18, fontWeight: 700, color: C.tintaLembut }}>{judul}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        {arah && <Panah naik={arah === "naik"} warna={warna} />}
        <span style={{ fontFamily: HURUF_JUDUL, fontSize: 52, fontWeight: 800, color: warna, lineHeight: 1.05 }}>{nilai}</span>
        <span style={{ fontSize: 17, fontWeight: 700, color: C.tintaLembut }}>{ket}</span>
      </div>
    </div>
  );
}

/** Daftar peringkat ringkas di kartu panel (nomor, nama, angka, bilah kecil). */
export function KartuPeringkat({ judul, butir, warna }: { judul: string; butir: { nama: string; nilai: number; teks: string }[]; warna: string }) {
  const maks = Math.max(1, ...butir.map((b) => b.nilai));
  return (
    <div style={{ flexGrow: 1, minHeight: 0, display: "flex", flexDirection: "column", background: C.putih, border: "2px solid #C6DBF3", borderRadius: 16, padding: "14px 20px", gap: 9 }}>
      <div style={{ fontSize: 19, fontWeight: 800, color: C.navy }}>{judul}</div>
      {butir.map((b, i) => (
        <div key={b.nama + i} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ width: 26, height: 26, borderRadius: 13, background: i === 0 ? warna : "#EEF3FA", color: i === 0 ? C.putih : C.tintaLembut, fontSize: 14, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>{String(i + 1)}</span>
            <span style={{ display: "block", flexGrow: 1, fontSize: 16.5, fontWeight: 700, color: C.tinta, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 250 }}>{b.nama}</span>
            <span style={{ fontSize: 18, fontWeight: 800, color: warna }}>{b.teks}</span>
          </div>
          <div style={{ display: "flex", height: 6, marginLeft: 36, borderRadius: 3, background: "#EEF3FA" }}>
            <div style={{ width: `${(b.nilai / maks) * 100}%`, height: 6, borderRadius: 3, background: warna }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Meteran setengah lingkaran 0–100%: busur berwarna per ambang + jarum laju (opsional). */
export function Meteran({ lebar, persen, warna, label, laju }: { lebar: number; persen: number | null; warna: string; label: string; laju?: number | null }) {
  const r = lebar / 2 - 22;
  const cx = lebar / 2;
  const cy = r + 22;
  const titik = (f: number) => {
    const a = Math.PI * (1 - Math.min(Math.max(f, 0), 1));
    return `${cx + r * Math.cos(a)} ${cy - r * Math.sin(a)}`;
  };
  const busur = (f: number) => `M ${titik(0)} A ${r} ${r} 0 0 1 ${titik(f)}`;
  const f = (persen ?? 0) / 100;
  return (
    <div style={{ display: "flex", position: "relative", width: lebar, height: cy + 12 }}>
      <svg width={lebar} height={cy + 12} viewBox={`0 0 ${lebar} ${cy + 12}`} style={{ position: "absolute", left: 0, top: 0 }}>
        <path d={busur(1)} fill="none" stroke="#EEF3FA" strokeWidth={30} strokeLinecap="round" />
        {persen !== null && persen > 0 && <path d={busur(f)} fill="none" stroke={warna} strokeWidth={30} strokeLinecap="round" />}
        {laju !== null && laju !== undefined && (() => {
          const a = Math.PI * (1 - Math.min(laju, 1));
          return <line x1={cx + (r - 26) * Math.cos(a)} y1={cy - (r - 26) * Math.sin(a)} x2={cx + (r + 26) * Math.cos(a)} y2={cy - (r + 26) * Math.sin(a)} stroke={C.navyTua} strokeWidth={4} strokeLinecap="round" />;
        })()}
      </svg>
      <div style={{ position: "absolute", left: 0, width: lebar, top: cy - 62, display: "flex", flexDirection: "column", alignItems: "center" }}>
        <span style={{ fontFamily: HURUF_JUDUL, fontSize: 58, fontWeight: 800, color: warna, lineHeight: 1 }}>{persen === null ? "–" : `${persen}%`}</span>
        <span style={{ fontSize: 16, fontWeight: 700, color: C.tintaLembut }}>{label}</span>
      </div>
    </div>
  );
}
