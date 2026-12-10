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

export const dataGardu: Alat = {
  nama: "data_gardu",
  sumber: "Pengukuran Gardu",
  deskripsi:
    "Beban & suhu gardu distribusi TERKINI (pengukuran terakhir): cari satu gardu (no_gardu), saring ULP/penyulang, overload (≥80%), suhu tinggi (>60°C), atau ambang sendiri (min_persen/min_suhu). Mengembalikan alamat, % beban, suhu, kVA, tanggal ukur, status WO, link Google Maps.",
  parameter: {
    type: "object",
    properties: {
      no_gardu: { type: "string", description: "Kode gardu yang disebut pengguna (huruf diikuti angka). Kosongkan bila tidak ada." },
      ulp: P.ulp, penyulang: P.penyulang,
      hanya_overload: { type: ["boolean", "string"], description: "true = beban ≥ 80%." },
      hanya_suhu_tinggi: { type: ["boolean", "string"], description: "true = suhu trafo > 60 °C." },
      min_persen: { type: ["number", "string"], description: "Ambang beban sendiri, mis. 100 untuk 'di atas 100%'." },
      min_suhu: { type: ["number", "string"], description: "Ambang suhu sendiri dalam °C." },
      limit: { type: ["integer", "string"], description: "Maks. baris (bawaan 15)." },
    },
  },
  async jalankan(args, k) {
    const ulp = k.ulp(args.ulp);
    const noGardu = toStr(args.no_gardu);
    const penyulang = toStr(args.penyulang);
    const minPersen = toNum(args.min_persen) ?? (toBool(args.hanya_overload) ? OVERLOAD_PCT : undefined);
    const minSuhu = toNum(args.min_suhu) ?? (toBool(args.hanya_suhu_tinggi) ? HIGH_TEMP_C : undefined);
    const limit = Math.min(Math.max(toInt(args.limit) ?? 15, 1), 50);

    let q = k.sb.from("gardu_latest_state")
      .select("no_gardu,alamat,penyulang,petugas_unit,persen_beban,suhu_trafo,kva_trafo,event_date,wo_sent_at", { count: "exact" });
    if (noGardu) q = q.ilike("no_gardu", noGardu);
    if (ulp) q = q.eq("petugas_unit", ulp);
    if (penyulang) q = q.ilike("penyulang", `%${penyulang}%`);
    // Ambang eksplisit menang atas flag: ">100%" tidak boleh melebar jadi ">=80%".
    if (minPersen !== undefined) q = q.gte("persen_beban", minPersen);
    if (minSuhu !== undefined) q = q.gt("suhu_trafo", minSuhu);
    const { data, count, error } = await q.order("persen_beban", { ascending: false }).limit(limit);
    if (error) throw new Error(error.message);

    const maps = await petaMaps();
    const gardu = (data ?? []).map((r) => ({
      no_gardu: r.no_gardu,
      alamat: r.alamat,
      penyulang: r.penyulang,
      ulp: r.petugas_unit,
      persen_beban: r.persen_beban === null ? null : satuDesimal(Number(r.persen_beban)),
      suhu_trafo: r.suhu_trafo,
      kva: r.kva_trafo,
      tanggal_ukur: r.event_date,
      status_wo: r.wo_sent_at ? "sudah di-WO" : "belum di-WO",
      maps_url: maps.get(String(r.no_gardu ?? "").toUpperCase())
        ?? (r.alamat ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(String(r.alamat))}` : null),
    }));
    return {
      saringan: { no_gardu: noGardu ?? null, ulp: ulp ?? "semua ULP", penyulang: penyulang ?? null, beban_minimal_persen: minPersen ?? null, suhu_minimal_c: minSuhu ?? null },
      total_cocok: count ?? gardu.length,
      ditampilkan: gardu.length,
      gardu,
    };
  },
};
