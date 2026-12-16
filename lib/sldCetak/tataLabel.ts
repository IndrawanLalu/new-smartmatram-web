import type { Kotak } from "./proyeksi";

/**
 * Penata label peta — supaya label gardu yang berdempetan tidak saling tindih.
 *
 * Simbol TIDAK pernah digeser (letak gardu di peta harus jujur); yang dicari
 * adalah tempat labelnya:
 *   1. Menempel di sekitar simbol (8 arah) bila ada ruang.
 *   2. Kalau tidak, ditarik keluar bertahap makin jauh dengan garis penunjuk.
 *   3. Kalau sampai batas tarikan pun tidak ada ruang → `gagal`; pemanggil
 *      memindahkannya ke panel Detail (perbesaran).
 *
 * Larangan keras: menindih label lain, simbol mana pun, atau keluar bingkai.
 * Larangan lunak (biaya): garis penunjuk memotong garis penunjuk lain atau
 * melewati label lain, label menutupi garis jaringan, tarikan jauh.
 *
 * Rakus (greedy): yang paling sesak dan paling penting ditata lebih dulu.
 * Murni — satuan apa pun (mm kertas di sini).
 */

export interface Butir {
  id: string;
  x: number;
  y: number;
  /** Ukuran kotak label. */
  w: number;
  h: number;
  /** Jari-jari simbol — label tidak boleh menutupinya. */
  r: number;
  /** Makin besar makin dulu ditata (keypoint > gardu). */
  prioritas: number;
}

export interface Letak {
  id: string;
  /** Kotak label (kiri-atas). */
  kotak: Kotak;
  /** Ada garis penunjuk dari simbol ke label. */
  tarik: boolean;
  /** Ujung garis penunjuk di tepi label. */
  ujung: [number, number];
}

export interface OpsiTata {
  bingkai: Kotak;
  /** Titik sampel garis jaringan (label sebaiknya tidak menutupinya). */
  garis?: [number, number][];
  /** Jarak tarikan berturut-turut (mm). Yang terakhir = batas. */
  cincin?: number[];
  /** Kotak yang tidak boleh ditindih (judul, legenda, …). */
  terlarang?: Kotak[];
}

const SEL = 6; // mm — ukuran sel indeks ruang

class Indeks<T> {
  private m = new Map<string, T[]>();
  tambah(k: Kotak, v: T) {
    for (const key of this.sel(k)) {
      const d = this.m.get(key);
      if (d) d.push(v);
      else this.m.set(key, [v]);
    }
  }
  cari(k: Kotak): Set<T> {
    const hasil = new Set<T>();
    for (const key of this.sel(k)) for (const v of this.m.get(key) ?? []) hasil.add(v);
    return hasil;
  }
  private *sel(k: Kotak) {
    for (let i = Math.floor(k.x / SEL); i <= Math.floor((k.x + k.w) / SEL); i++)
      for (let j = Math.floor(k.y / SEL); j <= Math.floor((k.y + k.h) / SEL); j++) yield `${i},${j}`;
  }
}

const tindih = (a: Kotak, b: Kotak, jeda = 0) =>
  a.x < b.x + b.w + jeda && b.x < a.x + a.w + jeda && a.y < b.y + b.h + jeda && b.y < a.y + a.h + jeda;

const didalam = (a: Kotak, b: Kotak) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;

const kotakSimbol = (b: { x: number; y: number; r: number }): Kotak => ({ x: b.x - b.r, y: b.y - b.r, w: 2 * b.r, h: 2 * b.r });

/** Ruas p1–p2 memotong ruas p3–p4 (tidak termasuk ujung yang bersinggungan). */
function potong(p1: [number, number], p2: [number, number], p3: [number, number], p4: [number, number]) {
  const d = (a: [number, number], b: [number, number], c: [number, number]) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const d1 = d(p3, p4, p1), d2 = d(p3, p4, p2), d3 = d(p1, p2, p3), d4 = d(p1, p2, p4);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** Ruas melewati kotak (dicek pada beberapa titik sepanjang ruas). */
function lewatKotak(a: [number, number], b: [number, number], k: Kotak) {
  for (let t = 0.15; t <= 0.85; t += 0.1) {
    const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
    if (x > k.x && x < k.x + k.w && y > k.y && y < k.y + k.h) return true;
  }
  return false;
}

/** Titik di tepi kotak yang paling dekat dengan (x,y) — ujung garis penunjuk. */
function tepiTerdekat(k: Kotak, x: number, y: number): [number, number] {
  return [Math.max(k.x, Math.min(x, k.x + k.w)), Math.max(k.y, Math.min(y, k.y + k.h))];
}

/** Calon kotak label untuk satu butir, urut dari yang paling disukai. */
function* calon(b: Butir, cincin: number[]): Generator<{ k: Kotak; tarik: boolean; biaya: number }> {
  const j = b.r + 0.6; // jarak tempel
  // 1. Menempel: kanan, kiri, atas, bawah, lalu serong.
  const tempel: [number, number, number][] = [
    [b.x + j, b.y - b.h / 2, 0],
    [b.x - j - b.w, b.y - b.h / 2, 0.3],
    [b.x - b.w / 2, b.y - j - b.h, 0.5],
    [b.x - b.w / 2, b.y + j, 0.6],
    [b.x + j * 0.7, b.y - j * 0.7 - b.h, 0.8],
    [b.x + j * 0.7, b.y + j * 0.7, 0.9],
    [b.x - j * 0.7 - b.w, b.y - j * 0.7 - b.h, 1],
    [b.x - j * 0.7 - b.w, b.y + j * 0.7, 1.1],
  ];
  for (const [x, y, biaya] of tempel) yield { k: { x, y, w: b.w, h: b.h }, tarik: false, biaya };

  // 2. Ditarik keluar: cincin makin jauh, 24 arah. Kotak diletakkan supaya
  //    tepinya yang menghadap simbol berada di cincin itu.
  for (const r of cincin) {
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * 2 * Math.PI;
      const cx = b.x + Math.cos(a) * (r + b.w / 2 * Math.abs(Math.cos(a)));
      const cy = b.y + Math.sin(a) * (r + b.h / 2 * Math.abs(Math.sin(a)));
      // Tarikan mendatar lebih rapi dibaca daripada tegak.
      const biaya = 3 + r + Math.abs(Math.sin(a)) * 1.5;
      yield { k: { x: cx - b.w / 2, y: cy - b.h / 2, w: b.w, h: b.h }, tarik: true, biaya };
    }
  }
}

