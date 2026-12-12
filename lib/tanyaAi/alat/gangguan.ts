import { fetchSheetData } from "@/lib/sheets";
import { fetchAllRows } from "@/lib/supabasePaginate";
import { BULAN_ID, ULP_VALID, hariIniWita, periode, rentang, satuDesimal, toInt, toStr, type Periode } from "../argumen";
import { P, type Alat } from "../jenis";
import { temuanPerPenyulang } from "./temuan";

// ── Gangguan penyulang: Google Sheet "gangguanPenyulang" (data resmi) ─────────
// Dipindah apa adanya dari app/api/chat/route.ts (10 Des 2026).

const MONTH_IDX: Record<string, number> = Object.fromEntries(BULAN_ID.map((b, i) => [b, i]));

function parseTglID(s?: string): Date | null {
  const p = (s ?? "").trim().split(" ");
  if (p.length !== 3) return null;
  const d = parseInt(p[0]); const m = MONTH_IDX[p[1]]; const y = parseInt(p[2]);
  if (isNaN(d) || m === undefined || isNaN(y)) return null;
  return new Date(y, m, d);
}

/** DURASI sheet "H:MM:SS"; jam bisa >24, jadi bukan jam dinding. → menit. */
function durasiMenit(s?: string): number | null {
  const p = (s ?? "").trim().split(":").map(Number);
  if (p.length !== 3 || p.some((n) => !Number.isFinite(n))) return null;
  return p[0] * 60 + p[1] + p[2] / 60;
}

/**
 * `penyulang` = kolom PENYULANG (nama penyulang, sama dengan data inspeksi/temuan);
 * `keypoint` = PENYULANG_GANGGUAN (recloser/LBS/FCO yang trip, mis. "REC. GOLONG").
 * Dulu alat ini memakai keypoint sebagai "penyulang", sehingga hasilnya tak bisa
 * disambungkan ke temuan penyulang itu (uji 10 Des 2026).
 */
interface Kejadian {
  ulp: string; penyulang: string; keypoint: string; penyebab: string; date: Date;
  durasiMnt: number | null; durasiTeks: string; fasilitas: string; indikator: string;
}

export async function kejadianSheet(p: Periode, ulp: string | null): Promise<Kejadian[]> {
  const out: Kejadian[] = [];
  for (const r of await fetchSheetData("gangguanPenyulang", "A:S")) {
    const date = parseTglID(r.TANGGAL);
    if (!date || date.getFullYear() !== p.tahun) continue;
    if (p.bulan && date.getMonth() + 1 !== p.bulan) continue;
    const u = (r.ULP ?? "").trim().toUpperCase();
    // Sheet ini dulu se-UIW NTB (2022–2024 memuat PRAYA/SELONG/...). Tanpa pagar
    // ini angka tahun lama tak sebanding dengan angka aplikasi.
    if (!(ULP_VALID as readonly string[]).includes(u) || (ulp && u !== ulp)) continue;
    const durasiTeks = (r.DURASI ?? "").trim();
    out.push({
      ulp: u,
      penyulang: (r.PENYULANG ?? "").trim(),
      keypoint: (r.PENYULANG_GANGGUAN ?? r["PENYULANG GANGGUAN"] ?? "").trim(),
      penyebab: (r.PENYEBAB_GANGGUAN ?? r["PENYEBAB GANGGUAN"] ?? "").trim(),
      date,
      durasiMnt: durasiMenit(durasiTeks),
      durasiTeks,
      fasilitas: (r.FASILITAS_PADAM ?? r["FASILITAS PADAM"] ?? "").trim(),
      indikator: (r.INDIKATOR ?? "").trim(),
    });
  }
  return out;
}

function ringkasDurasi(rows: Kejadian[]) {
  const nilai = rows.map((r) => r.durasiMnt).filter((n): n is number => n !== null);
  const total = nilai.reduce((a, b) => a + b, 0);
  return {
    jumlah: rows.length,
    total_jam_padam: nilai.length ? satuDesimal(total / 60) : null,
    rata2_menit: nilai.length ? satuDesimal(total / nilai.length) : null,
  };
}

