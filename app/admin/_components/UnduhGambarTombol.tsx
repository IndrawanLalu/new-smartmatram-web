"use client";

import { useState } from "react";
import { ImageDown, Loader2 } from "lucide-react";
import { useToast } from "@/app/admin/_components/Toast";
import Tombol from "@/app/admin/_kit/Tombol";

/**
 * Unduh gambar laporan (PNG 1920×1080, `/api/gambar/<jenis>`) untuk saringan
 * yang sedang dipilih di layar — dipakai Rekap Kinerja dan LM Mingguan.
 * Laporan berhalaman banyak diunduh semua halamannya berurutan.
 * `alasanMati` diisi bila saringan belum cocok untuk gambarnya (tombol mati + alasannya).
 */

interface UnduhGambarTombolProps {
  jenis: string;
  saringan: Record<string, string>;
  alasanMati?: string | null;
}

async function ambil(jenis: string, saringan: Record<string, string>, halaman: number) {
  const p = new URLSearchParams({ ...saringan, halaman: String(halaman), unduh: "1" });
  const res = await fetch(`/api/gambar/${jenis}?${p.toString()}`);
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Gagal membuat gambar");
  const nama = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? `${jenis}.png`;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = nama;
  a.click();
  URL.revokeObjectURL(url);
  return { nama, jumlah: Number(res.headers.get("X-Jumlah-Halaman") ?? 1) || 1 };
}

export default function UnduhGambarTombol({ jenis, saringan, alasanMati = null }: UnduhGambarTombolProps) {
  const toast = useToast();
  const [membuat, setMembuat] = useState(false);

  async function unduh() {
    setMembuat(true);
    try {
      const pertama = await ambil(jenis, saringan, 1);
      for (let h = 2; h <= pertama.jumlah; h++) await ambil(jenis, saringan, h);
      toast.success(pertama.jumlah > 1 ? `${pertama.jumlah} halaman gambar terunduh.` : `${pertama.nama} terunduh.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal membuat gambar");
    } finally {
      setMembuat(false);
    }
  }

  // Judul di pembungkus: tombol mati tidak menerima kursor, jadi alasannya
  // tidak akan tampil kalau dipasang di tombolnya.
  return (
    <span title={alasanMati ?? "Unduh gambar laporan (PNG) untuk dibagikan"} className="inline-flex">
      <Tombol
        onClick={unduh}
        disabled={membuat || alasanMati !== null}
        ikon={membuat ? <Loader2 size={15} className="animate-spin" /> : <ImageDown size={15} />}
      >
        {membuat ? "Membuat gambar…" : "Unduh Gambar"}
      </Tombol>
    </span>
  );
}
