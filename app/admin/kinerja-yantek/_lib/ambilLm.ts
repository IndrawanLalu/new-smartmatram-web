/**
 * Pembaca data Realisasi Harian LM — dipakai layar (supabaseBrowser) dan
 * gambar laporan di server (supabaseAdmin, 12 Des 2026), jadi klien Supabase
 * jadi argumen dan berkas ini bukan "use client".
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/supabasePaginate";
import { KUNCI_PDKB, SUMBER_JTM2_TITIK, type BarisLm, type ItemLm, type Kategori, type Laporan, type Tindakan } from "./lm4dx";

type Db = SupabaseClient;

const POTONG = 200;

/** Id inspeksi JTM yang Tier 1 + drone (jtm-tier1-drone.sql). */
export async function ambilDrone(db: Db, id: string[]) {
  const ada = new Set<string>();
  for (let i = 0; i < id.length; i += POTONG) {
    const { data, error } = await db
      .from("inspeksi_jtm")
      .select("id")
      .in("id", id.slice(i, i + POTONG))
      .eq("drone", true);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) ada.add(String(r.id));
  }
  return ada;
}

async function ambilKodeKategori(db: Db, id: string[]) {
  const peta = new Map<string, string>();
  for (let i = 0; i < id.length; i += POTONG) {
    const { data, error } = await db
      .from("pemeliharaan_jaringan_daftar")
      .select("id,kategori")
      .in("id", id.slice(i, i + POTONG));
    if (error) throw new Error(error.message);
    for (const r of data ?? []) if (r.kategori) peta.set(String(r.id), r.kategori);
  }
  return peta;
}

/** Jumlah tiang yang dinilai per inspeksi JTM. */
async function ambilJumlahTitik(db: Db, id: string[]) {
  const n = new Map<string, number>();
  for (let i = 0; i < id.length; i += POTONG) {
    const rows = await fetchAllRows<{ inspeksi_id: string }>(() =>
      db
        .from("inspeksi_jtm_titik")
        .select("id,inspeksi_id")
        .in("inspeksi_id", id.slice(i, i + POTONG))
        .order("id"),
    );
    for (const r of rows) n.set(String(r.inspeksi_id), (n.get(String(r.inspeksi_id)) ?? 0) + 1);
  }
  return n;
}

/** Modul tindakan ↔ sumber di realisasi_rentang. */
const MODUL_SUMBER: Record<string, Tindakan["modul"]> = {
  pemeliharaan_gardu: "hargardu",
  penyeimbangan_gardu: "penyeimbangan",
};
type PetaTindakan = Map<string, Record<string, { jumlah: number; foto: string }>>;

/** Tindakan yang dicentang regu, per `modul|sumber_id`. */
async function ambilTindakan(db: Db, kunci: { modul: string; id: string }[]): Promise<PetaTindakan> {
  const peta: PetaTindakan = new Map();
  for (const modul of new Set(kunci.map((k) => k.modul))) {
    const id = kunci.filter((k) => k.modul === modul).map((k) => k.id);
    for (let i = 0; i < id.length; i += POTONG) {
      const rows = await fetchAllRows<{ sumber_id: string; tindakan_kode: string; jumlah: number; foto_url: string }>(() =>
        db
          .from("pekerjaan_tindakan")
          .select("sumber_id,tindakan_kode,jumlah,foto_url")
          .eq("modul", modul)
          .in("sumber_id", id.slice(i, i + POTONG))
          .order("sumber_id")
          .order("tindakan_kode"),
      );
      for (const r of rows) {
        const k = `${modul}|${r.sumber_id}`;
        peta.set(k, { ...(peta.get(k) ?? {}), [r.tindakan_kode]: { jumlah: r.jumlah, foto: r.foto_url } });
      }
    }
  }
  return peta;
}

/**
 * Pekerjaan PDKB (`pdkb_pekerjaan_daftar`, status Tercatat) dalam rentang —
 * tabel sendiri sejak 24 Nov 2026, tidak ada di realisasi_rentang. Dicatat
 * admin dengan foto, jadi dianggap sudah disetujui.
 */
async function ambilPdkb(db: Db, ulp: string, dari: string, sampai: string): Promise<ItemLm[]> {
  const rows = await fetchAllRows<Record<string, unknown>>(() => {
    let q = db
      .from("pdkb_pekerjaan_daftar")
      .select("id,ulp,tgl,jenis,penyulang,gardu_kode,kategori,pekerjaan,pelaksana")
      .eq("status", "Tercatat")
      .gte("tgl", dari)
      .lte("tgl", sampai);
    if (ulp !== "SEMUA") q = q.eq("ulp", ulp);
    return q.order("tgl").order("id");
  });
  return rows.map((r) => ({
    tgl: String(r.tgl).slice(0, 10),
    kunci: KUNCI_PDKB,
    km: null,
    kategori: (r.kategori as string | null) ?? null,
    drone: false,
    penyulang: null,
    titik: 0,
    tindakan: {},
    ulp: String(r.ulp ?? ""),
    objek: ((r.gardu_kode || r.penyulang) as string | null) ?? null,
    rincian: [r.jenis, r.pekerjaan].filter(Boolean).join(" · ") || null,
    petugas: (r.pelaksana as string | null) ?? null,
    sumberTabel: "pdkb_pekerjaan",
    sumberId: String(r.id),
    disetujui: true,
  }));
}