/** Hitung per kunci, urut terbanyak. */
function hitung<T>(rows: T[], kunci: (r: T) => string, batas = 15): Record<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) { const k = kunci(r) || "(tidak tercatat)"; m.set(k, (m.get(k) ?? 0) + 1); }
  return Object.fromEntries([...m].sort((a, b) => b[1] - a[1]).slice(0, batas));
}

/**
 * Penyebab di sheet diketik bebas: "AR 1X", "AR1x", "ar1x", "AR 1x (" dihitung
 * terpisah dan memecah peringkat. Disatukan bentuknya sebelum dihitung.
 */
function rapikanPenyebab(s: string): string {
  return s.toUpperCase().replace(/\s+/g, " ").replace(/\bAR\s*1\s*X\b/g, "AR 1X").replace(/[\s,.(]+$/, "").trim();
}

const tglTeks = (d: Date) => `${d.getDate()} ${BULAN_ID[d.getMonth()]} ${d.getFullYear()}`;

const SUMBER_SHEET = "Gangguan Penyulang (Sheet)";

export const statistikGangguan: Alat = {
  nama: "statistik_gangguan",
  sumber: SUMBER_SHEET,
  deskripsi:
    "Gangguan penyulang yang SUDAH TERJADI (data resmi). Total kejadian, lama padam (total jam & rata-rata menit), per ULP, per penyebab, per fasilitas padam (GI/PLTD, recloser), per indikator (EF/OC/AR), 3 kejadian terlama, dan daftar kejadian bila ULP + bulan disebut. Bawaan: tahun berjalan.",
  parameter: { type: "object", properties: { tahun: P.tahun, bulan: P.bulan, ulp: P.ulp } },
  async jalankan(args, k) {
    const p = periode(args, "tahun");
    const ulp = k.ulp(args.ulp);
    const rows = await kejadianSheet(p, ulp);
    const perUlp: Record<string, ReturnType<typeof ringkasDurasi>> = {};
    for (const u of new Set(rows.map((r) => r.ulp))) perUlp[u] = ringkasDurasi(rows.filter((r) => r.ulp === u));
    const terlama = rows.filter((r) => r.durasiMnt !== null).sort((a, b) => b.durasiMnt! - a.durasiMnt!).slice(0, 3);
    return {
      periode: p.label,
      ulp: ulp ?? "semua ULP",
      ...ringkasDurasi(rows),
      per_ulp: perUlp,
      per_penyebab: hitung(rows, (r) => rapikanPenyebab(r.penyebab), 10),
      per_fasilitas: hitung(rows, (r) => r.fasilitas),
      per_indikator: hitung(rows, (r) => r.indikator),
      terlama: terlama.map((r) => ({ penyulang: r.penyulang, keypoint: r.keypoint, ulp: r.ulp, tgl: tglTeks(r.date), durasi: r.durasiTeks, penyebab: r.penyebab || "tidak tercatat" })),
      ...(ulp && p.bulan
        ? { daftar: rows.slice(0, 40).map((r) => ({ penyulang: r.penyulang, keypoint: r.keypoint, tgl: tglTeks(r.date), durasi: r.durasiTeks || null, indikator: r.indikator || null, penyebab: r.penyebab || null })) }
        : {}),
      istilah: "AR = autoreclose (recloser membuka lalu menutup otomatis; AR 1X = sekali reclose lalu normal). EF = earth fault/gangguan tanah. OC = over current/arus lebih.",
    };
  },
};

export const topPenyulang: Alat = {
  nama: "top_penyulang",
  sumber: SUMBER_SHEET,
  deskripsi:
    "Peringkat PENYULANG dari gangguan yang SUDAH TERJADI: jumlah kejadian, total jam padam, rata-rata menit, dan keypoint (recloser/LBS/FCO) yang paling sering trip di penyulang itu. urut='jumlah' = paling sering (bawaan); urut='durasi' = paling lama padam. Bawaan: tahun berjalan. BUKAN prediksi. Nama penyulang hasilnya bisa dipakai langsung di temuan_terbuka.",
  parameter: {
    type: "object",
    properties: {
      tahun: P.tahun, bulan: P.bulan, ulp: P.ulp, limit: P.limit,
      urut: { type: "string", enum: ["jumlah", "durasi"], description: "'jumlah' (bawaan) atau 'durasi'." },
    },
  },
  async jalankan(args, k) {
    const p = periode(args, "tahun");
    const ulp = k.ulp(args.ulp);
    const limit = Math.min(Math.max(toInt(args.limit) ?? 10, 1), 20);
    const urutDurasi = (toStr(args.urut) ?? "").toLowerCase().startsWith("dur");
    const rows = await kejadianSheet(p, ulp);
    const grup = new Map<string, Kejadian[]>();
    for (const r of rows) {
      const kunci = r.penyulang || r.keypoint;
      if (kunci) grup.set(kunci, [...(grup.get(kunci) ?? []), r]);
    }
    const top = [...grup]
      .map(([penyulang, rs]) => ({
        penyulang,
        ulp: rs[0].ulp,
        ...ringkasDurasi(rs),
        keypoint_tersering: hitung(rs.filter((r) => r.keypoint), (r) => r.keypoint, 3),
      }))
      .sort((a, b) => (urutDurasi ? (b.total_jam_padam ?? 0) - (a.total_jam_padam ?? 0) : b.jumlah - a.jumlah))
      .slice(0, limit);
    // Temuan terbuka 5 teratas ikut dilampirkan (lihat temuanPerPenyulang).
    const lima = top.slice(0, 5).map((t) => t.penyulang);
    const temuan = lima.length ? await temuanPerPenyulang(k, ulp, lima) : {};
    return {
      periode: p.label,
      ulp: ulp ?? "semua ULP",
      diurutkan: urutDurasi ? "total lama padam" : "jumlah kejadian",
      top: top.map((t) => (temuan[t.penyulang] ? { ...t, temuan_terbuka_saat_ini: temuan[t.penyulang] } : t)),
      catatan: "temuan_terbuka_saat_ini = temuan yang belum selesai di penyulang itu (sudah lengkap, tidak perlu memanggil temuan_terbuka lagi untuk penyulang ini).",
    };
  },
};

// ── Laporan WA dispatcher (gangguan_realtime) — kejadian terbaru ─────────────

export const gangguanTerkini: Alat = {
  nama: "gangguan_terkini",
  sumber: "Laporan WA Dispatcher",
  deskripsi:
    "Kejadian penyulang/keypoint TERBARU dari laporan WA dispatcher UP2D (penormalan gangguan, autoreclose, padam emergency, pekerjaan terencana): tanggal, jam padam & nyala, durasi, penyebab. Pakai untuk 'ada gangguan hari ini?', 'trip terakhir di penyulang X', 'kejadian minggu ini'. Bawaan 7 hari terakhir.",
  parameter: {
    type: "object",
    properties: {
      hari: { type: ["integer", "string"], description: "Berapa hari ke belakang (bawaan 7, maks 90). Hari ini saja = 1." },
      ulp: P.ulp, penyulang: P.penyulang,
    },
  },
  async jalankan(args, k) {
    const hari = Math.min(Math.max(toInt(args.hari) ?? 7, 1), 90);
    const dari = new Date(Date.parse(hariIniWita()) - (hari - 1) * 86_400_000).toISOString().slice(0, 10);
    const ulp = k.ulp(args.ulp);
    const penyulang = toStr(args.penyulang);
    let q = k.sb.from("gangguan_realtime")
      .select("tanggal,jenis,keypoint,penyulang,ulp,waktu_padam,waktu_nyala,durasi_menit,penyebab,cuaca")
      .gte("tanggal", dari);
    if (ulp) q = q.eq("ulp", ulp);
    if (penyulang) q = q.or(`penyulang.ilike.%${penyulang}%,keypoint.ilike.%${penyulang}%`);
    const { data, error } = await q.order("tanggal", { ascending: false }).order("waktu_padam", { ascending: false }).limit(200);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    return {
      sejak: dari,
      ulp: ulp ?? "semua ULP",
      jumlah: rows.length,
      per_jenis: hitung(rows, (r) => r.jenis as string),
      kejadian: rows.slice(0, 25),
      catatan: "Hanya laporan yang diteruskan dispatcher ke WA SMART. Angka resmi bulanan ada di statistik_gangguan.",
    };
  },
};

// ── Gangguan pelanggan APKT (apkt_gangguan) ──────────────────────────────────

export const gangguanPelanggan: Alat = {
  nama: "gangguan_pelanggan",
  sumber: "Detail Gangguan APKT",
  deskripsi:
    "Laporan gangguan PELANGGAN dari APKT (PLN Mobile, 123, dll.) — bukan gangguan penyulang. Jumlah laporan, per status, per jenis gangguan, per penyebab, per media lapor, per ULP. Bawaan bulan berjalan.",
  parameter: { type: "object", properties: { tahun: P.tahun, bulan: P.bulan, ulp: P.ulp } },
  async jalankan(args, k) {
    const p = periode(args, "bulan");
    const { awal, akhir } = rentang(p);
    const ulp = k.ulp(args.ulp);
    const rows = await fetchAllRows<Record<string, string | null>>(() => {
      let q = k.sb.from("apkt_gangguan").select("no_laporan,ulp,status_akhir,jenis_gangguan,penyebab,media")
        .gte("tgl_lapor", awal).lt("tgl_lapor", akhir);
      if (ulp) q = q.eq("ulp", ulp);
      return q.order("no_laporan");
    });
    return {
      periode: p.label,
      ulp: ulp ?? "semua ULP",
      jumlah_laporan: rows.length,
      per_ulp: hitung(rows, (r) => r.ulp ?? ""),
      per_status: hitung(rows, (r) => r.status_akhir ?? ""),
      per_jenis_gangguan: hitung(rows, (r) => r.jenis_gangguan ?? ""),
      per_penyebab: hitung(rows, (r) => r.penyebab ?? ""),
      per_media: hitung(rows, (r) => r.media ?? "", 6),
      catatan: rows.length ? undefined : "Data APKT periode ini mungkin belum diunggah di menu Detail Gangguan APKT.",
    };
  },
};

// ── Prediksi risiko H+1 (pipeline ML) ────────────────────────────────────────

export const risikoBesok: Alat = {
  nama: "risiko_besok",
  sumber: "Prediksi Gangguan (ML)",
  deskripsi:
    "PREDIKSI risiko gangguan penyulang untuk BESOK dari model ML: penyulang kritis & waspada, skor 0–100, dugaan penyebab, dan faktor pendorongnya. Pakai untuk 'risiko', 'prediksi', 'besok'.",
  parameter: { type: "object", properties: { ulp: P.ulp } },
  async jalankan(args, k) {
    const ulp = k.ulp(args.ulp);
    const { data: akhir } = await k.sb.from("daily_feeder_risk").select("tgl").order("tgl", { ascending: false }).limit(1).maybeSingle();
    if (!akhir?.tgl) return { info: "Belum ada prediksi risiko — pipeline ML belum dijalankan." };
    let q = k.sb.from("daily_feeder_risk")
      .select("penyulang,ulp,risk_score,risk_level,predicted_cause,breakdown")
      .eq("tgl", akhir.tgl).neq("risk_level", "aman");
    if (ulp) q = q.eq("ulp", ulp);
    const { data, error } = await q.order("risk_score", { ascending: false }).limit(30);
    if (error) throw new Error(error.message);
    const basi = akhir.tgl < hariIniWita();
    return {
      tanggal_prediksi: akhir.tgl,
      ...(basi ? { peringatan: `Prediksi terakhir untuk ${akhir.tgl}, bukan untuk besok — pipeline ML belum dijalankan lagi sejak itu. Sampaikan ini ke penanya.` } : {}),
      ulp: ulp ?? "semua ULP",
      penyulang: (data ?? []).map((r) => ({
        penyulang: r.penyulang,
        ulp: r.ulp,
        skor: Math.round(r.risk_score),
        level: r.risk_level,
        dugaan_penyebab: r.predicted_cause,
        pendorong: ((r.breakdown as { drivers?: { faktor: string }[] } | null)?.drivers ?? []).slice(0, 3).map((d) => d.faktor),
      })),
      catatan: "Sajikan per ULP sesuai kolom ulp; jangan pindahkan penyulang ke ULP lain.",
    };
  },
};
