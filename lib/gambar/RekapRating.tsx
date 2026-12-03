import type { GambarBingkai } from "./aset";
import { Bingkai } from "./Bingkai";
import { BULAN, C, rentang, WARNA_BINTANG } from "./gaya";
import { Ikon } from "./ikon";
import { AreaUtama, JudulKartu, KartuAngka, KartuUtama, Panel } from "./kartu";
import { Sel, Tabel, type Kolom } from "./Tabel";

/**
 * Gambar Rekap Performa Yantek per Petugas (dulu Rekap Rating, 2 Des 2026) —
 * satu ULP, satu bulan: WO gangguan, WO/Hari, Penugasan Khusus (P0), P0/Hari,
 * dan rating bintang.
 * Hitungannya `buildStats` halaman Analisis Yantek (Total WO = semua baris,
 * rata-rata hanya dari baris berrating). Semua angka ringkasan dihitung di sini
 * dari `petugas` — tidak ada angka yang diketik tangan.
 */

export interface PetugasRating {
  nama: string;
  totalWO: number;
  /** Jumlah rating per bintang, indeks 0–5. */
  r: number[];
  /** Penugasan Khusus (P0) yang diikuti petugas ini. */
  p0: number;
  /** Hari bertugas (tanggal berbeda ber-WO gangguan) — penyebut WO/Hari & P0/Hari. */
  hari: number;
}

interface RekapRatingProps {
  gambar: GambarBingkai;
  ulp: string;
  /** YYYY-MM-DD — rentang data yang ikut. */
  dari: string;
  sampai: string;
  /** Sudah urut: ★5 terbanyak, lalu Total WO. */
  petugas: PetugasRating[];
  /** Tingkat ULP, kode G / P UNIK: total, positif (★3–5), negatif (★1–2). */
  total: { wo: number; p0: number; positif: number; negatif: number };
  /** Laporan rating negatif (bintang 1–2), kode G unik, urut waktu lapor. tgl = YYYY-MM-DD. */
  negatif: { no: string; rating: number; tgl: string; petugas: string[] }[];
  halaman: number;
  jumlahHalaman: number;
  /** Waktu unduh WITA (kiniWita) — di footer. */
  dibuat: string;
}

export const BARIS_PER_HALAMAN = 30;

/** Kartu kanan bawah (menggantikan "Fokus Kita", 2 Des 2026): satu blok per
 *  laporan (kode · tanggal · bintang, lalu nama petugas) — muat 5 laporan (±44 px per blok). */
const MUAT_NEGATIF = 5;
/** Nama petugas satu baris (±58 huruf pada 14 px, sesudah ikon); sisanya "+n". */
const MUAT_HURUF_NAMA = 58;
/** "EDWIN SUHADA" → "Edwin Suhada": huruf besar semua terlalu lebar untuk kartu panel. */
const kapitalAwal = (n: string) => n.toLowerCase().replace(/(^|\s)\S/g, (h) => h.toUpperCase());
const daftarNama = (nama0: string[]) => {
  const nama = nama0.map(kapitalAwal);
  let teks = "";
  for (let i = 0; i < nama.length; i++) {
    const coba = teks ? `${teks}, ${nama[i]}` : nama[i];
    const sisa = nama.length - i - 1;
    if (coba.length + (sisa ? 4 : 0) > MUAT_HURUF_NAMA && teks) return `${teks} +${nama.length - i}`;
    teks = coba;
  }
  return teks;
};

const rataRata = (r: number[]) => {
  const n = r.reduce((a, b) => a + b, 0);
  return n ? r.reduce((s, c, i) => s + c * i, 0) / n : null;
};
const teksRata = (v: number | null) => (v === null ? "–" : v.toFixed(2));
const persen = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : "—");
/** Perlu perhatian: punya rating 1 atau 2 bintang. */
const perhatian = (p: PetugasRating) => p.r[1] + p.r[2] > 0;

const perHari = (n: number, hari: number) => (hari > 0 && n > 0 ? (n / hari).toFixed(1) : "–");

const warnaBintang = (b: number, n: number) => (!n ? C.pudar : b <= 2 ? C.merah : b === 5 ? C.hijauTua : C.tinta);

/** Lebar yang dipindah dari tabel ke panel kanan (kolom bintang cukup sempit — isinya angka). */
const GESER = 160;

