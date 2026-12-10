import { fetchAllRows } from "@/lib/supabasePaginate";
import { META } from "@/app/admin/kinerja-yantek/_lib/kinerjaMeta";
import { keBarisBulanan, rekapBulanan } from "@/app/admin/kinerja-yantek/_lib/realisasiBulanan";
import { ULP_VALID, bulanIniWita, periode, satuDesimal, toTanggal } from "../argumen";
import { P, type Alat } from "../jenis";

/**
 * Kinerja Pelayanan Teknik (menu Kinerja Yantek) — angka dari fungsi database
 * yang SAMA dengan layar `/admin/kinerja-yantek` dan Beranda HP, label & satuan
 * dari `kinerjaMeta.ts` yang sama. Tidak ada hitungan sendiri di sini.
 */

interface BarisRpc {
  kunci: string;
  wo_terbit: number | string | null;
  realisasi: number | string | null;
  belum_disetujui: number | string | null;
  luar_wo: number | string | null;
  sla?: number | string | null;
}

const angka = (v: number | string | null | undefined) => (v === null || v === undefined ? null : satuDesimal(Number(v)));
const persen = (a: number | null, b: number | null) => (a === null || !b ? null : Math.round((a / b) * 100));

async function rekap(sb: Parameters<Alat["jalankan"]>[1]["sb"], ulp: string | null, tahun: number, bulan: number) {
  const { data, error } = await sb.rpc("rekap_kinerja", { p_ulp: ulp, p_tahun: tahun, p_bulan: bulan });
  if (error) throw new Error(error.message);
  return new Map(((data ?? []) as BarisRpc[]).map((r) => [r.kunci, r]));
}

export const rekapKinerja: Alat = {
  nama: "rekap_kinerja",
  sumber: "Rekap Kinerja Yantek",
  deskripsi:
    "Kinerja Pelayanan Teknik (menu Kinerja Yantek) per jenis pekerjaan: Perabasan, Pemeliharaan Jaringan, Pemeliharaan Gardu, Penyeimbangan Beban, Optimasi Trafo, Inspeksi JTM Tier 1/2, Inspeksi JTR, Inspeksi Gardu Tier 1/2, Pengukuran. Per jenis: WO terbit, SLA (target bulanan), realisasi, belum disetujui, di luar WO, capaian WO % dan capaian SLA %. Bila semua ULP: ada perbandingan per ULP. Bawaan bulan berjalan. Pakai untuk 'kinerja', 'capaian', 'SLA', 'WO', 'pekerjaan mana yang tertinggal'.",
  parameter: { type: "object", properties: { ulp: P.ulp, tahun: P.tahun, bulan: P.bulan } },
  async jalankan(args, k) {
    const p = periode(args, "bulan");
    const ulp = k.ulp(args.ulp);
    const [utama, ...perUlp] = await Promise.all([
      rekap(k.sb, ulp, p.tahun, p.bulan),
      ...(ulp ? [] : ULP_VALID.map((u) => rekap(k.sb, u, p.tahun, p.bulan))),
    ]);
    const pekerjaan = META.map((m) => {
      const r = utama.get(m.kunci);
      const wo = angka(r?.wo_terbit), sla = angka(r?.sla), real = angka(r?.realisasi);
      return {
        jenis: m.jenis,
        satuan: m.satuan,
        wo_terbit: wo,
        sla,
        realisasi: real,
        belum_disetujui: angka(r?.belum_disetujui),
        di_luar_wo: angka(r?.luar_wo),
        // Inspeksi JTR dinilai terhadap SLA saja (WO = realisasi, capaian WO selalu 100%).
        capaian_wo_persen: m.dinilaiSla ? null : persen(real, wo),
        capaian_sla_persen: persen(real, sla),
        ...(perUlp.length
          ? {
              per_ulp: Object.fromEntries(ULP_VALID.map((u, i) => {
                const x = perUlp[i].get(m.kunci);
                const rx = angka(x?.realisasi);
                return [u, { wo: angka(x?.wo_terbit), sla: angka(x?.sla), realisasi: rx, capaian_sla_persen: persen(rx, angka(x?.sla)) }];
              })),
            }
          : {}),
      };
    });
    // Urutan dihitung di sini, bukan diserahkan ke model: uji 10 Des 2026 model
    // 8B tertukar membaca tabel bersarang per ULP (13% disebut "terendah"
    // sekaligus 72% "terbaik" untuk baris yang sama).
    const berSla = pekerjaan
      .filter((x) => x.capaian_sla_persen !== null)
      // "Tertinggal" hanya yang belum 100%; yang sudah tercapai bukan tertinggal.
      .map((x) => ({ jenis: x.jenis, capaian_sla_persen: x.capaian_sla_persen!, realisasi: x.realisasi, sla: x.sla, satuan: x.satuan }))
      .sort((a, b) => a.capaian_sla_persen - b.capaian_sla_persen);
    return {
      periode: p.label,
      ulp: ulp ?? "semua ULP (jumlah)",
      paling_tertinggal: berSla.filter((x) => x.capaian_sla_persen < 100).slice(0, 3),
      paling_baik: berSla.slice(-3).reverse(),
      pekerjaan,
      catatan:
        "Satuan tiap jenis berbeda (KMS / gardu / pekerjaan) — jangan dijumlah antar jenis. Capaian SLA = realisasi (termasuk di luar WO) ÷ SLA. null = belum ada WO/SLA.",
    };
  },
};

