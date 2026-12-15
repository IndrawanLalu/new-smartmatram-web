"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { fetchAllRows } from "@/lib/supabasePaginate";
import { type CurrentUser, canSeeAllUnits } from "@/lib/roles";
import { STATUS_JTM, statusTampil, type StatusJtm } from "../_lib/tampilan";

/**
 * Daftar inspeksi JTM — satu baris satu inspeksi segmen. Pola Kinerja
 * Pelayanan Teknik (teknisaplikasi.md butir 7): yang MASIH BERJALAN selalu
 * dimuat; yang disetujui/dibatalkan disaring per periode. Semua kueri
 * dipaginasi (butir 13).
 *
 * KENAPA PERSETUJUAN MENENTUKAN SEGALANYA: `tiang_kondisi_terakhir` — dasar
 * semua angka JTM, termasuk daftar Perlu Perbaikan — hanya memuat inspeksi
 * berstatus 'Diverifikasi'. Selama tidak diputuskan, pekerjaan regu tersimpan
 * rapi dan tidak muncul di angka mana pun.
 */

export interface InspeksiJtm {
  id: string;
  segmen_id: string | null;
  segmen_nama: string | null;
  penyulang: string;
  ulp: string;
  tier: string;
  status: string;
  tgl_mulai: string | null;
  tgl_selesai: string | null;
  petugas_nama: string | null;
  catatan: string | null;
  verified_at: string | null;
  verified_by: string | null;
  verified_note: string | null;
  tiang_segmen: number;
  tiang_dinilai: number;
  jawaban: number;
  temuan: number;
  jumlah_foto: number;
}

/** Baris daftar = inspeksi + panjang segmennya + catatan kembar. */
export interface BarisJtm extends InspeksiJtm {
  /** Km realisasi — aturan Rekap Kinerja: disetujui = km beku (inspeksi_jtm_km),
   *  selainnya = panjang pakai segmen (titik, atau ketikan bila belum dititik). */
  panjang_km: number;
  /** Masuk realisasi periode terpilih (menunggu persetujuan/disetujui, dikirim
   *  dalam periode) — sama dengan Rekap Kinerja. Tidak diisi = dihitung. */
  dihitung?: boolean;
  /** WO asal (J4): nama & tanggal WO inspeksi yang tersambung. null = di luar WO. */
  wo_nama: string | null;
  tgl_wo: string | null;
  /** Tier 1 + drone (jtm-tier1-drone.sql); tidak diisi = tidak diketahui (lampiran tagihan). */
  drone?: boolean;
  /** Jumlah catatan terbuka lain di segmen & tier yang sama (lahir sebelum `jtm-lanjut.sql`). */
  kembar: number;
}

export interface JawabanTiang {
  tiangId: string;
  tiangKode: string;
  jarakM: number | null;
  dinilaiAt: string | null;
  /** Tier 2: false = HP tanpa sinyal, jam belum terverifikasi (jam-tier2.sql). */
  jamTerverifikasi: boolean | null;
  isi: {
    itemKode: string;
    itemNama: string;
    bagian: string;
    nilaiLabel: string | null;
    normal: boolean;
    catatan: string | null;
    fotoUrl: string | null;
    /** Foto temuan tambahan (`foto_lain`). */
    fotoLain: string[];
  }[];
  /** Foto drone tiang (Tier 1 + drone, `inspeksi_jtm_foto` kode 'drone'). */
  fotoDrone: string[];
  /** Foto thermal Tier 2 (kode 'thermal'); `ragu` = warnanya tidak mirip layar thermal. */
  fotoThermal: { url: string; ragu: boolean }[];
}

/** Tier 2 (jtm-tier2-malam.sql): baris turunan ΔT sesudah suhu pembanding. */
function denganDt(isi: JawabanTiang["isi"], periksa: { item_kode: string; nilai_angka: number | null }[]) {
  const a = periksa.find((p) => p.item_kode === "suhu_titik_panas")?.nilai_angka;
  const b = periksa.find((p) => p.item_kode === "suhu_pembanding")?.nilai_angka;
  const i = isi.findIndex((x) => x.itemKode === "suhu_pembanding");
  if (a == null || b == null || i < 0) return isi;
  const dt = { itemKode: "dt", itemNama: "ΔT (selisih suhu)", bagian: "-", nilaiLabel: `${Math.round((a - b) * 10) / 10} °C`,
    normal: true, catatan: null, fotoUrl: null, fotoLain: [] };
  return [...isi.slice(0, i + 1), dt, ...isi.slice(i + 1)];
}

