import React from "react";
import type { DocumentProps } from "@react-pdf/renderer";
import { GAMBAR_H, GAMBAR_W, kotak, proyeksi, tempatkan, type Label, type Ruang, type Titik } from "@/lib/gambarSurvey/kertas";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { ambilLatar, ambilLogo, keDataUrl, perkecilFoto } from "@/lib/gambarSurvey/latar";
import type { MaterialLiga, PadamLiga, TemuanLiga } from "../_hooks/useLiga";

/**
 * WO LIGA (8 Des 2026): temuan yang dicentang → lembar A3 seperti gambar
 * survey. Temuan satu objek (gardu / tiang) digabung SATU baris, itemnya
 * dirinci di bawahnya — mis. AM163: pasang cover bushing, arrester, …
 */

export type JenisLiga = TemuanLiga["jenis"];
/** Label peta: objek WO + keypoint latar. */
export type JenisLabelWo = JenisLiga | "KP";
export const LABEL_JENIS: Record<JenisLiga, string> = { JTM: "JTM", JTR: "JTR", GARDU: "Gardu", ROW: "ROW" };
/** Urutan di WO (keputusan user 8 Des): JTM, (JTR), Gardu, ROW — nomor peta ikut urutan ini. */
export const URUT_JENIS: JenisLiga[] = ["JTM", "JTR", "GARDU", "ROW"];
/** Foto per objek di lampiran. */
const FOTO_MAKS = 3;

export interface ItemWo {
  uraian: string;
  material: MaterialLiga[];
}

export interface ObjekWo {
  no: number;
  jenis: JenisLiga;
  ulp: string;
  penyulang: string | null;
  objek: string | null;
  lokasi: string | null;
  lat: number | null;
  lng: number | null;
  tujuan: string | null;
  item: ItemWo[];
  foto: string[];
  titik: Titik | null;
}

/** Jaringan penyulang sebagai latar buram (liga_latar_peta). */
export interface LatarJaringan {
  garis: [Titik, Titik][];
  tiang: Titik[];
  keypoint: Titik[];
  gardu: Titik[];
}

export interface WoLiga {
  /** Judul di blok judul lembar — disunting admin sebelum cetak. */
  judul: string;
  objek: ObjekWo[];
  label: Label<JenisLabelWo>[];
  jaringan: LatarJaringan;
  padam: PadamLiga[];
  skalaM: number;
  latar: string | null;
  /** Rekap material seluruh WO (nama + satuan sama dijumlah). */
  rekap: { nama: string; satuan: string; jumlah: number }[];
  ulp: string;
  penyulang: string[];
  regu: string[];
  paket: string[];
}

const unik = (v: (string | null)[]) => [...new Set(v.filter((x): x is string => !!x))];

/** Regu pelaksana di WO: PERABASAN cukup peran + ULP, tidak sampai nama regu (keputusan user 8 Des). */
export const reguWo = (t: Pick<TemuanLiga, "tujuan" | "tujuanPeran" | "tujuanUlp">) =>
  t.tujuanPeran?.toUpperCase() === "PERABASAN" ? [t.tujuanPeran, t.tujuanUlp].filter(Boolean).join(" · ") : t.tujuan;

/** Titik kertas → koordinat (kebalikan proyeksi Web Mercator di kertas.ts). */
const keKoord = (r: Ruang, x: number, y: number) => {
  const wx = r.x0 + x / r.skala;
  const wy = r.y0 + y / r.skala;
  return { lng: (wx / 256) * 360 - 180, lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * wy) / 256))) * 180) / Math.PI };
};

interface BarisLatar {
  tiang: { lat: number; lng: number; ilat: number | null; ilng: number | null; kp: string | null }[];
  gardu: { kode: string; lat: number; lng: number }[];
}

/** Tiang JTM + gardu + keypoint penyulang di dalam kertas. Gagal = tanpa latar jaringan. */
async function ambilJaringan(ruang: Ruang, penyulang: string[]): Promise<BarisLatar> {
  if (!penyulang.length) return { tiang: [], gardu: [] };
  const a = keKoord(ruang, 0, 0);
  const b = keKoord(ruang, GAMBAR_W, GAMBAR_H);
  const { data, error } = await supabaseBrowser.rpc("liga_latar_peta", {
    p_penyulang: penyulang, p_la0: Math.min(a.lat, b.lat), p_la1: Math.max(a.lat, b.lat), p_ln0: a.lng, p_ln1: b.lng,
  });
  return error || !data ? { tiang: [], gardu: [] } : (data as BarisLatar);
}

/** Padam semua paket temuan WO; penyulang yang sama digabung section-nya. */
const gabungPadam = (temuan: TemuanLiga[], padam: Record<string, PadamLiga[]>): PadamLiga[] => {
  const per = new Map<string, Set<string>>();
  for (const p of unik(temuan.map((t) => t.paket))) for (const x of padam[p] ?? []) {
    const s = per.get(x.penyulang) ?? new Set<string>();
    x.section.forEach((v) => s.add(v));
    per.set(x.penyulang, s);
  }
  return [...per.entries()].map(([penyulang, s]) => ({ penyulang, section: [...s] }));
};

type GrupWo = Omit<ObjekWo, "foto" | "titik"> & { fotoUrl: string[] };

