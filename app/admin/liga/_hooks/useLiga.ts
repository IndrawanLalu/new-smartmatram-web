"use client";

import { useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { fetchAllRows } from "@/lib/supabasePaginate";
import { canSeeAllUnits, type CurrentUser } from "@/lib/roles";

/**
 * Menu LIGA (7 Des 2026): temuan yang diteruskan dari tab "Temuan per
 * Penyulang" (temuan-penyulang-liga.sql), ditugaskan ke regu ULP lain dan
 * dikembalikan lewat scripts/liga-tahap2.sql.
 */

export type StatusLiga = "Menunggu" | "Ditugaskan" | "Selesai";
export const STATUS_LIGA: StatusLiga[] = ["Menunggu", "Ditugaskan", "Selesai"];

export interface TemuanLiga {
  kunci: string;
  jenis: "JTM" | "JTR" | "GARDU" | "ROW";
  ulp: string;
  penyulang: string | null;
  objek: string | null;
  uraian: string;
  lokasi: string | null;
  lat: number | null;
  lng: number | null;
  fotoUrl: string | null;
  ditemukanPada: string | null;
  paket: string | null;
  status: StatusLiga;
  catatan: string | null;
  oleh: string | null;
  pada: string | null;
  /** Regu tujuan, mis. "HARJAR · Regu 2 · GERUNG"; null = belum ditugaskan. */
  tujuan: string | null;
  tujuanUlp: string | null;
  /** Hasil dari HP (liga-hp.sql): foto sesudah, catatan / alasan tidak bisa, oleh siapa. */
  hasilFoto: string[];
  hasilCatatan: string | null;
  dikerjakanOleh: string | null;
  /** Diambil regu lain dari HP (liga-ambil.sql): pemegang sebelumnya + kapan. */
  diambilDari: string | null;
  diambilPada: string | null;
  dikerjakanPada: string | null;
}

export interface TujuanLiga { ulp: string; peran: string; regu: string | null; catatan: string }
export interface HasilLiga { berhasil: number; gagal: string[] }

const hasil = (data: unknown): HasilLiga => {
  const h = data as { berhasil: number; gagal: { objek: string | null; sebab: string }[] };
  return { berhasil: h.berhasil, gagal: h.gagal.map((g) => `${g.objek ?? "?"}: ${g.sebab}`) };
};

const peta = (r: Record<string, unknown>): TemuanLiga => ({
  kunci: r.kunci as string,
  jenis: r.jenis as TemuanLiga["jenis"],
  ulp: r.ulp as string,
  penyulang: (r.penyulang as string | null) ?? null,
  objek: (r.objek as string | null) ?? null,
  uraian: r.uraian as string,
  lokasi: (r.lokasi as string | null) ?? null,
  lat: r.lat === null ? null : Number(r.lat),
  lng: r.lng === null ? null : Number(r.lng),
  fotoUrl: (r.foto_url as string | null) ?? null,
  ditemukanPada: (r.ditemukan_pada as string | null) ?? null,
  paket: (r.paket as string | null) ?? null,
  status: (r.liga_status as StatusLiga) ?? "Menunggu",
  catatan: (r.liga_catatan as string | null) ?? null,
  oleh: (r.liga_oleh as string | null) ?? null,
  pada: (r.liga_at as string | null) ?? null,
  tujuan: r.liga_peran ? [r.liga_peran, r.liga_regu, r.liga_ulp].filter(Boolean).join(" · ") : null,
  tujuanUlp: (r.liga_ulp as string | null) ?? null,
  hasilFoto: (r.liga_foto as string[] | null) ?? [],
  hasilCatatan: (r.liga_hasil_catatan as string | null) ?? null,
  dikerjakanOleh: (r.liga_dikerjakan_oleh as string | null) ?? null,
  diambilDari: (r.liga_diambil_dari as string | null) ?? null,
  diambilPada: (r.liga_diambil_at as string | null) ?? null,
  dikerjakanPada: (r.liga_dikerjakan_at as string | null) ?? null,
});

/** Regu menjawab "Tidak bisa" dari HP — kembali Menunggu, admin memutuskan. */
export const tidakBisa = (t: TemuanLiga) => t.status === "Menunggu" && !!t.dikerjakanOleh && !!t.hasilCatatan;

export function useLiga(user: CurrentUser) {
  const semuaUnit = canSeeAllUnits(user.role);
  const [ulp, setUlp] = useState<string>(semuaUnit ? "SEMUA" : (user.unit ?? ""));
  const [semua, setSemua] = useState<TemuanLiga[]>([]);
  const [loading, setLoading] = useState(true);
  const [galat, setGalat] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [status, setStatus] = useState<StatusLiga | "SEMUA">("Menunggu");
  const [cari, setCari] = useState("");
  const [jenis, setJenis] = useState<TemuanLiga["jenis"] | "SEMUA">("SEMUA");

  const muat = () => { setLoading(true); setGalat(null); setNonce((n) => n + 1); };

  // LIGA lintas ULP: semua ULP melihat semua temuan LIGA (regu ULP lain yang
  // mengerjakan). Saringan ULP = ULP asal temuan.
  useEffect(() => {
    let hidup = true;
    fetchAllRows<Record<string, unknown>>(() => {
      const q = supabaseBrowser.from("temuan_tanda").select("*").eq("liga", true).order("liga_at", { ascending: false }).order("kunci");
      return ulp === "SEMUA" ? q : q.eq("ulp", ulp);
    }).then(
      (d) => { if (hidup) { setSemua(d.map(peta)); setLoading(false); } },
      (e: Error) => {
        if (!hidup) return;
        setSemua([]);
        setGalat(/temuan_tanda/.test(e.message) ? "Jalankan scripts/temuan-penyulang-liga.sql di Supabase dulu." : e.message);
        setLoading(false);
      },
    );
    return () => { hidup = false; };
  }, [ulp, nonce]);

  const dasar = useMemo(() => {
    const k = cari.trim().toUpperCase();
    return semua.filter((t) => !k || [t.penyulang ?? "", t.objek ?? "", t.uraian, t.paket ?? "", t.lokasi ?? "", t.tujuan ?? ""].some((v) => v.toUpperCase().includes(k)));
  }, [semua, cari]);
  const baris = useMemo(
    () => dasar.filter((t) => (status === "SEMUA" || t.status === status) && (jenis === "SEMUA" || t.jenis === jenis)),
    [dasar, status, jenis],
  );
  /** Chip status ikut saringan jenis; chip jenis ikut saringan status. */
  const hitung = useMemo(() => {
    const h: Record<string, number> = {};
    for (const t of dasar) if (jenis === "SEMUA" || t.jenis === jenis) h[t.status] = (h[t.status] ?? 0) + 1;
    return h;
  }, [dasar, jenis]);
  const hitungJenis = useMemo(() => {
    const h: Record<string, number> = {};
    for (const t of dasar) if (status === "SEMUA" || t.status === status) h[t.jenis] = (h[t.jenis] ?? 0) + 1;
    return h;
  }, [dasar, status]);

  const galatRpc = (m: string) => (/tugaskan_liga|kembalikan_liga/.test(m) ? "Jalankan scripts/liga-tahap2.sql di Supabase dulu." : m);

  /** Keluarkan / kembalikan (Menunggu maupun Ditugaskan) — satu panggilan; yang gagal tidak menghentikan yang lain. */
  const kembalikan = async (kunci: string[], oleh: string): Promise<HasilLiga> => {
    const { data, error } = await supabaseBrowser.rpc("kembalikan_liga", { p_kunci: kunci, p_oleh: oleh });
    if (error) throw new Error(galatRpc(error.message));
    const h = hasil(data);
    const gagal = new Set((data as { gagal: { kunci: string }[] }).gagal.map((g) => g.kunci));
    setSemua((p) => p.filter((t) => !kunci.includes(t.kunci) || gagal.has(t.kunci)));
    return h;
  };

  /** Banyak temuan → satu regu. Banyak baris berubah (tugas dibuat/ditarik) → muat ulang. */
  const tugaskan = async (kunci: string[], t: TujuanLiga, oleh: string): Promise<HasilLiga> => {
    const { data, error } = await supabaseBrowser.rpc("tugaskan_liga", {
      p_kunci: kunci, p_ulp: t.ulp, p_peran: t.peran, p_regu: t.regu, p_catatan: t.catatan || null, p_oleh: oleh,
    });
    if (error) throw new Error(galatRpc(error.message));
    muat();
    return hasil(data);
  };

  return { semua, baris, hitung, loading, galat, muat, ulp, setUlp, semuaUnit, status, setStatus, cari, setCari, jenis, setJenis, hitungJenis, kembalikan, tugaskan };
}