export const KOLOM =
  "id,segmen_id,segmen_nama,penyulang,ulp,tier,status,tgl_mulai,tgl_selesai,petugas_nama,catatan,verified_at,verified_by,verified_note,tiang_segmen,tiang_dinilai,jawaban,temuan,jumlah_foto";
const AKTIF = ["Dijadwalkan", "Dalam Proses", "Selesai", "Ditolak"];
const UNIT = ["AMPENAN", "CAKRANEGARA", "GERUNG", "TANJUNG"];

const dua = (n: number) => String(n).padStart(2, "0");
const akhirBulan = (t: number, b: number) => new Date(t, b, 0).getDate();
const potong = <T,>(a: T[], n = 100) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, (i + 1) * n));

export type SaringStatus = "SEMUA" | StatusJtm;
/** "1" = SEMUA Tier 1 (biasa + drone — PRO NTB, WO & realisasi tidak memisahkan
 *  drone; keputusan user 9 Nov) · "drone" = Tier 1 + drone saja · "2" = Tier 2. */
export type SaringTier = "SEMUA" | "1" | "drone" | "2";
const cocokTier = (d: { tier: string; drone?: boolean }, t: SaringTier) =>
  t === "SEMUA" || (t === "drone" ? d.tier !== "2" && !!d.drone : t === "2" ? d.tier === "2" : d.tier !== "2");

