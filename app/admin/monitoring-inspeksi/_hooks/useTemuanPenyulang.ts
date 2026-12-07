"use client";

import { useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { fetchAllRows } from "@/lib/supabasePaginate";
import type { TemuanJtm } from "@/app/admin/jtm/_hooks/useTemuanJtm";
import type { TemuanJtr } from "@/app/admin/jtr/_hooks/useTemuanJtr";
import type { BarisPerbaikan } from "@/app/admin/hargardu/_hooks/usePerluPerbaikan";
import { keTemuan } from "@/app/admin/hargardu/_hooks/useJadikanWo";
import { PERAN_PER_REGU } from "@/app/admin/_components/PilihRegu";
import type { Penugasan } from "@/app/admin/_components/TugaskanTemuanModal";

/**
 * Tab "Temuan per Penyulang" (7 Des 2026, scripts/temuan-penyulang-liga.sql):
 * semua temuan satu penyulang — JTM, JTR, Gardu, ROW, termasuk temuan manual —
 * dibaca dari view/tabel masing-masing (tidak ada view baru). Penanda paket
 * gerebek dan LIGA dari `temuan_tanda`, dicocokkan lewat kunci.
 */

export type JenisTemuan = "JTM" | "JTR" | "GARDU" | "ROW";
export const JENIS_TEMUAN: JenisTemuan[] = ["JTM", "JTR", "GARDU", "ROW"];
export type StatusTemuan = "Belum ditugaskan" | "Ditugaskan" | "Selesai";
export const STATUS_TEMUAN: StatusTemuan[] = ["Belum ditugaskan", "Ditugaskan", "Selesai"];

type Asal =
  | { asal: "jtm"; t: TemuanJtm }
  | { asal: "jtr"; t: TemuanJtr }
  | { asal: "gardu"; t: BarisPerbaikan }
  | { asal: "inspeksi" | "inspeksi_pohon"; id: string };

export type TemuanGabung = Asal & {
  kunci: string;
  jenis: JenisTemuan;
  /** Label asal untuk kolom "Asal". */
  label: string;
  objek: string;
  uraian: string;
  kategori: string | null;
  ditemukan: string | null;
  status: StatusTemuan;
  /** Penerima tugas (eksekutor · regu / jalur WO). */
  penerima: string | null;
  lokasi: string | null;
  lat: number | null;
  lng: number | null;
  foto: string | null;
  ulp: string;
  penyulang: string;
  paket: string | null;
  /** Status LIGA aktif (Menunggu/Ditugaskan/Selesai) — null = bukan LIGA. */
  liga: string | null;
  /** Segmen tempat temuan berada (temuan-penyulang-segmen.sql); null = belum masuk segmen. */
  segmenId?: string | null;
};

export interface SegmenPenyulang { id: string; nama: string; section: string | null }
/** Kunci saringan untuk temuan yang belum masuk segmen mana pun. */
export const TANPA_SEGMEN = "_tanpa";
interface PetaSegmen { segmen: SegmenPenyulang[]; tiang: Record<string, string>; gardu: Record<string, string> }

const tgl = (s: string | null | undefined) => (s ? s.slice(0, 10) : "");
const titik = (k: string | null) => {
  const m = k?.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  return m ? { lat: Number(m[1]), lng: Number(m[2]) } : { lat: null, lng: null };
};
const penerimaDari = (eks: string | null | undefined, regu: string | null | undefined) =>
  [eks, regu].filter(Boolean).join(" · ") || null;

const SUMBER_GARDU: Record<string, string> = { pemeliharaan: "Pemeliharaan Gardu", inspeksi_gardu: "Inspeksi Gardu", pengukuran: "Pengukuran Gardu" };
const JALUR_GARDU: Record<string, string> = { wo_har: "WO Pemeliharaan (HARGAR)", perbaikan: "WO Perbaikan (HARGAR)", wo_tugas: "WO HARGAR", normal: "Dinyatakan normal" };

const dariJtm = (t: TemuanJtm): TemuanGabung => ({
  asal: "jtm", t,
  kunci: `jtm|${t.tiang_id}|${t.item_kode}|${t.bagian ?? ""}|${t.sirkit_segmen_id ?? ""}|${tgl(t.ditemukan_pada)}`,
  jenis: t.jenis === "ROW" ? "ROW" : "JTM",
  label: "Inspeksi JTM",
  objek: t.tiang_kode,
  uraian: [t.item_nama, t.nilai_label ?? t.nilai].filter(Boolean).join(": "),
  kategori: t.kategori,
  ditemukan: t.ditemukan_pada,
  status: t.status_tugas === "Selesai" ? "Selesai" : t.status_tugas === "Belum ditugaskan" ? "Belum ditugaskan" : "Ditugaskan",
  penerima: t.status_tugas === "Di-WO perabasan" ? `WO Perabasan${t.wo_perabasan_aktif ? ` ${t.wo_perabasan_aktif}` : ""}` : penerimaDari(t.eksekutor, t.team_name),
  lokasi: t.segmen_nama, lat: t.lat, lng: t.lng, foto: t.foto_url,
  ulp: t.ulp, penyulang: t.penyulang ?? "", paket: null, liga: null,
});

const dariJtr = (t: TemuanJtr): TemuanGabung => ({
  asal: "jtr", t,
  kunci: `jtr|${t.tiang_id}|${t.tiang_kode}|${t.temuan}|${tgl(t.ditemukan_pada)}`,
  jenis: "JTR",
  label: "Inspeksi JTR",
  objek: t.tiang_kode,
  uraian: t.temuan,
  kategori: t.urgensi,
  ditemukan: t.ditemukan_pada,
  status: t.status_tugas,
  penerima: t.eksekutor,
  lokasi: [t.gardu_kode, t.gardu_nama, t.jurusan && `jurusan ${t.jurusan}`].filter(Boolean).join(" · ") || null,
  lat: null, lng: null, foto: t.foto_url,
  ulp: t.ulp, penyulang: t.penyulang ?? "", paket: null, liga: null,
});

const dariGardu = (b: BarisPerbaikan): TemuanGabung => ({
  asal: "gardu", t: b,
  kunci: `gardu|${b.gardu_kode}|${b.ulp}|${b.item_kode}|${b.bagian}|${tgl(b.ditemukan_pada)}`,
  jenis: "GARDU",
  label: SUMBER_GARDU[b.sumber] ?? "Gardu",
  objek: b.gardu_kode,
  uraian: [b.item_nama, b.nilai_label ?? b.nilai].filter(Boolean).join(": "),
  kategori: b.prioritas,
  ditemukan: b.ditemukan_pada,
  status: b.dikerjakan ? "Selesai" : b.sudah_di_wo ? "Ditugaskan" : "Belum ditugaskan",
  penerima: b.tugas_regu ?? (b.jalur ? JALUR_GARDU[b.jalur] ?? b.jalur : null),
  lokasi: [b.gardu_nama, b.gardu_alamat].filter(Boolean).join(" · ") || null,
  lat: null, lng: null, foto: b.foto_url,
  ulp: b.ulp, penyulang: b.penyulang ?? "", paket: null, liga: null,
});

const statusManual = (s: string | null, eks: string | null): StatusTemuan =>
  s === "Selesai" ? "Selesai" : eks || s === "Ditugaskan" || s === "Dalam Proses" ? "Ditugaskan" : "Belum ditugaskan";

const dariManual = (r: Record<string, unknown>, tabel: "inspeksi" | "inspeksi_pohon"): TemuanGabung => {
  const pohon = tabel === "inspeksi_pohon";
  const jj = r.jenis_jaringan as string | null;
  const p = titik(r.koordinat as string | null);
  return {
    asal: tabel, id: String(r.id),
    kunci: `${tabel}|${r.id}`,
    jenis: pohon ? "ROW" : jj === "JTR" ? "JTR" : "JTM",
    label: r.source === "tugas_manual" ? "Dibuat dari web" : pohon ? "Inspeksi Pohon" : "Inspeksi Jaringan",
    objek: (r.lokasi as string | null)?.split(" · ")[0] ?? "—",
    uraian: (pohon ? (r.deskripsi as string) || "Pohon / ROW" : (r.temuan as string) || (r.deskripsi as string)) ?? "Temuan",
    kategori: (pohon ? (r.tingkat_risiko as string | null) : null) ?? (r.category as string | null),
    ditemukan: (r.tgl_inspeksi as string | null) ?? (r.created_at as string | null),
    status: statusManual(r.status as string | null, r.eksekutor as string | null),
    penerima: penerimaDari(r.eksekutor as string | null, r.team_name as string | null),
    lokasi: r.lokasi as string | null, lat: p.lat, lng: p.lng,
    foto: (r.foto_sebelum_url as string | null) ?? null,
    ulp: String(r.ulp ?? "").toUpperCase(), penyulang: String(r.penyulang ?? ""), paket: null, liga: null,
  };
};

/** Bentuk baris untuk `tandai_temuan`. */
export const keTanda = (x: TemuanGabung) => ({
  kunci: x.kunci, jenis: x.jenis, asal: x.asal, ulp: x.ulp, penyulang: x.penyulang, objek: x.objek,
  uraian: x.uraian, lokasi: x.lokasi, lat: x.lat, lng: x.lng, foto_url: x.foto, ditemukan_pada: tgl(x.ditemukan),
});

/** Kosong = semua segmen. */
const diSegmen = (pilih: Set<string>, x: TemuanGabung) => pilih.size === 0 || pilih.has(x.segmenId ?? TANPA_SEGMEN);

const SUMBER_BUKAN_MANUAL = "(inspeksi_jtm,inspeksi_jtr,temuan_gardu)";
/** Status batal disaring di klien — dua `.or()` PostgREST tidak digabung AND. */
const batal = (r: Record<string, unknown>) => r.status === "Dibatalkan" || r.status === "Batal";

export function useTemuanPenyulang(ulp: string, penyulang: string, oleh: string) {
  const [data, setData] = useState<TemuanGabung[]>([]);
  const [loading, setLoading] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [jenis, setJenis] = useState<JenisTemuan | "SEMUA">("SEMUA");
  const [status, setStatus] = useState<Set<StatusTemuan>>(new Set(["Belum ditugaskan", "Ditugaskan"]));
  const [cari, setCari] = useState("");
  const [segmen, setSegmen] = useState<SegmenPenyulang[]>([]);
  const [pilihSegmen, setPilihSegmen] = useState<Set<string>>(new Set());

  const muat = () => setNonce((n) => n + 1);

  useEffect(() => {
    if (!ulp || !penyulang) return;
    let hidup = true;
    const sama = (v: string | null | undefined) => (v ?? "").toUpperCase() === penyulang.toUpperCase();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- penanda memuat sebelum tarik data
    setLoading(true);
    setGalat(null);
    setPilihSegmen(new Set());
    Promise.all([
      supabaseBrowser.rpc("jtm_temuan_daftar", { p_ulp: ulp }).then(({ data: d, error }) => {
        if (error) throw new Error(`Temuan JTM: ${error.message}`);
        return ((d ?? []) as (TemuanJtm & { kategori_temuan: TemuanJtm["kategori"] })[])
          .filter((t) => sama(t.penyulang)).map((t) => dariJtm({ ...t, kategori: t.kategori_temuan ?? null }));
      }),
      fetchAllRows<TemuanJtr>(() => supabaseBrowser.from("jtr_temuan").select("*").eq("ulp", ulp).ilike("penyulang", penyulang)
        .order("tiang_id").order("tiang_kode").order("temuan")).then((r) => r.map(dariJtr)),
      Promise.all([
        fetchAllRows<BarisPerbaikan>(() => supabaseBrowser.from("gardu_perlu_perbaikan").select("*").eq("ulp", ulp).ilike("penyulang", penyulang)
          .order("gardu_kode").order("item_kode").order("bagian")),
        fetchAllRows<{ gardu_kode: string; ulp: string; item_kode: string; bagian: string; tugas_regu: string | null }>(() =>
          supabaseBrowser.from("tindak_lanjut_gardu").select("gardu_kode,ulp,item_kode,bagian,tugas_regu")
            .eq("jalur", "tugas").eq("status", "Di-WO").ilike("ulp", ulp).order("id")).catch(() => []),
      ]).then(([rows, tugas]) => {
        const regu = new Map(tugas.map((t) => [`${t.gardu_kode}|${t.item_kode}|${t.bagian}`.toUpperCase(), t.tugas_regu]));
        return rows.map((b) => dariGardu(b.jalur === "tugas" ? { ...b, tugas_regu: regu.get(`${b.gardu_kode}|${b.item_kode}|${b.bagian}`.toUpperCase()) ?? null } : b));
      }),
      fetchAllRows<Record<string, unknown>>(() => supabaseBrowser.from("inspeksi").select("*").ilike("ulp", ulp).ilike("penyulang", penyulang)
        .or(`source.is.null,source.not.in.${SUMBER_BUKAN_MANUAL}`).order("id"))
        .then((r) => r.filter((x) => !batal(x)).map((x) => dariManual(x, "inspeksi"))),
      fetchAllRows<Record<string, unknown>>(() => supabaseBrowser.from("inspeksi_pohon").select("*").ilike("ulp", ulp).ilike("penyulang", penyulang)
        .is("sumber_tiang_id", null).or("source.is.null,source.neq.temuan_gardu").order("id"))
        .then((r) => r.filter((x) => !batal(x)).map((x) => dariManual(x, "inspeksi_pohon"))),
      fetchAllRows<{ kunci: string; paket: string | null; liga: boolean; liga_status: string | null }>(() =>
        supabaseBrowser.from("temuan_tanda").select("kunci,paket,liga,liga_status").eq("ulp", ulp).ilike("penyulang", penyulang).order("kunci"))
        .catch(() => []),
    ]).then(async ([jtm, jtr, gardu, insp, pohon, tanda]) => {
      // Segmen tiap temuan: tiang (JTM/ROW) dan gardu (Gardu/JTR). Gagal (SQL
      // belum dijalankan) = tanpa saringan segmen, daftar tetap tampil.
      const tiang = [...new Set(jtm.flatMap((x) => (x.asal === "jtm" ? [x.t.tiang_id] : [])))];
      const kodeGardu = [...new Set([...gardu, ...jtr].flatMap((x) => (x.asal === "gardu" ? [x.t.gardu_kode] : x.asal === "jtr" ? [x.t.gardu_kode] : [])))];
      const { data: ps } = await supabaseBrowser.rpc("segmen_temuan_penyulang", { p_penyulang: penyulang, p_ulp: ulp, p_tiang: tiang, p_gardu: kodeGardu });
      // ROW kategori Biasa tidak ikut (keputusan user 7 Des) — cukup lewat perabasan rutin.
      const semua = [...jtm, ...jtr, ...gardu, ...insp, ...pohon].filter((x) => !(x.jenis === "ROW" && x.kategori === "Biasa"));
      return { semua, tanda, ps: (ps as PetaSegmen | null) ?? { segmen: [], tiang: {}, gardu: {} } };
    }).then(
      ({ semua, tanda, ps }) => {
        if (!hidup) return;
        const t = new Map(tanda.map((x) => [x.kunci, x]));
        const adaSegmen = new Set(ps.segmen.map((g) => g.id));
        const segmenDari = (x: TemuanGabung): string | null => {
          if (x.asal === "jtm") return (x.t.sirkit_segmen_id && adaSegmen.has(x.t.sirkit_segmen_id) ? x.t.sirkit_segmen_id : null) ?? ps.tiang[x.t.tiang_id] ?? null;
          if (x.asal === "gardu" || x.asal === "jtr") return ps.gardu[x.t.gardu_kode.toUpperCase().trim()] ?? null;
          return null;
        };
        setSegmen(ps.segmen);
        setData(semua.map((x) => {
          const m = t.get(x.kunci);
          return { ...x, segmenId: segmenDari(x), ...(m ? { paket: m.paket, liga: m.liga ? m.liga_status : null } : {}) };
        }));
        setLoading(false);
      },
      (e: Error) => {
        if (!hidup) return;
        setData([]);
        setGalat(e.message);
        setLoading(false);
      },
    );
    return () => { hidup = false; };
  }, [ulp, penyulang, nonce]);

  const dasar = useMemo(() => {
    const k = cari.trim().toUpperCase();
    return data.filter((x) => !k || [x.objek, x.uraian, x.lokasi ?? "", x.penerima ?? "", x.paket ?? ""].some((v) => v.toUpperCase().includes(k)));
  }, [data, cari]);
  /** Urutan segmen hulu → hilir; temuan tanpa segmen paling akhir. */
  const urutSegmen = useMemo(() => new Map(segmen.map((g, i) => [g.id, i])), [segmen]);
  const baris = useMemo(
    () => dasar
      .filter((x) => (jenis === "SEMUA" || x.jenis === jenis) && status.has(x.status) && diSegmen(pilihSegmen, x))
      .sort((a, b) =>
        (urutSegmen.get(a.segmenId ?? "") ?? 1e9) - (urutSegmen.get(b.segmenId ?? "") ?? 1e9) ||
        a.objek.localeCompare(b.objek, "id", { numeric: true }) ||
        (b.ditemukan ?? "").localeCompare(a.ditemukan ?? "")),
    [dasar, jenis, status, pilihSegmen, urutSegmen],
  );
  /** Jumlah temuan per segmen per jenis (ikut saringan status, bukan jenis/segmen). */
  const hitungSegmen = useMemo(() => {
    const h = new Map<string, Record<string, number>>();
    for (const x of dasar) {
      if (!status.has(x.status)) continue;
      const k = x.segmenId ?? TANPA_SEGMEN;
      const r = h.get(k) ?? {};
      r[x.jenis] = (r[x.jenis] ?? 0) + 1;
      h.set(k, r);
    }
    return h;
  }, [dasar, status]);
  const hitungJenis = useMemo(() => {
    const h: Record<string, number> = {};
    for (const x of dasar) if (status.has(x.status) && diSegmen(pilihSegmen, x)) h[x.jenis] = (h[x.jenis] ?? 0) + 1;
    return h;
  }, [dasar, status, pilihSegmen]);
  const hitungStatus = useMemo(() => {
    const h: Record<string, number> = {};
    for (const x of dasar) if ((jenis === "SEMUA" || x.jenis === jenis) && diSegmen(pilihSegmen, x)) h[x.status] = (h[x.status] ?? 0) + 1;
    return h;
  }, [dasar, jenis, pilihSegmen]);

  /** Satu temuan → fungsi tugaskan sumbernya. Temuan gardu dikumpulkan jadi satu panggilan. */
  const tugaskan = async (pilih: TemuanGabung[], p: Penugasan & { paket: string }) => {
    const gagal: string[] = [];
    const ok: TemuanGabung[] = [];
    const perRegu = PERAN_PER_REGU.includes(p.eksekutor) ? p.regu : null;
    const gardu = pilih.filter((x): x is TemuanGabung & { asal: "gardu" } => x.asal === "gardu");
    for (const x of pilih) {
      if (x.asal === "gardu") continue;
      let error: { message: string } | null = null;
      if (x.asal === "jtm") {
        ({ error } = await supabaseBrowser.rpc("tugaskan_temuan_jtm", {
          p_tiang_id: x.t.tiang_id, p_item: x.t.item_kode, p_bagian: x.t.bagian, p_sirkit: x.t.sirkit_segmen_id,
          p_eksekutor: p.eksekutor, p_prioritas: p.prioritas, p_catatan: p.catatan || null, p_nama: oleh || null, p_regu: perRegu,
        }));
      } else if (x.asal === "jtr") {
        ({ error } = await supabaseBrowser.rpc("tugaskan_temuan_jtr", {
          p_tiang_id: x.t.tiang_id, p_tiang_kode: x.t.tiang_kode, p_temuan: x.t.temuan,
          p_eksekutor: p.eksekutor, p_prioritas: p.prioritas, p_catatan: p.catatan || null, p_nama: oleh || null,
        }));
      } else {
        // Temuan manual: sama dengan menu Eksekutor di tab Inspeksi Jaringan/Pohon.
        ({ error } = await supabaseBrowser.from(x.asal).update({
          eksekutor: p.eksekutor, team_name: perRegu, category: p.prioritas, status: "Ditugaskan",
          assigned_at: new Date().toISOString(), updated_at: new Date().toISOString(),
          ...(p.catatan ? { keterangan: p.catatan } : {}),
        }).eq("id", x.id));
      }
      if (error) gagal.push(`${x.objek} ${x.uraian}: ${error.message}`);
      else ok.push(x);
    }
    if (gardu.length) {
      if (p.eksekutor === "HARGAR") {
        gagal.push(`${gardu.length} temuan gardu: ke HARGAR lewat "Jadikan WO" di Pemeliharaan Gardu (WO bulanan / garansi).`);
      } else {
        const { data: h, error } = await supabaseBrowser.rpc("teruskan_temuan_gardu", {
          p_temuan: keTemuan(gardu.map((x) => x.t)), p_peran: p.eksekutor, p_regu: perRegu, p_catatan: p.catatan || null, p_oleh: oleh,
        });
        if (error) gagal.push(`Temuan gardu: ${error.message}`);
        else {
          const ditolak = ((h as { ditolak?: { objek: string; sebab: string }[] })?.ditolak ?? []);
          const tolak = new Set(ditolak.map((d) => d.objek));
          ditolak.forEach((d) => gagal.push(`${d.objek}: ${d.sebab}`));
          ok.push(...gardu.filter((x) => !tolak.has(x.objek)));
        }
      }
    }
    if (p.paket.trim() && ok.length) {
      const { error } = await supabaseBrowser.rpc("tandai_temuan", { p_baris: ok.map(keTanda), p_paket: p.paket, p_liga: false, p_catatan: null, p_oleh: oleh });
      if (error) gagal.push(`Paket belum tersimpan: ${error.message}`);
    }
    muat();
    return { berhasil: ok.length, gagal };
  };

  const teruskanLiga = async (pilih: TemuanGabung[], paket: string, catatan: string) => {
    const { data: h, error } = await supabaseBrowser.rpc("tandai_temuan", {
      p_baris: pilih.map(keTanda), p_paket: paket || null, p_liga: true, p_catatan: catatan || null, p_oleh: oleh,
    });
    if (error) throw new Error(/tandai_temuan|temuan_tanda/.test(error.message) ? "Jalankan scripts/temuan-penyulang-liga.sql di Supabase dulu." : error.message);
    const ks = new Set(pilih.map((x) => x.kunci));
    setData((d) => d.map((x) => (ks.has(x.kunci) && !x.liga ? { ...x, liga: "Menunggu", paket: paket || x.paket } : x)));
    return h as { disimpan: number; dilewati: number };
  };

  return { data, baris, loading, galat, muat, jenis, setJenis, status, setStatus, cari, setCari, hitungJenis, hitungStatus, segmen, pilihSegmen, setPilihSegmen, hitungSegmen, tugaskan, teruskanLiga };
}
