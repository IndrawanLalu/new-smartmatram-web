"use client";

import { useState } from "react";
import { Bookmark, Copy, Check } from "lucide-react";
import { EYEBROW } from "@/app/admin/_ui";
import { APKT_BOOKMARKLET } from "./apktBookmarklet";

// React 19 memblokir href "javascript:" lewat props → dipasang langsung ke DOM.
const pasangHref = (el: HTMLAnchorElement | null) => el?.setAttribute("href", APKT_BOOKMARKLET);

export default function PasangBookmarkApkt() {
  const [tersalin, setTersalin] = useState(false);

  async function salinKode() {
    try {
      await navigator.clipboard.writeText(APKT_BOOKMARKLET);
      setTersalin(true);
    } catch { /* abaikan */ }
  }

  return (
    <div className="pt-3 border-t border-line space-y-2">
      <p className={EYEBROW}>Bookmark pengisi APKT (pasang sekali)</p>
      <div className="flex flex-wrap items-center gap-2">
        <a ref={pasangHref} onClick={(e) => e.preventDefault()} draggable
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border-2 border-dashed border-navy-300 bg-navy-50 text-navy-700 text-xs font-semibold cursor-grab">
          <Bookmark size={13} /> Isi APKT dari Smart
        </a>
        <span className="text-xs text-ink-soft">← seret ke bilah bookmark browser</span>
        <button onClick={salinKode} className="ml-auto inline-flex items-center gap-1 text-xs text-ink-soft hover:text-navy-600">
          {tersalin ? <Check size={12} /> : <Copy size={12} />} {tersalin ? "Kode tersalin" : "Salin kode (pasang manual)"}
        </button>
      </div>
      <ol className="text-xs text-ink-soft list-decimal pl-4 space-y-0.5">
        <li>Pilih mode <b>Simpan di APKT</b> di atas (Manual / Otomatis), lalu Simpan Pengaturan.</li>
        <li>Di tabel, klik <b>Salin antrean APKT</b> (koreksi yang belum masuk APKT, sebanyak kotak <b>Maks.</b>; kosong = semua), atau <b>Salin untuk APKT</b> di modal Koreksi (satu laporan).</li>
        <li>Di APKT halaman koreksi, klik bookmark <b>sekali</b>. APKT dibuka ulang di dalam bingkai Smart, lalu laporan dicari dan Grup Koreksi, Alasan Pelapor, Jml Pelanggan Padam &amp; waktu terisi.</li>
        <li><b>Manual:</b> periksa lalu tekan Simpan. <b>Otomatis:</b> bookmark menekan Simpan setelah hitung mundur 3 detik (ada tombol Tahan &amp; Jeda).</li>
        <li>APKT macet saat mencari atau memberi warning tanggal → bingkai dimuat ulang &amp; diisi lagi sendiri. Yang tetap gagal masuk daftar <b>Perlu manual</b> di akhir.</li>
        <li>Laporan yang RPT/RCT aslinya sudah lebih cepat dari koreksi tidak ikut antrean.</li>
        <li>Bookmark lama harus dihapus dan dipasang ulang dari sini (versi bingkai, 1 Des 2026).</li>
      </ol>
    </div>
  );
}
