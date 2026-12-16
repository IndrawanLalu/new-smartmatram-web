import type { Latar } from "@/lib/sldCetak/gambar/tema";
import { simpanSld } from "@/lib/sldCetak/simpan";
import { toStr } from "../argumen";
import type { Alat } from "../jenis";

/**
 * SLD penyulang (16 Des 2026) — PDF A3 bergambar peta yang SAMA dengan
 * /peta/sld-cetak dan WA #SLD. Jendela chat menampilkan pratinjau lembar
 * pertama; diketuk → PDF-nya. Selain UP3 hanya penyulang ULP sendiri.
 */

const LATAR: Latar[] = ["pudar", "jalan", "citra", "terang", "kosong"];

export const sldPenyulang: Alat = {
  nama: "sld_penyulang",
  sumber: "SLD Penyulang",
  deskripsi:
    "Membuat dan MENAMPILKAN SLD (single line diagram) satu penyulang sebagai PDF A3 bergambar peta: jaringan JTM, gardu (kode · kVA), keypoint, section. Pakai bila pengguna meminta SLD / diagram satu garis / gambar jaringan penyulang. Setelah berhasil, SLD SUDAH tampil — jawab satu-dua kalimat saja. Bila nama penyulang belum jelas, alat mengembalikan daftar calon: tanyakan yang mana.",
  parameter: {
    type: "object",
    properties: {
      penyulang: { type: "string", description: "Nama penyulang, mis. BATU DAWA. Boleh sebagian." },
      latar: { type: "string", enum: LATAR, description: "Latar peta: pudar (bawaan, peta jalan pudar), jalan, citra (satelit), terang/kosong (tanpa peta). Kosongkan bila tidak disebut." },
    },
    required: ["penyulang"],
  },
  async jalankan(args, k) {
    const nama = toStr(args.penyulang) ?? "";
    if (!nama.trim()) return { error: "Sebutkan nama penyulangnya." };
    const latar = LATAR.find((l) => l === toStr(args.latar)) ?? "pudar";
    const h = await simpanSld(nama, k.ulp(null), latar, true);
    if (h.jenis === "pilih") {
      return h.calon.length
        ? { error: `Penyulang "${nama}" belum pasti. Calon: ${h.calon.slice(0, 20).map((c) => `${c.penyulang} (${c.ulp})`).join(", ")}. Tanyakan yang mana.` }
        : { error: `Penyulang "${nama}" belum ada di peta (belum dititik) atau di luar ULP penanya.` };
    }
    k.kirimGambar({ url: h.pratinjau!, judul: `SLD Penyulang ${h.penyulang} · ULP ${h.ulp}`, berkas: h.pdf });
    return {
      berhasil: true,
      catatan: `SLD ${h.penyulang} (${h.jumlahGardu} gardu, ${h.jumlahLembar} lembar A3) sudah tampil; diketuk membuka PDF-nya. Jawab singkat saja.`,
    };
  },
};
