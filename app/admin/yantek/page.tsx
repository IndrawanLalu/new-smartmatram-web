"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import {
  Wrench, Users, List, CalendarDays, Loader2, Download, TriangleAlert, Timer,
  Trophy, Terminal, FileJson,
} from "lucide-react";
import { useCurrentUser } from "@/app/admin/_context/UserContext";
import { canManageSettings, canSeeAllUnits } from "@/lib/roles";
import { BTN_GHOST, CARD, CHIP, CHIP_OFF, CHIP_ON, EYEBROW } from "@/app/admin/_ui";
import {
  buildDurasiPerPetugas, buildStats, durasiSah, extractPrefix, hariDalamBulan,
  jumlahHariBerdata, median, medianPerHari, MONTHS_ID, p0PerPetugas, POSKO_MAP, toDateStr,
  type DateSummary, type P0Row, type Tab, type YantekRow,
} from "./_lib/yantek";
import { useYantekSla } from "./_hooks/useYantekSla";
import RekapTab from "./_components/RekapTab";
import SlaTab from "./_components/SlaTab";
import JuaraTab from "./_components/JuaraTab";
import LowRatingTab from "./_components/LowRatingTab";
import DetailTable from "./_components/DetailTable";
import DatabaseTab from "./_components/DatabaseTab";
import AmbilDataTab from "./_components/AmbilDataTab";
import SlaSettingsModal from "./_components/SlaSettingsModal";
import IsiKepala from "@/app/admin/_kit/IsiKepala";
import TabPil from "@/app/admin/_kit/TabPil";
import IsiTopbar from "@/app/admin/_kit/IsiTopbar";
import { PilihField } from "@/app/admin/_kit/Field";

