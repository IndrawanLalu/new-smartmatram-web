import { ImageResponse } from "next/og";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { muatLmMingguan } from "@/app/admin/realisasi-harian-lm/_lib/muatMingguan";
import {
  barisKosong, mingguanDesimal, pembuatKeterangan, susunMingguan, targetRentang,
} from "@/app/admin/realisasi-harian-lm/_lib/barisMingguan";
import { bagiMinggu, mingguKe, SISTEM_MINGGU, teksRentang, type SistemMinggu } from "@/app/admin/realisasi-harian-lm/_lib/mingguLm";
import { muatAset } from "./aset";
import { kiniWita } from "./buatDataGardu";
import { BULAN, G_LEBAR, G_TINGGI } from "./gaya";
import { siapkanIkon } from "./ikon";
import { GagalLaporan } from "./laporan";
import { LmMingguan, RUANG_BARIS, T_BARIS_MIN, type BarisGambarMingguan } from "./LmMingguan";

/**
 * PNG Realisasi LM Mingguan — satu ULP (atau "SEMUA" = baris UP3), satu bulan,
 * satu sistem minggu. Pembaca & hitungannya sama dengan tab LM Mingguan
 * (`muatLmMingguan` + `susunMingguan`), jadi angka gambar = angka layar.
 * Baris lebih banyak dari muatan satu halaman dipecah per halaman.
 * Pemanggil yang menjaga hak akses ULP — fungsi ini membaca dengan service role.
 */

const PER_HALAMAN = Math.floor(RUANG_BARIS / T_BARIS_MIN);
const hariIniWita = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

export async function buatGambarLmMingguan(ulp: string, tahun: number, bulan: number, sistemArg: string, halaman: number) {
  const sistem = SISTEM_MINGGU.find((s) => s.kunci === sistemArg) ?? SISTEM_MINGGU[0];
  const periode = `${tahun}-${String(bulan).padStart(2, "0")}`;
  const hariIni = hariIniWita();
  if (periode > hariIni.slice(0, 7)) throw new GagalLaporan(`Bulan ${periode} belum dimulai.`);

  const minggu = bagiMinggu(periode, sistem.kunci as SistemMinggu);
  const dari = minggu[0].dari;
  const sampai = minggu[minggu.length - 1].sampai;
  // Gagal baca dilempar — jangan terbitkan gambar berisi strip semua (teknisaplikasi butir 6).
  const [d, aset] = await Promise.all([muatLmMingguan(supabaseAdmin, ulp, dari, sampai), muatAset()]);
  if (!d.baris.length) throw new GagalLaporan(`Belum ada baris LM Mingguan untuk ${ulp === "SEMUA" ? "Semua ULP" : `ULP ${ulp}`} — susun lewat Atur baris.`);

  const nilai = susunMingguan(d.baris, d.item, (t) => mingguKe(minggu, t), minggu.length);
  const keterangan = pembuatKeterangan(d.baris, d.kategori, d.tindakan);
  const semua: BarisGambarMingguan[] = d.baris.map((b) => {
    const isi = nilai.get(b.id) ?? [];
    const desimal = mingguanDesimal(b, d.baris);
    return {
      id: b.id,
      uraian: b.uraian,
      keterangan: keterangan(b),
      satuan: b.satuan || (desimal ? "KMS" : "pekerjaan"),
      kepala: !b.induk,
      kosong: barisKosong(b, d.baris),
      desimal,
      nilai: isi,
      target: minggu.map((w) => targetRentang(b, d.sla, w.dari, w.sampai)),
      total: isi.reduce((a, n) => a + n, 0),
      targetTotal: targetRentang(b, d.sla, dari, sampai),
    };
  });

  const jumlahHalaman = Math.ceil(semua.length / PER_HALAMAN);
  if (halaman > jumlahHalaman) throw new GagalLaporan(`Halaman ${halaman} tidak ada — hanya ${jumlahHalaman}.`);
  const potong = semua.slice((halaman - 1) * PER_HALAMAN, halaman * PER_HALAMAN);

  const el = (
    <LmMingguan
      gambar={aset.gambar}
      ulp={ulp}
      periode={`${BULAN[bulan - 1]} ${tahun}`}
      sistem={sistem.label}
      ketSistem={sistem.ket}
      dataSampai={sampai < hariIni ? sampai : hariIni}
      minggu={minggu.map((w) => ({ label: w.ke ? `${w.label} · ke-${w.ke}` : w.label, rentang: teksRentang(w) }))}
      sekarang={mingguKe(minggu, hariIni)}
      baris={potong}
      halaman={halaman}
      jumlahHalaman={jumlahHalaman}
      dibuat={kiniWita()}
    />
  );
  await siapkanIkon(el);
  return { gambar: new ImageResponse(el, { width: G_LEBAR, height: G_TINGGI, fonts: aset.fonts }), jumlahHalaman };
}
