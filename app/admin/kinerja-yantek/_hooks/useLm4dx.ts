"use client";

import { useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { hariIniWita } from "../_lib/realisasiHarian";
import { ambilBarisLm, ambilItemLm, ambilRefLm } from "../_lib/ambilLm";
import {
  NAMA_MODUL_TINDAKAN, susunMatriks,
  type BarisLm, type ItemLm, type Kategori, type Laporan, type Tindakan,
} from "../_lib/lm4dx";

/**
 * Data halaman Realisasi Harian LM: daftar baris (`lm4dx_baris`) per laporan
 * (4DX / Penurunan Susut), kategori Pemeliharaan Jaringan, dan
 * `realisasi_rentang` sebulan — hanya yang SUDAH DISETUJUI (5 Nov 2026; dulu
 * Copy to LM 4DX di Rekap Kinerja ikut menghitung yang belum disetujui).
 * Pembacanya di `_lib/ambilLm.ts` (dipakai juga gambar laporan di server).
 */

const akhirBulan = (bulan: string) => {
  const [y, m] = bulan.split("-").map(Number);
  return `${bulan}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
};

export function useLm4dx(ulpAwal: string, laporan: Laporan) {
  const [ulp, gantiUlp] = useState(ulpAwal);
  const [bulan, gantiBulan] = useState(() => hariIniWita().slice(0, 7));
  const [baris, setBaris] = useState<BarisLm[]>([]);
  const [kategori, setKategori] = useState<Kategori[]>([]);
  const [item, setItem] = useState<ItemLm[]>([]);
  const [tindakan, setTindakan] = useState<Tindakan[]>([]);
  const [loading, setLoading] = useState(true);
  const [galat, setGalat] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let hidup = true;
    (async () => {
      try {
        const [barisLm, ref] = await Promise.all([ambilBarisLm(supabaseBrowser, ulp, laporan), ambilRefLm(supabaseBrowser)]);
        const isi = await ambilItemLm(supabaseBrowser, ulp, `${bulan}-01`, akhirBulan(bulan), barisLm, true);
        if (!hidup) return;
        setItem(isi);
        setBaris(barisLm);
        setKategori(ref.kategori);
        setTindakan(ref.tindakan);
        setGalat(null);
      } catch (e) {
        if (!hidup) return;
        setItem([]);
        setGalat(e instanceof Error ? e.message : String(e));
      }
      if (hidup) setLoading(false);
    })();
    return () => { hidup = false; };
  }, [ulp, bulan, nonce, laporan]);

  const mulai = () => { setLoading(true); setGalat(null); };
  const muat = () => { mulai(); setNonce((n) => n + 1); };
  const setUlp = (u: string) => { mulai(); gantiUlp(u); };
  const setBulan = (b: string) => { if (b) { mulai(); gantiBulan(b); } };

  const matriks = useMemo(() => susunMatriks(baris, item), [baris, item]);
  const namaKategori = useMemo(() => new Map(kategori.map((k) => [k.kode, k.label])), [kategori]);
  const namaTindakan = useMemo(
    () => new Map(tindakan.map((t) => [t.kode, `${NAMA_MODUL_TINDAKAN[t.modul]} · ${t.nama}`])),
    [tindakan],
  );

  return {
    ulp, setUlp, bulan, setBulan, baris, kategori, namaKategori, tindakan, namaTindakan,
    item, matriks, loading, galat, muat,
  };
}
