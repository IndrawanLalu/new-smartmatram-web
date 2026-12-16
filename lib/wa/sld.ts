import type { Latar } from "@/lib/sldCetak/gambar/tema";
import { simpanSld } from "@/lib/sldCetak/simpan";
import type { BalasanMedia } from "./dataGardu";

/**
 * `#SLD <penyulang> [PUDAR|JALAN|CITRA|TERANG|GELAP]` (16 Des 2026) — PDF SLD
 * A3 bergambar peta, sama dengan halaman /peta/sld-cetak. Bawaan latar
 * "Peta jalan pudar". Nama penyulang boleh sebagian; lebih dari satu cocok →
 * minta pilih.
 */

const KAKI = "_SMART MATARAM — PLN UP3 Mataram_";
const LATAR: Record<string, Latar> = { PUDAR: "pudar", JALAN: "jalan", CITRA: "citra", SATELIT: "citra", TERANG: "terang", GELAP: "kosong" };
const PETUNJUK =
  "🗺️ *#SLD <penyulang>* — PDF SLD A3 bergambar peta.\n» #SLD BATU DAWA\n\n" +
  "Latar bawaan peta jalan pudar. Tambah *JALAN*, *CITRA*, *TERANG* atau *GELAP* di belakang, mis. #SLD PAGUTAN CITRA";

export async function cmdSld(args: string): Promise<string | BalasanMedia> {
  const kata = args.trim().toUpperCase().split(/\s+/).filter(Boolean);
  const latar = LATAR[kata[kata.length - 1] ?? ""];
  const nama = (latar ? kata.slice(0, -1) : kata).join(" ");
  if (!nama) return `${PETUNJUK}\n\n${KAKI}`;

  try {
    const h = await simpanSld(nama, null, latar ?? "pudar");
    if (h.jenis === "pilih") {
      if (!h.calon.length) return `❌ Penyulang *${nama}* belum ada di peta (belum dititik).\n\n${KAKI}`;
      const daftar = h.calon.slice(0, 15).map((c) => `» #SLD ${c.penyulang}  _(${c.ulp})_`).join("\n");
      const lagi = h.calon.length > 15 ? `\n_...dan ${h.calon.length - 15} lainnya — perjelas namanya_` : "";
      return `🗺️ Penyulang mana yang dimaksud?\n\n${daftar}${lagi}\n\n${KAKI}`;
    }
    return {
      mediaUrl: h.pdf,
      fileName: h.namaBerkas,
      mimetype: "application/pdf",
      caption: [
        `🗺️ *SLD Penyulang ${h.penyulang}* · ULP ${h.ulp}`,
        `${h.jumlahGardu} gardu · ${h.jumlahLembar} lembar A3${h.jumlahLembar > 1 ? " (lembar berikutnya = Detail)" : ""}`,
        "Perbesar PDF untuk membaca label.",
      ].join("\n"),
    };
  } catch (e) {
    console.error("[#SLD] gagal:", (e as Error).message);
    return `❌ SLD *${nama}* gagal dibuat: ${(e as Error).message}\n\n${KAKI}`;
  }
}
