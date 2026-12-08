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

/** Material satu item WO (liga-wo-material.sql). */
export interface MaterialLiga { nama: string; satuan: string | null; jumlah: number }

/** Penyulang yang padam untuk satu paket (liga-paket-padam.sql). */
export interface PadamLiga { penyulang: string; section: string[] }
/** Saringan paket: null = belum dipilih, TANPA_PAKET = temuan tanpa paket. */
export const TANPA_PAKET = "__tanpa__";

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
  tujuanPeran: string | null;
  tujuanRegu: string | null;
  /** Hasil dari HP (liga-hp.sql): foto sesudah, catatan / alasan tidak bisa, oleh siapa. */
  hasilFoto: string[];
  hasilCatatan: string | null;
  dikerjakanOleh: string | null;
  /** Diambil regu lain dari HP (liga-ambil.sql): pemegang sebelumnya + kapan. */
  diambilDari: string | null;
  diambilPada: string | null;
  dikerjakanPada: string | null;
  /** null = belum diisi, [] = nihil. */
  material: MaterialLiga[] | null;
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
  tujuanPeran: (r.liga_peran as string | null) ?? null,
  tujuanRegu: (r.liga_regu as string | null) ?? null,
  hasilFoto: (r.liga_foto as string[] | null) ?? [],
  hasilCatatan: (r.liga_hasil_catatan as string | null) ?? null,
  dikerjakanOleh: (r.liga_dikerjakan_oleh as string | null) ?? null,
  diambilDari: (r.liga_diambil_dari as string | null) ?? null,
  diambilPada: (r.liga_diambil_at as string | null) ?? null,
  dikerjakanPada: (r.liga_dikerjakan_at as string | null) ?? null,
  material: (r.liga_material as MaterialLiga[] | null) ?? null,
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
  const [paket, setPaket] = useState<string | null>(null);
  const [padam, setPadam] = useState<Record<string, PadamLiga[]>>({});
  const [judulWo, setJudulWo] = useState<Record<string, string>>({});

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

  // Penyulang padam + judul WO per paket — kecil, sekali muat (tabel belum ada = kosong).
  useEffect(() => {
    supabaseBrowser.from("liga_paket").select("paket,padam,judul_wo").then(({ data, error }) => {
      // Kolom judul_wo belum ada (SQL bagian 4 belum jalan) → tetap muat padam.
      if (error) {
        supabaseBrowser.from("liga_paket").select("paket,padam").then(({ data: d }) =>
          setPadam(Object.fromEntries((d ?? []).map((x) => [x.paket as string, (x.padam as PadamLiga[]) ?? []]))));
        return;
      }
      const baris = data ?? [];
      setPadam(Object.fromEntries(baris.map((x) => [x.paket as string, (x.padam as PadamLiga[]) ?? []])));
      setJudulWo(Object.fromEntries(baris.filter((x) => x.judul_wo).map((x) => [x.paket as string, x.judul_wo as string])));
    });
  }, [nonce]);

  /** Daftar paket (ULP terpilih) + jumlah temuannya; "tanpa paket" terpisah. */
  const daftarPaket = useMemo(() => {
    const h = new Map<string, number>();
    let tanpa = 0;
    for (const t of semua) if (t.paket) h.set(t.paket, (h.get(t.paket) ?? 0) + 1); else tanpa++;
    return { paket: [...h.entries()].sort((a, b) => a[0].localeCompare(b[0], "id", { numeric: true })), tanpa };
  }, [semua]);

  const dasar = useMemo(() => {
    const k = cari.trim().toUpperCase();
    return semua.filter((t) => (paket === TANPA_PAKET ? !t.paket : t.paket === paket) && (!k || [t.penyulang ?? "", t.objek ?? "", t.uraian, t.paket ?? "", t.lokasi ?? "", t.tujuan ?? ""].some((v) => v.toUpperCase().includes(k))));
  }, [semua, cari, paket]);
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

  /** Material per item — patch lokal, tidak memuat ulang. */
  const simpanMaterial = async (isi: { kunci: string; uraian: string; material: MaterialLiga[] }[]) => {
    const { error } = await supabaseBrowser.rpc("simpan_material_liga", { p_isi: isi });
    if (error) throw new Error(/simpan_material_liga/.test(error.message) ? "Jalankan scripts/liga-wo-material.sql di Supabase dulu." : error.message);
    const per = new Map(isi.map((x) => [x.kunci, x]));
    setSemua((p) => p.map((t) => {
      const x = per.get(t.kunci);
      return x ? { ...t, material: x.material, uraian: x.uraian.trim() || t.uraian } : t;
    }));
  };

  const simpanPadam = async (p: string, isi: PadamLiga[], oleh: string) => {
    const { data, error } = await supabaseBrowser.rpc("simpan_padam_liga", { p_paket: p, p_padam: isi, p_oleh: oleh });
    if (error) throw new Error(/simpan_padam_liga/.test(error.message) ? "Jalankan scripts/liga-paket-padam.sql di Supabase dulu." : error.message);
    setPadam((x) => ({ ...x, [p]: data as PadamLiga[] }));
  };

  const simpanJudulWo = async (p: string, judul: string, oleh: string) => {
    const { error } = await supabaseBrowser.rpc("simpan_judul_wo_liga", { p_paket: p, p_judul: judul, p_oleh: oleh });
    if (error) throw new Error(/simpan_judul_wo_liga/.test(error.message) ? "Judul belum tersimpan — jalankan scripts/liga-paket-padam.sql (bagian 4) di Supabase." : error.message);
    setJudulWo((x) => ({ ...x, [p]: judul }));
  };

  return { paket, setPaket, daftarPaket, padam, simpanPadam, judulWo, simpanJudulWo, semua, baris, hitung, loading, galat, muat, ulp, setUlp, semuaUnit, status, setStatus, cari, setCari, jenis, setJenis, hitungJenis, kembalikan, tugaskan, simpanMaterial };
}
