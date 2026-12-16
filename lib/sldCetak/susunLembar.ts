import type { GarduInfo, GrafSld, Simpul } from "@/lib/sld";
import { keKertas, pasWilayah, ubinPanel, wilayahDi, type Kotak, type Proyeksi, type Ubin } from "./proyeksi";
import { kelompok, tataLabel, type Butir, type Letak } from "./tataLabel";

/**
 * SLD bergambar peta, kertas A3 mendatar (mm). Murni: dari graf SLD
 * (`lib/sld.ts`) menjadi lembar-lembar siap gambar — dipakai halaman web
 * (SVG) dan nanti PDF, supaya keduanya identik.
 *
 *   Lembar 1      : seluruh penyulang. Label gardu ditata; yang tetap tidak
 *                   muat masuk wilayah "Detail n" (kotak putus-putus).
 *   Lembar Detail : perbesaran tiap wilayah, 1–4 panel per lembar.
 *   Lembar Tabel  : semua gardu (kode, nama, kVA, seksi, detail).
 */

export const A3 = { w: 420, h: 297 };
const TEPI = 8;
const KEPALA = 26;
const KAKI = 21;
const KOTAK_PETA: Kotak = { x: TEPI, y: KEPALA, w: A3.w - 2 * TEPI, h: A3.h - KEPALA - KAKI };

/** Panel Detail minimal sekian kali lebih besar dari lembar utama. */
const PERBESAR_MIN = 2.5;
const HURUF_GARDU = 2.1; // mm
const HURUF_KEYPOINT = 2.4;
const lebarTeks = (teks: string, f: number) => teks.length * f * 0.6 + 1.4;

/**
 * Section JTM dari tabel `section`/`section_tiang` — sama dengan lapisan
 * Section di /peta (urutan = urutan nama, jadi nomor warnanya pun sama).
 * Kosong (section belum disusun) → section dibagi di pangkal & tiap keypoint.
 */
export interface DataSection {
  nama: string[];
  /** id tiang → nomor section. */
  dariTiang: Map<string, number>;
  /** Tiang hulu tiap section (bentang yang masuk ke sini milik section sebelumnya). */
  hulu: Set<string>;
}

export type JenisItem = "pangkal" | "keypoint" | "gardu";

interface Item {
  id: string;
  lat: number;
  lng: number;
  jenis: JenisItem;
  penanda: string | null;
  teks: string;
  seksi: number;
}

export interface SimbolPanel {
  id: string;
  x: number;
  y: number;
  jenis: JenisItem;
  penanda: string | null;
}

export interface LabelPanel extends Letak {
  teks: string;
  jenis: JenisItem;
  dari: [number, number];
}

export interface PanelSld {
  kotak: Kotak;
  judul: string | null;
  meterPerMm: number;
  ubin: Ubin[];
  /** `seksi` = nomor section (warna dipilih penggambar, ikut latar). */
  garis: { titik: [number, number][]; seksi: number }[];
  simbol: SimbolPanel[];
  label: LabelPanel[];
  /** Wilayah panel "Detail n" yang digambar di panel ini (kotak putus-putus). */
  detail: { nomor: number; kotak: Kotak; lencana: Kotak }[];
  /** Label yang tetap tidak muat (di panel Detail). */
  tidakMuat: number;
}

export interface BarisGardu {
  kode: string;
  nama: string | null;
  kva: number | null;
  seksi: string;
  detail: number | null;
}

export interface Lembar {
  jenis: "utama" | "detail" | "tabel";
  judul: string;
  panel: PanelSld[];
  baris: BarisGardu[];
}

export interface DokumenSld {
  penyulang: string;
  km: number;
  jumlahGardu: number;
  totalKva: number;
  /** Nama section, urut nomornya. */
  seksi: string[];
  lembar: Lembar[];
}

