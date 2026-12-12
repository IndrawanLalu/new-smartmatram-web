import { ImageResponse } from "next/og";
import type React from "react";
import { muatAset, type GambarBingkai } from "@/lib/gambar/aset";
import { kiniWita } from "@/lib/gambar/buatDataGardu";
import { G_LEBAR, G_TINGGI } from "@/lib/gambar/gaya";
import { siapkanIkon } from "@/lib/gambar/ikon";

/**
 * Pembuat PNG grafik: muat aset bingkai, susun elemen, render 1920×1080.
 * `susun` menerima gambar bingkai + cap waktu "Diunduh …".
 */
export async function renderGrafik(susun: (gambar: GambarBingkai, dibuat: string) => React.ReactElement) {
  const aset = await muatAset();
  const el = susun(aset.gambar, kiniWita());
  await siapkanIkon(el);
  return { gambar: new ImageResponse(el, { width: G_LEBAR, height: G_TINGGI, fonts: aset.fonts }), jumlahHalaman: 1 };
}

/** Tanggal hari ini (WITA) sebagai { tgl, tahun, bulan }. */
export function kiniTanggal() {
  const tgl = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  return { tgl, tahun: Number(tgl.slice(0, 4)), bulan: Number(tgl.slice(5, 7)) };
}

export const namaUlp = (ulp: string | null) => (!ulp || ulp === "SEMUA" ? "UP3 Mataram" : `ULP ${ulp}`);
