"use client";

import { useState } from "react";
import type { AlasanRef, CatatanOptimasi, KoreksiOptimasi } from "../_hooks/useOptimasiTrafo";
import IsianOptimasi, { keIsian, type NilaiIsian } from "./IsianOptimasi";
import { awalBulanLalu, cekTglAdmin, hariIniWita, tampilTgl } from "../_lib/tanggal";

/**
 * Koreksi admin atas catatan yang salah input dari HP.
 *
 * Yang TIDAK bisa diubah di sini, dan itu disengaja:
 *   · gardu & WO-nya — salah gardu berarti catatan yang salah; jalannya
 *     "Salah input" lalu dicatat ulang, bukan dipindah diam-diam;
 *   · foto papan nama & titik — bukti dari lapangan, bukan isian.
 * Usulan perubahan master ikut disusun ulang di server begitu koreksi disimpan.
 *
 * Tanggal pekerjaan yang DIUBAH dibatasi awal bulan lalu s/d hari ini
 * (4 Des 2026). Tanggal yang tidak diubah dibiarkan, supaya catatan lama
 * tetap bisa dikoreksi isian lainnya.
 */

export const ID_FORM_KOREKSI = "form-koreksi-optimasi";

interface Props {
  c: CatatanOptimasi;
  alasan: AlasanRef[];
  onSimpan: (v: KoreksiOptimasi) => void;
}

export default function FormKoreksiOptimasi({ c, alasan, onSimpan }: Props) {
  const [v, setV] = useState<NilaiIsian>({
    kvaLama: String(c.kvaLama),
    kvaBaru: String(c.kvaBaru),
    noSeriLama: c.noSeriLama ?? "",
    seriLamaTakTerbaca: c.seriLamaTakTerbaca,
    noSeriBaru: c.noSeriBaru,
    merkBaru: c.merkBaru ?? "",
    tahunBaru: c.tahunBaru ? String(c.tahunBaru) : "",
    asal: c.asal,
    asalKode: c.asalKode ?? "",
    asalUlp: c.asalUlp ?? c.ulp,
    tujuan: c.tujuan,
    tujuanKode: c.tujuanKode ?? "",
    tujuanUlp: c.tujuanUlp ?? c.ulp,
    alasan: c.alasan,
    tglOperasi: c.tglOperasi,
    catatan: c.catatan ?? "",
  });

  // Alasan yang sudah dinonaktifkan tetap ditampilkan kalau sedang dipakai
  // catatan ini — kalau tidak, pilihan lamanya lenyap dari daftar.
  const pilihanAlasan = alasan.filter((a) => a.aktif || a.kode === c.alasan);

  const hariIni = hariIniWita();
  const tglMin = awalBulanLalu(hariIni);
  const tglBerubah = v.tglOperasi !== c.tglOperasi;
  const galatTgl = tglBerubah ? cekTglAdmin(v.tglOperasi, tglMin, hariIni) : null;

  const kirim = (e: React.FormEvent) => {
    e.preventDefault();
    if (galatTgl) return;
    onSimpan(keIsian(v));
  };

  return (
    <form id={ID_FORM_KOREKSI} onSubmit={kirim} className="flex flex-col gap-5">
      <p className="text-xs text-ink-soft">
        Gardu, foto papan nama, dan titik tidak bisa diubah dari web. Kalau gardunya yang salah,
        tandai catatan ini <b>Salah input</b> dan minta regu mencatat ulang.
      </p>
      <IsianOptimasi
        v={v}
        ubah={(p) => setV((x) => ({ ...x, ...p }))}
        pilihanAlasan={pilihanAlasan}
        // Batas pada pemilih hanya kalau tanggal lamanya sendiri di dalam
        // rentang — kalau tidak, tanggal lama yang tidak diubah ikut ditolak.
        tglMin={c.tglOperasi >= tglMin ? tglMin : undefined}
        tglMax={c.tglOperasi <= hariIni ? hariIni : undefined}
        keteranganTgl={galatTgl ?? `Kalau diubah, boleh ${tampilTgl(tglMin)} s/d hari ini.`}
      />
    </form>
  );
}
