import { fetchAllRows } from "@/lib/supabasePaginate";
import { toBool, toStr } from "../argumen";
import { P, type Alat, type KonteksAlat } from "../jenis";

/**
 * Temuan yang masih TERBUKA saat ini — aturan sama dengan fungsi "temuan"
 * Tanya Jawab WA (`lib/wa/tanya/fungsi/temuan.ts`):
 *  - jaringan (`inspeksi`, belum Selesai, tidak dibatalkan) per kategori,
 *  - pohon (`inspeksi_pohon`, belum Selesai) per tingkat risiko,
 *  - temuan Inspeksi JTM yang belum ditugaskan (`jtm_temuan`) — yang sudah
 *    ditugaskan sudah menjadi baris `inspeksi`, jadi tidak terhitung dua kali.
 */

const TERBUKA = ["Temuan", "Perlu Tindakan", "Ditugaskan", "Dalam Proses", "Proses"];
const MENDESAK = ["Emergency", "Urgent"];

function hitung<T>(rows: T[], kunci: (r: T) => string | null | undefined, batas = 12): Record<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) { const k = kunci(r) || "(kosong)"; m.set(k, (m.get(k) ?? 0) + 1); }
  return Object.fromEntries([...m].sort((a, b) => b[1] - a[1]).slice(0, batas));
}

/**
 * Jumlah temuan terbuka untuk beberapa penyulang sekaligus (nama persis, tanpa
 * beda huruf besar/kecil). Dipakai top_penyulang supaya "penyulang paling
 * sering gangguan + temuannya" terjawab dalam satu alat: model 8B gagal
 * menyambung dua alat (mengisi nama contoh/keypoint; uji 10 Des 2026).
 */
export async function temuanPerPenyulang(k: KonteksAlat, ulp: string | null, nama: string[]) {
  const atau = nama.map((n) => `penyulang.ilike."${n.replace(/"/g, "")}"`).join(",");
  type Baris = Record<string, string | null>;
  const ambil = async (tabel: string, kolom: string, saring: (q: ReturnType<ReturnType<typeof k.sb.from>["select"]>) => typeof q) => {
    return (await fetchAllRows(() => {
      let q = saring(k.sb.from(tabel).select(kolom)).or(atau);
      if (ulp) q = q.eq("ulp", ulp);
      return q;
    })) as Baris[];
  };
  const [jar, pohon, jtm] = await Promise.all([
    ambil("inspeksi", "id,penyulang,category,lokasi,deskripsi,temuan,tgl_inspeksi", (q) => q.in("status", TERBUKA).is("dibatalkan_at", null).order("id")),
    ambil("inspeksi_pohon", "id,penyulang,tingkat_risiko", (q) => q.in("status", TERBUKA).order("id")),
    ambil("jtm_temuan", "tiang_id,item_kode,penyulang", (q) => q.eq("status_tugas", "Belum ditugaskan").order("tiang_id").order("item_kode")),
  ]);
  const sama = (n: string) => (r: Baris) => (r.penyulang ?? "").toUpperCase() === n.toUpperCase();
  return Object.fromEntries(nama.map((n) => {
    const j = jar.filter(sama(n));
    const ph = pohon.filter(sama(n));
    const urgent = j.filter((r) => MENDESAK.includes(r.category ?? ""))
      .sort((a, b) => (b.tgl_inspeksi ?? "").localeCompare(a.tgl_inspeksi ?? ""));
    return [n, {
      jaringan: j.length,
      jaringan_urgent_emergency: urgent.length,
      contoh_urgent_terbaru: urgent.slice(0, 4).map((r) => ({ tgl: r.tgl_inspeksi, lokasi: r.lokasi, temuan: (r.deskripsi || r.temuan || "").trim().slice(0, 120) })),
      pohon: ph.length,
      pohon_sangat_tinggi: ph.filter((r) => r.tingkat_risiko === "Sangat Tinggi").length,
      jtm_belum_ditugaskan: jtm.filter(sama(n)).length,
    }];
  }));
}

