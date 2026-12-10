import { ambilRentang } from "@/lib/yantekStore";
import { buildPapanJuara, type PetugasSkor } from "@/app/admin/yantek/_lib/juara";
import {
  durasiSah, extractPrefix, median, p0PerPetugas, POSKO_MAP, rata, toDateStr,
  type P0Row, type YantekRow,
} from "@/app/admin/yantek/_lib/yantek";
import { periode, rentang, toStr, type Periode } from "../argumen";
import { P, type Alat, type KonteksAlat } from "../jenis";

/**
 * Performa petugas yantek dari tarikan APKT (menu Analisis Yantek) — rumus
 * Papan Juara, rating, response & recovery memakai `_lib/juara.ts` dan
 * `_lib/yantek.ts` yang sama dengan layar. Ambang minimal WO juara = 5,
 * sama dengan bawaan tab Juara.
 */

const MIN_WO_JUARA = 5;
/** Bawaan bila tabel `yantek_sla` kosong — sama dengan SLA_DEFAULT di useYantekSla.ts. */
const SLA_BAWAAN = { response: 45, recovery: 90 };

// Satu bulan tarikan APKT bisa beberapa MB; pertanyaan beruntun tentang bulan
// yang sama tidak perlu menariknya ulang. Disimpan 5 menit per bulan × jenis.
const SIMPAN_MS = 5 * 60_000;
const simpanan = new Map<string, { kapan: number; rows: unknown[] }>();

async function barisBulan(k: KonteksAlat, p: Periode, jenis: "gangguan" | "khusus"): Promise<unknown[]> {
  const { awal, akhir } = rentang(p);
  const kunci = `${jenis}|${awal}`;
  const ada = simpanan.get(kunci);
  if (ada && Date.now() - ada.kapan < SIMPAN_MS) return ada.rows;
  const sampai = new Date(Date.parse(akhir) - 86_400_000).toISOString().slice(0, 10);
  const isi = await ambilRentang(k.sb as Parameters<typeof ambilRentang>[0], awal, sampai, jenis);
  const rows = isi.flatMap((x) => x.rows);
  simpanan.set(kunci, { kapan: Date.now(), rows });
  return rows;
}

async function slaUlp(k: KonteksAlat, ulp: string | null) {
  const { data } = await k.sb.from("yantek_sla").select("ulp,target_response_menit,target_recovery_menit");
  const r = (ulp && data?.find((x) => x.ulp === ulp)) || data?.find((x) => x.ulp === "ALL");
  return r ? { response: Number(r.target_response_menit), recovery: Number(r.target_recovery_menit) } : SLA_BAWAAN;
}

const ringkasPetugas = (s: PetugasSkor, p0: Map<string, number>) => ({
  peringkat: s.peringkat,
  nama: s.nama,
  skor: Math.round(s.skor),
  jumlah_wo: s.totalWO,
  // Dua desimal: rata-rata rating berdesakan di 4,9x — satu desimal membuat semuanya "5".
  rating_rata2: s.nilai.rating === null ? null : Math.round(s.nilai.rating * 100) / 100,
  wo_dinilai_pelanggan: s.adaRating,
  bintang_5: s.bintangLima,
  response_median_menit: s.nilai.response === null ? null : Math.round(s.nilai.response),
  recovery_median_menit: s.nilai.recovery === null ? null : Math.round(s.nilai.recovery),
  p0_penugasan_khusus: p0.get(s.nama) ?? 0,
});

/**
 * Model 8B sering tidak mengisi `nama` ("kinerja edwin bulan lalu" → tanpa
 * nama, lalu ringkasan seluruh ULP disajikan sebagai kinerja Edwin; uji 10 Des
 * 2026). Cadangan: cari kata di pertanyaan (≥4 huruf) yang sama dengan salah
 * satu kata nama petugas pada periode itu.
 */
function namaDiPertanyaan(pertanyaan: string, nama: string[]): string | undefined {
  const kata = new Set(pertanyaan.toUpperCase().match(/[A-Z]{4,}/g) ?? []);
  for (const n of nama) for (const k of n.toUpperCase().split(/\s+/)) if (k.length >= 4 && kata.has(k)) return k;
  return undefined;
}

