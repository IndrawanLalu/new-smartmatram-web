"use client";

import { useState, useMemo } from "react";
import {
  Ban, ClipboardList, Download, Loader2, Search, FilePlus2, RefreshCw, CheckCircle2,
  ListPlus, ChevronDown, TriangleAlert,
} from "lucide-react";
import { canManageSettings, UNITS, type CurrentUser } from "@/lib/roles";
import StatTile from "@/app/admin/_components/StatTile";
import BatalkanModal from "@/app/admin/_components/BatalkanModal";
import RencanaGardu from "@/app/admin/_components/RencanaGardu";
import { ketSusulan, ketTunggakan } from "@/lib/woTunggakan";
import { useWoPengukuran, type BarisLalu, type BarisWo } from "../_hooks/useWoPengukuran";
import { useWoPengukuranSettings } from "../_hooks/useWoPengukuranSettings";
import { usePratinjauWo, type BarisPratinjau } from "../_hooks/usePratinjauWo";
import { tanggalWo } from "../_lib/kandidatWo";
import { RENCANA_PENGUKURAN } from "../_lib/rencanaJenis";
import { downloadWoPengukuranXlsx } from "../_utils/woPengukuranXlsx";
import TabelWoPengukuran, { type BarisTampil } from "./TabelWoPengukuran";
import WoSettingsPanel from "./WoSettingsPanel";
import TerbitWoModal, { type RencanaUlp } from "./TerbitWoModal";
import PengingatWoModal from "./PengingatWoModal";

// ── Konstanta ─────────────────────────────────────────────────────────────────

const BULAN = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

const SARINGAN = [
  { nilai: "", label: "Semua status" },
  // Permintaan user 1 Des 2026: WO bulan ini + tunggakan yang belum tuntas
  // (aturan Rekap Kinerja), supaya admin tahu sisa pekerjaan bulan ini.
  { nilai: "belum_tuntas", label: "Belum dikerjakan bulan ini" },
  { nilai: "belum", label: "Belum diukur" },
  { nilai: "selesai", label: "Sudah diukur" },
] as const;

type Saringan = (typeof SARINGAN)[number]["nilai"];

const INPUT =
  "h-9 border border-line rounded-lg px-3 text-sm text-ink bg-white focus:outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-500/15";

/** YYYY-MM-DD → DD-MM-YYYY. */
function fmtTanggal(v: string): string {
  const [y, m, d] = v.slice(0, 10).split("-");
  return `${d}-${m}-${y}`;
}

// ── Pemetaan ke bentuk tabel ──────────────────────────────────────────────────

const dariWo = (r: BarisWo): BarisTampil => ({
  kode_gardu: r.kode_gardu,
  ulp: r.ulp,
  nama: r.nama,
  alamat: r.alamat,
  penyulang: r.penyulang,
  kva_master: r.kva_master,
  alasan: r.alasan,
  tgl_ukur_terakhir: r.tgl_ukur_terakhir,
  umur_bulan: r.umur_bulan,
  tgl_wo: r.tgl_wo,
  tgl_realisasi: r.tgl_realisasi,
  petugas_nama: r.petugas_nama,
  id: r.id,
  dikerjakan: !!r.pengukuran_id,
  tuntas: r.terealisasi,
});

/** Tunggakan WO bulan lalu: realisasinya pengukuran susulan; tidak bisa dikeluarkan dari sini. */
const dariLalu = (r: BarisLalu, acuan: { tahun: number; bulan: number }, diWoIni: boolean): BarisTampil => {
  // Beban sudah diukur di bulan WO-nya, tegangan ujung menyusul bulan ini
  // (keputusan user 18 Nov 2026; kata yang sama dengan HP).
  if (r.pengukuran_id) {
    return {
      ...dariWo(r),
      id: undefined,
      dikerjakan: true,
      tuntas: r.terealisasi,
      lalu: `Beban sudah diukur ${BULAN[r.bulan - 1]} — tinggal tegangan ujung`,
    };
  }
  return {
    ...dariWo(r),
    tgl_realisasi: r.tgl_susulan,
    petugas_nama: r.susulan_petugas,
    id: undefined,
    dikerjakan: true,
    tuntas: r.susulan_terealisasi,
    lalu: ketTunggakan(r.tgl_wo, acuan, !!r.tgl_susulan, diWoIni),
  };
};

