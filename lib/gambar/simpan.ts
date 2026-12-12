import { supabaseAdmin } from "@/lib/supabase-admin";
import { JENIS_BUAT } from "./buat";
import type { JenisLaporan, Permintaan } from "./laporan";

/**
 * Simpan PNG ke bucket publik `inspections/gambar-laporan/<folder>/` dan
 * kembalikan URL-nya — WA gateway dan jendela Tanya AI hanya menerima URL.
 * Berkas lama di folder itu dibuang tiap simpan; nama berwaktu supaya WA/CDN
 * tidak menyajikan gambar lama.
 */
export async function simpanGambar(folder: string, png: Buffer, buangLama = true) {
  const jalurFolder = `gambar-laporan/${folder}`;
  const bucket = supabaseAdmin.storage.from("inspections");
  if (buangLama) {
    const { data: lama } = await bucket.list(jalurFolder);
    if (lama?.length) await bucket.remove(lama.map((x) => `${jalurFolder}/${x.name}`));
  }
  const jalur = `${jalurFolder}/${Date.now()}.png`;
  const { error } = await bucket.upload(jalur, png, { contentType: "image/png", upsert: true });
  if (error) throw new Error(`simpan gambar gagal: ${error.message}`);
  return bucket.getPublicUrl(jalur).data.publicUrl;
}

/**
 * Buat gambar laporan (lib/gambar/buat.ts) lalu simpan → URL per halaman,
 * paling banyak `maksHalaman`. Dipakai perintah WA `#LM` dan alat Tanya AI.
 * Pemanggil yang menjaga hak akses ULP (pembuatnya membaca dengan service role).
 */
export async function simpanLaporan(jenis: JenisLaporan, minta: Omit<Permintaan, "halaman">, maksHalaman = 3) {
  const folder = `${jenis}/${minta.ulp}${minta.sistem ? `-${minta.sistem}` : ""}${minta.penyulang ? `-${minta.penyulang.replace(/[^A-Za-z0-9]+/g, "_")}` : ""}`;
  const url: string[] = [];
  let jumlahHalaman = 1;
  for (let h = 1; h <= Math.min(jumlahHalaman, maksHalaman); h++) {
    const g = await JENIS_BUAT[jenis]({ ...minta, halaman: h });
    jumlahHalaman = g.jumlahHalaman;
    url.push(await simpanGambar(folder, Buffer.from(await g.gambar.arrayBuffer()), h === 1));
  }
  return { url, jumlahHalaman };
}
