import ExcelJS from "exceljs";
import { CLR_HEADER, CLR_WHITE, downloadBuffer, mergeSet, styleCell, type GayaSel } from "@/lib/xlsxGaya";
import type { BarisJtm } from "../_hooks/useDaftarJtm";
import { rentangKerja, statusTampil } from "./tampilan";

/** Unduhan Excel Inspeksi JTM — gaya bersama, isinya = yang tampil (butir 10). */

const KOLOM: { judul: string; lebar: number }[] = [
  { judul: "No", lebar: 4 },
  { judul: "Segmen", lebar: 34 },
  { judul: "ULP", lebar: 13 },
  { judul: "Penyulang", lebar: 15 },
  { judul: "Tier", lebar: 5 },
  { judul: "WO", lebar: 8 },
  { judul: "Tgl WO", lebar: 10 },
  { judul: "Tanggal inspeksi", lebar: 20 },
  { judul: "Regu", lebar: 20 },
  { judul: "Tiang dinilai", lebar: 8 },
  { judul: "Tiang segmen", lebar: 8 },
  { judul: "Panjang (km)", lebar: 10 },
  { judul: "Temuan", lebar: 8 },
  { judul: "Foto", lebar: 6 },
  { judul: "Status", lebar: 18 },
  { judul: "Catatan", lebar: 32 },
];

export async function unduhExcelJtm(baris: BarisJtm[], namaBerkas: string) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "SMART Mataram";
  lembarJtm(wb, baris);
  await downloadBuffer(wb, namaBerkas);
}

/** Isi satu lembar ke workbook yang ada — dipakai juga Realisasi Bulanan (Rekap Kinerja). */
export function lembarJtm(wb: ExcelJS.Workbook, baris: BarisJtm[], nama = "Inspeksi JTM"): void {
  const ws = wb.addWorksheet(nama, { pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1 } });

  KOLOM.forEach((k, i) => {
    ws.getColumn(i + 1).width = k.lebar;
    mergeSet(ws, 1, i + 1, 1, i + 1, k.judul, { bold: true, size: 9, bgColor: CLR_HEADER });
  });
  ws.getRow(1).height = 28;

  baris.forEach((d, idx) => {
    const r = 2 + idx;
    const bg = idx % 2 === 0 ? CLR_WHITE : "F5F5F5";
    const set = (col: number, val: string | number, extra?: GayaSel) => {
      const c = ws.getCell(r, col);
      c.value = val;
      styleCell(c, { bgColor: bg, size: 9, ...extra });
    };
    set(1, idx + 1);
    set(2, d.segmen_nama ?? "(segmen terhapus)", { align: "left" });
    set(3, d.ulp);
    set(4, d.penyulang, { align: "left" });
    set(5, d.tier);
    set(6, "-");
    set(7, "-");
    set(8, rentangKerja(d.tgl_mulai, d.tgl_selesai));
    set(9, d.petugas_nama ?? "", { align: "left" });
    set(10, d.tiang_dinilai);
    set(11, d.tiang_segmen);
    set(12, Math.round(d.panjang_km * 1000) / 1000);
    set(13, d.temuan);
    set(14, d.jumlah_foto);
    set(15, statusTampil(d.status));
    set(16, d.verified_note ?? d.catatan ?? "", { align: "left" });
  });

  // Total = realisasi Rekap Kinerja: menunggu persetujuan + disetujui, dikirim
  // dalam periode. Baris lain (masih berjalan, dibatalkan, dikirim di luar
  // periode) tetap ditulis, tapi tidak ikut dijumlah.
  const rTotal = baris.length + 2;
  const dihitung = baris.filter((d) => d.dihitung !== false);
  const totalKm = (rows: BarisJtm[]) => Math.round(rows.reduce((a, d) => a + d.panjang_km, 0) * 1000) / 1000;
  mergeSet(ws, rTotal, 1, rTotal, 11, "Total realisasi (sama dengan Rekap Kinerja)", { bold: true, size: 9, bgColor: CLR_HEADER, align: "right" });
  const c = ws.getCell(rTotal, 12);
  c.value = totalKm(dihitung);
  styleCell(c, { bold: true, size: 9, bgColor: CLR_HEADER });
  if (dihitung.length < baris.length) {
    mergeSet(ws, rTotal + 1, 1, rTotal + 1, 16,
      `${baris.length - dihitung.length} baris tidak dihitung (${totalKm(baris.filter((d) => d.dihitung === false)).toString().replace(".", ",")} km): ` +
        "masih berjalan, dibatalkan, atau dikirim di luar periode.",
      { size: 9, align: "left", fontColor: "5D6D7E" });
  }

  ws.views = [{ state: "frozen", xSplit: 2, ySplit: 1 }];
}