/** Simpul → item bergambar + seksi (seksi baru mulai di pangkal & tiap keypoint). */
function susunItem(g: GrafSld, gardu: Map<string, GarduInfo>, labelPenanda: Map<string, string>, section: DataSection | null) {
  const seksiDari = new Map<string, number>();
  const namaSeksi: string[] = [];
  const items: Item[] = [];
  const garis: { titik: [number, number][]; seksi: number }[] = [];

  const teksKeypoint = (s: Simpul) =>
    s.jenis === "pangkal"
      ? s.nama ?? `Pangkal ${g.penyulang}`
      : [s.penanda ? labelPenanda.get(s.penanda) ?? s.penanda.toUpperCase() : "", s.nama].filter(Boolean).join(" ");

  // Lebar dulu dari akar: hulu selalu diproses sebelum anaknya.
  const antre = [...g.akar];
  while (antre.length) {
    const s = g.simpul.get(antre.shift()!)!;
    const seksiHulu = s.indukId ? seksiDari.get(s.indukId) ?? 0 : -1;
    let seksi = seksiHulu;
    let seksiGaris = Math.max(seksiHulu, 0);
    if (section) {
      seksi = section.dariTiang.get(s.id) ?? Math.max(seksiHulu, 0);
      // Bentang yang masuk ke tiang hulu section masih milik section sebelumnya.
      if (!section.hulu.has(s.id) || seksiHulu < 0) seksiGaris = seksi;
    } else if (s.jenis === "pangkal" || s.jenis === "keypoint") {
      seksi = namaSeksi.length;
      namaSeksi.push(teksKeypoint(s));
    }
    seksiDari.set(s.id, seksi);
    if (s.jalur.length > 1) garis.push({ titik: s.jalur, seksi: seksiGaris });

    if (s.jenis === "pangkal" || s.jenis === "keypoint") {
      items.push({ id: s.id, lat: s.lat, lng: s.lng, jenis: s.jenis, penanda: s.penanda, teks: teksKeypoint(s), seksi });
    } else if (s.jenis === "gardu" && s.gardu) {
      const info = gardu.get(s.gardu.toUpperCase());
      const kva = info?.daya ?? null;
      items.push({
        id: s.id, lat: s.lat, lng: s.lng, jenis: "gardu", penanda: "gardu",
        teks: kva ? `${s.gardu} · ${kva} kVA` : s.gardu, seksi: Math.max(seksiHulu, 0),
      });
    }
    antre.push(...s.anak);
  }
  return { items, garis, namaSeksi: section ? section.nama : namaSeksi };
}

const butirDari = (it: Item, x: number, y: number): Butir => {
  const f = it.jenis === "gardu" ? HURUF_GARDU : HURUF_KEYPOINT;
  return {
    id: it.id, x, y, w: lebarTeks(it.teks, f), h: f * 1.35,
    r: it.jenis === "gardu" ? 1.1 : 1.5, prioritas: it.jenis === "gardu" ? 0 : it.jenis === "keypoint" ? 1 : 2,
  };
};

/** Sampel titik garis tiap ±1,5 mm — bahan biaya "label menutupi jaringan". */
function sampelGaris(garis: { titik: [number, number][] }[]): [number, number][] {
  const hasil: [number, number][] = [];
  for (const g of garis) {
    for (let i = 1; i < g.titik.length; i++) {
      const [a, b] = [g.titik[i - 1], g.titik[i]];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5));
      for (let k = 0; k <= n; k++) hasil.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
  }
  return hasil;
}

