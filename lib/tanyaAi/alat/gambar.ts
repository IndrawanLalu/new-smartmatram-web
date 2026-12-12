import { canSeeAllUnits } from "@/lib/roles";
import { GagalLaporan, JENIS_LAPORAN, type JenisLaporan } from "@/lib/gambar/laporan";
import { simpanLaporan } from "@/lib/gambar/simpan";
import { SISTEM_MINGGU } from "@/app/admin/realisasi-harian-lm/_lib/mingguLm";
import { hariIniWita, periode, toStr, toTanggal } from "../argumen";
import { P, type Alat } from "../jenis";

/**
 * Gambar laporan (12 Des 2026) — PNG yang SAMA dengan halaman Gambar Laporan
 * (lib/gambar). Model hanya memilih jenis + periode; gambarnya dibuat server
 * dan dikirim langsung ke jendela chat lewat `kirimGambar`, jadi angkanya
 * tidak pernah melewati (dan tidak bisa dikarang) model.
 *
 * Hak akses sama dengan rute /api/gambar: selain UP3 selalu ULP sendiri;
 * "semua ULP" hanya untuk UP3 (LM Mingguan baris UP3, Realisasi Harian, grafik).
 */

const NAMA: Record<string, JenisLaporan> = {
  rekap_kinerja: "rekap-kinerja",
  lm_mingguan: "lm-mingguan",
  realisasi_harian: "realisasi-harian",
  performa_yantek: "rating-yantek",
  // Grafik manajemen (lib/grafik) — "grafik/chart/diagram".
  grafik_gangguan: "grafik-gangguan",
  grafik_kinerja: "grafik-kinerja",
  grafik_lm_mingguan: "grafik-lm-mingguan",
  grafik_yantek: "grafik-yantek",
  grafik_gardu: "grafik-gardu",
};

export const gambarLaporan: Alat = {
  nama: "gambar_laporan",
  sumber: "Gambar Laporan",
  deskripsi:
    "Membuat dan MENAMPILKAN gambar laporan (PNG) ke pengguna. Pakai HANYA bila pengguna meminta gambar/infografis/foto laporan ('kirim gambar', 'buatkan gambar'). Jenis: rekap_kinerja (Rekap Kinerja Pelayanan Teknik satu ULP sebulan), lm_mingguan (Realisasi LM Mingguan: M1–M4, target SLA, capaian), realisasi_harian (Realisasi Harian SMART Mataram keempat ULP satu tanggal), performa_yantek (Rekap Performa Yantek per petugas). Bila pengguna meminta GRAFIK/chart/diagram: grafik_gangguan (tren gangguan penyulang Jan–Des vs tahun lalu; boleh satu penyulang), grafik_kinerja (capaian SLA per jenis pekerjaan), grafik_lm_mingguan (LM Mingguan per minggu), grafik_yantek (peta kinerja petugas yantek), grafik_gardu (kesehatan beban gardu terkini). Setelah alat berhasil, gambar SUDAH tampil — cukup jawab satu-dua kalimat, jangan menyalin angka.",
  parameter: {
    type: "object",
    properties: {
      jenis: { type: "string", enum: Object.keys(NAMA), description: "Jenis gambar." },
      ulp: P.ulp,
      tahun: P.tahun,
      bulan: P.bulan,
      tanggal: { type: "string", description: "YYYY-MM-DD, hanya untuk realisasi_harian. Kosongkan untuk hari ini." },
      minggu: { type: "string", enum: SISTEM_MINGGU.map((s) => s.kunci), description: "Hanya lm_mingguan / grafik_lm_mingguan: hitungan minggu. Kosongkan bila tidak disebut." },
      penyulang: { type: "string", description: "Hanya grafik_gangguan: nama penyulang bila disebut. Kosongkan bila tidak." },
    },
    required: ["jenis"],
  },
  async jalankan(args, k) {
    const jenis = NAMA[toStr(args.jenis) ?? ""];
    if (!jenis) return { error: `Jenis gambar tidak dikenal. Pilih: ${Object.keys(NAMA).join(", ")}.` };
    const info = JENIS_LAPORAN.find((j) => j.kunci === jenis)!;
    const up3 = canSeeAllUnits(k.penanya.role);

    let ulp: string;
    let tahun: number;
    let bulan: number;
    let tgl = "";
    if (info.per === "tanggal") {
      if (!up3) return { error: "Gambar Realisasi Harian berisi keempat ULP — hanya untuk UP3." };
      tgl = toTanggal(args.tanggal) ?? hariIniWita();
      [tahun, bulan] = tgl.split("-").map(Number);
      ulp = "SEMUA";
    } else {
      const u = k.ulp(args.ulp);
      if (!u && !("semua" in info)) return { error: "Gambar ini per ULP. Tanyakan ULP mana (AMPENAN, CAKRANEGARA, GERUNG, TANJUNG)." };
      ulp = u ?? "SEMUA";
      const p = periode(args, "bulan");
      tahun = p.tahun;
      bulan = p.bulan || Number(hariIniWita().slice(5, 7));
    }
    const sistem = "minggu" in info ? (SISTEM_MINGGU.find((s) => s.kunci === toStr(args.minggu))?.kunci ?? "tetap") : undefined;

    try {
      const penyulang = jenis === "grafik-gangguan" ? toStr(args.penyulang) : undefined;
      const g = await simpanLaporan(jenis, { ulp, tahun, bulan, tgl, sistem, penyulang });
      const nama = ulp === "SEMUA" ? "UP3 Mataram" : `ULP ${ulp}`;
      g.url.forEach((url, i) => k.kirimGambar({
        url,
        judul: `${info.label} · ${nama}${g.url.length > 1 ? ` · hal. ${i + 1}` : ""}`,
      }));
      return {
        berhasil: true,
        catatan: `Gambar ${info.label} ${nama} sudah tampil ke pengguna (${g.url.length} halaman${g.jumlahHalaman > g.url.length ? ` dari ${g.jumlahHalaman}; sisanya di menu Gambar Laporan` : ""}). Jawab singkat saja.`,
      };
    } catch (e) {
      if (e instanceof GagalLaporan) return { error: e.message };
      throw e;
    }
  },
};
