"use client";

import { useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { fetchAllRows } from "@/lib/supabasePaginate";
import { urutHuluHilir } from "@/lib/urutHuluHilir";

/**
 * Rekap Data JTM per penyulang → section → segmen (10 Okt 2026; section 26 Nov
 * 2026, sama dengan pohon di /peta). Yang tampil = segmen aktif yang ada
 * tiangnya; ANGKANYA hanya dari tiang inspeksi Selesai/Diverifikasi — dihitung
 * di database, layar ini cuma menyusun kolom dan label.
 */

type Isi = Record<string, number>;

export type Tingkat = "penyulang" | "section" | "segmen" | "jumlah";

export interface BarisRekap {
  /** Tidak ada di server lama (rekap_data_jtm) → diturunkan dari segmen_id/penyulang. */
  tingkat?: Tingkat;
  section_id?: string | null;
  section?: string | null;
  section_urutan?: number | null;
  induk_segmen_id?: string | null;
  /** Segmen melewati keypoint, mis. "GI AMPENAN (12 tiang) · LBS MUSIUM (8 tiang)". */
  lintas?: string | null;
  penyulang: string;
  ulp: string;
  segmen_id: string | null;
  segmen: string | null;
  kms: number;
  tiang: number;
  ukuran: Isi;
  jenis: Isi;
  jenis_tiang: Isi;
  peralatan: Isi;
  gardu: number;
  gardu_kva: number;
  /** Jumlah beban (kVA) pengukuran TERAKHIR tiap gardu di baris ini (26 Nov 2026). */
  gardu_beban_kva: number;
}

export interface SegmenRekap extends BarisRekap {
  id: string;
}

/** baris null = segmen yang belum masuk section mana pun. */
export interface SectionRekap {
  id: string;
  baris: BarisRekap | null;
  segmenDaftar: SegmenRekap[];
}

export interface PenyulangRekap extends BarisRekap {
  sectionDaftar: SectionRekap[];
  jumlahSegmen: number;
}

const tingkatDari = (r: BarisRekap): Tingkat =>
  r.tingkat ?? (r.segmen_id ? "segmen" : r.penyulang ? "penyulang" : "jumlah");

const BELUM_SECTION = "";

/** Penyulang → section (hulu → hilir) → segmen (hulu → hilir), seperti pohon di peta. */
function susunPohon(baris: BarisRekap[]): PenyulangRekap[] {
  const induk = new Map<string, PenyulangRekap>();
  const kunci = (r: BarisRekap) => `${r.ulp}|${r.penyulang}`;
  for (const r of baris) {
    if (tingkatDari(r) === "penyulang") induk.set(kunci(r), { ...r, sectionDaftar: [], jumlahSegmen: 0 });
  }
  const sec = new Map<string, Map<string, SectionRekap>>();
  const ambilSection = (p: PenyulangRekap, id: string) => {
    let m = sec.get(kunci(p));
    if (!m) sec.set(kunci(p), (m = new Map()));
    let s = m.get(id);
    if (!s) m.set(id, (s = { id, baris: null, segmenDaftar: [] }));
    return s;
  };
  for (const r of baris) {
    const p = induk.get(kunci(r));
    if (!p) continue;
    const t = tingkatDari(r);
    if (t === "section" && r.section_id) ambilSection(p, r.section_id).baris = r;
    if (t === "segmen" && r.segmen_id) {
      ambilSection(p, r.section_id ?? BELUM_SECTION).segmenDaftar.push({ ...r, id: r.segmen_id });
      p.jumlahSegmen++;
    }
  }
  const sambung = new Map(baris.filter((r) => r.segmen_id).map((r) => [r.segmen_id as string, r.induk_segmen_id ?? null]));
  const nama = (a: string | null | undefined, b: string | null | undefined) => (a ?? "").localeCompare(b ?? "", "id");
  for (const p of induk.values()) {
    const daftar = [...(sec.get(kunci(p))?.values() ?? [])];
    for (const s of daftar) {
      s.segmenDaftar.sort((a, b) => nama(a.segmen, b.segmen));
      s.segmenDaftar = urutHuluHilir(s.segmenDaftar, sambung);
    }
    // Hulu → hilir; "belum masuk section" paling bawah.
    daftar.sort((a, b) =>
      !a.baris ? 1 : !b.baris ? -1
        : (a.baris.section_urutan ?? 0) - (b.baris.section_urutan ?? 0) || nama(a.baris.section, b.baris.section),
    );
    p.sectionDaftar = daftar;
  }
  return [...induk.values()];
}

/** Satu kelompok kolom bergabung: judul di atas, satu kolom per nilai. */
export interface Kelompok {
  kunci: "ukuran" | "jenis" | "jenis_tiang" | "peralatan";
  judul: string;
  satuan: "kms" | "jumlah";
  kolom: { kode: string; label: string }[];
}

const KELOMPOK: Omit<Kelompok, "kolom">[] = [
  { kunci: "ukuran", judul: "Ukuran konduktor (kms)", satuan: "kms" },
  { kunci: "jenis", judul: "Jenis konduktor (kms)", satuan: "kms" },
  { kunci: "jenis_tiang", judul: "Jenis tiang (batang)", satuan: "jumlah" },
  { kunci: "peralatan", judul: "Peralatan", satuan: "jumlah" },
];

/** Opsi isian JTM per kelompok; peralatan dari penanda tiang. */
const SUMBER_OPSI: Record<Kelompok["kunci"], string> = {
  ukuran: "ukuran_konduktor",
  jenis: "jenis_konduktor",
  jenis_tiang: "jenis_tiang",
  peralatan: "",
};

const KOSONG = "-";
/** Jenis tiang: tiang penyulang lain yang cuma ditumpangi kabel penyulang ini. */
const MENUMPANG = "menumpang";

const rpcBelumAda = (e: { code?: string; message: string }) =>
  e.code === "PGRST202" || /could not find the function/i.test(e.message);

/**
 * Dari SIMPANAN yang disegarkan pg_cron sekali sehari (00.00 WITA) (`rekap_data_jtm_simpanan`,
 * rekap-data-simpan.sql) — hitung langsung melewati batas waktu web.
 * Simpanan belum ada/belum terisi → hitung langsung satu panggilan
 * (`rekap_data_jtm_semua`) → server lama: per 1000 baris.
 */
async function ambilRekap(ulp: string): Promise<{ rows: BarisRekap[]; diperbarui: string | null }> {
  const s = await supabaseBrowser.rpc("rekap_data_jtm_simpanan", { p_ulp: ulp || null });
  if (s.error && !rpcBelumAda(s.error)) throw new Error(s.error.message);
  const isi = s.data as { diperbarui: string | null; baris: BarisRekap[] } | null;
  if (!s.error && isi?.diperbarui) return { rows: isi.baris ?? [], diperbarui: isi.diperbarui };

  const { data, error } = await supabaseBrowser.rpc("rekap_data_jtm_semua", { p_ulp: ulp || null });
  if (!error) return { rows: (data ?? []) as BarisRekap[], diperbarui: null };
  if (!rpcBelumAda(error)) throw new Error(error.message);
  const rows = await fetchAllRows<BarisRekap>(() =>
    supabaseBrowser.rpc("rekap_data_jtm", { p_ulp: ulp || null }).order("ulp").order("penyulang").order("segmen"),
  );
  return { rows, diperbarui: null };
}

export function useRekapData(ulp: string) {
  const [baris, setBaris] = useState<BarisRekap[]>([]);
  const [label, setLabel] = useState<Record<string, { kode: string; label: string }[]>>({});
  const [diperbarui, setDiperbarui] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [galat, setGalat] = useState<string | null>(null);

  useEffect(() => {
    let hidup = true;
    void (async () => {
      setLoading(true);
      try {
        const [rekap, opsi, penanda] = await Promise.all([
          ambilRekap(ulp),
          supabaseBrowser
            .from("jtm_opsi_ref")
            .select("item_kode,kode,label")
            .in("item_kode", Object.values(SUMBER_OPSI).filter(Boolean))
            .order("urutan"),
          supabaseBrowser.from("jtm_ref").select("kode,label").eq("kategori", "penanda").order("urutan"),
        ]);
        if (!hidup) return;
        const l: Record<string, { kode: string; label: string }[]> = { peralatan: [] };
        for (const o of (opsi.data ?? []) as { item_kode: string; kode: string; label: string }[]) {
          (l[o.item_kode] ??= []).push({ kode: o.kode, label: o.label });
        }
        l.peralatan = ((penanda.data ?? []) as { kode: string; label: string }[])
          .filter((p) => p.kode.toLowerCase() !== "gardu")
          .map((p) => ({ kode: p.kode.toLowerCase(), label: p.label ?? p.kode }));
        setLabel(l);
        setDiperbarui(rekap.diperbarui);
        setBaris(rekap.rows.map((r) => ({
          ...r,
          kms: Number(r.kms),
          gardu_kva: Number(r.gardu_kva),
          gardu_beban_kva: Number(r.gardu_beban_kva ?? 0),
        })));
        setGalat(null);
      } catch (e) {
        if (hidup) setGalat(e instanceof Error ? e.message : String(e));
      } finally {
        if (hidup) setLoading(false);
      }
    })();
    return () => { hidup = false; };
  }, [ulp]);

  const penyulang = useMemo(() => susunPohon(baris), [baris]);

  /** Kolom = nilai yang benar-benar muncul, urut pilihan di Pengaturan JTM;
   *  nilai yang tak dikenal & "belum diisi" di ujung. */
  const kelompok = useMemo<Kelompok[]>(
    () =>
      KELOMPOK.map((k) => {
        const ada = new Set(penyulang.flatMap((p) => Object.keys(p[k.kunci])));
        const opsi = label[SUMBER_OPSI[k.kunci] || "peralatan"] ?? [];
        const kolom = opsi.filter((o) => ada.has(o.kode));
        const dikenal = new Set(opsi.map((o) => o.kode));
        for (const kode of ada) {
          if (!dikenal.has(kode) && kode !== KOSONG && kode !== MENUMPANG) kolom.push({ kode, label: kode.toUpperCase() });
        }
        if (ada.has(MENUMPANG)) kolom.push({ kode: MENUMPANG, label: "Menumpang" });
        if (ada.has(KOSONG)) kolom.push({ kode: KOSONG, label: "Belum diisi" });
        return { ...k, kolom };
      }).filter((k) => k.kolom.length > 0),
    [penyulang, label],
  );

  /** Baris jumlah. kms (kilometer SIRKIT) dijumlah dari baris penyulang;
   *  tiang, jenis tiang, peralatan, dan gardu dari baris jumlah database
   *  (penyulang = '') yang menghitung tiap batang fisik sekali — tiang yang
   *  ditumpangi tercatat di pemilik dan penumpangnya. */
  const total = useMemo(() => {
    const fisik = baris.find((r) => tingkatDari(r) === "jumlah");
    const jumlah = (f: (p: PenyulangRekap) => number) => penyulang.reduce((a, p) => a + f(p), 0);
    const isi = (kunci: Kelompok["kunci"]) => {
      const o: Isi = {};
      for (const p of penyulang) for (const [k, v] of Object.entries(p[kunci])) o[k] = (o[k] ?? 0) + Number(v);
      return o;
    };
    return {
      kms: jumlah((p) => p.kms),
      ukuran: isi("ukuran"),
      jenis: isi("jenis"),
      tiang: fisik?.tiang ?? 0,
      gardu: fisik?.gardu ?? 0,
      gardu_kva: fisik?.gardu_kva ?? 0,
      gardu_beban_kva: fisik?.gardu_beban_kva ?? 0,
      jenis_tiang: fisik?.jenis_tiang ?? {},
      peralatan: fisik?.peralatan ?? {},
    };
  }, [baris, penyulang]);

  return { penyulang, kelompok, total, diperbarui, loading, galat };
}

export type TotalRekap = ReturnType<typeof useRekapData>["total"];