/** Gambar satu panel: proyeksikan, tata label. Item di luar panel diabaikan. */
function gambarPanel(
  p: Proyeksi, items: Item[], garisLL: { titik: [number, number][]; seksi: number }[], judul: string | null,
): { panel: PanelSld; gagal: Item[]; xy: Map<string, [number, number]>; proyeksi: Proyeksi } {
  const di = (x: number, y: number) =>
    x >= p.kotak.x && x <= p.kotak.x + p.kotak.w && y >= p.kotak.y && y <= p.kotak.y + p.kotak.h;
  const xy = new Map<string, [number, number]>();
  for (const it of items) xy.set(it.id, keKertas(p, it.lat, it.lng));
  const tampak = items.filter((it) => di(...xy.get(it.id)!));

  const garis = garisLL.map((g) => ({ titik: g.titik.map(([la, ln]) => keKertas(p, la, ln)), seksi: g.seksi }));
  const perId = new Map(tampak.map((it) => [it.id, it]));
  const { letak, gagal } = tataLabel(
    tampak.map((it) => butirDari(it, ...xy.get(it.id)!)),
    { bingkai: p.kotak, garis: sampelGaris(garis).filter(([x, y]) => di(x, y)) },
  );
  const label: LabelPanel[] = [...letak.values()].map((l) => {
    const it = perId.get(l.id)!;
    return { ...l, teks: it.teks, jenis: it.jenis, dari: xy.get(l.id)! };
  });
  return {
    panel: {
      kotak: p.kotak, judul, meterPerMm: p.meterPerMm, ubin: ubinPanel(p), garis,
      simbol: tampak.map((it) => ({ id: it.id, x: xy.get(it.id)![0], y: xy.get(it.id)![1], jenis: it.jenis, penanda: it.penanda })),
      label, detail: [], tidakMuat: 0,
    },
    gagal: gagal.map((id) => perId.get(id)!),
    xy,
    proyeksi: p,
  };
}