/** Calon isi WO (pratinjau server) belum punya tanggal WO maupun realisasi —
 *  itu yang membedakannya dari baris yang sudah terbit. */
const dariPratinjau = (k: BarisPratinjau): BarisTampil => ({
  kode_gardu: k.kode_gardu,
  ulp: k.ulp,
  nama: k.nama,
  alamat: k.alamat,
  penyulang: k.penyulang,
  kva_master: k.kva_master,
  alasan: k.alasan,
  tgl_ukur_terakhir: k.tgl_ukur_terakhir,
  umur_bulan: k.umur_bulan,
  tgl_wo: null,
  tgl_realisasi: null,
  petugas_nama: null,
});

// ── Komponen ──────────────────────────────────────────────────────────────────

interface WoPengukuranTabProps {
  user: CurrentUser;
  /** "" = semua ULP (hanya mungkin untuk UP3). */
  ulp: string;
  /** Bulan WO yang dibuka pertama kali (YYYY-MM) — sesudah Susun WO. */
  bulanAwal?: string;
}

export default function WoPengukuranTab({ user, ulp, bulanAwal }: WoPengukuranTabProps) {
  const sekarang = new Date();
  const [tahun, setTahun] = useState(bulanAwal ? Number(bulanAwal.slice(0, 4)) : sekarang.getFullYear());
  const [bulan, setBulan] = useState(bulanAwal ? Number(bulanAwal.slice(5, 7)) : sekarang.getMonth() + 1);
  const [cari, setCari] = useState("");
  const [saring, setSaring] = useState<Saringan>("");
  const [bukaLuarWo, setBukaLuarWo] = useState(false);
  const [terbitBuka, setTerbitBuka] = useState(false);
  const [pengingatUlp, setPengingatUlp] = useState<string | null>(null);
  const [pesan, setPesan] = useState<{ ok: boolean; teks: string } | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [pilih, setPilih] = useState<Set<string>>(new Set());
  const [keluarkan, setKeluarkan] = useState(false);
  const [batalWo, setBatalWo] = useState<{ id: string; ulp: string; jumlah: number } | null>(null);
  const oleh = user.name ?? user.email ?? "";
  const bolehKelola = canManageSettings(user.role);
  const ubahPilih = (id: string[], aktif: boolean) =>
    setPilih((p) => {
      const n = new Set(p);
      for (const x of id) {
        if (aktif) n.add(x);
        else n.delete(x);
      }
      return n;
    });

  const {
    settings, ulpKey, loading: loadingSettings, saving, savedAt, simpan, reset,
  } = useWoPengukuranSettings(ulp);

  const {
    headers, rows, tunggakan, susulan, luarWo, loading, error, unit, terbitkan, tambahPengingat, batalkan, keluarkan: keluarkanWo, refresh,
  } = useWoPengukuran(user, ulp, tahun, bulan);

  /** ULP yang dikelola layar ini: satu, atau keempatnya untuk UP3 "Semua". */
  const daftarUlp = useMemo(() => (unit ? [unit] : UNITS.map((u) => u.value as string)), [unit]);
  const pratinjau = usePratinjauWo(daftarUlp, tahun, bulan);

  const tglWo = tanggalWo(tahun, bulan);

  // ── Pratinjau dari database ─────────────────────────────────────────────────

  /** ULP yang WO-nya bisa diterbitkan sekarang (atau WO tempelan yang belum disusun). */
  const rencanaTerbit = useMemo<RencanaUlp[]>(
    () =>
      daftarUlp
        .map((u) => {
          const b = pratinjau.perUlp.get(u) ?? [];
          return { ulp: u, wo: b.filter((x) => x.kelompok === "wo"), pengingat: b.filter((x) => x.kelompok === "pengingat") };
        })
        .filter((r) => r.wo.length > 0),
    [daftarUlp, pratinjau.perUlp],
  );

  const akanDiterbitkan = useMemo(() => rencanaTerbit.reduce((s, r) => s + r.wo.length, 0), [rencanaTerbit]);

  /** Gardu yang sudah masuk waktu ukur menurut Pengaturan WO (belum di WO terbit). */
  const masukWaktu = useMemo(() => {
    let n = 0;
    for (const b of pratinjau.perUlp.values()) n += b.filter((x) => x.masuk_waktu).length;
    return n;
  }, [pratinjau.perUlp]);

  /** Pengingat sesudah terbit: per ULP yang WO-nya sudah ada. */
  const pengingatTerbit = useMemo(
    () =>
      headers
        .map((h) => ({ ulp: h.ulp, baris: (pratinjau.perUlp.get(h.ulp) ?? []).filter((x) => x.kelompok === "pengingat") }))
        .filter((p) => p.baris.length > 0 && !rencanaTerbit.some((r) => r.ulp === p.ulp)),
    [headers, pratinjau.perUlp, rencanaTerbit],
  );

  const muatSemua = () => {
    refresh();
    void pratinjau.muat();
  };

  // ── Baris tabel ─────────────────────────────────────────────────────────────

  const semuaBaris = useMemo<BarisTampil[]>(() => {
    const kunci = (r: { kode_gardu: string; ulp: string }) => `${r.kode_gardu.toUpperCase()}|${r.ulp.toUpperCase()}`;
    const diWoIni = new Set(rows.map(kunci));
    return [
      ...rows.map((r) => {
        const s = susulan.get(r.id);
        return { ...dariWo(r), susulan: s ? ketSusulan(s, r.tahun) : null };
      }),
      ...tunggakan.map((r) => dariLalu(r, { tahun, bulan }, diWoIni.has(kunci(r)))),
      ...rencanaTerbit.flatMap((r) => r.wo.map(dariPratinjau)),
    ];
  }, [rows, tunggakan, susulan, rencanaTerbit, tahun, bulan]);

  const barisTampil = useMemo(() => {
    let data = semuaBaris;
    if (saring === "belum_tuntas") data = data.filter((d) => d.tuntas === false);
    else if (saring === "belum") data = data.filter((d) => !d.tgl_realisasi);
    else if (saring === "selesai") data = data.filter((d) => d.tgl_realisasi);

    if (cari.trim()) {
      const q = cari.trim().toLowerCase();
      data = data.filter(
        (d) =>
          d.kode_gardu.toLowerCase().includes(q) ||
          d.nama?.toLowerCase().includes(q) ||
          d.alamat?.toLowerCase().includes(q) ||
          d.penyulang?.toLowerCase().includes(q),
      );
    }
    return data;
  }, [semuaBaris, saring, cari]);

  const terealisasi = useMemo(() => rows.filter((r) => r.terealisasi).length, [rows]);
  /** Sisa pekerjaan bulan ini: WO bulan ini + tunggakan yang belum tuntas. */
  const belumTuntas = useMemo(
    () => semuaBaris.reduce((n, d) => (d.tuntas === false ? { ...n, [d.lalu ? "lalu" : "wo"]: n[d.lalu ? "lalu" : "wo"] + 1 } : n), { wo: 0, lalu: 0 }),
    [semuaBaris],
  );
  const persenRealisasi = rows.length > 0 ? Math.round((terealisasi / rows.length) * 100) : 0;

  // ── Aksi ────────────────────────────────────────────────────────────────────

  const namaPeriode = `${BULAN[bulan - 1]} ${tahun}`;

  /** Batalkan WO (bukan hapus — teknisaplikasi.md butir 12). Hanya selama belum ada yang diukur. */
  const jalankanBatalWo = async (alasan: string) => {
    if (!batalWo) return false;
    setSibuk(true);
    setPesan(null);
    const gagal = await batalkan(batalWo.id, alasan, oleh);
    setSibuk(false);
    void pratinjau.muat();
    setPesan(
      gagal
        ? { ok: false, teks: `Gagal membatalkan WO: ${gagal}` }
        : { ok: true, teks: `WO ${batalWo.ulp} ${namaPeriode} dibatalkan — bulan ini bisa diterbitkan ulang.` },
    );
    return !gagal;
  };

  const dipilih = rows.filter((r) => pilih.has(r.id) && !r.pengukuran_id);
  const jalankanKeluarkan = async (alasan: string) => {
    try {
      const h = await keluarkanWo(dipilih.map((r) => r.id), alasan, oleh);
      setPesan({
        ok: h.dilewati.length === 0,
        teks:
          `${h.keluar} gardu dikeluarkan dari WO.` +
          (h.dilewati.length ? ` Dilewati: ${h.dilewati.map((d) => `${d.objek} (${d.sebab})`).join(", ")}.` : ""),
      });
      setPilih(new Set());
      return true;
    } catch (e) {
      setPesan({ ok: false, teks: e instanceof Error ? e.message : "Gagal mengeluarkan gardu." });
      return false;
    }
  };

  const unduh = () => {
    const namaUlp = ulp || (headers.length === 1 ? headers[0].ulp : "Semua ULP");
    // Lembar WO = WO bulan ini saja; tunggakan ada di lembar bulan WO-nya.
    const lembar = barisTampil.filter((b) => !b.lalu);
    downloadWoPengukuranXlsx(
      lembar,
      {
        periode: namaPeriode,
        ulp: namaUlp,
        tglWo: headers.length > 0 ? tglWo : null,
        total: lembar.length,
        terealisasi: lembar.filter((b) => b.tgl_realisasi).length,
      },
      `wo-pengukuran-${namaUlp.toLowerCase().replace(/\s+/g, "-")}-${tahun}-${String(bulan).padStart(2, "0")}.xlsx`,
    );
  };

  const memuat = loading || pratinjau.loading || loadingSettings;
  const galat = error ?? pratinjau.error;

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-4">
      {/* ── Periode & aksi ── */}
      <div className="bg-white rounded-2xl border border-line shadow-card p-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <ClipboardList size={16} className="text-navy-600 shrink-0" />
          <span className="text-sm font-semibold text-ink">Periode</span>
        </div>

        <select value={bulan} onChange={(e) => setBulan(Number(e.target.value))} className={INPUT}>
          {BULAN.map((b, i) => (
            <option key={b} value={i + 1}>{b}</option>
          ))}
        </select>

        <select value={tahun} onChange={(e) => setTahun(Number(e.target.value))} className={INPUT}>
          {[sekarang.getFullYear() - 1, sekarang.getFullYear(), sekarang.getFullYear() + 1].map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>

        <span className="text-xs text-ink-muted">
          Tanggal WO: <b className="text-ink-soft">1 {namaPeriode}</b>
        </span>

        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={muatSemua}
            disabled={memuat}
            className="flex items-center gap-1.5 h-9 px-3 rounded-lg border border-line text-sm text-ink-soft hover:text-ink hover:bg-surface transition-colors disabled:opacity-50"
          >
            <RefreshCw size={14} className={memuat ? "animate-spin" : ""} />
            Muat Ulang
          </button>
          <button
            onClick={unduh}
            disabled={barisTampil.length === 0}
            className="flex items-center gap-1.5 h-9 px-3 rounded-lg border border-line text-sm text-ink-soft hover:text-ink hover:bg-surface transition-colors disabled:opacity-40"
          >
            <Download size={14} />
            Unduh Excel
          </button>
          {akanDiterbitkan > 0 && bolehKelola && (
            <button
              onClick={() => setTerbitBuka(true)}
              disabled={sibuk || memuat}
              className="flex items-center gap-2 h-9 px-4 rounded-lg bg-navy-600 text-white text-sm font-semibold hover:bg-navy-500 transition-colors disabled:opacity-50"
            >
              {sibuk ? <Loader2 size={14} className="animate-spin" /> : <FilePlus2 size={14} />}
              WO-kan {akanDiterbitkan} gardu di {BULAN[bulan - 1]}
            </button>
          )}
        </div>
      </div>

      {/* ── Pengaturan ── */}
      {canManageSettings(user.role) && (
        <WoSettingsPanel
          settings={settings}
          ulpKey={ulpKey}
          saving={saving}
          savedAt={savedAt}
          // Pratinjau disusun database dari pengaturan yang TERSIMPAN, jadi
          // setelah simpan harus ditarik ulang — tanpa ini jumlahnya basi sampai reload.
          onSave={async (patch) => {
            const ok = await simpan(patch);
            if (ok) void pratinjau.muat();
            return ok;
          }}
          onReset={async () => {
            const ok = await reset();
            if (ok) void pratinjau.muat();
            return ok;
          }}
        />
      )}

      {/* ── Rencana Pengukuran (dasar WO; keputusan user 5 Okt 2026) ── */}
      <RencanaGardu
        jenis={RENCANA_PENGUKURAN}
        keterangan="ULP menandai bulan pengukuran tiap gardu di templat Excel sebagai dasar. WO bulan yang ada rencananya = rencana + sisa bulan lalu; tanpa rencana, sistem menyusun dari Pengaturan WO. Gardu yang sudah masuk waktu ukur di luar rencana tetap diingatkan."
        daftar={daftarUlp}
        oleh={oleh}
        bolehKelola={bolehKelola}
      />

      {/* ── Pengingat sesudah terbit ── */}
      {!memuat && pengingatTerbit.map((p) => (
        <div key={p.ulp} className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex flex-wrap items-center gap-3 text-sm">
          <TriangleAlert size={16} className="text-amber-600 shrink-0" />
          <span className="text-amber-900">
            <b>{p.baris.length} gardu sudah masuk waktu ukur</b> tidak ada di WO {p.ulp} {namaPeriode}.
          </span>
          <button
            onClick={() => setPengingatUlp(p.ulp)}
            className="ml-auto inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-amber-300 bg-white text-xs font-semibold text-amber-900 hover:bg-amber-100"
          >
            <ListPlus size={13} /> Lihat & tambahkan ke WO
          </button>
        </div>
      ))}

      {/* ── Pesan hasil aksi ── */}
      {pesan && (
        <div
          className={`rounded-xl border p-3 text-sm flex items-start gap-2 ${
            pesan.ok
              ? "bg-green-50 border-green-200 text-green-800"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          {pesan.ok && <CheckCircle2 size={16} className="shrink-0 mt-0.5" />}
          <span className="min-w-0">{pesan.teks}</span>
          <button onClick={() => setPesan(null)} className="ml-auto shrink-0 text-xs underline opacity-70">
            tutup
          </button>
        </div>
      )}

      {galat && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-600 text-sm">
          Gagal memuat data: {galat}
        </div>
      )}

      {/* ── Ringkasan ── */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <StatTile
          label="Sudah masuk waktu ukur"
          value={memuat ? "—" : masukWaktu}
          tone="attention"
          hint={headers.length > 0 ? "belum masuk WO terbit" : "menurut Pengaturan WO"}
        />
        <StatTile
          label="Akan di-WO"
          value={memuat ? "—" : akanDiterbitkan}
          tone="navy"
          hint={akanDiterbitkan > 0 ? "belum diterbitkan" : "sudah terbit semua"}
        />
        <StatTile
          label="Sudah di-WO"
          value={memuat ? "—" : rows.length}
          tone="accent"
          hint={headers.length > 0 ? `${headers.length} WO terbit` : "belum ada WO"}
        />
        <StatTile
          label="Realisasi"
          value={memuat ? "—" : `${terealisasi}/${rows.length}`}
          tone="green"
          hint={`${persenRealisasi}% terukur`}
        />
        <StatTile
          label="Di Luar WO"
          value={memuat ? "—" : luarWo.length}
          tone="navy"
          hint="gardu diukur tanpa masuk WO"
        />
      </div>

      {/* ── Rincian di luar WO ── */}
      {/* Mengukur di luar WO diperbolehkan — daftar ini ada supaya kerjanya
          tetap terlihat, bukan sebagai teguran. */}
      {!memuat && luarWo.length > 0 && (
        <div className="bg-white rounded-2xl border border-line shadow-card overflow-hidden">
          <button
            type="button"
            onClick={() => setBukaLuarWo((v) => !v)}
            className="w-full flex items-center gap-2.5 px-4 py-3 hover:bg-surface transition-colors"
          >
            <ListPlus size={15} className="text-navy-600 shrink-0" />
            <span className="text-sm font-semibold text-ink">
              {luarWo.length} gardu diukur di luar WO {namaPeriode}
            </span>
            <ChevronDown
              size={16}
              className={`ml-auto text-ink-muted transition-transform ${bukaLuarWo ? "rotate-180" : ""}`}
            />
          </button>

          {bukaLuarWo && (
            <div className="border-t border-line max-h-64 overflow-y-auto">
              <table className="w-full">
                <tbody className="divide-y divide-line">
                  {luarWo.map((g) => (
                    <tr key={`${g.ulp}|${g.kode_gardu}`} className="text-sm">
                      <td className="px-4 py-2 font-semibold text-ink whitespace-nowrap">{g.kode_gardu}</td>
                      {!ulp && <td className="px-3 py-2 text-ink-soft whitespace-nowrap">{g.ulp}</td>}
                      <td className="px-3 py-2 text-ink-soft whitespace-nowrap tabular-nums">
                        {fmtTanggal(g.tanggal)}
                      </td>
                      <td className="px-4 py-2 text-ink-soft truncate">{g.petugas_nama ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── WO yang sudah terbit ── */}
      {headers.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-ink-muted">WO terbit:</span>
          {headers.map((h) => {
            const jumlah = rows.filter((r) => r.wo_id === h.id).length;
            const diukur = rows.filter((r) => r.wo_id === h.id && r.pengukuran_id).length;
            return (
              <span
                key={h.id}
                className="inline-flex items-center gap-2 h-8 pl-3 pr-1.5 rounded-full border border-line bg-white text-xs text-ink-soft"
              >
                <b className="text-ink">{h.ulp}</b>
                <span>{jumlah} gardu</span>
                {h.kriteria?.sumber === "rencana" && <span className="text-navy-600">dari rencana</span>}
                {h.kriteria?.otomatis && <span className="text-ink-muted">· terbit otomatis</span>}
                {bolehKelola && (
                  <button
                    onClick={() => setBatalWo({ id: h.id, ulp: h.ulp, jumlah })}
                    disabled={sibuk || diukur > 0}
                    title={diukur > 0 ? `${diukur} gardu sudah diukur — WO tidak bisa dibatalkan` : `Batalkan WO ${h.ulp}`}
                    className="h-6 px-2 rounded-full text-[11px] font-semibold text-red-700 hover:bg-red-50 transition-colors disabled:opacity-40 disabled:hover:bg-transparent"
                  >
                    Batalkan WO
                  </button>
                )}
              </span>
            );
          })}
        </div>
      )}

      {/* ── Saringan ── */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
          <input
            value={cari}
            onChange={(e) => setCari(e.target.value)}
            placeholder="Cari kode, nama, alamat, penyulang…"
            className={`${INPUT} pl-9 w-72`}
          />
        </div>
        <select value={saring} onChange={(e) => setSaring(e.target.value as Saringan)} className={INPUT}>
          {SARINGAN.map((s) => (
            <option key={s.nilai} value={s.nilai}>
              {s.label}{s.nilai === "belum_tuntas" ? ` (${belumTuntas.wo + belumTuntas.lalu})` : ""}
            </option>
          ))}
        </select>
        <span className="text-xs text-ink-muted">
          {barisTampil.length} dari {semuaBaris.length} baris
          {tunggakan.length > 0 && ` · ${rows.length} WO ${BULAN[bulan - 1]} + ${tunggakan.length} tunggakan`}
          {belumTuntas.wo + belumTuntas.lalu > 0 && (
            <> · <b className="text-amber-700">{belumTuntas.wo + belumTuntas.lalu} belum dikerjakan</b> ({belumTuntas.wo} WO bulan ini, {belumTuntas.lalu} tunggakan)</>
          )}
        </span>
      </div>

      {/* ── Tabel ── */}
      {memuat ? (
        <div className="bg-white rounded-2xl border border-line shadow-card p-10 text-center">
          <Loader2 size={22} className="mx-auto animate-spin text-navy-600 mb-2" />
          <p className="text-sm text-ink-soft">Memuat data WO…</p>
        </div>
      ) : (
        <>
          {dipilih.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-navy-200 bg-navy-50/60 px-4 py-2.5 text-sm">
              <span className="text-ink"><b className="tabular-nums">{dipilih.length}</b> gardu dipilih</span>
              <button onClick={() => setPilih(new Set())} className="text-xs text-ink-soft hover:text-ink">Batal pilih</button>
              <button
                onClick={() => setKeluarkan(true)}
                className="ml-auto inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-line bg-white text-sm font-medium text-red-700 hover:bg-surface"
              >
                <Ban size={14} /> Keluarkan dari WO ({dipilih.length})
              </button>
            </div>
          )}
          <TabelWoPengukuran
            rows={barisTampil}
            tampilkanUlp={!ulp}
            pilih={bolehKelola ? pilih : undefined}
            onPilih={bolehKelola ? ubahPilih : undefined}
          />
        </>
      )}

      {keluarkan && (
        <BatalkanModal
          judul={`Keluarkan ${dipilih.length} gardu dari WO?`}
          keterangan="Gardu keluar dari WO dan dari HP petugas ukur, dan tidak dihitung di rekap. Barisnya tersimpan di arsip pembatalan beserta alasannya. Yang ternyata sudah diukur dilewati."
          labelTombol="Keluarkan"
          onTutup={() => setKeluarkan(false)}
          onBatalkan={jalankanKeluarkan}
        />
      )}
      {batalWo && (
        <BatalkanModal
          judul={`Batalkan WO ${batalWo.ulp} ${namaPeriode}?`}
          keterangan={`${batalWo.jumlah} gardu hilang dari WO di HP petugas dan tidak dihitung di rekap. WO beserta alasannya tersimpan di arsip pembatalan, dan bulan ini bisa diterbitkan ulang.`}
          labelTombol="Batalkan WO"
          onTutup={() => setBatalWo(null)}
          onBatalkan={jalankanBatalWo}
        />
      )}

      {terbitBuka && (
        <TerbitWoModal
          periode={namaPeriode}
          rencana={rencanaTerbit}
          onTerbit={terbitkan}
          onTutup={() => setTerbitBuka(false)}
          onSelesai={muatSemua}
        />
      )}
      {pengingatUlp && (
        <PengingatWoModal
          ulp={pengingatUlp}
          periode={namaPeriode}
          baris={pengingatTerbit.find((p) => p.ulp === pengingatUlp)?.baris ?? []}
          onTambah={async (kode) => {
            const n = await tambahPengingat(pengingatUlp, kode);
            void pratinjau.muat();
            return n;
          }}
          onTutup={() => setPengingatUlp(null)}
        />
      )}
    </div>
  );
}