/**
 * Semua pekerjaan yang dihitung baris-baris LM dalam rentang tanggal:
 * realisasi_rentang (+ kategori, drone, tiang Tier 2, tindakan) dan PDKB.
 * `hanyaDisetujui`: tab harian (true) / LM Mingguan (false, semua status).
 * `kunci`: saring realisasi_rentang ke kunci itu saja (rentang lebar).
 */
export async function ambilItemLm(
  db: Db, ulp: string, dari: string, sampai: string, barisLm: BarisLm[], hanyaDisetujui: boolean, kunci?: string[],
): Promise<ItemLm[]> {
  const pakaiPdkb = barisLm.some((b) => b.sumber.some((s) => s.startsWith(`${KUNCI_PDKB}:`)));
  const [rows, pdkb] = await Promise.all([
    kunci && kunci.length === 0
      ? Promise.resolve([] as Record<string, unknown>[])
      : fetchAllRows<Record<string, unknown>>(() => {
          let q = db.rpc("realisasi_rentang", { p_ulp: ulp, p_dari: dari, p_sampai: sampai });
          if (kunci) q = q.in("kunci", kunci);
          return q.order("tgl").order("sumber").order("sumber_id");
        }),
    pakaiPdkb ? ambilPdkb(db, ulp, dari, sampai) : Promise.resolve([]),
  ]);
  // Tegangan ujung bukan realisasi pengukuran (sama dengan Rekap Kinerja).
  const pakai = rows.filter((r) => r.bagian !== "ujung" && (!hanyaDisetujui || r.disetujui === true));
  const idHarjtm = pakai.filter((r) => r.kunci === "harjtm" && r.sumber_id).map((r) => String(r.sumber_id));
  const idJtm = pakai.filter((r) => r.kunci === "jtm" && r.sumber_id).map((r) => String(r.sumber_id));
  // Jumlah tiang Tier 2 hanya dibaca bila ada baris yang memakainya.
  const idTier2 = barisLm.some((b) => b.sumber.includes(SUMBER_JTM2_TITIK))
    ? pakai.filter((r) => r.kunci === "jtm2" && r.sumber === "inspeksi_jtm" && r.sumber_id).map((r) => String(r.sumber_id))
    : [];
  // Tindakan hanya dibaca bila ada baris yang memakainya.
  const kunciTdk = barisLm.some((b) => b.sumber.some((x) => x.startsWith("tindakan:")))
    ? pakai.filter((r) => MODUL_SUMBER[String(r.sumber)] && r.sumber_id)
        .map((r) => ({ modul: MODUL_SUMBER[String(r.sumber)], id: String(r.sumber_id) }))
    : [];
  const [kodeKat, drone, titik, tdkPer] = await Promise.all([
    ambilKodeKategori(db, idHarjtm), ambilDrone(db, idJtm), ambilJumlahTitik(db, idTier2), ambilTindakan(db, kunciTdk),
  ]);
  const dariRentang: ItemLm[] = pakai.map((r) => ({
    tgl: r.tgl as string,
    kunci: r.kunci as string,
    km: r.km === null || r.km === undefined ? null : Number(r.km),
    kategori: r.kunci === "harjtm" && r.sumber_id ? kodeKat.get(String(r.sumber_id)) ?? null : null,
    drone: r.kunci === "jtm" && drone.has(String(r.sumber_id)),
    // Baris JTM realisasi_rentang: rincian = penyulang.
    penyulang: r.kunci === "jtm" ? ((r.rincian as string | null) ?? null) : null,
    titik: titik.get(String(r.sumber_id)) ?? 0,
    tindakan: tdkPer.get(`${MODUL_SUMBER[String(r.sumber)]}|${r.sumber_id}`) ?? {},
    ulp: String(r.ulp ?? ""),
    objek: (r.objek as string | null) ?? null,
    rincian: (r.rincian as string | null) ?? null,
    petugas: (r.petugas as string | null) ?? null,
    sumberTabel: String(r.sumber ?? ""),
    sumberId: r.sumber_id ? String(r.sumber_id) : null,
    disetujui: r.disetujui === true,
  }));
  return [...dariRentang, ...pdkb];
}

/** Kategori Pemeliharaan Jaringan (juga kategori PDKB) + daftar tindakan. */
export async function ambilRefLm(db: Db): Promise<{ kategori: Kategori[]; tindakan: Tindakan[] }> {
  const [kat, tdk] = await Promise.all([
    db.from("pemeliharaan_jaringan_ref").select("kode,label").order("urutan"),
    db.from("tindakan_ref").select("kode,modul,nama,satuan,urutan,aktif").order("modul").order("urutan").order("kode"),
  ]);
  if (kat.error) throw new Error(kat.error.message);
  if (tdk.error) throw new Error(`Daftar pekerjaan yang dikerjakan gagal dibaca: ${tdk.error.message}`);
  return { kategori: kat.data as Kategori[], tindakan: tdk.data as Tindakan[] };
}

/** Daftar baris LM per ULP (lm-baris-per-ulp.sql); "Semua ULP" = ulp NULL. */
export async function ambilBarisLm(db: Db, ulp: string, laporan: Laporan): Promise<BarisLm[]> {
  const q = db.from("lm4dx_baris").select("id,urutan,uraian,sumber,kelompok,induk,satuan,sla").eq("laporan", laporan);
  const { data, error } = await (ulp === "SEMUA" ? q.is("ulp", null) : q.eq("ulp", ulp)).order("urutan");
  if (error) throw new Error(`Daftar baris ${laporan === "mingguan" ? "LM Mingguan" : "LM"} gagal dibaca: ${error.message}`);
  return data as BarisLm[];
}