export function susunDokumen(
  g: GrafSld, gardu: Map<string, GarduInfo>, labelPenanda: Map<string, string>, section: DataSection | null = null,
): DokumenSld {
  const { items, garis, namaSeksi } = susunItem(g, gardu, labelPenanda, section?.nama.length ? section : null);
  const semuaTitik: [number, number][] = [...items.map((i) => [i.lat, i.lng] as [number, number]), ...garis.flatMap((x) => x.titik)];
  const utama = gambarPanel(pasWilayah(semuaTitik, KOTAK_PETA, 6), items, garis, null);

  // Yang tidak muat → dikelompokkan (≤ 12 mm di lembar utama) → panel Detail.
  // Kelompok terbesar dulu. Kelompok berikutnya DIGABUNG ke Detail yang sudah
  // ada selama gabungannya masih diperbesar ≥ PERBESAR_MIN kali lembar utama —
  // supaya kumpulan yang bersebelahan tidak pecah jadi banyak panel kecil.
  const grup = kelompok(utama.gagal.map((it) => ({ it, x: utama.xy.get(it.id)![0], y: utama.xy.get(it.id)![1] })), 12)
    .sort((a, b) => b.length - a.length);
  const lebarP = (KOTAK_PETA.w - 6) / 2;
  const tinggiP = (KOTAK_PETA.h - 6) / 2;
  const kotakDetail = (i: number): Kotak => ({
    x: KOTAK_PETA.x + (i % 2) * (lebarP + 6),
    y: KOTAK_PETA.y + Math.floor((i % 4) / 2) * (tinggiP + 6),
    w: lebarP, h: tinggiP,
  });
  const anggota: Item[][] = [];
  const wilayah: Proyeksi[] = [];
  const pas = (its: Item[], i: number) => pasWilayah(its.map((t) => [t.lat, t.lng] as [number, number]), kotakDetail(i), 14, 300);
  for (const gr of grup) {
    const its = gr.map((t) => t.it);
    let masuk = -1;
    for (let i = 0; i < wilayah.length && masuk < 0; i++) {
      const coba = pas([...anggota[i], ...its], i);
      if (coba.skala >= utama.proyeksi.skala * PERBESAR_MIN) {
        anggota[i].push(...its);
        wilayah[i] = coba;
        masuk = i;
      }
    }
    if (masuk < 0) {
      anggota.push(its);
      wilayah.push(pas(its, wilayah.length));
    }
  }
  const detailDari = new Map<string, number>();
  anggota.forEach((its, i) => its.forEach((it) => detailDari.set(it.id, i + 1)));
  // Panel sesudah jumlahnya pasti: 1 Detail = selembar penuh, 2 = berdampingan,
  // 3+ = 2 × 2 (ukuran yang dipakai saat menggabung tadi).
  const kotakAkhir = (i: number): Kotak =>
    anggota.length === 1 ? KOTAK_PETA
      : anggota.length === 2 ? { ...KOTAK_PETA, x: KOTAK_PETA.x + i * (lebarP + 6), w: lebarP }
        : kotakDetail(i);
  anggota.forEach((its, i) => {
    wilayah[i] = pasWilayah(its.map((t) => [t.lat, t.lng] as [number, number]), kotakAkhir(i), 14, 300);
  });

  // Di lembar utama: kotak putus-putus = wilayah tiap Detail (seperti inset peta cetak).
  utama.panel.detail = wilayah.map((pd, i) => ({
    nomor: i + 1, kotak: wilayahDi(utama.proyeksi, pd), lencana: { x: 0, y: 0, w: 0, h: 0 },
  }));
  // Lencana "Detail n": ditata SESUDAH label, label yang sudah ada jadi larangan.
  if (utama.panel.detail.length) {
    const { letak } = tataLabel(
      utama.panel.detail.map((d) => ({
        id: String(d.nomor), x: d.kotak.x, y: d.kotak.y, w: lebarTeks(`Detail ${d.nomor}`, 2.4), h: 3.4, r: 0.5, prioritas: 0,
      })),
      { bingkai: KOTAK_PETA, terlarang: utama.panel.label.map((l) => l.kotak), cincin: [2, 5, 9, 14] },
    );
    for (const d of utama.panel.detail) {
      d.lencana = letak.get(String(d.nomor))?.kotak ?? { x: d.kotak.x, y: d.kotak.y - 3.6, w: lebarTeks(`Detail ${d.nomor}`, 2.4), h: 3.4 };
    }
  }

  const lembar: Lembar[] = [{ jenis: "utama", judul: `SLD Penyulang ${g.penyulang}`, panel: [utama.panel], baris: [] }];

  // Panel Detail: 4 per lembar (2 × 2).
  wilayah.forEach((pd, i) => {
    if (i % 4 === 0) lembar.push({ jenis: "detail", judul: `SLD Penyulang ${g.penyulang} — Detail`, panel: [], baris: [] });
    const d = gambarPanel(pd, items, garis, `Detail ${i + 1}`);
    d.panel.tidakMuat = d.gagal.length;
    lembar[lembar.length - 1].panel.push(d.panel);
  });

  // Tabel gardu, urut seksi lalu kode; 3 kolom × 40 baris per lembar.
  const baris: BarisGardu[] = items
    .filter((it) => it.jenis === "gardu")
    .map((it) => {
      const kode = it.teks.split(" · ")[0];
      const info = gardu.get(kode.toUpperCase());
      return { kode, nama: info?.nama ?? null, kva: info?.daya ?? null, seksi: namaSeksi[it.seksi] ?? "-", detail: detailDari.get(it.id) ?? null };
    })
    .sort((a, b) => namaSeksi.indexOf(a.seksi) - namaSeksi.indexOf(b.seksi) || a.kode.localeCompare(b.kode));
  for (let i = 0; i < baris.length; i += 120) {
    lembar.push({ jenis: "tabel", judul: `SLD Penyulang ${g.penyulang} — Daftar Gardu`, panel: [], baris: baris.slice(i, i + 120) });
  }

  return {
    penyulang: g.penyulang,
    km: g.km,
    jumlahGardu: baris.length,
    totalKva: baris.reduce((s, b) => s + (b.kva ?? 0), 0),
    seksi: namaSeksi,
    lembar,
  };
}

export const KERTAS = { A3, TEPI, KEPALA, KAKI, KOTAK_PETA, HURUF_GARDU, HURUF_KEYPOINT };
