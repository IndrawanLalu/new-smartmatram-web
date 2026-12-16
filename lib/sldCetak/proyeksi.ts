/**
 * Proyeksi peta → kertas (satuan milimeter), untuk SLD bergambar peta.
 *
 * Web Mercator, sama dengan ubin peta jalan: satu "satuan dunia" = satu piksel
 * di zoom 0 (dunia = 256 satuan). Satu panel = satu kotak di kertas yang diisi
 * sebuah wilayah peta dengan skala seragam (tidak melar ke salah satu sumbu).
 *
 * Murni (tanpa React/DOM) supaya dipakai ulang oleh halaman web dan PDF.
 */

export interface Kotak {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Proyeksi {
  /** Kotak panel di kertas (mm). */
  kotak: Kotak;
  /** Titik dunia di sudut kiri-atas panel. */
  x0: number;
  y0: number;
  /** mm per satuan dunia. */
  skala: number;
  /** Meter di lapangan per mm kertas (di lintang tengah panel). */
  meterPerMm: number;
}

export interface Ubin {
  z: number;
  x: number;
  y: number;
  /** Letak ubin di kertas (mm) — bisa sebagian di luar panel (dipotong). */
  kotak: Kotak;
}

const DUNIA = 256;
const KELILING_BUMI = 40_075_016.686;

export function keDunia(lat: number, lng: number): [number, number] {
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return [((lng + 180) / 360) * DUNIA, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * DUNIA];
}

/** Titik peta → titik kertas (mm). */
export function keKertas(p: Proyeksi, lat: number, lng: number): [number, number] {
  const [x, y] = keDunia(lat, lng);
  return [p.kotak.x + (x - p.x0) * p.skala, p.kotak.y + (y - p.y0) * p.skala];
}

/** Wilayah panel `q` (mis. Detail) digambar sebagai kotak di panel `p`. */
export function wilayahDi(p: Proyeksi, q: Proyeksi): Kotak {
  return {
    x: p.kotak.x + (q.x0 - p.x0) * p.skala,
    y: p.kotak.y + (q.y0 - p.y0) * p.skala,
    w: (q.kotak.w / q.skala) * p.skala,
    h: (q.kotak.h / q.skala) * p.skala,
  };
}

/**
 * Wilayah `titik` dimuat ke `kotak` dengan tepi `tepiMm`, diletakkan di tengah.
 * `lebarMinM` mencegah wilayah yang sangat sempit (mis. detail 3 gardu
 * berjarak 20 m) diperbesar tanpa batas.
 */
export function pasWilayah(titik: [number, number][], kotak: Kotak, tepiMm = 8, lebarMinM = 0): Proyeksi {
  const d = titik.map(([la, ln]) => keDunia(la, ln));
  let minX = Math.min(...d.map((t) => t[0]));
  let maxX = Math.max(...d.map((t) => t[0]));
  let minY = Math.min(...d.map((t) => t[1]));
  let maxY = Math.max(...d.map((t) => t[1]));
  const latTengah = titik.reduce((s, t) => s + t[0], 0) / titik.length;
  const meterPerDunia = (KELILING_BUMI * Math.cos((latTengah * Math.PI) / 180)) / DUNIA;

  const minDunia = lebarMinM / meterPerDunia;
  if (maxX - minX < minDunia) {
    const c = (minX + maxX) / 2;
    minX = c - minDunia / 2;
    maxX = c + minDunia / 2;
  }
  if (maxY - minY < minDunia * (kotak.h / kotak.w)) {
    const c = (minY + maxY) / 2;
    const h = minDunia * (kotak.h / kotak.w);
    minY = c - h / 2;
    maxY = c + h / 2;
  }

  const w = Math.max(maxX - minX, 1e-9);
  const h = Math.max(maxY - minY, 1e-9);
  const skala = Math.min((kotak.w - 2 * tepiMm) / w, (kotak.h - 2 * tepiMm) / h);
  const x0 = (minX + maxX) / 2 - kotak.w / 2 / skala;
  const y0 = (minY + maxY) / 2 - kotak.h / 2 / skala;
  return { kotak, x0, y0, skala, meterPerMm: meterPerDunia / skala };
}

/**
 * Ubin peta yang menutupi panel. Zoom dipilih supaya tajam (~`pikselPerMm`
 * piksel ubin per mm kertas, ±150 dpi) tapi jumlah ubinnya tetap wajar.
 */
export function ubinPanel(p: Proyeksi, pikselPerMm = 6, zMaks = 19, ubinMaks = 300): Ubin[] {
  // Di zoom z satu satuan dunia = 2^z piksel ubin = `skala` mm kertas.
  let z = Math.min(zMaks, Math.max(1, Math.ceil(Math.log2(pikselPerMm * p.skala))));
  for (;;) {
    const n = 2 ** z;
    const satuan = DUNIA / n;                 // satuan dunia per ubin
    const ax = Math.floor(p.x0 / satuan);
    const ay = Math.floor(p.y0 / satuan);
    const bx = Math.floor((p.x0 + p.kotak.w / p.skala) / satuan);
    const by = Math.floor((p.y0 + p.kotak.h / p.skala) / satuan);
    if ((bx - ax + 1) * (by - ay + 1) > ubinMaks && z > 1) {
      z--;
      continue;
    }
    const hasil: Ubin[] = [];
    for (let x = ax; x <= bx; x++) {
      for (let y = ay; y <= by; y++) {
        if (y < 0 || y >= n) continue;
        hasil.push({
          z,
          x: ((x % n) + n) % n,
          y,
          kotak: {
            x: p.kotak.x + (x * satuan - p.x0) * p.skala,
            y: p.kotak.y + (y * satuan - p.y0) * p.skala,
            w: satuan * p.skala,
            h: satuan * p.skala,
          },
        });
      }
    }
    return hasil;
  }
}

/** Panjang batang skala yang "bulat" (50 m, 100 m, 200 m, 500 m, 1 km …) ±`targetMm`. */
export function batangSkala(meterPerMm: number, targetMm = 35): { meter: number; mm: number } {
  const ingin = meterPerMm * targetMm;
  const pangkat = 10 ** Math.floor(Math.log10(ingin));
  const pilih = [1, 2, 5, 10].map((k) => k * pangkat).filter((m) => m <= ingin).pop() ?? pangkat;
  return { meter: pilih, mm: pilih / meterPerMm };
}
