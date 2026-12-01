"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Zap,
  Search,
  X,
  Download,
  Loader2,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  Database,
  Save,
  Terminal,
  Copy,
  Check,
  Clock,
  Settings,
  BadgeCheck,
  LayoutDashboard,
  ListChecks,
  Table2,
  ClipboardList,
  Wand2,
  Trash2,
} from "lucide-react";
import { BTN_GHOST, BTN_PRIMARY, CARD, CHIP, CHIP_OFF, CHIP_ON, FIELD } from "@/app/admin/_ui";
import { useCurrentUser } from "@/app/admin/_context/UserContext";
import { canSeeAllUnits } from "@/lib/roles";
import KoreksiModal from "./_components/KoreksiModal";
import RealisasiPs4Tab from "./_components/RealisasiPs4Tab";
import PasangBookmarkApkt from "./_components/PasangBookmarkApkt";
import RekapTab from "./_components/RekapTab";
import DashboardTab from "./_components/DashboardTab";
import ImportPanel from "./_components/ImportPanel";
import Paginasi from "./_components/Paginasi";
import { antreanApkt, type ItemApkt } from "./_components/apktBookmarklet";
import {
  alasanTolak,
  alasanTolakTersimpan,
  bandingRptRct,
  bangunKoreksi,
  perluKoreksi,
  statusKoreksi,
  type AturanKoreksi,
} from "./_lib/koreksiHitung";
import {
  STEPS,
  loadSettings,
  saveSettings,
  type ModeApkt,
} from "./_components/koreksiSettings";
import {
  classifyCt,
  fmtDurSec,
  KATEGORI_LABEL as KATEGORI,
  type FilterMode,
  type GangguanRow,
  type KoreksiRow,
} from "./_lib/gangguan";
import IsiKepala from "@/app/admin/_kit/IsiKepala";
import TabPil from "@/app/admin/_kit/TabPil";
import IsiTopbar from "@/app/admin/_kit/IsiTopbar";
import { PilihTanggal } from "@/app/admin/_kit/Field";
import Tombol from "@/app/admin/_kit/Tombol";
import IkonKolom from "@/app/admin/_kit/IkonKolom";

// ── Constants ─────────────────────────────────────────────────────────────────

const COLS: { key: keyof GangguanRow; label: string; numeric?: boolean }[] = [
  { key: "no_laporan", label: "No Laporan" },
  { key: "waktu_lapor", label: "Waktu Lapor" },
  { key: "jenis_gangguan", label: "Jenis" },
  { key: "kode_gangguan", label: "Kode" },
  { key: "penyebab", label: "Penyebab" },
  { key: "tindakan", label: "Tindakan" },
  { key: "durasi_response_time", label: "Response", numeric: true },
  { key: "durasi_recovery_time", label: "Recovery", numeric: true },
  { key: "status_akhir", label: "Status" },
  { key: "nama_pelapor", label: "Pelapor" },
  { key: "alamat_pelapor", label: "Alamat" },
  { key: "nama_posko", label: "Posko" },
];

const NUMERIC_KEYS = new Set(
  COLS.filter((c) => c.numeric).map((c) => c.key as string),
);

/** Baris yang dirender sekaligus. Datanya tetap lengkap di memori — yang
 *  dibatasi hanya berapa banyak yang jadi DOM. */
const PER_HALAMAN = 50;

/** Sel kepala tabel — dipakai belasan kali di satu tabel. */
const TH =
  "py-2.5 px-3 text-left bg-navy-50 text-navy-600 font-semibold border-b border-line";

type Tab = "data" | "dashboard" | "rekap" | "ps4";

const TABS: { key: Tab; label: string; icon: typeof Table2 }[] = [
  { key: "data", label: "Data & Koreksi", icon: Table2 },
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { key: "rekap", label: "Rekap Koreksi", icon: ListChecks },
  { key: "ps4", label: "Realisasi PS4", icon: BadgeCheck },
];

// Query GraphQL (1 baris) untuk dipakai di perintah console.
const GQL = `query ssdetailGangguan($dateFrom:Date!,$dateTo:Date!,$posko:[Int],$idUid:[Int],$idUp3:[Int],$idUlp:[Int],$idRegu:Int!,$media:String!,$namaRegional:String!,$isSelesai:Int!,$tanggal:String,$skip:Int,$take:Int,$requireTotalCount:Boolean,$sort:[SortInput],$filter:[FilterInput]){ssdetailGangguan(dateFrom:$dateFrom,dateTo:$dateTo,posko:$posko,idUid:$idUid,idUp3:$idUp3,idRegu:$idRegu,idUlp:$idUlp,namaRegional:$namaRegional,media:$media,isSelesai:$isSelesai,tanggal:$tanggal,skip:$skip,take:$take,requireTotalCount:$requireTotalCount,sort:$sort,filter:$filter){totalCount data{id no_laporan pembuat_laporan waktu_lapor waktu_response waktu_recovery durasi_dispatch_time durasi_response_time durasi_recovery_time durasi_perjalanan_time status_akhir is_marking referensi_marking idpel_nometer nama_pelapor alamat_pelapor no_telp_pelapor keterangan_pelapor media nama_posko jarak_closing dispatch_oleh diselesaikan_oleh penyebab tindakan kode_gangguan jenis_gangguan ket_batal batal_by ket_marking}}}`;

