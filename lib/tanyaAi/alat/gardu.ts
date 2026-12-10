import { fetchSheetData } from "@/lib/sheets";
import { satuDesimal, toBool, toInt, toNum, toStr } from "../argumen";
import { P, type Alat } from "../jenis";

// Dipindah dari app/api/chat/route.ts (10 Des 2026) — perilaku sama.
const OVERLOAD_PCT = 80;
const HIGH_TEMP_C = 60;

/** no_gardu → URL Google Maps (kolom "TITIK GARDU" sheet dataGarduProbis). */
async function petaMaps(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  try {
    for (const r of await fetchSheetData("dataGarduProbis", "A:Z")) {
      const kode = (r["NO GARDU"] ?? "").trim().toUpperCase();
      const titik = (r["TITIK GARDU"] ?? "").trim();
      if (kode && /^https?:\/\//.test(titik)) map.set(kode, titik);
    }
  } catch { /* sheet gagal → tanpa koordinat presisi */ }
  return map;
}

/** "…/maps/place/-8.5617851,116.0733769" → "https://maps.google.com/?q=-8.56179,116.07338". */
function pendekkan(url: string | undefined): string | null {
  const m = url?.match(/(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
  return m ? `https://maps.google.com/?q=${Number(m[1]).toFixed(5)},${Number(m[2]).toFixed(5)}` : url ?? null;
}

export const dataGardu: Alat = {
  nama: "data_gardu",
  sumber: "Pengukuran Gardu",
  deskripsi:
    "Beban & suhu gardu distribusi TERKINI (pengukuran terakhir): cari satu gardu (no_gardu), saring ULP/penyulang, overload (≥80%), suhu tinggi (>60°C), ambang sendiri (min_persen/min_suhu), dan kapasitas trafo (kva_di_bawah/kva_minimal). Mengembalikan alamat, % beban, suhu, kVA, tanggal ukur, status WO, link Google Maps.",
  parameter: {
    type: "object",
    properties: {
      no_gardu: { type: "string", description: "Kode gardu yang disebut pengguna (huruf diikuti angka). Kosongkan bila tidak ada." },
      ulp: P.ulp, penyulang: P.penyulang,
      hanya_overload: { type: ["boolean", "string"], description: "true = beban ≥ 80%." },
      hanya_suhu_tinggi: { type: ["boolean", "string"], description: "true = suhu trafo > 60 °C." },
      min_persen: { type: ["number", "string"], description: "Ambang beban sendiri, mis. 100 untuk 'di atas 100%'." },
      min_suhu: { type: ["number", "string"], description: "Ambang suhu sendiri dalam °C." },
      kva_di_bawah: { type: ["number", "string"], description: "Hanya trafo berkapasitas KURANG DARI angka ini (kVA), untuk 'di bawah X kVA'." },
      kva_minimal: { type: ["number", "string"], description: "Hanya trafo berkapasitas minimal angka ini (kVA), untuk 'X kVA ke atas'." },
      limit: { type: ["integer", "string"], description: "Maks. baris (bawaan 10, maks 30)." },
    },
  },
  async jalankan(args, k) {
    const ulp = k.ulp(args.ulp);
    const noGardu = toStr(args.no_gardu);
    const penyulang = toStr(args.penyulang);
    const minPersen = toNum(args.min_persen) ?? (toBool(args.hanya_overload) ? OVERLOAD_PCT : undefined);
    const minSuhu = toNum(args.min_suhu) ?? (toBool(args.hanya_suhu_tinggi) ? HIGH_TEMP_C : undefined);
    // Bawaan 10 baris, alamat & tautan dipendekkan: model menyalin ulang tiap
    // baris huruf demi huruf, dan 15 baris bertautan panjang = ±2 menit di 14B
    // homelab (uji 10 Des 2026). Jumlah total tetap dari `count`.
    const limit = Math.min(Math.max(toInt(args.limit) ?? 10, 1), 30);
    const kvaBawah = toNum(args.kva_di_bawah);
    const kvaMin = toNum(args.kva_minimal);

    let q = k.sb.from("gardu_latest_state")
      .select("no_gardu,alamat,penyulang,petugas_unit,persen_beban,suhu_trafo,kva_trafo,event_date,wo_sent_at", { count: "exact" });
    if (noGardu) q = q.ilike("no_gardu", noGardu);
    if (ulp) q = q.eq("petugas_unit", ulp);
    if (penyulang) q = q.ilike("penyulang", `%${penyulang}%`);
    // Ambang eksplisit menang atas flag: ">100%" tidak boleh melebar jadi ">=80%".
    if (minPersen !== undefined) q = q.gte("persen_beban", minPersen);
    if (minSuhu !== undefined) q = q.gt("suhu_trafo", minSuhu);
    if (kvaBawah !== undefined) q = q.lt("kva_trafo", kvaBawah);
    if (kvaMin !== undefined) q = q.gte("kva_trafo", kvaMin);
    const { data, count, error } = await q.order("persen_beban", { ascending: false }).limit(limit);
    if (error) throw new Error(error.message);

    const maps = await petaMaps();
    const gardu = (data ?? []).map((r) => ({
      no_gardu: r.no_gardu,
      alamat: String(r.alamat ?? "").slice(0, 40) || null,
      penyulang: r.penyulang,
      ulp: r.petugas_unit,
      persen_beban: r.persen_beban === null ? null : satuDesimal(Number(r.persen_beban)),
      suhu_trafo: r.suhu_trafo,
      kva: r.kva_trafo,
      tanggal_ukur: r.event_date,
      status_wo: r.wo_sent_at ? "sudah di-WO" : "belum di-WO",
      maps_url: pendekkan(maps.get(String(r.no_gardu ?? "").toUpperCase())),
    }));
    return {
      saringan: { no_gardu: noGardu ?? null, ulp: ulp ?? "semua ULP", penyulang: penyulang ?? null, beban_minimal_persen: minPersen ?? null, suhu_minimal_c: minSuhu ?? null, kva_di_bawah: kvaBawah ?? null, kva_minimal: kvaMin ?? null },
      total_cocok: count ?? gardu.length,
      ditampilkan: gardu.length,
      gardu,
    };
  },
};
