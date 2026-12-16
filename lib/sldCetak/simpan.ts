import { supabaseAdmin } from "@/lib/supabase-admin";
import { buatPdfSld, buatPratinjauSld } from "./buatPdf";
import type { Latar } from "./gambar/tema";
import { cariPenyulang, type PenyulangSld } from "./muatData";

/**
 * Buat PDF SLD lalu simpan ke bucket publik `inspections/sld/<penyulang>/` —
 * WA gateway dan jendela Tanya AI hanya menerima URL. Berkas lama penyulang
 * itu dibuang; nama berwaktu supaya WA/CDN tidak menyajikan yang lama.
 * Pemanggil yang menjaga hak akses ULP (`ulpBoleh`).
 */

export type HasilSimpanSld =
  | { jenis: "jadi"; penyulang: string; ulp: string; jumlahGardu: number; jumlahLembar: number; pdf: string; namaBerkas: string; pratinjau: string | null }
  | { jenis: "pilih"; calon: PenyulangSld[] };

export async function simpanSld(ketik: string, ulpBoleh: string | null, latar: Latar, pratinjau = false): Promise<HasilSimpanSld> {
  const { cocok, calon } = await cariPenyulang(supabaseAdmin, ketik, ulpBoleh);
  if (!cocok) return { jenis: "pilih", calon };

  const h = await buatPdfSld(cocok, latar);
  const folder = `sld/${cocok.penyulang.replace(/[^A-Za-z0-9]+/g, "_")}`;
  const bucket = supabaseAdmin.storage.from("inspections");
  const { data: lama } = await bucket.list(folder);
  if (lama?.length) await bucket.remove(lama.map((x) => `${folder}/${x.name}`));

  const kapan = Date.now();
  const unggah = async (nama: string, isi: Buffer, contentType: string) => {
    const { error } = await bucket.upload(`${folder}/${nama}`, isi, { contentType, upsert: true });
    if (error) throw new Error(`simpan SLD gagal: ${error.message}`);
    return bucket.getPublicUrl(`${folder}/${nama}`).data.publicUrl;
  };
  const pdf = await unggah(`${kapan}.pdf`, h.pdf, "application/pdf");
  const png = pratinjau ? await unggah(`${kapan}.png`, await buatPratinjauSld(cocok, latar, h.data), "image/png") : null;
  return {
    jenis: "jadi",
    penyulang: h.penyulang,
    ulp: h.ulp,
    jumlahGardu: h.jumlahGardu,
    jumlahLembar: h.jumlahLembar,
    pdf,
    namaBerkas: `SLD ${h.penyulang}.pdf`,
    pratinjau: png,
  };
}