export const performaYantek: Alat = {
  nama: "performa_petugas_yantek",
  sumber: "Analisis Yantek (APKT)",
  deskripsi:
    "Performa petugas YANTEK (pelayanan gangguan pelanggan dari APKT): Papan Juara (peringkat & skor gabungan rating 50% + jumlah WO + response + recovery), rating bintang, response & recovery time (median menit), pelanggaran SLA, P0 (penugasan khusus), rating negatif (bintang 1–2). Bisa satu petugas (nama) atau seluruh papan. Bawaan bulan berjalan. Pakai untuk 'juara yantek', 'kinerja petugas X', 'response time', 'rating petugas'.",
  parameter: {
    type: "object",
    properties: {
      tahun: P.tahun, bulan: P.bulan, ulp: P.ulp,
      nama: { type: "string", description: "WAJIB diisi dengan nama orang yang disebut di pertanyaan (sebagian nama cukup). Kosongkan bila tidak ada nama orang." },
    },
  },
  async jalankan(args, k) {
    const p = periode(args, "bulan");
    const ulp = k.ulp(args.ulp);
    const posko = ulp ? POSKO_MAP.find((x) => x.ulp === ulp)?.kode : null;
    const dalam = (waktu: string | undefined, personil: string | undefined) => {
      if (!waktu) return false;
      const d = toDateStr(waktu);
      if (!d.startsWith(String(p.tahun)) || (p.bulan && Number(d.slice(5, 7)) !== p.bulan)) return false;
      return !posko || extractPrefix(personil ?? "") === posko;
    };

    const [semua, semuaP0, sla] = await Promise.all([
      barisBulan(k, p, "gangguan"),
      barisBulan(k, p, "khusus"),
      slaUlp(k, ulp),
    ]);
    const rows = (semua as YantekRow[]).filter((r) => dalam(r.waktu_lapor, r.personil_yantek));
    if (!rows.length) return { periode: p.label, ulp: ulp ?? "semua ULP", info: "Belum ada data yantek APKT untuk periode ini (diunggah di menu Analisis Yantek)." };
    const p0 = p0PerPetugas((semuaP0 as P0Row[]).filter((r) => dalam(r.waktu_catat, r.personil_yantek)));

    const resp = durasiSah(rows, "durasi_menit_response");
    const reco = durasiSah(rows, "durasi_menit_recovery");
    const bintang = rows.map((r) => r.rating).filter((v): v is number => typeof v === "number");
    const { papan, totalPetugas } = buildPapanJuara(rows, MIN_WO_JUARA);

    // Petugas yang dicari diambil dari papan resmi (skor & peringkat sama dengan
    // layar); yang di bawah ambang WO dari papan tanpa ambang, tanpa peringkat.
    const semuaPetugas = [...papan, ...buildPapanJuara(rows, 1).papan.filter((s) => !papan.some((x) => x.nama === s.nama))];
    const cari = toStr(args.nama)?.toUpperCase() ?? namaDiPertanyaan(k.pertanyaan, semuaPetugas.map((s) => s.nama));
    const cocok = cari ? semuaPetugas.filter((s) => s.nama.toUpperCase().includes(cari)) : [];

    return {
      periode: p.label,
      ulp: ulp ?? "semua ULP",
      ringkasan_seluruh_petugas: {
        jumlah_wo: rows.length,
        jumlah_petugas: totalPetugas,
        rating_rata2: bintang.length ? Math.round(rata(bintang) * 100) / 100 : null,
        wo_dinilai_pelanggan: bintang.length,
        persen_wo_dinilai: Math.round((bintang.length / rows.length) * 100),
        wo_rating_negatif_bintang_1_2: bintang.filter((v) => v <= 2).length,
        response_median_menit: resp.length ? Math.round(median(resp)) : null,
        recovery_median_menit: reco.length ? Math.round(median(reco)) : null,
        sla_menit: sla,
        melewati_sla_response: resp.filter((m) => m > sla.response).length,
        melewati_sla_recovery: reco.filter((m) => m > sla.recovery).length,
      },
      ...(cari
        ? {
            petugas_dicari: cocok.length
              ? cocok.slice(0, 3).map((s) => papan.includes(s)
                  ? ringkasPetugas(s, p0)
                  : { ...ringkasPetugas(s, p0), peringkat: null, skor: null, catatan: `Tidak diperingkat: kurang dari ${MIN_WO_JUARA} WO.` })
              : `Tidak ada petugas bernama "${cari}" pada periode ini.`,
          }
        : {}),
      papan_juara_10_besar: papan.slice(0, 10).map((s) => ringkasPetugas(s, p0)),
      aturan_juara: `Skor 0–100: rating 50% (rata-rata bintang × banyaknya penilaian), jumlah WO, response, recovery masing-masing 1/6. Minimal ${MIN_WO_JUARA} WO untuk diperingkat.`,
    };
  },
};