function buildSnippet(from: string, to: string): string {
  const vars = {
    skip: 0,
    take: 5000,
    requireTotalCount: true,
    dateFrom: from,
    dateTo: to,
    posko: [441501],
    idUid: [44],
    idUp3: [441],
    idUlp: [44150],
    idRegu: 0,
    namaRegional: "REGIONAL SULMAPANA",
    media: "",
    isSelesai: 0,
    tanggal: "",
  };
  return `fetch("https://new-apktservice.pln.co.id:32183/graphql",{method:"POST",headers:{accept:"application/json","content-type":"application/json"},body:JSON.stringify({query:${JSON.stringify(GQL)},variables:${JSON.stringify(vars)}})}).then(r=>r.json()).then(d=>{const a=d.data.ssdetailGangguan.data;window.apktData=JSON.stringify(a);console.log("✅ "+a.length+" baris siap. Sekarang ketik:  copy(apktData)  lalu Enter, lalu paste di Smart.");}).catch(e=>console.error(e));`;
}

/** Ringkasan laporan yang dilewati, dipecah per alasan (dulu satu kalimat campur). */
/** Ringkasan laporan yang tidak dikoreksi, dipecah per alasan (dulu satu kalimat
 *  campur). Tanpa waktu, sudah lebih cepat, dan di bawah batas = "Tidak perlu
 *  koreksi" (keputusan user 19 Nov); waktu lapor tak terbaca = dilewati. */