/** No, Nama, Total WO, WO/Hari, P0, P0/Hari, ★1–★5, Rata-rata = 1392 − GESER = 1232. */
const kolom = (nomorAwal: number): Kolom<PetugasRating>[] => [
  { kepala: "No", latar: C.navy, lebar: 60, isi: (_, i) => String(nomorAwal + i), gaya: () => ({ color: C.tintaLembut }) },
  { kepala: "Nama Petugas", ikon: "orang", latar: C.navy, lebar: 330, rata: "kiri", isi: (p) => p.nama },
  { kepala: "Total WO", ikon: "dokumen", latar: C.navy, lebar: 110, isi: (p) => String(p.totalWO) },
  { kepala: "WO/Hari", latar: C.biru, lebar: 100, isi: (p) => perHari(p.totalWO, p.hari), gaya: () => ({ color: C.tintaLembut }) },
  { kepala: "P0", ikon: "kalender", latar: C.navyTua, lebar: 100, isi: (p) => (p.p0 ? String(p.p0) : "–") },
  { kepala: "P0/Hari", latar: C.biru, lebar: 100, isi: (p) => perHari(p.p0, p.hari), gaya: () => ({ color: C.tintaLembut }) },
  ...[1, 2, 3, 4, 5].map(
    (b): Kolom<PetugasRating> => ({
      kepala: String(b), ikon: "bintang", latar: WARNA_BINTANG[b - 1], lebar: 66,
      isi: (p) => (p.r[b] ? String(p.r[b]) : "–"),
      gaya: (p) => ({ fontWeight: 800, color: warnaBintang(b, p.r[b]) }),
    }),
  ),
  {
    kepala: "Rata-rata", ikon: "grafik", latar: C.biruTerang, lebar: 102,
    isi: (p) => (
      <div style={{ display: "flex", width: 86, height: 17, borderRadius: 5, background: C.biruMuda, alignItems: "center", justifyContent: "center", fontWeight: 800, color: C.navy }}>
        {teksRata(rataRata(p.r))}
      </div>
    ),
  },
];

/** Baris di bawah tabel: TOTAL lalu RATA-RATA / HARI. */
const BARIS_BAWAH = { position: "absolute", left: 16, width: 1398 - GESER, height: 38, display: "flex", background: C.biruMuda, borderRadius: 10, fontSize: 20, fontWeight: 800, color: C.navy } as const;

export function RekapRating({ gambar, ulp, dari, sampai, petugas, total, negatif, halaman, jumlahHalaman, dibuat }: RekapRatingProps) {
  const r = [0, 1, 2, 3, 4, 5].map((i) => petugas.reduce((n, p) => n + (p.r[i] ?? 0), 0));
  // Rata-rata per petugas per hari (keputusan user 2 Des): rerata kolom WO/Hari & P0/Hari.
  const bertugas = petugas.filter((p) => p.hari > 0);
  const rerata = (f: (p: PetugasRating) => number) =>
    bertugas.length ? (bertugas.reduce((a, p) => a + f(p) / p.hari, 0) / bertugas.length).toFixed(1) : "–";
  const rata = rataRata(r);
  const mulai = (halaman - 1) * BARIS_PER_HALAMAN;
  const k = kolom(mulai + 1);
  const [y, m] = sampai.split("-").map(Number);

  return (
    <Bingkai
      gambar={gambar}
      unit={`ULP ${ulp}`}
      judul="REKAP PERFORMA YANTEK"
      judulAksen="PER PETUGAS"
      dibuat={dibuat}
      meta={[
        { ikon: "kalender", teks: `${BULAN[m - 1]} ${y}` },
        { ikon: "lokasi", teks: `ULP ${ulp}` },
        { ikon: "grup", teks: `${petugas.length} Petugas` },
        { ikon: "kalender", teks: `Periode: ${rentang(dari, sampai)}` },
      ]}
      keterangan={
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span>Diurutkan dari bintang 5 terbanyak</span>
          <span>→</span>
          <span>baris bertanda merah punya rating 1 atau 2 bintang</span>
          <span style={{ color: C.tintaLembut }}>· P0 = Penugasan Khusus · TOTAL = nomor G/P unik</span>
          {jumlahHalaman > 1 && <span style={{ color: C.tintaLembut }}>{`· Halaman ${halaman}/${jumlahHalaman}`}</span>}
        </div>
      }
    >
      <AreaUtama geser={GESER}>
        <Tabel
          kolom={k}
          baris={petugas.slice(mulai, mulai + BARIS_PER_HALAMAN)}
          kunci={(p) => p.nama}
          tinggiKepala={46}
          tinggiBaris={19.4}
          ukuranHuruf={16}
          merah={perhatian}
          ikonKepala={19}
        />
        <div style={{ ...BARIS_BAWAH, bottom: 56 }}>
          <Sel k={k[0]}>{""}</Sel>
          <Sel k={k[1]}>TOTAL</Sel>
          <Sel k={k[2]}>{String(total.wo)}</Sel>
          <Sel k={k[3]}>{""}</Sel>
          <Sel k={k[4]}>{String(total.p0)}</Sel>
          <Sel k={k[5]}>{""}</Sel>
          {[1, 2, 3, 4, 5].map((b) => (
            <Sel key={b} k={k[b + 5]} style={{ color: b === 5 ? C.hijauTua : WARNA_BINTANG[b - 1] }}>
              {String(r[b])}
            </Sel>
          ))}
          <Sel k={k[11]}>{teksRata(rata)}</Sel>
        </div>
        {/* Rerata kolom per petugas — bukan kode unik ÷ hari (itu beban seluruh ULP). */}
        <div style={{ ...BARIS_BAWAH, bottom: 14, fontSize: 18, background: C.zebra }}>
          <Sel k={k[0]}>{""}</Sel>
          <Sel k={k[1]}>RATA-RATA / HARI PER PETUGAS</Sel>
          <Sel k={k[2]}>{""}</Sel>
          <Sel k={k[3]}>{rerata((p) => p.totalWO)}</Sel>
          <Sel k={k[4]}>{""}</Sel>
          <Sel k={k[5]}>{rerata((p) => p.p0)}</Sel>
        </div>
      </AreaUtama>

      <Panel geser={GESER}>
        <KartuUtama ikon="bintang" judul="Rata-rata Rating" nilai={teksRata(rata)} keterangan="dari 5.00" />
        {/* Kode G unik; persen dari TOTAL laporan (kode G unik), keputusan user 2 Des. */}
        <KartuAngka
          ikon="bintang" ikonWarna={C.hijau} judul="Rating Positif (bintang 3–5)" nilai={String(total.positif)}
          keterangan={`(${persen(total.positif, total.wo)} dari ${total.wo} laporan)`}
          warna={C.hijauTua} latar={C.hijauMuda} tepi="#BFE5C7" porsi={null} tinggi={112}
        />
        <KartuAngka
          ikon="bintang" ikonWarna={C.merah} judul="Rating Negatif (bintang 1–2)" nilai={String(total.negatif)}
          keterangan={`(${persen(total.negatif, total.wo)} dari ${total.wo} laporan)`}
          warna={C.merahTua} latar={C.merahMuda} tepi="#F6C4C4" porsi={null} tinggi={112}
        />
        {/* Kartu Total WO dilepas (2 Des): angkanya ada di baris TOTAL tabel. */}
        <KartuNegatif daftar={negatif} />
      </Panel>
    </Bingkai>
  );
}