export function useDaftarJtm(user: CurrentUser) {
  const bolehSemua = canSeeAllUnits(user.role);
  const sekarang = new Date();
  const tahunIni = sekarang.getFullYear();

  const [data, setData] = useState<InspeksiJtm[]>([]);
  /** Km realisasi per inspeksi (aturan Rekap Kinerja). */
  const [panjang, setPanjang] = useState<Map<string, number>>(new Map());
  const [dihitung, setDihitung] = useState<Set<string>>(new Set());
  const [woPeta, setWoPeta] = useState<Map<string, { nama: string; tgl: string }>>(new Map());
  const [idDrone, setIdDrone] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [galat, setGalat] = useState<string | null>(null);
  const [memproses, setMemproses] = useState<string | null>(null);
  const [ulp, gantiUlp] = useState(bolehSemua ? "SEMUA" : (user.unit ?? ""));
  const [bulan, gantiBulan] = useState(sekarang.getMonth() + 1);
  const [tahun, gantiTahun] = useState(tahunIni);
  const [cari, setCari] = useState("");
  const [status, setStatus] = useState<SaringStatus>("SEMUA");
  /** Saringan tier: Tier 1 (tanpa drone), Tier 1 + drone, Tier 2 (9 Nov 2026). */
  const [tier, setTier] = useState<SaringTier>("SEMUA");
  const [nonce, setNonce] = useState(0);

  const daftarUlp = useMemo(() => (bolehSemua ? ["SEMUA", ...UNIT] : [user.unit ?? ""]), [bolehSemua, user.unit]);
  const daftarTahun = useMemo(() => [tahunIni, tahunIni - 1, tahunIni - 2], [tahunIni]);

  const mulai = () => { setLoading(true); setGalat(null); };
  const setUlp = (u: string) => { mulai(); gantiUlp(u); };
  const setBulan = (b: number) => { mulai(); gantiBulan(b); };
  const setTahun = (t: number) => { mulai(); gantiTahun(t); };
  const muat = () => { mulai(); setNonce((n) => n + 1); };

  const tarik = useCallback(async () => {
    const awal = bulan === 0 ? `${tahun}-01-01` : `${tahun}-${dua(bulan)}-01`;
    const akhir = bulan === 0 ? `${tahun}-12-31` : `${tahun}-${dua(bulan)}-${dua(akhirBulan(tahun, bulan))}`;
    // Batas hari mengikuti WITA — kolomnya cap waktu, bukan tanggal.
    const dari = `"${awal}T00:00:00+08:00"`;
    const sampai = `"${akhir}T23:59:59+08:00"`;
    const aktif = () => {
      let x = supabaseBrowser.from("inspeksi_jtm_ringkas").select(KOLOM).in("status", AKTIF).order("id");
      if (ulp !== "SEMUA") x = x.eq("ulp", ulp);
      return x;
    };
    // Disetujui menurut tanggal selesai; dibatalkan menurut tanggal mulai
    // (inspeksi yang dibatalkan belum tentu pernah selesai).
    const tertutup = () => {
      let x = supabaseBrowser
        .from("inspeksi_jtm_ringkas")
        .select(KOLOM)
        .or(
          `and(status.eq.Diverifikasi,tgl_selesai.gte.${dari},tgl_selesai.lte.${sampai}),` +
            `and(status.eq.Dibatalkan,tgl_mulai.gte.${dari},tgl_mulai.lte.${sampai})`,
        )
        .order("id");
      if (ulp !== "SEMUA") x = x.eq("ulp", ulp);
      return x;
    };
    // Sambungan inspeksi → WO. Dua tabel kecil (hanya yang ber-WO), jadi
    // ditarik utuh daripada mengubah view daftar.
    const sambung = () =>
      supabaseBrowser.from("inspeksi_jtm").select("id,wo_item_id").not("wo_item_id", "is", null).order("id");
    const itemWo = () => supabaseBrowser.from("wo_inspeksi_item_status").select("id,wo_nama,tgl_wo").order("id");
    // Inspeksi Tier 1 + drone — sedikit, ditarik utuh seperti sambungan WO.
    const drone = () => supabaseBrowser.from("inspeksi_jtm").select("id").eq("drone", true).order("id");
    const [a, t, sb, iw, dr] = await Promise.all([
      fetchAllRows<InspeksiJtm>(aktif),
      fetchAllRows<InspeksiJtm>(tertutup),
      fetchAllRows<{ id: string; wo_item_id: string }>(sambung).catch(() => []),
      fetchAllRows<{ id: string; wo_nama: string; tgl_wo: string }>(itemWo).catch(() => []),
      fetchAllRows<{ id: string }>(drone).catch(() => []),
    ]);
    // Km = aturan Rekap Kinerja: panjang pakai segmen (dibaca per id, jadi
    // segmen yang tercatat di ULP lain tetap terbaca), disetujui = km beku.
    const idSegmen = [...new Set([...a, ...t].map((d) => d.segmen_id).filter((x): x is string => !!x))];
    const idSetuju = t.filter((d) => d.status === "Diverifikasi").map((d) => d.id);
    const [sp, kd] = await Promise.all([
      Promise.all(potong(idSegmen).map((ids) =>
        supabaseBrowser.from("segmen_panjang").select("segmen_id,panjang_pakai_km").in("segmen_id", ids)
          .then(({ data: r, error }) => { if (error) throw new Error(error.message); return r ?? []; }))),
      Promise.all(potong(idSetuju).map((ids) =>
        supabaseBrowser.from("inspeksi_jtm_km").select("inspeksi_id,km").in("inspeksi_id", ids)
          .then(({ data: r, error }) => { if (error) throw new Error(error.message); return r ?? []; }))),
    ]);
    const kmSegmen = new Map(sp.flat().map((x) => [x.segmen_id as string, Number(x.panjang_pakai_km ?? 0)]));
    const kmBeku = new Map(kd.flat().map((x) => [x.inspeksi_id as string, x.km as number | null]));
    const km = new Map([...a, ...t].map((d) => {
      const beku = kmBeku.get(d.id);
      const segmen = d.segmen_id ? (kmSegmen.get(d.segmen_id) ?? 0) : 0;
      return [d.id, beku !== undefined && beku !== null ? Number(beku) : segmen] as const;
    }));
    const woItem = new Map(iw.map((x) => [x.id, x]));
    const wo = new Map(
      sb.flatMap((x) => {
        const i = woItem.get(x.wo_item_id);
        return i ? [[x.id, { nama: i.wo_nama, tgl: i.tgl_wo }] as const] : [];
      }),
    );
    // Masuk realisasi periode = aturan Rekap Kinerja (bulan DIKIRIM, WITA).
    const awalMs = Date.parse(`${awal}T00:00:00+08:00`);
    const akhirMs = Date.parse(`${akhir}T23:59:59.999+08:00`);
    const dihitung = new Set([...a, ...t].filter((d) => {
      if (d.status !== "Selesai" && d.status !== "Diverifikasi") return false;
      const w = d.tgl_selesai ? Date.parse(d.tgl_selesai) : NaN;
      return w >= awalMs && w <= akhirMs;
    }).map((d) => d.id));
    return { rows: [...a, ...t], km, dihitung, wo, drone: new Set(dr.map((x) => x.id)) };
  }, [ulp, bulan, tahun]);

  useEffect(() => {
    let hidup = true;
    tarik().then(
      (h) => {
        if (!hidup) return;
        setData(h.rows);
        setPanjang(h.km);
        setDihitung(h.dihitung);
        setWoPeta(h.wo);
        setIdDrone(h.drone);
        setGalat(null);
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
  }, [tarik, nonce]);

  const semua = useMemo<BarisJtm[]>(() => {
    const terbuka = new Map<string, number>();
    const kunci = (d: InspeksiJtm) => `${d.segmen_id ?? d.id}|${d.tier}`;
    for (const d of data) {
      if (d.status !== "Diverifikasi" && d.status !== "Dibatalkan") terbuka.set(kunci(d), (terbuka.get(kunci(d)) ?? 0) + 1);
    }
    return data
      .map((d) => ({
        ...d,
        panjang_km: panjang.get(d.id) ?? 0,
        dihitung: dihitung.has(d.id),
        wo_nama: woPeta.get(d.id)?.nama ?? null,
        tgl_wo: woPeta.get(d.id)?.tgl ?? null,
        drone: idDrone.has(d.id),
        kembar: d.status !== "Diverifikasi" && d.status !== "Dibatalkan" ? (terbuka.get(kunci(d)) ?? 1) - 1 : 0,
      }))
      .sort((x, y) => (y.tgl_selesai ?? y.tgl_mulai ?? "").localeCompare(x.tgl_selesai ?? x.tgl_mulai ?? ""));
  }, [data, panjang, dihitung, woPeta, idDrone]);

  const dicari = useMemo(() => {
    const k = cari.trim().toUpperCase();
    if (!k) return semua;
    return semua.filter((d) =>
      [d.segmen_nama ?? "", d.penyulang, d.petugas_nama ?? ""].some((v) => v.toUpperCase().includes(k)),
    );
  }, [semua, cari]);

  const hitungTier = useMemo(() => {
    const h: Record<Exclude<SaringTier, "SEMUA">, number> = { "1": 0, drone: 0, "2": 0 };
    for (const d of dicari) for (const t of ["1", "drone", "2"] as const) if (cocokTier(d, t)) h[t] += 1;
    return h;
  }, [dicari]);

  // Chip status menghitung baris yang lolos saringan tier.
  const dasarChip = useMemo(
    () => dicari.filter((d) => cocokTier(d, tier)),
    [dicari, tier],
  );

  const baris = useMemo(
    () => dasarChip.filter((d) => status === "SEMUA" || statusTampil(d.status) === status),
    [dasarChip, status],
  );

  const hitung = useMemo(() => {
    const h = Object.fromEntries(STATUS_JTM.map((x) => [x, 0])) as Record<StatusJtm, number>;
    for (const d of dasarChip) h[statusTampil(d.status)] += 1;
    return h;
  }, [dasarChip]);

  const segarkanSatu = async (id: string) => {
    const { data: r } = await supabaseBrowser.from("inspeksi_jtm_ringkas").select(KOLOM).eq("id", id).maybeSingle();
    if (r) setData((p) => p.map((x) => (x.id === id ? (r as unknown as InspeksiJtm) : x)));
  };

  const oleh = user.name || user.email || "";

  /** RPC; galatnya DILEMPAR supaya modal bisa menampilkan toast. Penjaga di
   *  database sudah menjelaskan sendiri kenapa ditolak — diteruskan apa adanya. */
  const rpc = async <T,>(id: string, fn: string, args: Record<string, unknown>) => {
    setMemproses(id);
    try {
      const { data: hasil, error } = await supabaseBrowser.rpc(fn, args);
      if (error) throw new Error(error.message);
      return hasil as T;
    } finally {
      setMemproses(null);
    }
  };

  const putuskan = async (id: string, setuju: boolean, catatan?: string) => {
    await rpc(id, "putuskan_inspeksi_jtm", { p_id: id, p_setuju: setuju, p_nama: oleh, p_catatan: catatan || null });
    await segarkanSatu(id);
  };

  /**
   * BUKAN penolakan. Menolak = "ulangi"; membatalkan = "jangan diulang" (salah
   * segmen, uji coba). Tiang yang sudah dinilai tidak ikut dibatalkan.
   */
  const batalkan = async (id: string, alasan: string) => {
    await rpc(id, "batalkan_inspeksi_jtm", { p_id: id, p_alasan: alasan, p_nama: oleh });
    await segarkanSatu(id);
  };

  /**
   * Pratinjau batal segmen (`jtm-batal-hp.sql`): segmen HASIL RINTIS yang belum
   * masuk WO dan belum pernah disetujui bisa dibatalkan beserta inspeksinya —
   * dulu hanya inspeksinya yang batal, segmen & tiangnya tertinggal sebagai
   * "rintisan terbuka" di HP. null = fungsi belum dipasang / gagal dibaca.
   */
  const pratinjauBatalSegmen = async (d: BarisJtm): Promise<PratinjauBatalJtm | null> => {
    if (!d.segmen_id) return null;
    const { data: h, error } = await supabaseBrowser.rpc("pratinjau_batal_jtm", {
      p_segmen_id: d.segmen_id,
      p_tier: d.tier,
      p_nama: oleh,
    });
    return error ? null : (h as PratinjauBatalJtm);
  };

  /** Pintu `batalkan_jtm_hp` — server yang memilih: segmen rintisan → inspeksi +
   *  segmennya (+ sambungannya); segmen impor/WO → inspeksi + tiang yang
   *  dititik di inspeksi itu ("ulangi"). */
  const batalkanSegmen = async (d: BarisJtm, alasan: string) => {
    await rpc(d.id, "batalkan_jtm_hp", { p_segmen_id: d.segmen_id, p_tier: d.tier, p_alasan: alasan, p_nama: oleh });
    await segarkanSatu(d.id);
  };

  /** Hanya untuk catatan nol tiang — bekas layar yang pernah dibuka. */
  const buang = async (id: string) => {
    await rpc(id, "buang_inspeksi_kosong_jtm", { p_id: id, p_oleh: oleh });
    setData((p) => p.filter((x) => x.id !== id));
  };

  /** Menyatukan catatan kembar ke `id` — banyak baris berubah, jadi dimuat ulang. */
  const gabung = async (id: string) => {
    const h = await rpc<{ penyapuan_dibuang: number; tiang_dinilai: number }>(id, "gabung_inspeksi_jtm", {
      p_tujuan: id,
      p_oleh: oleh,
    });
    muat();
    return h;
  };

  /** Membetulkan nama segmen dari layar persetujuan — fungsi yang sama dengan
   *  Master Segmen: nama tersusun ulang dari kedua titik ujungnya. Mengembalikan
   *  nama barunya. */
  const ubahTitikSegmen = async (id: string, segmenId: string, ujung: "awal" | "akhir", jenis: string, nama: string) => {
    const baru = await rpc<string>(id, "ubah_titik_segmen", {
      p_segmen_id: segmenId, p_ujung: ujung, p_jenis: jenis, p_nama: nama, p_oleh: oleh,
    });
    await segarkanSatu(id);
    return baru;
  };

  /** Segmen yang masih dirintis: tutup di tiang pilihan (`tutup_segmen_jtm`, sama dengan HP). */
  const tutupSegmen = async (id: string, segmenId: string, tiangId: string, jenis: string, nama: string, penanda: string | null) => {
    const h = await rpc<{ nama?: string } | null>(id, "tutup_segmen_jtm", {
      p_segmen_id: segmenId, p_jenis: jenis, p_nama: nama, p_tiang_id: tiangId, p_penanda: penanda, p_oleh: oleh,
    });
    await segarkanSatu(id);
    return h?.nama ?? "";
  };

  return {
    semua, baris, hitung, loading, galat, memproses,
    ulp, setUlp, daftarUlp, bulan, setBulan, tahun, setTahun, daftarTahun, cari, setCari, status, setStatus,
    tier, setTier, hitungTier,
    muat, putuskan, batalkan, buang, gabung, pratinjauBatalSegmen, batalkanSegmen, ubahTitikSegmen, tutupSegmen,
  };
}

export interface PratinjauBatalJtm {
  mode: "segmen" | "ulangi" | null;
  boleh: boolean;
  tolak: string | null;
  tiang?: number;
  segmen?: { id: string; nama: string; kedalaman: number; tiang: number; perintis: string | null; halangan: string | null }[];
}

/**
 * Isi satu inspeksi, dibaca hanya saat modalnya dibuka — satu inspeksi bisa
 * memuat ribuan jawaban (200 tiang × 30 isian), jadi dipaginasi dan dipecah
 * per 100 titik supaya URL-nya tidak kepanjangan.
 */
export async function ambilIsiInspeksi(id: string): Promise<JawabanTiang[]> {
  interface Titik { id: string; tiang_id: string; jarak_m: number | null; dinilai_at: string | null; jam_terverifikasi: boolean | null; tiang: { kode: string } | { kode: string }[] | null }
  interface Periksa { titik_id: string; item_kode: string; bagian: string | null; nilai: string | null; nilai_angka: number | null; catatan: string | null; foto_url: string | null; foto_lain: string[] | null }

  const titik = await fetchAllRows<Titik>(() =>
    supabaseBrowser.from("inspeksi_jtm_titik").select("id,tiang_id,jarak_m,dinilai_at,jam_terverifikasi,tiang(kode)").eq("inspeksi_id", id).order("dinilai_at").order("id"),
  );
  if (titik.length === 0) return [];

  const [periksa, item, opsi, foto] = await Promise.all([
    Promise.all(
      potong(titik.map((t) => t.id)).map((ids) =>
        fetchAllRows<Periksa>(() =>
          supabaseBrowser
            .from("inspeksi_jtm_periksa")
            .select("titik_id,item_kode,bagian,nilai,nilai_angka,catatan,foto_url,foto_lain")
            .in("titik_id", ids)
            .order("id"),
        ),
      ),
    ).then((x) => x.flat()),
    supabaseBrowser.from("jtm_item_ref").select("kode,nama,urutan,satuan"),
    supabaseBrowser.from("jtm_opsi_ref").select("item_kode,kode,label,normal"),
    Promise.all(
      potong(titik.map((t) => t.id)).map((ids) =>
        fetchAllRows<{ titik_id: string; url: string; kode: string; ragu: boolean | null }>(() =>
          supabaseBrowser.from("inspeksi_jtm_foto").select("titik_id,url,kode,ragu").in("kode", ["drone", "thermal"]).in("titik_id", ids).order("created_at").order("id"),
        ),
      ),
    ).then((x) => x.flat()).catch(() => []),
  ]);
  if (item.error) throw new Error(item.error.message);
  if (opsi.error) throw new Error(opsi.error.message);

  const nama = new Map((item.data ?? []).map((i) => [i.kode as string, i.nama as string]));
  const urut = new Map((item.data ?? []).map((i) => [i.kode as string, Number(i.urutan ?? 0)]));
  const satuan = new Map((item.data ?? []).map((i) => [i.kode as string, (i.satuan as string | null) ?? null]));
  const lbl = new Map((opsi.data ?? []).map((o) => [`${o.item_kode}|${o.kode}`, o]));

  const per = new Map<string, JawabanTiang["isi"]>();
  for (const p of periksa) {
    const o = lbl.get(`${p.item_kode}|${p.nilai}`);
    const sat = satuan.get(p.item_kode);
    const angka = p.nilai_angka !== null ? `${p.nilai_angka}${sat ? ` ${sat}` : ""}` : null;
    const d = per.get(p.titik_id) ?? [];
    d.push({
      itemKode: p.item_kode,
      itemNama: nama.get(p.item_kode) ?? p.item_kode,
      bagian: p.bagian ?? "-",
      nilaiLabel: (o?.label as string | undefined) ?? p.nilai ?? angka,
      // Item angka dan teks tidak punya daftar pilihan, jadi tidak punya
      // penilaian normal/tidak — dianggap normal supaya tidak jadi temuan palsu.
      normal: o ? !!o.normal : true,
      catatan: p.catatan,
      fotoUrl: p.foto_url,
      fotoLain: p.foto_lain ?? [],
    });
    per.set(p.titik_id, d);
  }

  return titik.map((t) => {
    const tg = Array.isArray(t.tiang) ? t.tiang[0] : t.tiang;
    return {
      tiangId: t.tiang_id,
      tiangKode: tg?.kode ?? "—",
      jarakM: t.jarak_m !== null ? Number(t.jarak_m) : null,
      dinilaiAt: t.dinilai_at,
      jamTerverifikasi: t.jam_terverifikasi ?? null,
      isi: denganDt((per.get(t.id) ?? []).sort((a, b) => (urut.get(a.itemKode) ?? 0) - (urut.get(b.itemKode) ?? 0)), periksa.filter((p) => p.titik_id === t.id)),
      fotoDrone: foto.filter((f) => f.titik_id === t.id && f.kode === "drone").map((f) => f.url),
      fotoThermal: foto.filter((f) => f.titik_id === t.id && f.kode === "thermal").map((f) => ({ url: f.url, ragu: !!f.ragu })),
    };
  });
}
