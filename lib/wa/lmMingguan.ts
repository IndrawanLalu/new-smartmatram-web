import { GagalLaporan } from "@/lib/gambar/laporan";
import { BULAN } from "@/lib/gambar/gaya";
import { simpanLaporan } from "@/lib/gambar/simpan";
import { SISTEM_MINGGU } from "@/app/admin/realisasi-harian-lm/_lib/mingguLm";
import type { BalasanMedia } from "./dataGardu";

/**
 * `#LM <ULP|UP3> [TETAP|SENIN|ISO]` (12 Des 2026) — gambar Realisasi LM
 * Mingguan bulan berjalan, hanya bila diminta (tanpa jadwal, keputusan user).
 * Tanpa ULP → minta pilih ULP (keputusan user).
 */

const ULP = ["AMPENAN", "CAKRANEGARA", "GERUNG", "TANJUNG"];
const KAKI = "_SMART MATARAM — PLN UP3 Mataram_";
const PILIH =
  "📊 *#LM* — gambar Realisasi LM Mingguan bulan ini.\nPilih ULP-nya:\n\n" +
  "» #LM AMPENAN\n» #LM CAKRANEGARA\n» #LM GERUNG\n» #LM TANJUNG\n» #LM UP3 (baris UP3 Mataram)\n\n" +
  `Hitungan minggu bawaan tanggal tetap (1–7, 8–14, …). Tambah *SENIN* atau *ISO* di belakang, mis. #LM AMPENAN ISO\n\n${KAKI}`;

export async function cmdLm(args: string): Promise<string | BalasanMedia> {
  const kata = args.trim().toUpperCase().split(/\s+/).filter(Boolean);
  const sistem = SISTEM_MINGGU.find((s) => kata.includes(s.kunci.toUpperCase()));
  const ulpKata = kata.find((k) => ULP.includes(k) || k === "UP3" || k === "SEMUA");
  if (!ulpKata) return PILIH;
  const ulp = ULP.includes(ulpKata) ? ulpKata : "SEMUA";
  const nama = ulp === "SEMUA" ? "UP3 Mataram" : `ULP ${ulp}`;

  const kini = new Date(Date.now() + 8 * 3600 * 1000);
  const tahun = kini.getUTCFullYear();
  const bulan = kini.getUTCMonth() + 1;
  const pakai = sistem ?? SISTEM_MINGGU[0];
  try {
    const g = await simpanLaporan("lm-mingguan", { ulp, tahun, bulan, tgl: "", sistem: pakai.kunci }, 1);
    return {
      mediaUrl: g.url[0],
      caption: [
        `📊 *Realisasi LM Mingguan* · ${nama}`,
        `${BULAN[bulan - 1]} ${tahun} · hitungan minggu: ${pakai.label}`,
        g.jumlahHalaman > 1 ? `Halaman 1 dari ${g.jumlahHalaman} — selengkapnya di menu Realisasi Harian LM.` : null,
      ].filter(Boolean).join("\n"),
    };
  } catch (e) {
    if (e instanceof GagalLaporan) return `⚠️ ${e.message}\n\n${KAKI}`;
    console.error("[#LM] gambar gagal:", (e as Error).message);
    return `❌ Gambar LM Mingguan ${nama} gagal dibuat. Coba lagi sebentar, atau buka menu Realisasi Harian LM.\n\n${KAKI}`;
  }
}