/** Daftar laporan rating negatif — tiap laporan satu blok putih beraksen merah
 *  di atas latar gradasi merah muda (2 Des: latar polos dinilai kurang menarik). */
function KartuNegatif({ daftar }: { daftar: RekapRatingProps["negatif"] }) {
  const tampil = daftar.length > MUAT_NEGATIF ? daftar.slice(0, MUAT_NEGATIF - 1) : daftar;
  const sisa = daftar.length - tampil.length;
  return (
    <div
      style={{
        flexGrow: 1, minHeight: 0, display: "flex", flexDirection: "column", position: "relative", overflow: "hidden",
        borderRadius: 16, padding: "14px 18px", border: "2px solid #F6C4C4",
        background: `linear-gradient(160deg, ${C.merahMuda} 0%, #FFF8F8 55%, ${C.putih} 100%)`,
      }}
    >
      {/* Hiasan bintang pudar di pojok — penanda kartu rating. */}
      <div style={{ position: "absolute", right: -18, top: -16, display: "flex", opacity: 0.12 }}>
        <Ikon nama="bintang" ukuran={130} warna={C.merah} />
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <JudulKartu ikon="peringatan" warna={C.merah} teks="Laporan Rating Negatif" />
        <div style={{ display: "flex", height: 30, padding: "0 12px", alignItems: "center", borderRadius: 15, background: C.merah, color: C.putih, fontSize: 17, fontWeight: 800 }}>
          {`${daftar.length} laporan`}
        </div>
      </div>
      {daftar.length === 0 ? (
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 16, fontSize: 19, fontWeight: 700, color: C.hijauTua }}>
          <Ikon nama="centang" ukuran={26} warna={C.hijau} />
          Tidak ada rating 1–2 bulan ini
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10 }}>
          {tampil.map((x) => (
            <div
              key={x.no}
              style={{
                display: "flex", flexDirection: "column", padding: "4px 10px 4px 12px", borderRadius: 10,
                background: C.putih, borderLeft: `5px solid ${C.merah}`, boxShadow: "0 1px 3px rgba(198,40,40,.15)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10, height: 19, fontSize: 15.5, fontWeight: 800, color: C.navy }}>
                <span>{x.no}</span>
                <span style={{ fontWeight: 600, color: C.tintaLembut }}>{`${x.tgl.slice(8, 10)}/${x.tgl.slice(5, 7)}`}</span>
                <span
                  style={{
                    display: "flex", alignItems: "center", gap: 3, marginLeft: "auto", height: 19, padding: "0 8px",
                    borderRadius: 10, background: C.merahMuda, color: C.merahTua, fontSize: 14,
                  }}
                >
                  <Ikon nama="bintang" ukuran={13} warna={C.merah} />{String(x.rating)}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, height: 17, fontSize: 14, fontWeight: 600, color: C.tintaLembut }}>
                <Ikon nama="grup" ukuran={14} warna={C.tintaLembut} />
                {daftarNama(x.petugas)}
              </div>
            </div>
          ))}
          {sisa > 0 && <div style={{ display: "flex", fontSize: 15, fontWeight: 700, color: C.merahTua }}>{`+${sisa} laporan lagi`}</div>}
        </div>
      )}
    </div>
  );
}