export function tataLabel(butir: Butir[], o: OpsiTata): { letak: Map<string, Letak>; gagal: string[] } {
  const cincin = o.cincin ?? [3, 6, 9, 13, 18];
  const simbol = new Indeks<Butir>();
  for (const b of butir) simbol.tambah(kotakSimbol(b), b);
  const garis = new Indeks<[number, number]>();
  for (const p of o.garis ?? []) garis.tambah({ x: p[0], y: p[1], w: 0, h: 0 }, p);
  const terlarang = o.terlarang ?? [];

  // Kesesakan = jumlah simbol lain dalam 8 mm.
  const sesak = new Map<string, number>();
  for (const b of butir) {
    sesak.set(b.id, simbol.cari({ x: b.x - 8, y: b.y - 8, w: 16, h: 16 }).size - 1);
  }
  const urut = [...butir].sort(
    (a, b) => b.prioritas - a.prioritas || (sesak.get(b.id) ?? 0) - (sesak.get(a.id) ?? 0),
  );

  const label = new Indeks<Letak>();
  const penunjuk: [[number, number], [number, number]][] = [];
  const letak = new Map<string, Letak>();
  const gagal: string[] = [];

  for (const b of urut) {
    let terbaik: { k: Kotak; tarik: boolean; biaya: number; ujung: [number, number] } | null = null;
    for (const c of calon(b, cincin)) {
      if (terbaik && c.biaya >= terbaik.biaya) continue;
      if (!didalam(c.k, o.bingkai)) continue;
      if (terlarang.some((t) => tindih(c.k, t))) continue;
      if ([...label.cari(c.k)].some((l) => tindih(c.k, l.kotak, 0.4))) continue;
      if ([...simbol.cari(c.k)].some((s) => tindih(c.k, kotakSimbol(s), 0.2))) continue;

      let biaya = c.biaya;
      const ujung = tepiTerdekat(c.k, b.x, b.y);
      if (c.tarik) {
        const awal: [number, number] = [b.x, b.y];
        const silang = penunjuk.filter(([p, q]) => potong(awal, ujung, p, q)).length;
        biaya += silang * 6;
        const kotakTarik: Kotak = {
          x: Math.min(b.x, ujung[0]), y: Math.min(b.y, ujung[1]),
          w: Math.abs(ujung[0] - b.x), h: Math.abs(ujung[1] - b.y),
        };
        if ([...label.cari(kotakTarik)].some((l) => lewatKotak(awal, ujung, l.kotak))) biaya += 8;
      }
      // Menutupi garis jaringan: lunak, tiap titik sampel.
      for (const p of garis.cari(c.k)) {
        if (p[0] > c.k.x && p[0] < c.k.x + c.k.w && p[1] > c.k.y && p[1] < c.k.y + c.k.h) biaya += 0.35;
      }
      if (!terbaik || biaya < terbaik.biaya) terbaik = { ...c, biaya, ujung };
    }

    if (!terbaik) {
      gagal.push(b.id);
      continue;
    }
    const l: Letak = { id: b.id, kotak: terbaik.k, tarik: terbaik.tarik, ujung: terbaik.ujung };
    letak.set(b.id, l);
    label.tambah(l.kotak, l);
    if (l.tarik) penunjuk.push([[b.x, b.y], l.ujung]);
  }
  return { letak, gagal };
}

/** Kelompokkan titik yang berdekatan (≤ `jarak`) — bahan panel Detail. */
export function kelompok<T extends { x: number; y: number }>(titik: T[], jarak: number): T[][] {
  const induk = titik.map((_, i) => i);
  const akar = (i: number): number => (induk[i] === i ? i : (induk[i] = akar(induk[i])));
  for (let i = 0; i < titik.length; i++)
    for (let j = i + 1; j < titik.length; j++)
      if (Math.hypot(titik[i].x - titik[j].x, titik[i].y - titik[j].y) <= jarak) induk[akar(i)] = akar(j);
  const grup = new Map<number, T[]>();
  titik.forEach((t, i) => {
    const a = akar(i);
    grup.set(a, [...(grup.get(a) ?? []), t]);
  });
  return [...grup.values()];
}
