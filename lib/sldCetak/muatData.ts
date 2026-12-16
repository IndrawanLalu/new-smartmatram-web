import type { SupabaseClient } from "@supabase/supabase-js";
import type { Penanda } from "@/app/peta/_hooks/usePenandaJtm";
import type { Bentuk } from "@/lib/penandaJtm";
import { fetchAllRows } from "@/lib/supabasePaginate";
import { susunSld, type GarduInfo, type TiangSld } from "@/lib/sld";
import { susunDokumen, type DataSection, type DokumenSld } from "./susunLembar";

/**
 * Data SLD cetak satu penyulang, dibaca LENGKAP di server — untuk PDF yang
 * diminta lewat WA (#SLD) dan Tanya AI. Sumber & aturannya sama dengan Mode
 * SLD di /peta (`useSld`): `peta_tiang` jaringan JTM, penanda di tiang
 * bersama hanya untuk pemiliknya, section dari tabel `section`.
 */

const POTONG = 150;

/** Section satu penyulang (urut nama = urutan warna lapisan Section di peta). */
export async function bacaSection(db: SupabaseClient, penyulang: string, ulp: string): Promise<DataSection> {
  const kosong: DataSection = { nama: [], dariTiang: new Map(), hulu: new Set() };
  try {
    // Section yang kotor (tiang berubah) disusun ulang dulu — sama dengan lapisan Section.
    await db.rpc("segarkan_section_kotor", { p_ulp: ulp, p_batas: 50 });
    const { data, error } = await db
      .from("section")
      .select("id,nama,tiang_hulu_id")
      .eq("penyulang", penyulang)
      .eq("ulp", ulp.toUpperCase())
      .order("nama");
    if (error) return kosong;
    const baris = (data ?? []) as { id: string; nama: string; tiang_hulu_id: string }[];
    if (!baris.length) return kosong;
    const nomor = new Map(baris.map((s, i) => [s.id, i]));
    const isi = await fetchAllRows<{ section_id: string; tiang_id: string }>(() =>
      db.from("section_tiang").select("section_id,tiang_id").in("section_id", baris.map((s) => s.id)).order("tiang_id"));
    return {
      nama: baris.map((s) => s.nama),
      dariTiang: new Map(isi.map((x) => [x.tiang_id, nomor.get(x.section_id)!])),
      hulu: new Set(baris.map((s) => s.tiang_hulu_id)),
    };
  } catch {
    // Section belum terpasang — SLD tetap jalan dengan pembagian keypoint.
    return kosong;
  }
}

export interface PenyulangSld {
  penyulang: string;
  ulp: string;
}

const rata = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

/**
 * Cocokkan nama yang diketik ("batu dawa", "BATUDAWA", "dawa") dengan
 * penyulang yang sudah dititik. `cocok` null + `calon` berisi = minta pilih;
 * `calon` kosong = tidak ada yang mirip.
 */
export async function cariPenyulang(db: SupabaseClient, ketik: string, ulp: string | null) {
  let q = db.from("peta_sld_penyulang").select("penyulang,ulp,tiang_jumlah").gt("tiang_jumlah", 0).order("penyulang");
  if (ulp) q = q.eq("ulp", ulp);
  const { data } = await q;
  const semua = ((data ?? []) as { penyulang: string; ulp: string }[]).map((r) => ({ penyulang: r.penyulang, ulp: r.ulp }));
  const k = rata(ketik);
  const sama = semua.filter((r) => rata(r.penyulang) === k);
  const mirip = sama.length ? sama : k ? semua.filter((r) => rata(r.penyulang).includes(k)) : [];
  // Tidak ada yang mirip → calon kosong ("belum ada di peta"); nama kosong → semua.
  return { cocok: mirip.length === 1 ? mirip[0] : null, calon: k ? (mirip.length > 1 ? mirip : []) : semua };
}

export interface DataSld {
  dok: DokumenSld;
  penanda: Map<string, Penanda>;
}

export async function muatDataSld(db: SupabaseClient, p: PenyulangSld): Promise<DataSld> {
  const [rows, milik, ref, section] = await Promise.all([
    fetchAllRows<Record<string, unknown>>(() =>
      db
        .from("peta_tiang")
        .select("id,kode,lat,lng,penanda,induk_id,pasangan_portal_dari,gardu_di_tiang,nama_peralatan")
        .eq("jaringan", "jtm")
        .eq("induk_kelompok", p.penyulang)
        .order("id"),
    ),
    db.from("jtm_pemilik_penanda").select("tiang_id,penyulang,tampil"),
    db.from("jtm_ref").select("kode,label,bentuk,warna").eq("kategori", "penanda").order("urutan"),
    bacaSection(db, p.penyulang, p.ulp),
  ]);

  // Gardu/peralatan di tiang bersama hanya digambar di SLD pemiliknya (sama dengan useSld).
  const tersembunyi = new Set(
    ((milik.data ?? []) as { tiang_id: string; penyulang: string; tampil: boolean }[])
      .filter((m) => !m.tampil && m.penyulang.toUpperCase() === p.penyulang.toUpperCase())
      .map((m) => m.tiang_id),
  );
  const tiang: TiangSld[] = rows.map((r) => ({
    id: r.id as string,
    kode: r.kode as string,
    lat: Number(r.lat),
    lng: Number(r.lng),
    penanda: tersembunyi.has(r.id as string) ? null : ((r.penanda as string) ?? null),
    indukId: (r.induk_id as string) ?? null,
    pasanganPortalDari: (r.pasangan_portal_dari as string) ?? null,
    garduDiTiang: (r.gardu_di_tiang as string) ?? null,
    namaPeralatan: (r.nama_peralatan as string) ?? null,
  }));
  const g = susunSld(p.penyulang, tiang);

  const kode = [...new Set([...g.simpul.values()].map((s) => s.gardu).filter((k): k is string => !!k))];
  const gardu = new Map<string, GarduInfo>();
  for (let i = 0; i < kode.length; i += POTONG) {
    const { data } = await db.from("gardu").select("kode,nama,daya").in("kode", kode.slice(i, i + POTONG));
    for (const x of data ?? []) {
      const kd = String(x.kode).toUpperCase();
      gardu.set(kd, { kode: kd, nama: x.nama ?? null, daya: x.daya === null ? null : Number(x.daya), bebanKva: null, persen: null, tglUkur: null });
    }
  }

  const penanda = new Map<string, Penanda>(
    ((ref.data ?? []) as { kode: string; label: string | null; bentuk: Bentuk | null; warna: string | null }[]).map((b) => [
      b.kode,
      { kode: b.kode, label: b.label ?? b.kode, bentuk: b.bentuk ?? null, warna: b.warna ?? null },
    ]),
  );
  const dok = susunDokumen(g, gardu, new Map([...penanda.values()].map((x) => [x.kode, x.label])), section);
  return { dok, penanda };
}