export const realisasiHarian: Alat = {
  nama: "realisasi_harian",
  sumber: "Realisasi Harian",
  deskripsi:
    "Realisasi pekerjaan Kinerja Yantek PER HARI: apa saja yang dikerjakan pada satu tanggal (mis. 'hari ini', 'kemarin'), atau dalam sebulan: total, jumlah hari kerja, rata-rata per hari, per ULP. Pakai untuk 'hari ini sudah dikerjakan apa', 'rata-rata perabasan per hari', 'ULP mana paling rajin'.",
  parameter: {
    type: "object",
    properties: {
      tanggal: { type: "string", description: "Satu tanggal YYYY-MM-DD (hari ini, kemarin, dst.). Kosongkan untuk sebulan." },
      tahun: P.tahun, bulan: P.bulan, ulp: P.ulp,
    },
  },
  async jalankan(args, k) {
    const tanggal = toTanggal(args.tanggal);
    const p = tanggal
      ? { tahun: Number(tanggal.slice(0, 4)), bulan: Number(tanggal.slice(5, 7)) }
      : (() => { const x = periode(args, "bulan"); return x.bulan ? x : { ...x, bulan: bulanIniWita().bulan }; })();
    const ulp = k.ulp(args.ulp);
    const rows = (await fetchAllRows<Record<string, unknown>>(() =>
      k.sb.rpc("realisasi_bulanan", { p_ulp: ulp ?? "SEMUA", p_tahun: p.tahun, p_bulan: p.bulan })
        .order("ulp").order("kunci").order("tgl"),
    )).map(keBarisBulanan).filter((b) => !tanggal || b.tgl === tanggal);
    const rekapan = rekapBulanan(rows, META);

    const pekerjaan = META.map((m) => {
      const perUlp = Object.entries(rekapan[m.kunci] ?? {})
        .filter(([, s]) => s.total > 0 || s.luar > 0)
        .map(([u, s]) => ({
          ulp: u,
          total: satuDesimal(s.total),
          disetujui: satuDesimal(s.setuju),
          ...(tanggal ? {} : { hari_kerja: s.hari, rata_per_hari: satuDesimal(s.rata) }),
          ...(s.luar ? { di_luar_wo: satuDesimal(s.luar) } : {}),
        }));
      return perUlp.length ? { jenis: m.jenis, satuan: m.satuan, per_ulp: perUlp } : null;
    }).filter(Boolean);

    return {
      periode: tanggal ?? `${p.bulan}/${p.tahun}`,
      ulp: ulp ?? "semua ULP",
      pekerjaan,
      catatan: pekerjaan.length ? "Jenis yang tidak tercantum = nihil." : "Belum ada realisasi pada periode ini.",
    };
  },
};