/** "2026-05" → "2026-04". Dipakai untuk garis pembanding di tab SLA. */
function bulanSebelumnya(key: string): string {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Jawaban API yang gagal dilempar sebagai galat berpesan, bukan dibaca
 *  seolah data (`{ error }` tidak punya `rows`). */
async function bacaJson(res: Response): Promise<unknown> {
  const j = await res.json().catch(() => null);
  if (!res.ok) throw new Error((j as { error?: string } | null)?.error ?? `Server menjawab ${res.status}`);
  return j;
}

export default function YantekPage() {
  const user = useCurrentUser();

  const [dates, setDates] = useState<DateSummary[]>([]);
  const [rowCache, setRowCache] = useState<Record<string, YantekRow[]>>({});
  /** Penugasan Khusus (P0) per bulan "YYYY-MM" — dimuat bersama bulan WO gangguan. */
  const [p0Cache, setP0Cache] = useState<Record<string, P0Row[]>>({});
  const [filterYear, setFilterYear] = useState("");
  const [filterMonth, setFilterMonth] = useState("");
  const [filterPosko, setFilterPosko] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("juara");
  const [loading, setLoading] = useState(true);
  /** Data gagal dimuat — BUKAN "belum ada data" (teknisaplikasi.md butir 6). */
  const [galatMuat, setGalatMuat] = useState<string | null>(null);
  const [nonceMuat, setNonceMuat] = useState(0);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [aturSla, setAturSla] = useState(false);

  /** ULP efektif untuk ambang SLA — mengikuti filter posko kalau dipilih,
   *  kalau tidak jatuh ke unit user (UP3 tanpa filter = ambang 'ALL'). */
  const ulpAktif = useMemo(() => {
    if (filterPosko) return POSKO_MAP.find((p) => p.kode === filterPosko)?.ulp ?? null;
    return canSeeAllUnits(user.role) ? null : user.unit;
  }, [filterPosko, user]);

  const { sla, rows: slaRows, saving: slaSaving, simpan: simpanSla } = useYantekSla(ulpAktif);

  // ── Muat data ─────────────────────────────────────────────────────────────

  // ── PER BULAN, bukan seluruh data (24 Sep 2026) ──────────────────────────
  // Dulu halaman ini menarik `?all=true` — seluruh data sepanjang masa — di
  // setiap kunjungan: 20 MB saat lima bulan terisi, dan tumbuh ±145 MB per
  // tahun kalau sebulan 10.000 WO. Sekarang yang dimuat hanya bulan yang
  // dibutuhkan filter, dan disimpan di cache selama halaman terbuka.
  const [bulanTermuat, setBulanTermuat] = useState<Set<string>>(new Set());


  const refreshDates = useCallback(async () => {
    const res = await fetch("/api/yantek");
    const data = (await bacaJson(res)) as DateSummary[];
    setDates(data);
    return data;
  }, []);

  useEffect(() => {
    async function init() {
      setLoading(true);
      setGalatMuat(null);
      try {
        const dateList = await refreshDates();
        if (dateList.length > 0) {
          const latestDate = dateList.map((d) => d.date).sort().pop()!;
          const [y, m] = latestDate.split("-");
          setFilterYear(y);
          setFilterMonth(m);
        } else {
          // Belum ada apa-apa untuk dilihat — langsung antar ke cara mengisinya.
          setTab("ambil");
        }
      } catch (e) {
        setGalatMuat(e instanceof Error ? e.message : "Data yantek gagal dimuat");
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [refreshDates, nonceMuat]);

  /** Bulan yang dibutuhkan tampilan: bulan terpilih + bulan sebelumnya (garis
   *  pembanding SLA), atau semua bulan tahun itu kalau "Semua Bulan". */
  const bulanPerlu = useMemo(() => {
    if (!filterYear) return [];
    if (filterMonth) {
      const kini = `${filterYear}-${filterMonth}`;
      return [kini, bulanSebelumnya(kini)];
    }
    return [...new Set(dates.filter((d) => d.date.startsWith(filterYear)).map((d) => d.date.slice(0, 7)))];
  }, [filterYear, filterMonth, dates]);

  const bulanKurang = useMemo(
    () => bulanPerlu.filter((b) => !bulanTermuat.has(b)).sort().join(","),
    [bulanPerlu, bulanTermuat],
  );

  // "Sedang memuat bulan" DITURUNKAN, bukan disimpan: masih ada bulan yang
  // dibutuhkan tapi belum ada di cache. State terpisah akan menyala terus
  // kalau bulan yang dipilih ternyata sudah termuat.
  const memuatBulan = bulanKurang !== "" && !galatMuat;

  useEffect(() => {
    if (!bulanKurang) return;
    let hidup = true;
    const daftar = bulanKurang.split(",");
    Promise.all(
      daftar.map(async (b) => {
        const [res, resP0] = await Promise.all([fetch(`/api/yantek?month=${b}`), fetch(`/api/yantek?month=${b}&jenis=khusus`)]);
        const p0 = ((await bacaJson(resP0)) as { rows: P0Row[] }).rows;
        return { ...((await bacaJson(res)) as { rows: YantekRow[] }), bulan: b, p0 };
      }),
    ).then(
      (hasil) => {
        if (!hidup) return;
        setP0Cache((p) => ({ ...p, ...Object.fromEntries(hasil.map((h) => [h.bulan, h.p0])) }));
        const grouped: Record<string, YantekRow[]> = {};
        for (const row of hasil.flatMap((h) => h.rows)) {
          const d = row.waktu_lapor ? toDateStr(row.waktu_lapor) : "unknown";
          (grouped[d] ??= []).push(row);
        }
        setRowCache((p) => ({ ...p, ...grouped }));
        setBulanTermuat((p) => new Set([...p, ...daftar]));
      },
      (e: Error) => {
        if (!hidup) return;
        setGalatMuat(e.message);
      },
    );
    return () => { hidup = false; };
    // nonceMuat: tombol "Muat ulang" harus mencoba lagi bulan yang gagal.
  }, [bulanKurang, nonceMuat]);

  // ── Turunan ───────────────────────────────────────────────────────────────

  const availableYears = useMemo(
    () => [...new Set(dates.map((d) => d.date.slice(0, 4)))].sort().reverse(),
    [dates],
  );

  const availableMonths = useMemo(
    () => [...new Set(
      dates.filter((d) => !filterYear || d.date.startsWith(filterYear)).map((d) => d.date.slice(5, 7)),
    )].sort(),
    [dates, filterYear],
  );

  const activeRows = useMemo(() => {
    const allRows = dates.flatMap((d) => rowCache[d.date] ?? []);
    return allRows.filter((row) => {
      if (!row.waktu_lapor) return true;
      const d = toDateStr(row.waktu_lapor);
      if (filterYear && !d.startsWith(filterYear)) return false;
      if (filterMonth && d.slice(5, 7) !== filterMonth) return false;
      return true;
    });
  }, [dates, rowCache, filterYear, filterMonth]);

  const cocokPosko = useCallback(
    (row: YantekRow) => !filterPosko || extractPrefix(row.personil_yantek ?? "") === filterPosko,
    [filterPosko],
  );

  const poskoRows = useMemo(() => activeRows.filter(cocokPosko), [activeRows, cocokPosko]);

  /** P0 per nama petugas pada periode & posko yang sama dengan WO gangguan.
   *  Hanya ditampilkan untuk petugas yang ada di WO gangguan (keputusan user 2 Des). */
  const p0Petugas = useMemo(() => {
    // Periode terpilih saja — cache juga memuat bulan pembanding SLA.
    const baris = Object.values(p0Cache).flat().filter((r) => {
      const t = r.waktu_catat ? toDateStr(r.waktu_catat) : "";
      return (!filterYear || t.startsWith(filterYear)) && (!filterMonth || t.slice(5, 7) === filterMonth)
        && (!filterPosko || extractPrefix(r.personil_yantek ?? "") === filterPosko);
    });
    return p0PerPetugas(baris);
  }, [p0Cache, filterYear, filterMonth, filterPosko]);

  /** Baris bulan sebelumnya, filter posko sama — hanya untuk garis pembanding. */
  const bulanKey = filterYear && filterMonth ? `${filterYear}-${filterMonth}` : "";
  const rowsBulanLalu = useMemo(() => {
    if (!bulanKey) return [];
    const prev = bulanSebelumnya(bulanKey);
    return dates
      .filter((d) => d.date.startsWith(prev))
      .flatMap((d) => rowCache[d.date] ?? [])
      .filter(cocokPosko);
  }, [bulanKey, dates, rowCache, cocokPosko]);

  const poskoCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const row of activeRows) {
      const kode = extractPrefix(row.personil_yantek ?? "");
      counts[kode] = (counts[kode] ?? 0) + 1;
    }
    return counts;
  }, [activeRows]);

  const lowRatingRows = useMemo(
    () => poskoRows.filter((r) => r.rating === 1 || r.rating === 2),
    [poskoRows],
  );

  const stats = useMemo(() => buildStats(poskoRows), [poskoRows]);

  const grandTotal = useMemo(() => {
    const totalWO = stats.reduce((a, s) => a + s.totalWO, 0);
    const rTotals = [0, 1, 2, 3, 4, 5].map((i) => stats.reduce((a, s) => a + s.r[i], 0));
    const adaRating = stats.reduce((a, s) => a + s.adaRating, 0);
    const sumStars = rTotals.reduce((a, cnt, i) => a + cnt * i, 0);
    return { totalWO, rTotals, avgRating: adaRating > 0 ? sumStars / adaRating : null };
  }, [stats]);

  /** Label periode & cakupan — dipakai judul PDF dan panggung juara, supaya
   *  keduanya menyebut rentang yang sama persis. */
  const poskoLabel = filterPosko
    ? `ULP ${POSKO_MAP.find((p) => p.kode === filterPosko)?.label ?? filterPosko}`
    : "Semua ULP";
  const periodeLabel = filterMonth && filterYear
    ? `${MONTHS_ID[parseInt(filterMonth) - 1]} ${filterYear}`
    : filterYear || "Semua Data";

  /** Ringkasan & grafik untuk PDF — dihitung dari baris yang sedang tampil,
   *  memakai helper yang sama dengan tab SLA supaya angkanya tidak berbeda. */
  const ringkasPdf = useMemo(() => {
    const resp = durasiSah(poskoRows, "durasi_menit_response");
    const reco = durasiSah(poskoRows, "durasi_menit_recovery");
    return {
      medRpt: median(resp),
      medRct: median(reco),
      patuhRpt: resp.length ? (resp.filter((v) => v <= sla.response).length / resp.length) * 100 : 0,
      patuhRct: reco.length ? (reco.filter((v) => v <= sla.recovery).length / reco.length) * 100 : 0,
    };
  }, [poskoRows, sla]);

  const chartPdf = useMemo(() => {
    if (!bulanKey) return [];
    const jumlahHari = hariDalamBulan(bulanKey);
    const rptMap = medianPerHari(poskoRows, "durasi_menit_response", jumlahHari);
    const rctMap = medianPerHari(poskoRows, "durasi_menit_recovery", jumlahHari);
    return Array.from({ length: jumlahHari }, (_, i) => ({
      label: String(i + 1),
      rpt: rptMap.get(i + 1) ?? null,
      rct: rctMap.get(i + 1) ?? null,
    }));
  }, [poskoRows, bulanKey]);

  // ── Aksi ──────────────────────────────────────────────────────────────────

  /** Dipanggil tab Ambil Data setelah POST selesai — halaman yang memegang
   *  cache & filter, jadi pemuatan ulangnya dikerjakan di sini. */
  const handleTersimpan = useCallback(
    async (tanggalTerakhir: string | null) => {
      await refreshDates();
      // Cache dibuang: bulan yang baru ditimpa harus dibaca ulang, dan efek
      // pemuat per bulan mengisinya lagi sesuai filter.
      setRowCache({});
      setP0Cache({});
      setBulanTermuat(new Set());
     
      if (tanggalTerakhir) {
        setFilterYear(tanggalTerakhir.slice(0, 4));
        setFilterMonth(tanggalTerakhir.slice(5, 7));
        setTab("juara");
      }
    },
    [refreshDates],
  );

  /** Posko yang terkena hapus: filter ULP yang dipilih; admin ULP selalu
   *  posko sendiri (dipaksa juga di server). Tanpa keduanya = semua posko. */
  const poskoHapus =
    POSKO_MAP.find((p) => p.kode === filterPosko)
    ?? (canSeeAllUnits(user.role) ? undefined : POSKO_MAP.find((p) => p.ulp === user.unit));

  async function handleDelete(date: string) {
    const q = new URLSearchParams({ date });
    if (poskoHapus) q.set("posko", String(poskoHapus.idPosko));
    await bacaJson(await fetch(`/api/yantek?${q}`, { method: "DELETE" }));
    // Bulan itu dibaca ulang: posko lain di tanggal yang sama harus tetap tampil.
    setRowCache((prev) => { const n = { ...prev }; delete n[date]; return n; });
    setBulanTermuat((prev) => { const n = new Set(prev); n.delete(date.slice(0, 7)); return n; });
    await refreshDates();
  }

  async function handleDownloadPdf() {
    if (stats.length === 0) return;
    setPdfLoading(true);
    try {
      const [{ pdf }, { default: YantekPdfDoc }] = await Promise.all([
        import("@react-pdf/renderer"),
        import("./_YantekPdf"),
      ]);

      // Rating dan durasi digabung jadi SATU tabel — PDF-nya hanya satu berkas.
      const durasi = buildDurasiPerPetugas(poskoRows, sla);
      const statsPdf = [...stats]
        .map((x) => {
          const d = durasi.get(x.petugas);
          return {
            ...x,
            medRpt: d?.medRpt ?? 0,
            medRct: d?.medRct ?? 0,
            lewatRpt: d?.lewatRpt ?? 0,
            lewatRct: d?.lewatRct ?? 0,
            hariAktif: d?.hariAktif ?? 0,
            rataPerHari: d?.rataPerHari ?? 0,
            p0: p0Petugas.get(x.petugas) ?? 0,
          };
        })
        .sort((a, b) => (b.lewatRpt + b.lewatRct) - (a.lewatRpt + a.lewatRct) || b.totalWO - a.totalWO);

      const element = (
        <YantekPdfDoc
          stats={statsPdf}
          grandTotal={grandTotal}
          dateLabel={periodeLabel}
          filterLabel={poskoLabel}
          sla={{ response: sla.response, recovery: sla.recovery }}
          chart={chartPdf}
          ringkas={ringkasPdf}
          hariRentang={jumlahHariBerdata(poskoRows)}
        />
      );
      const blob = await pdf(element).toBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `yantek${filterPosko ? `-${filterPosko}` : ""}-${filterYear}-${filterMonth}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setPdfLoading(false);
    }
  }

  const TABS: { key: Tab; label: string; icon: typeof Users; badge?: number; tone?: "merah" }[] = [
    { key: "juara",    label: "Papan Juara",    icon: Trophy },
    { key: "sla",      label: "SLA & Durasi",   icon: Timer },
    { key: "rekap",    label: "Rekap Petugas",  icon: Users },
    { key: "warning",  label: "Rating ★1 & ★2", icon: TriangleAlert, badge: lowRatingRows.length, tone: "merah" },
    { key: "detail",   label: "Data Detail",    icon: List },
    { key: "database", label: "Database",       icon: FileJson, badge: dates.length },
    { key: "ambil",    label: "Ambil Data",     icon: Terminal },
  ];

  /** Selain tab Ambil Data, semua tab bergantung pada data tersimpan. */
  const butuhData = tab !== "ambil";

  return (
    // Judul halaman ada di kepala halaman (_kit/KepalaOtomatis), jadi halaman ini langsung isi.
    <div className="space-y-3 text-ink">
      {/* Filter periode + ULP */}
      {dates.length > 0 && butuhData && (
        <div className={`${CARD} p-4 space-y-3`}>
          <IsiTopbar>
            <PilihField
              ikon={CalendarDays}
              label="Tahun"
              lebar="w-[130px]"
              nilai={filterYear}
              onUbah={(v) => { setFilterYear(v); setFilterMonth(""); }}
            >
              {availableYears.map((y) => <option key={y} value={y}>{y}</option>)}
            </PilihField>
            {/* Hanya bulan yang ada datanya — bukan dua belas bulan. */}
            <PilihField ikon={CalendarDays} label="Bulan" lebar="w-[165px]" nilai={filterMonth} onUbah={setFilterMonth} disabled={!filterYear}>
              <option value="">Semua Bulan</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>{MONTHS_ID[parseInt(m) - 1]}</option>
              ))}
            </PilihField>
          </IsiTopbar>
          <div className="flex items-center gap-3 flex-wrap">
            {poskoRows.length > 0 && (
              <span className="text-xs text-ink-muted ml-1">
                {poskoRows.length} WO · {stats.length} petugas
              </span>
            )}
            <div className="flex-1" />
            <span className="text-xs text-ink-muted">
              {dates.reduce((a, d) => a + d.count, 0)} WO · {dates.length} tanggal tersimpan
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap border-t border-line pt-3">
            <span className={`${EYEBROW} shrink-0 mr-1`}>Filter ULP</span>
            <button
              onClick={() => setFilterPosko(null)}
              className={`${CHIP} ${filterPosko === null ? CHIP_ON : CHIP_OFF}`}
            >
              Semua
            </button>
            {POSKO_MAP.map(({ kode, label }) => (
              <button
                key={kode}
                onClick={() => setFilterPosko(kode === filterPosko ? null : kode)}
                className={`${CHIP} ${filterPosko === kode ? CHIP_ON : CHIP_OFF}`}
              >
                {label}
                {(poskoCounts[kode] ?? 0) > 0 && <span className="opacity-70">{poskoCounts[kode]}</span>}
              </button>
            ))}
          </div>
        </div>
      )}

      {loading || memuatBulan ? (
        <div className="flex items-center justify-center py-12 gap-3 text-ink-muted">
          <Loader2 className="w-5 h-5 animate-spin text-navy-600" />
          <span className="text-sm">Memuat data...</span>
        </div>
      ) : galatMuat ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          <TriangleAlert size={17} className="mt-0.5 shrink-0 text-amber-600" />
          <div className="text-sm">
            <p className="font-semibold text-amber-800">Data yantek gagal dimuat</p>
            <p className="mt-0.5 text-amber-700">
              {galatMuat} — kosongnya halaman ini bukan berarti belum ada data.
            </p>
            <button
              onClick={() => setNonceMuat((n) => n + 1)}
              className="mt-2 font-semibold text-navy-600 hover:text-navy-500"
            >
              Muat ulang
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-1.5 flex-wrap">
            <IsiKepala>
              <TabPil tab={TABS.map((t) => ({ kunci: t.key, label: t.label, ikon: t.icon, angka: t.badge, angkaMasalah: t.tone === "merah" }))} aktif={tab} onPilih={setTab} />
            </IsiKepala>
            <div className="flex-1" />
            {butuhData && dates.length > 0 && (
              <button onClick={handleDownloadPdf} disabled={pdfLoading || stats.length === 0} className={BTN_GHOST}>
                {pdfLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                {pdfLoading ? "Membuat PDF..." : "Download PDF"}
              </button>
            )}
          </div>

          {tab === "ambil" && (
            <AmbilDataTab
              unit={canSeeAllUnits(user.role) ? null : user.unit}
              onTersimpan={handleTersimpan}
            />
          )}

          {butuhData && dates.length === 0 && (
            <div className={`${CARD} py-16 flex flex-col items-center gap-3 text-ink-muted`}>
              <Wrench className="w-10 h-10 opacity-30" />
              <p className="text-sm font-medium">Belum ada data tersimpan</p>
              <button onClick={() => setTab("ambil")} className={BTN_GHOST}>
                <Terminal className="w-4 h-4" /> Buka tab Ambil Data
              </button>
            </div>
          )}

          {butuhData && dates.length > 0 && (
            <>
              {tab === "juara" && (
                <JuaraTab
                  rows={poskoRows}
                  sla={sla}
                  bulanKey={bulanKey}
                  periode={periodeLabel}
                  cakupan={poskoLabel}
                />
              )}

              {tab === "sla" && (
                bulanKey ? (
                  <SlaTab
                    rows={poskoRows}
                    rowsLalu={rowsBulanLalu}
                    p0={p0Petugas}
                    bulanKey={bulanKey}
                    sla={sla}
                    bisaAtur={canManageSettings(user.role)}
                    onAturSla={() => setAturSla(true)}
                  />
                ) : (
                  <div className={`${CARD} py-12 flex flex-col items-center gap-2 text-ink-muted`}>
                    <Timer className="w-9 h-9 opacity-25" />
                    <p className="text-sm">Pilih tahun dan bulan dulu untuk melihat dashboard SLA</p>
                  </div>
                )
              )}

              {tab === "rekap" && <RekapTab stats={stats} grandTotal={grandTotal} />}
              {tab === "warning" && <LowRatingTab rows={lowRatingRows} />}
              {tab === "detail" && <DetailTable rows={poskoRows} />}
              {tab === "database" && (
                <DatabaseTab
                  dates={dates}
                  rowCache={rowCache}
                  filterYear={filterYear}
                  filterMonth={filterMonth}
                  onDelete={handleDelete}
                  cakupanHapus={poskoHapus ? `ULP ${poskoHapus.label}` : "SEMUA ULP"}
                  onSelectMonth={(y, m) => { setFilterYear(y); setFilterMonth(m); setTab("juara"); }}
                />
              )}
            </>
          )}
        </>
      )}

      {aturSla && (
        <SlaSettingsModal
          rows={slaRows}
          saving={slaSaving}
          onSimpan={simpanSla}
          onClose={() => setAturSla(false)}
        />
      )}
    </div>
  );
}