export const temuanTerbuka: Alat = {
  nama: "temuan_terbuka",
  sumber: "Temuan Terbuka",
  deskripsi:
    "Temuan yang MASIH TERBUKA saat ini (belum selesai dikerjakan): temuan jaringan per kategori (Emergency/Urgent/Scheduled/Normal) & status, temuan pohon per tingkat risiko, temuan Inspeksi JTM yang belum ditugaskan per jenis. Per ULP dan penyulang terbanyak. Bisa disaring satu penyulang — berguna untuk 'kenapa penyulang X sering gangguan'. mendesak=true → daftar Urgent/Emergency + pohon Sangat Tinggi.",
  parameter: {
    type: "object",
    properties: {
      ulp: P.ulp, penyulang: P.penyulang,
      mendesak: { type: ["boolean", "string"], description: "true = hanya daftar temuan Urgent/Emergency dan pohon risiko Sangat Tinggi." },
    },
  },
  async jalankan(args, k) {
    const ulp = k.ulp(args.ulp);
    const penyulang = toStr(args.penyulang);
    // Satu bentuk untuk ketiga tabel: saringan khusus tabel + ULP + penyulang.
    type Baris = Record<string, string | null>;
    const ambil = async (tabel: string, kolom: string, urut: string[], tambahan: (q: ReturnType<ReturnType<typeof k.sb.from>["select"]>) => typeof q) =>
      (await fetchAllRows(() => {
        let q = tambahan(k.sb.from(tabel).select(kolom));
        if (ulp) q = q.eq("ulp", ulp);
        if (penyulang) q = q.ilike("penyulang", `%${penyulang}%`);
        for (const u of urut) q = q.order(u);
        return q;
      })) as Baris[];
    const [jar, pohon, jtm] = await Promise.all([
      ambil("inspeksi", "id,ulp,penyulang,lokasi,deskripsi,temuan,category,status,tgl_inspeksi", ["id"], (q) => q.in("status", TERBUKA).is("dibatalkan_at", null)),
      ambil("inspeksi_pohon", "id,ulp,penyulang,lokasi,jenis_pohon,tingkat_risiko,status,tgl_inspeksi", ["id"], (q) => q.in("status", TERBUKA)),
      ambil("jtm_temuan", "tiang_id,item_kode,ulp,penyulang,jenis", ["tiang_id", "item_kode"], (q) => q.eq("status_tugas", "Belum ditugaskan")),
    ]);

    const dasar = { ulp: ulp ?? "semua ULP", penyulang: penyulang ?? "semua penyulang" };
    const urutTgl = (a: Baris, b: Baris) => (b.tgl_inspeksi ?? "").localeCompare(a.tgl_inspeksi ?? "");

    if (toBool(args.mendesak)) {
      const j = jar.filter((r) => MENDESAK.includes(r.category ?? "")).sort(urutTgl);
      const ph = pohon.filter((r) => r.tingkat_risiko === "Sangat Tinggi").sort(urutTgl);
      return {
        ...dasar,
        jaringan_urgent_emergency: j.length,
        pohon_sangat_tinggi: ph.length,
        daftar_jaringan: j.slice(0, 15).map((r) => ({ tgl: r.tgl_inspeksi, ulp: r.ulp, penyulang: r.penyulang, lokasi: r.lokasi, temuan: (r.deskripsi || r.temuan || "").trim(), kategori: r.category, status: r.status })),
        daftar_pohon: ph.slice(0, 15).map((r) => ({ tgl: r.tgl_inspeksi, ulp: r.ulp, penyulang: r.penyulang, lokasi: r.lokasi, jenis_pohon: r.jenis_pohon, status: r.status })),
      };
    }

    if (penyulang && !jar.length && !pohon.length && !jtm.length) {
      return { ...dasar, info: `Tidak ada temuan terbuka yang penyulangnya memuat "${penyulang}". Bisa jadi memang bersih, atau nama itu nama recloser/keypoint, bukan nama penyulang di data inspeksi.` };
    }

    return {
      ...dasar,
      jaringan: { jumlah: jar.length, per_kategori: hitung(jar, (r) => r.category), per_status: hitung(jar, (r) => r.status) },
      pohon: { jumlah: pohon.length, per_risiko: hitung(pohon, (r) => r.tingkat_risiko) },
      jtm_belum_ditugaskan: { item: jtm.length, tiang: new Set(jtm.map((r) => r.tiang_id)).size, per_jenis: hitung(jtm, (r) => r.jenis) },
      ...(ulp ? {} : { per_ulp: hitung([...jar, ...pohon, ...jtm], (r) => r.ulp) }),
      ...(penyulang ? {} : { penyulang_terbanyak: hitung([...jar, ...pohon, ...jtm], (r) => r.penyulang, 10) }),
    };
  },
};