function ringkasLewat(nBatas: number, nCepat: number, nLapor: number, minRpt: number, nTanpa: number): string {
  const tidak = [
    nTanpa ? `${nTanpa} tanpa waktu response/recovery` : "",
    nCepat ? `${nCepat} waktu aslinya sudah lebih cepat dari koreksi` : "",
    nBatas ? `${nBatas} RPT asli tidak di atas batas ${minRpt} menit` : "",
  ].filter(Boolean);
  return (tidak.length ? ` Tidak perlu koreksi: ${tidak.join(" · ")}.` : "") +
    (nLapor ? ` Dilewati: ${nLapor} waktu lapor tidak terbaca.` : "");
}

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}
function firstOfMonthStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function DetailGangguanPage() {
  const user = useCurrentUser();
  const [dateFrom, setDateFrom] = useState(firstOfMonthStr());
  const [dateTo, setDateTo] = useState(todayStr());
  const [tab, setTab] = useState<Tab>("data");

  const [showCmd, setShowCmd] = useState(false);
  const [copied, setCopied] = useState(false);

  // Pengaturan default koreksi (durasi + korektor)
  const [showSettings, setShowSettings] = useState(false);
  const [setDurs, setSetDurs] = useState<number[]>(STEPS.map((s) => s.def));
  const [setKorektor, setSetKorektor] = useState("");
  const [setMinRpt, setSetMinRpt] = useState(0);
  const [setMode, setSetMode] = useState<ModeApkt>("manual");
  /** Pengaturan yang SUDAH disimpan — dasar status "Tidak perlu koreksi". */
  const [aturan, setAturan] = useState<AturanKoreksi>({ durs: STEPS.map((s) => s.def), minRpt: 0 });
  const [settingsSaved, setSettingsSaved] = useState(false);

  useEffect(() => {
    const s = loadSettings();
    setSetDurs(s.durs);
    setSetKorektor(s.korektor);
    setSetMinRpt(s.minRpt);
    setSetMode(s.mode);
    setAturan({ durs: s.durs, minRpt: s.minRpt });
  }, []);

  function handleSaveSettings() {
    const durs = setDurs.map((n) => Number(n) || 0);
    const minRpt = Math.max(0, Number(setMinRpt) || 0);
    saveSettings({ durs, korektor: setKorektor.trim(), minRpt, mode: setMode });
    setAturan({ durs, minRpt });
    setSettingsSaved(true);
    setTimeout(() => setSettingsSaved(false), 2000);
  }

  const [rows, setRows] = useState<GangguanRow[]>([]);
  /** Rentang yang benar-benar sedang dimuat — bukan isi kotak tanggal. Grafik
   *  memakai ini supaya sumbunya tidak bergeser saat tanggal diubah tapi
   *  tombol "Muat dari DB" belum ditekan. */
  const [range, setRange] = useState({ from: firstOfMonthStr(), to: todayStr() });
  const [koreksiMap, setKoreksiMap] = useState<Map<string, KoreksiRow>>(
    new Map(),
  );
  const [selectedRow, setSelectedRow] = useState<GangguanRow | null>(null);
  /** Token antrean APKT dari GET /api/apkt/koreksi. */
  const [tokenApkt, setTokenApkt] = useState<string | null>(null);
  const [infoKoreksi, setInfoKoreksi] = useState<{ teks: string; rinci?: string } | null>(null);
  const [massal, setMassal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<FilterMode>("non");
  /** "" = semua ULP. Peran selain UP3 tidak pernah menerima baris unit lain,
   *  jadi bagi mereka saringan ini cuma keterangan. */
  const [ulpPilih, setUlpPilih] = useState("");
  const [sortKey, setSortKey] = useState<string>("durasi_response_time");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [halaman, setHalaman] = useState(1);

  function handleSort(key: string) {
    setHalaman(1);
    if (sortKey === key) setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    else {
      setSortKey(key);
      setSortDir("desc");
    }
  }

  const snippet = useMemo(
    () => buildSnippet(dateFrom, dateTo),
    [dateFrom, dateTo],
  );

  async function loadSaved() {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/apkt/gangguan?from=${dateFrom}&to=${dateTo}`,
      );
      const data = await res.json();
      if (res.ok && Array.isArray(data.rows)) {
        setRows(data.rows);
        setRange({ from: dateFrom, to: dateTo });
        setHalaman(1);
      }
    } catch {
      /* tabel mungkin belum dibuat */
    } finally {
      setLoading(false);
    }
  }

  async function loadKoreksi() {
    try {
      const res = await fetch("/api/apkt/koreksi");
      const data = await res.json();
      if (res.ok && Array.isArray(data.rows)) {
        const m = new Map<string, KoreksiRow>();
        data.rows.forEach((r: KoreksiRow) => m.set(r.no_laporan, r));
        setKoreksiMap(m);
        setTokenApkt(typeof data.token === "string" ? data.token : null);
      }
    } catch {
      /* tabel koreksi mungkin belum dibuat */
    }
  }

  // Muat data tersimpan saat halaman dibuka.
  useEffect(() => {
    loadSaved();
    loadKoreksi();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tanda "Sudah dikoreksi" (apkt_masuk_at) diisi bookmark dari tab APKT — muat ulang status koreksi
  // saat user kembali ke tab ini, supaya tanda itu tampil tanpa F5.
  // Smart dan APKT sering dibuka berdampingan (tanpa pindah tab), jadi selain
  // saat tab kembali terlihat, tanya tiap 10 detik — hanya baris yang baru
  // masuk APKT, lalu ditambal ke peta koreksi (bukan muat ulang semua).
  const koreksiTerkini = useRef(koreksiMap);
  useEffect(() => {
    koreksiTerkini.current = koreksiMap;
  }, [koreksiMap]);
  useEffect(() => {
    const tambal = async () => {
      if (document.visibilityState !== "visible") return;
      let sejak = "1970-01-01T00:00:00Z";
      for (const k of koreksiTerkini.current.values()) {
        if (k.apkt_masuk_at && k.apkt_masuk_at > sejak) sejak = k.apkt_masuk_at;
      }
      try {
        const res = await fetch(`/api/apkt/koreksi?sejak=${encodeURIComponent(sejak)}`);
        const data = await res.json();
        const baru = (Array.isArray(data.rows) ? data.rows : []) as { no_laporan: string; apkt_masuk_at: string }[];
        if (baru.length === 0) return;
        setKoreksiMap((m) => {
          const n = new Map(m);
          for (const b of baru) {
            const k = n.get(b.no_laporan);
            if (k) n.set(b.no_laporan, { ...k, apkt_masuk_at: b.apkt_masuk_at });
          }
          return n;
        });
      } catch {
        /* sinyal putus — coba lagi 10 detik berikutnya */
      }
    };
    const t = setInterval(tambal, 10000);
    document.addEventListener("visibilitychange", tambal);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", tambal);
    };
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* abaikan */
    }
  }

  /** ULP yang benar-benar ada di data yang termuat, beserta jumlahnya.
   *  Diturunkan dari isinya, bukan dari daftar unit yang tetap — bulan yang
   *  memang tidak ada gangguan di sebuah ULP tidak perlu menampilkan tombol
   *  yang hasilnya pasti kosong. */
  const perUlp = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) {
      const u = String(r.ulp ?? "").toUpperCase();
      if (u) m.set(u, (m.get(u) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [rows]);

  /** Saringan ULP dipasang SEBELUM klasifikasi CT, supaya tab Data, Dashboard,
   *  dan Rekap sama-sama ikut tersaring. Kalau dipasang di salah satu tab saja,
   *  angka dashboard dan isi tabel akan menyebut dua kenyataan berbeda tentang
   *  rentang tanggal yang sama. */
  const rowsUlp = useMemo(
    () =>
      ulpPilih
        ? rows.filter((r) => String(r.ulp ?? "").toUpperCase() === ulpPilih)
        : rows,
    [rows, ulpPilih],
  );

  const classified = useMemo(
    () => rowsUlp.map((r) => ({ row: r, ct: classifyCt(r) })),
    [rowsUlp],
  );
  const counts = useMemo(() => {
    let ct = 0;
    for (const c of classified) if (c.ct.isCT) ct++;
    return { all: classified.length, ct, non: classified.length - ct };
  }, [classified]);

  const nonRows = useMemo(
    () => classified.filter((c) => !c.ct.isCT).map((c) => c.row),
    [classified],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = classified.filter(({ row, ct }) => {
      if (filterMode === "non" && ct.isCT) return false;
      if (filterMode === "ct" && !ct.isCT) return false;
      if (
        q &&
        !COLS.some((c) =>
          String(row[c.key] ?? "")
            .toLowerCase()
            .includes(q),
        )
      )
        return false;
      return true;
    });
    const numeric = NUMERIC_KEYS.has(sortKey);
    list.sort((a, b) => {
      const av = a.row[sortKey];
      const bv = b.row[sortKey];
      const diff = numeric
        ? (Number(av) || 0) - (Number(bv) || 0)
        : String(av ?? "").localeCompare(String(bv ?? ""));
      return sortDir === "asc" ? diff : -diff;
    });
    return list;
  }, [classified, search, filterMode, sortKey, sortDir]);

  /** Halaman dijepit di sini, bukan lewat efek: filterMode juga bisa berubah
   *  dari tab Dashboard, dan tanpa jepitan ini tabel akan tampil kosong saat
   *  halaman yang sedang dibuka melewati ujung hasil filter yang baru. */
  const totalHalaman = Math.max(1, Math.ceil(filtered.length / PER_HALAMAN));
  const halamanAman = Math.min(halaman, totalHalaman);
  const halamanIni = useMemo(
    () => filtered.slice((halamanAman - 1) * PER_HALAMAN, halamanAman * PER_HALAMAN),
    [filtered, halamanAman],
  );

  /** Laporan pada hasil saringan sekarang (semua halaman, bukan hanya yang tampil).
   *  Ikut chip Non CT / CT / Semua (1 Des 2026: dulu selalu Non CT saja, sehingga
   *  chip Semua tetap hanya memasukkan Non CT ke antrian). */
  const barisTersaring = () => filtered.map((f) => f.row);

  /** Koreksi massal: laporan hasil saringan yang belum dikoreksi diberi durasi default.
   *  Laporan yang RPT/RCT aslinya sudah lebih cepat dilewati (aturan user 19 Nov). */
  async function koreksiMassal() {
    const { durs, korektor, minRpt } = loadSettings();
    const belum = barisTersaring().filter((r) => !koreksiMap.has(String(r.no_laporan ?? "")));
    const siap: NonNullable<ReturnType<typeof bangunKoreksi>>[] = [];
    const rinciLewat: string[] = [];
    let nBatas = 0, nCepat = 0, nLapor = 0, tidakPerlu = 0;
    for (const r of belum) {
      if (!perluKoreksi(r)) { tidakPerlu++; continue; }
      const k = bangunKoreksi(r, durs, korektor);
      if (!k) { nLapor++; rinciLewat.push(`${r.no_laporan} — waktu lapor tidak terbaca`); continue; }
      const b = bandingRptRct(r, durs);
      const alasan = alasanTolak(b, minRpt);
      if (!alasan) { siap.push(k); continue; }
      if (minRpt > 0 && b.rptBefore <= minRpt) nBatas++; else nCepat++;
      rinciLewat.push(`${r.no_laporan} — ${alasan}`);
    }
    const lewat = ringkasLewat(nBatas, nCepat, nLapor, minRpt, tidakPerlu);
    const rinci = rinciLewat.join("\n") || undefined;
    if (siap.length === 0) {
      setInfoKoreksi({ teks: `Tidak ada laporan yang bisa dikoreksi dengan durasi default.${lewat}`, rinci });
      return;
    }
    // Durasi default tersimpan per browser — tampilkan, supaya PC dengan setelan
    // berbeda tidak diam-diam mengoreksi dengan angka lain.
    const rincianDurasi = STEPS.map((st, i) => `${st.label}: ${durs[i]} mnt`).join("\n");
    if (!window.confirm(
      `Koreksi ${siap.length} laporan dengan durasi default berikut?\n\n${rincianDurasi}\n\nHanya RPT asli di atas: ${minRpt > 0 ? minRpt + " menit" : "(semua)"}\nKorektor: ${korektor || "(kosong)"}` +
      (lewat ? "\n\n" + lewat.trim() : ""),
    )) return;
    setMassal(true);
    try {
      const res = await fetch("/api/apkt/koreksi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: siap }),
      });
      const data = await res.json();
      if (!res.ok) {
        setInfoKoreksi({ teks: `Gagal menyimpan: ${data.error}` });
        return;
      }
      setInfoKoreksi({ teks: `${siap.length} laporan dikoreksi dengan durasi default.${lewat}`, rinci });
      await loadKoreksi();
    } catch (e) {
      setInfoKoreksi({ teks: `Gagal menyimpan: ${(e as Error).message}` });
    } finally {
      setMassal(false);
    }
  }

  /** Kosongkan antrian: hapus koreksi "Masuk antrian" (belum di APKT) pada saringan
   *  sekarang — mis. durasi default salah — lalu bisa "Koreksi semua" ulang. */
  async function kosongkanAntrian() {
    const nos = barisTersaring()
      .map((r) => koreksiMap.get(String(r.no_laporan ?? "")))
      .filter((k): k is KoreksiRow => Boolean(k) && !k?.apkt_masuk_at)
      .map((k) => k.no_laporan);
    if (nos.length === 0) {
      setInfoKoreksi({ teks: "Tidak ada laporan berstatus Masuk antrian pada saringan ini." });
      return;
    }
    if (!window.confirm(
      `Hapus koreksi ${nos.length} laporan yang masih "Masuk antrian"?\n\n` +
      `Laporan kembali ke status "Koreksi" dan bisa dikoreksi ulang (mis. "Koreksi semua (default)" dengan durasi baru).\n` +
      `Yang sudah dikoreksi di APKT tidak ikut terhapus.`,
    )) return;
    setMassal(true);
    try {
      const res = await fetch("/api/apkt/koreksi", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nos }),
      });
      const data = await res.json();
      if (!res.ok) setInfoKoreksi({ teks: `Gagal mengosongkan antrian: ${data.error}` });
      else setInfoKoreksi({ teks: `${data.jumlah} laporan dihapus dari antrian. Salin ulang antrean APKT bila sebelumnya sudah disalin.` });
      await loadKoreksi();
    } catch (e) {
      setInfoKoreksi({ teks: `Gagal mengosongkan antrian: ${(e as Error).message}` });
    } finally {
      setMassal(false);
    }
  }

  /** Batas jumlah laporan per antrean APKT ("" = semua). Diingat per browser. */
  const [maksAntrean, setMaksAntrean] = useState("");
  useEffect(() => {
    try { setMaksAntrean(localStorage.getItem("apkt_maks_antrean") ?? ""); } catch { /* abaikan */ }
  }, []);
  function ubahMaksAntrean(v: string) {
    const bersih = v.replace(/[^0-9]/g, "").replace(/^0+/, "");
    setMaksAntrean(bersih);
    try { localStorage.setItem("apkt_maks_antrean", bersih); } catch { /* abaikan */ }
  }

  /** Antrean APKT: koreksi tersimpan yang belum masuk APKT, urut seperti tabel,
   *  dibatasi kotak "Maks." (sisanya tetap Masuk antrian untuk antrean berikutnya). */
  async function salinAntrean() {
    const { minRpt, mode } = loadSettings();
    const daftar: ItemApkt[] = [];
    const rinciLewat: string[] = [];
    let nBatas = 0, nCepat = 0;
    for (const r of barisTersaring()) {
      const k = koreksiMap.get(String(r.no_laporan ?? ""));
      if (!k || k.apkt_masuk_at) continue;
      const alasan = alasanTolakTersimpan(k, minRpt);
      if (alasan) {
        if (minRpt > 0 && (Number(k.rpt_asli) || 0) <= minRpt) nBatas++; else nCepat++;
        rinciLewat.push(`${k.no_laporan} — ${alasan}`);
        continue;
      }
      daftar.push({
        no: k.no_laporan,
        penugasan: String(k.tgl_penugasan ?? ""),
        perjalanan: String(k.tgl_perjalanan ?? ""),
        pengerjaan: String(k.tgl_pengerjaan ?? ""),
        nyala_sementara: String(k.tgl_nyala_sementara ?? ""),
        nyala: String(k.tgl_nyala ?? ""),
        selesai: String(k.tgl_selesai ?? ""),
        waktu_lapor: r.waktu_lapor ?? null,
        nama_pelapor: r.nama_pelapor ?? null,
        rpt_asli: k.rpt_asli ?? null,
        rpt_koreksi: k.rpt_koreksi ?? null,
        rct_asli: k.rct_asli ?? null,
        rct_koreksi: k.rct_koreksi ?? null,
      });
    }
    const lewat = ringkasLewat(nBatas, nCepat, 0, minRpt, 0);
    const rinci = rinciLewat.join("\n") || undefined;
    if (daftar.length === 0) {
      setInfoKoreksi({ teks: `Tidak ada koreksi yang menunggu dimasukkan ke APKT.${lewat}`, rinci });
      return;
    }
    const maks = Number(maksAntrean);
    const dipakai = maks > 0 ? daftar.slice(0, maks) : daftar;
    const sisa = daftar.length - dipakai.length;
    try {
      await navigator.clipboard.writeText(antreanApkt(tokenApkt, dipakai, minRpt, mode));
      setInfoKoreksi({
        teks: `${dipakai.length} laporan tersalin (mode ${mode === "otomatis" ? "OTOMATIS" : "manual"})` +
          (sisa > 0 ? `, dari ${daftar.length} yang menunggu — ${sisa} sisanya tetap Masuk antrian untuk antrean berikutnya` : "") +
          `. Buka halaman koreksi APKT, lalu klik bookmark "Isi APKT dari Smart".${lewat}`,
        rinci,
      });
    } catch {
      setInfoKoreksi({ teks: "Gagal menyalin ke papan klip." });
    }
  }

  function handleDownloadCsv() {
    if (filtered.length === 0) return;
    const header = ["Kategori", ...COLS.map((c) => c.label)].join(";");
    const lines = filtered.map(({ row, ct }) =>
      [
        `"${ct.isCT ? "CT" : "Non CT"}"`,
        ...COLS.map((c) => `"${String(row[c.key] ?? "").replace(/"/g, '""')}"`),
      ].join(";"),
    );
    const csv = [header, ...lines].join("\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gangguan-ampenan-${range.from}_${range.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    // Judul halaman ada di kepala halaman (_kit/KepalaOtomatis), jadi halaman ini langsung isi.
    <div className="space-y-3 text-ink">
      {/* Rentang tanggal — berlaku untuk seluruh tab, termasuk Dashboard */}
      <div className={`${CARD} p-4 space-y-3`}>
        <IsiTopbar>
          <PilihTanggal label="Dari tanggal" nilai={dateFrom} onUbah={setDateFrom} />
          <span className="text-xs text-ink-muted">s/d</span>
          <PilihTanggal label="Sampai tanggal" nilai={dateTo} onUbah={setDateTo} />
          <Tombol onClick={loadSaved} disabled={loading} ikon={loading ? <Loader2 size={15} className="animate-spin" /> : <Database size={15} />}>
            Muat dari DB
          </Tombol>
        </IsiTopbar>
        {rows.length > 0 && (
          <p className="text-xs text-ink-muted">
            {rows.length} laporan tersimpan · {range.from} s/d {range.to}
          </p>
        )}

        {/* Perintah console — hanya relevan saat menarik data baru */}
        {tab === "data" && (
          <div className="border-t border-line pt-3">
            <button
              onClick={() => setShowCmd((v) => !v)}
              className="flex items-center gap-1 text-xs font-semibold text-navy-600 hover:text-navy-500 transition-colors"
            >
              <ChevronDown
                size={12}
                className={`transition-transform ${showCmd ? "" : "-rotate-90"}`}
              />
              <Terminal size={12} /> Perintah Console (untuk tanggal {dateFrom}{" "}
              s/d {dateTo})
            </button>
            {showCmd && (
              <div className="mt-2 space-y-2">
                <ol className="text-[11px] text-ink-soft list-decimal list-inside space-y-0.5">
                  <li>
                    Login & buka situs APKT, lalu buka <b>DevTools → Console</b>.
                  </li>
                  <li>
                    Klik <b>Salin Perintah</b>, paste di console, tekan{" "}
                    <b>Enter</b>.
                  </li>
                  <li>
                    Tunggu sampai muncul{" "}
                    <span className="font-mono text-navy-600">
                      ✅ N baris siap
                    </span>
                    , lalu ketik{" "}
                    <span className="font-mono text-navy-600">
                      copy(apktData)
                    </span>{" "}
                    + Enter (menyalin ke clipboard).
                  </li>
                  <li>
                    Kembali ke sini, paste di kotak bawah, klik{" "}
                    <b>Simpan ke Database</b>.
                  </li>
                </ol>
                <div className="relative">
                  <pre className="bg-navy-900 text-[#e2e8f0] text-[10px] font-mono rounded-xl p-3 pr-24 overflow-x-auto whitespace-pre-wrap break-all max-h-32">
                    {snippet}
                  </pre>
                  <button
                    onClick={handleCopy}
                    className="absolute top-2 right-2 flex items-center gap-1 px-2.5 py-1 bg-navy-600 hover:bg-navy-500 text-white text-[11px] font-semibold rounded-lg transition-colors"
                  >
                    {copied ? (
                      <>
                        <Check size={12} /> Tersalin
                      </>
                    ) : (
                      <>
                        <Copy size={12} /> Salin Perintah
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Saring ULP — di ATAS tab, bukan di dalam salah satunya, karena dia
          berlaku untuk ketiga tab sekaligus. Saringan yang tinggal di dalam
          satu tab akan membuat dashboard dan tabel menyebut dua kenyataan
          berbeda tentang rentang tanggal yang sama. */}
      {perUlp.length > 0 && (
        <div className={`${CARD} px-4 py-3 flex items-center gap-1.5 flex-wrap`}>
          <span className="text-[11px] font-semibold text-ink-soft mr-1">ULP</span>
          {perUlp.length > 1 && (
            <button
              onClick={() => setUlpPilih("")}
              className={`${CHIP} ${ulpPilih === "" ? CHIP_ON : CHIP_OFF}`}
            >
              Semua
              <span className="tabular-nums opacity-70">{rows.length}</span>
            </button>
          )}
          {perUlp.map(([u, n]) => (
            <button
              key={u}
              onClick={() => setUlpPilih(ulpPilih === u ? "" : u)}
              className={`${CHIP} ${ulpPilih === u ? CHIP_ON : CHIP_OFF}`}
            >
              {u}
              <span className="tabular-nums opacity-70">{n}</span>
            </button>
          ))}
          {!canSeeAllUnits(user.role) && (
            <span className="text-[11px] text-ink-muted ml-auto">
              Hanya unit Anda — peran {user.role} tidak menerima data ULP lain.
            </span>
          )}
        </div>
      )}

      <IsiKepala>
        <TabPil tab={TABS.map((t) => ({ kunci: t.key, label: t.label, ikon: t.icon }))} aktif={tab} onPilih={setTab} />
      </IsiKepala>

      {tab === "dashboard" && (
        <DashboardTab
          items={classified}
          koreksiMap={koreksiMap}
          aturan={aturan}
          dateFrom={range.from}
          dateTo={range.to}
          mode={filterMode}
          counts={counts}
          onMode={setFilterMode}
        />
      )}

      {tab === "rekap" && <RekapTab rows={nonRows} koreksiMap={koreksiMap} aturan={aturan} />}

      {tab === "ps4" && <RealisasiPs4Tab dari={range.from} sampai={range.to} ulp={ulpPilih} />}

      {tab === "data" && (
      <>
      {/* Pengaturan default koreksi */}
      <div className={`${CARD} p-4`}>
        <button
          onClick={() => setShowSettings((v) => !v)}
          className="flex items-center gap-1.5 text-sm font-semibold text-ink hover:text-navy-600 transition-colors"
        >
          <ChevronDown
            size={14}
            className={`transition-transform ${showSettings ? "" : "-rotate-90"}`}
          />
          <Settings size={14} className="text-navy-600" /> Pengaturan Default
          Koreksi
          <span className="text-xs font-normal text-ink-muted ml-1">
            (durasi & korektor dipakai otomatis di modal)
          </span>
        </button>
        {showSettings && (
          <div className="mt-3 space-y-3">
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {STEPS.map((s, i) => (
                <div key={s.key} className="flex items-center gap-2">
                  <label className="flex-1 text-xs text-ink">{s.label}</label>
                  <input
                    type="number"
                    min={0}
                    value={setDurs[i] ?? 0}
                    onChange={(e) =>
                      setSetDurs((prev) =>
                        prev.map((v, idx) =>
                          idx === i
                            ? e.target.value === ""
                              ? 0
                              : Number(e.target.value)
                            : v,
                        ),
                      )
                    }
                    className={`${FIELD} w-20 text-right`}
                  />
                  <span className="text-[10px] text-ink-muted w-7">mnt</span>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-2 pt-3 border-t border-line flex-wrap">
              <label className="text-xs text-ink">Koreksi hanya bila RPT asli di atas</label>
              <input
                type="number"
                min={0}
                value={setMinRpt}
                onChange={(e) => setSetMinRpt(e.target.value === "" ? 0 : Number(e.target.value))}
                className={`${FIELD} w-20 text-right`}
              />
              <span className="text-xs text-ink-muted">menit (0 = semua). RCT cukup tidak lebih lama sesudah koreksi.</span>
            </div>
            <div className="flex items-start gap-2 pt-3 border-t border-line flex-wrap">
              <label className="text-xs text-ink pt-1.5">Simpan di APKT</label>
              <select
                value={setMode}
                onChange={(e) => setSetMode(e.target.value === "otomatis" ? "otomatis" : "manual")}
                className={`${FIELD} w-auto`}
              >
                <option value="manual">Manual: saya yang menekan Simpan</option>
                <option value="otomatis">Otomatis: bookmark yang menekan Simpan</option>
              </select>
              <span className="text-xs text-ink-muted basis-full sm:basis-auto sm:flex-1">
                {setMode === "otomatis"
                  ? "Ada hitung mundur 3 detik + tombol Tahan/Jeda sebelum tiap Simpan. APKT yang macet dimuat ulang sendiri; laporan yang tetap gagal masuk daftar Perlu manual."
                  : "Bookmark mengisi & mencocokkan, Anda memeriksa lalu menekan Simpan. Mode bisa diganti juga dari kotak pantau di APKT."}
              </span>
            </div>
            <div className="flex items-center gap-3 pt-3 border-t border-line">
              <label className="text-xs text-ink-soft">Korektor default:</label>
              <input
                value={setKorektor}
                onChange={(e) => setSetKorektor(e.target.value)}
                placeholder="Nama korektor"
                className={`${FIELD} w-44`}
              />
              <button onClick={handleSaveSettings} className={`${BTN_PRIMARY} ml-auto`}>
                {settingsSaved ? (
                  <>
                    <Check className="w-3.5 h-3.5" /> Tersimpan
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" /> Simpan Pengaturan
                  </>
                )}
              </button>
            </div>
            <PasangBookmarkApkt />
          </div>
        )}
      </div>

      {/* Impor data: unggah Excel APKT, atau tempel JSON dari console */}
      <ImportPanel dateFrom={dateFrom} dateTo={dateTo} onImported={loadSaved} />

      {/* Tabel data tersimpan */}
      {rows.length > 0 ? (
        <div className={`${CARD} overflow-hidden`}>
          <div className="flex items-center gap-2 px-4 py-3 border-b border-line flex-wrap">
            <CalendarDays className="w-4 h-4 text-navy-600 shrink-0" />
            <span className="text-sm font-semibold text-ink mr-1">
              {rows.length} tersimpan · {range.from} s/d {range.to}
            </span>

            {/* Toggle Non CT / CT / Semua — state yang sama dengan tab Dashboard */}
            {KATEGORI.map(({ key, label }) => (
              <button
                key={key}
                onClick={() => { setFilterMode(key); setHalaman(1); }}
                className={`${CHIP} ${filterMode === key ? CHIP_ON : CHIP_OFF}`}
              >
                {label}
                <span className="opacity-70">
                  {key === "non" ? counts.non : key === "ct" ? counts.ct : counts.all}
                </span>
              </button>
            ))}

            <div className="relative ml-auto">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-muted" />
              <input
                value={search}
                onChange={(e) => { setSearch(e.target.value); setHalaman(1); }}
                placeholder="Cari..."
                className="h-8 w-48 pl-8 pr-3 rounded-xl border border-line bg-white text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-navy-500 transition-colors"
              />
            </div>
            {search && (
              <button
                onClick={() => { setSearch(""); setHalaman(1); }}
                className="p-1 rounded-lg text-ink-muted hover:text-ink hover:bg-surface transition-colors"
              >
                <X className="w-3 h-3" />
              </button>
            )}
            <button onClick={koreksiMassal} disabled={massal} className={BTN_GHOST}
              title="Laporan hasil saringan (ikut chip kategori) yang belum dikoreksi diberi durasi default">
              {massal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />} Koreksi semua (default)
            </button>
            <div className="inline-flex items-center gap-1">
              <button onClick={salinAntrean} className={BTN_GHOST}
                title="Salin koreksi yang belum masuk APKT (urut seperti tabel, sebanyak kotak Maks.), lalu klik bookmark di halaman APKT">
                <ClipboardList className="w-3.5 h-3.5" /> Salin antrean APKT
              </button>
              <label className="inline-flex items-center gap-1 text-xs text-ink-soft"
                title="Jumlah laporan teratas yang disalin ke antrean APKT. Kosong = semua.">
                Maks.
                <input
                  value={maksAntrean}
                  onChange={(e) => ubahMaksAntrean(e.target.value)}
                  inputMode="numeric"
                  placeholder="semua"
                  aria-label="Maksimal laporan per antrean APKT"
                  className="h-8 w-16 px-2 rounded-xl border border-line bg-white text-xs text-ink text-right placeholder:text-ink-muted focus:outline-none focus:border-navy-500"
                />
              </label>
            </div>
            <button onClick={kosongkanAntrian} disabled={massal} className={`${BTN_GHOST} text-red-700`}
              title="Hapus koreksi yang masih Masuk antrian (belum di APKT) pada saringan ini, supaya bisa dikoreksi ulang">
              <Trash2 className="w-3.5 h-3.5" /> Kosongkan antrian
            </button>
            <button onClick={handleDownloadCsv} className={BTN_GHOST}>
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
          </div>

          {infoKoreksi && (
            <div className="flex items-start gap-2 px-4 py-2 border-b border-line bg-navy-50 text-xs text-ink">
              <div className="flex-1">
                <p>{infoKoreksi.teks}</p>
                {infoKoreksi.rinci && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-ink-soft">Lihat laporan yang dilewati</summary>
                    <pre className="mt-1 whitespace-pre-wrap font-mono text-[11px] text-ink-soft">{infoKoreksi.rinci}</pre>
                  </details>
                )}
              </div>
              <button onClick={() => setInfoKoreksi(null)} className="p-0.5 text-ink-muted hover:text-ink">
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          <div className="overflow-auto max-h-[60vh]">
            <table className="w-full text-xs border-collapse">
              <thead className="kepala-kit sticky top-0 z-10">
                <tr>
                  <th className={`${TH} w-8`}>#</th>
                  <th className={`${TH} whitespace-nowrap`}><IkonKolom teks="Kategori" />Kategori</th>
                  {COLS.map((c) => (
                    <th
                      key={c.key as string}
                      onClick={() => handleSort(c.key as string)}
                      className={`${TH} px-2 cursor-pointer hover:bg-navy-100 transition-colors select-none`}
                    >
                      <div className="flex items-center gap-1">
                        <span>{c.label}</span>
                        {sortKey === (c.key as string) ? (
                          sortDir === "asc" ? (
                            <ChevronUp className="w-3 h-3 text-navy-600" />
                          ) : (
                            <ChevronDown className="w-3 h-3 text-navy-600" />
                          )
                        ) : (
                          <ChevronsUpDown className="w-3 h-3 text-navy-300" />
                        )}
                      </div>
                    </th>
                  ))}
                  <th className={`${TH} text-right whitespace-nowrap`}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {halamanIni.map(({ row, ct }, i) => (
                  <tr
                    key={String(row.no_laporan ?? i)}
                    className="border-t border-line hover:bg-surface transition-colors"
                  >
                    <td className="py-2 px-3 text-ink-muted text-right tabular-nums">
                      {(halamanAman - 1) * PER_HALAMAN + i + 1}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      {/* Navy vs abu, bukan hijau vs abu: hijau dikunci untuk
                          status, sedangkan ini kategori. */}
                      {ct.isCT ? (
                        <span
                          className="inline-block px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-surface text-ink-muted"
                          title={ct.reason ?? ""}
                        >
                          CT
                        </span>
                      ) : (
                        <span className="inline-block px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-navy-50 text-navy-600">
                          Non CT
                        </span>
                      )}
                    </td>
                    {COLS.map((c) => {
                      const v = row[c.key];
                      return (
                        <td
                          key={c.key as string}
                          className={`py-2 px-2 align-top break-words ${c.numeric ? "text-right tabular-nums whitespace-nowrap" : ""}`}
                        >
                          {v === null || v === undefined || v === "" ? (
                            <span className="text-ink-muted italic">—</span>
                          ) : c.numeric && Number.isFinite(Number(v)) ? (
                            <span className="text-ink">
                              {String(v)}
                              <span className="text-[10px] text-ink-muted ml-1">
                                ({fmtDurSec(Number(v))})
                              </span>
                            </span>
                          ) : (
                            <span className="text-ink">{String(v)}</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="py-2 px-3 whitespace-nowrap text-right">
                      {(() => {
                        // Istilah user 19 Nov: dikoreksi di Smart = "Masuk antrian";
                        // sudah tersimpan di APKT = "Sudah dikoreksi".
                        const kor = koreksiMap.get(String(row.no_laporan ?? ""));
                        const diApkt = Boolean(kor?.apkt_masuk_at);
                        // Semua kategori: koreksi massal & antrean juga ikut chip.
                        const st = statusKoreksi(row, kor, aturan);
                        if (st?.status === "tidak") {
                          return (
                            <button
                              onClick={() => setSelectedRow(row)}
                              className="inline-flex items-center h-7 px-2 rounded-lg text-[11px] font-semibold bg-surface text-ink-muted hover:text-ink transition-colors"
                              title={st.alasan ?? ""}
                            >
                              Tidak perlu koreksi
                            </button>
                          );
                        }
                        return (
                          <button
                            onClick={() => setSelectedRow(row)}
                            className={`inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[11px] font-semibold transition-colors ${
                              diApkt
                                ? "bg-green-50 text-green-700 border border-green-200 hover:bg-green-100"
                                : kor
                                  ? "bg-attention-tint text-attention border border-attention/25 hover:brightness-95"
                                  : "bg-navy-600 text-white hover:bg-navy-500"
                            }`}
                          >
                            {diApkt ? (
                              <>
                                <BadgeCheck size={11} /> Sudah dikoreksi
                              </>
                            ) : kor ? (
                              <>
                                <ClipboardList size={11} /> Masuk antrian
                              </>
                            ) : (
                              <>
                                <Clock size={11} /> Koreksi
                              </>
                            )}
                          </button>
                        );
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Paginasi
            total={filtered.length}
            halaman={halamanAman}
            perHalaman={PER_HALAMAN}
            onGanti={setHalaman}
            satuan="laporan"
          />
        </div>
      ) : (
        !loading && (
          <div className={`${CARD} py-16 flex flex-col items-center gap-3 text-ink-muted`}>
            <Zap className="w-10 h-10 opacity-30" />
            <p className="text-sm font-medium">
              Belum ada data tersimpan untuk rentang ini
            </p>
            <p className="text-xs opacity-70">
              Unduh Excel dari APKT, lalu unggah di kotak &quot;Impor Data APKT&quot; di atas
            </p>
          </div>
        )
      )}
      </>
      )}

      {selectedRow && (
        <KoreksiModal
          row={selectedRow}
          existing={
            koreksiMap.get(String(selectedRow.no_laporan ?? "")) ?? null
          }
          token={tokenApkt}
          onClose={() => setSelectedRow(null)}
          onSaved={loadKoreksi}
        />
      )}
    </div>
  );
}