/** Kelompokkan per objek, urut jenis → penyulang → kode. */
function kelompokkan(temuan: TemuanLiga[]): GrupWo[] {
  const per = new Map<string, TemuanLiga[]>();
  for (const t of temuan) {
    const k = t.objek ? `${t.jenis}|${t.penyulang ?? ""}|${t.objek.toUpperCase()}` : t.kunci;
    per.set(k, [...(per.get(k) ?? []), t]);
  }
  return [...per.values()]
    .map((g) => {
      const a = g.find((t) => t.lat !== null && t.lng !== null) ?? g[0];
      return {
        no: 0, jenis: a.jenis, ulp: a.ulp, penyulang: a.penyulang, objek: a.objek, lokasi: a.lokasi,
        lat: a.lat, lng: a.lng, tujuan: unik(g.map(reguWo)).join(", ") || null,
        item: g.map((t) => ({ uraian: t.uraian, material: t.material ?? [] })),
        fotoUrl: unik(g.map((t) => t.fotoUrl)).slice(0, FOTO_MAKS),
      };
    })
    .sort((x, y) =>
      URUT_JENIS.indexOf(x.jenis) - URUT_JENIS.indexOf(y.jenis) ||
      (x.penyulang ?? "").localeCompare(y.penyulang ?? "") ||
      (x.objek ?? "").localeCompare(y.objek ?? "", "id", { numeric: true }),
    )
    .map(({ fotoUrl, ...o }, i) => ({ ...o, no: i + 1, fotoUrl }));
}

/** Foto diperkecil untuk PDF; yang gagal dimuat (mis. Firebase lama) dilewati. */
const fotoPdf = (url: string) => perkecilFoto(url, 700, 0.8).then(keDataUrl, () => null);

/** Judul bawaan blok judul. */
export const judulBawaan = (temuan: TemuanLiga[]) =>
  `Work Order LIGA — Penyulang ${unik(temuan.map((t) => t.penyulang)).join(", ") || "—"}`;

export async function buatWoLiga(temuan: TemuanLiga[], oleh: string, padamPaket: Record<string, PadamLiga[]>, judul: string): Promise<Blob> {
  const padam = gabungPadam(temuan, padamPaket);
  const grup = kelompokkan(temuan);
  const berTitik = grup.filter((g) => g.lat !== null && g.lng !== null);
  const p = berTitik.length ? proyeksi(berTitik.map((g) => ({ lat: g.lat!, lng: g.lng! }))) : null;

  const penyulangLatar = unik([...temuan.map((t) => t.penyulang?.toUpperCase() ?? null), ...padam.map((x) => x.penyulang)]);
  const [foto, logo, latar, jar, { pdf }, { default: WoLigaPdf }] = await Promise.all([
    Promise.all(grup.map((g) => Promise.all(g.fotoUrl.map(fotoPdf)))),
    ambilLogo(),
    p ? ambilLatar(p.ruang) : Promise.resolve(null),
    p ? ambilJaringan(p.ruang, penyulangLatar).catch(() => ({ tiang: [], gardu: [] }) as BarisLatar) : Promise.resolve({ tiang: [], gardu: [] } as BarisLatar),
    import("@react-pdf/renderer"),
    import("./WoLigaPdf"),
  ]);

  const objek: ObjekWo[] = grup.map((g, i) => ({
    ...g,
    foto: foto[i].filter((x): x is string => !!x),
    titik: p && g.lat !== null && g.lng !== null ? p.ke({ lat: g.lat, lng: g.lng }) : null,
  }));
  const ke = (lat: number, lng: number) => p!.ke({ lat, lng });
  const jaringan: LatarJaringan = p
    ? {
        garis: jar.tiang.filter((t) => t.ilat !== null && t.ilng !== null).map((t) => [ke(t.lat, t.lng), ke(t.ilat!, t.ilng!)]),
        tiang: jar.tiang.filter((t) => !t.kp).map((t) => ke(t.lat, t.lng)),
        keypoint: jar.tiang.filter((t) => t.kp).map((t) => ke(t.lat, t.lng)),
        gardu: jar.gardu.map((g) => ke(g.lat, g.lng)),
      }
    : { garis: [], tiang: [], keypoint: [], gardu: [] };
  const ada = objek.filter((o) => o.titik);
  // Label objek WO wajib tampil; nama keypoint latar hanya bila ada tempat.
  const label = tempatkan<JenisLabelWo>(
    [
      ...ada.map((o) => ({ ...o.titik!, teks: `${o.no}${o.objek ? ` ${o.objek}` : ""}`, jenis: o.jenis as JenisLabelWo, ukuran: 7.5, wajib: true })),
      ...jar.tiang.filter((t) => t.kp).map((t) => ({ ...ke(t.lat, t.lng), teks: t.kp!, jenis: "KP" as const, ukuran: 6, wajib: false })),
    ],
    ada.map((o) => kotak(o.titik!, 6)),
    [],
  );

  const rekap = new Map<string, { nama: string; satuan: string; jumlah: number }>();
  for (const o of objek) for (const it of o.item) for (const m of it.material) {
    const k = `${m.nama.toUpperCase()}|${(m.satuan ?? "").toUpperCase()}`;
    const r = rekap.get(k) ?? { nama: m.nama, satuan: m.satuan ?? "", jumlah: 0 };
    r.jumlah += Number(m.jumlah);
    rekap.set(k, r);
  }

  const wo: WoLiga = {
    judul: judul.trim() || judulBawaan(temuan),
    objek, label, latar, jaringan, padam,
    skalaM: p?.skalaM ?? 1,
    rekap: [...rekap.values()].sort((a, b) => a.nama.localeCompare(b.nama, "id")),
    ulp: unik(temuan.map((t) => t.ulp)).join(", "),
    penyulang: unik(temuan.map((t) => t.penyulang)),
    regu: unik(temuan.map(reguWo)),
    paket: unik(temuan.map((t) => t.paket)),
  };
  const el = React.createElement(WoLigaPdf, { wo, logo, oleh }) as unknown as React.ReactElement<DocumentProps>;
  return pdf(el).toBlob();
}
