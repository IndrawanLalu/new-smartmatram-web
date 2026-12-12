import { supabaseAdmin } from "@/lib/supabase-admin";
import { ambilRentang } from "@/lib/yantekStore";
import { buildPapanJuara, type PetugasSkor } from "@/app/admin/yantek/_lib/juara";
import { durasiSah, extractPrefix, hariDalamBulan, jumlahPerHari, median, POSKO_MAP, toDateStr, type YantekRow } from "@/app/admin/yantek/_lib/yantek";
import { Bingkai } from "@/lib/gambar/Bingkai";
import { BULAN, C, HURUF_JUDUL } from "@/lib/gambar/gaya";
import { AreaUtama, KartuUtama, Panel } from "@/lib/gambar/kartu";
import { GagalLaporan } from "@/lib/gambar/laporan";
import { ABU, BatangTegak, fmt, KartuInsight, KartuPeringkat, KepalaPanel, Legenda } from "./kit";
import { kiniTanggal, namaUlp, renderGrafik } from "./render";

/**
 * Grafik Performa Yantek (12 Des 2026) — "peta kinerja petugas": tiap titik =
 * satu petugas; mendatar = median response (kiri = cepat), tegak = jumlah WO,
 * besar titik = banyaknya penilaian pelanggan, warna = skor Papan Juara
 * (rata-rata bintang hampir semua 4,9+ sehingga tidak membedakan).
 * Sumbu dipotong ke rentang data (bukan dari 0) supaya titik tidak menumpuk.
 * Garis tegak putus = SLA response, garis datar = median WO petugas — empat
 * kuadran langsung terbaca. Pita bawah = WO per hari. Rumus Papan Juara
 * (`buildPapanJuara`, minimal 5 WO) dan SLA (`yantek_sla` → ALL → 45/90) sama
 * dengan menu Analisis Yantek.
 */

const MIN_WO = 5;
const SLA_BAWAAN = { response: 45, recovery: 90 };
const W = 1398;
const H = 420;
const KIRI = 64;
const BAWAH = 40;

async function slaUlp(ulp: string | null) {
  const { data } = await supabaseAdmin.from("yantek_sla").select("ulp,target_response_menit,target_recovery_menit");
  const r = (ulp && data?.find((x) => x.ulp === ulp)) || data?.find((x) => x.ulp === "ALL");
  return r ? { response: Number(r.target_response_menit), recovery: Number(r.target_recovery_menit) } : SLA_BAWAAN;
}

const warnaRating = (v: number | null) => (v === null ? ABU : v >= 4.9 ? C.hijau : v >= 4.7 ? C.biru : v >= 4.4 ? C.oranye : C.merah);
const warnaSkor = (s: number) => (s >= 90 ? C.hijau : s >= 80 ? C.biru : s >= 70 ? C.oranye : C.merah);

/** Rentang sumbu "bulat" yang memuat [lo, hi] dengan 4 selang. */
function rentangSumbu(lo: number, hi: number) {
  const kasar = Math.max((hi - lo) / 4, 1);
  const p = 10 ** Math.floor(Math.log10(kasar));
  const langkah = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= kasar) ?? 10 * p;
  const awal = Math.max(0, Math.floor(lo / langkah) * langkah);
  return { awal, langkah, akhir: awal + langkah * Math.max(4, Math.ceil((hi - awal) / langkah)) };
}

/** Peta sebar petugas. Satori: label = div, bukan <text>. */
function PetaKinerja({ papan, sla, sorot }: { papan: PetugasSkor[]; sla: number; sorot: Set<string> }) {
  const titik = papan.filter((p) => p.nilai.response !== null);
  const resp = titik.map((p) => p.nilai.response!);
  const wo = titik.map((p) => p.totalWO);
  // Pencilan (> 3× SLA) ditempel di tepi kanan — satu orang tidak boleh memampatkan yang lain.
  const sx = rentangSumbu(Math.min(sla, ...resp) * 0.9, Math.max(sla * 1.15, ...resp.map((v) => Math.min(v, sla * 3))) * 1.04);
  const sy = rentangSumbu(Math.min(...wo) * 0.92, Math.max(...wo) * 1.06);
  const yMed = median(wo);
  const lw = W - KIRI - 16;
  const lh = H - BAWAH - 14;
  const x = (v: number) => KIRI + ((Math.min(Math.max(v, sx.awal), sx.akhir) - sx.awal) / (sx.akhir - sx.awal)) * lw;
  const y = (v: number) => 14 + lh - ((v - sy.awal) / (sy.akhir - sy.awal)) * lh;
  const nMaks = Math.max(1, ...titik.map((p) => p.adaRating));
  const r = (n: number) => 8 + Math.sqrt(n / nMaks) * 10;
  const kisiX = Array.from({ length: Math.round((sx.akhir - sx.awal) / sx.langkah) + 1 }, (_, i) => sx.awal + i * sx.langkah);
  const kisiY = Array.from({ length: Math.round((sy.akhir - sy.awal) / sy.langkah) + 1 }, (_, i) => sy.awal + i * sy.langkah);
  // Lencana peringkat: di titiknya; bila bertabrakan dengan lencana lain digeser
  // ke kanan dan ditarik garis ke titik aslinya (titik sendiri tidak dipindah).
  const lencana: { nama: string; peringkat: number; px: number; py: number; lx: number; ly: number }[] = [];
  for (const p of [...titik].filter((t) => sorot.has(t.nama)).sort((a, b) => a.peringkat - b.peringkat)) {
    const px = x(p.nilai.response!);
    const py = y(p.totalWO);
    let lx = px;
    while (lencana.some((l) => Math.hypot(l.lx - lx, l.ly - py) < 32)) lx += 34;
    lencana.push({ nama: p.nama, peringkat: p.peringkat, px, py, lx, ly: py });
  }
  const xs = x(sla);
  const ym = y(yMed);
  const kuadran = [
    { teks: "CEPAT & PRODUKTIF", left: KIRI + 12, top: 20, warna: C.hijau, rata: "flex-start" as const },
    { teks: "PRODUKTIF, PERLU LEBIH CEPAT", left: xs + 12, top: 20, warna: C.oranye, rata: "flex-start" as const },
    { teks: "CEPAT, WO SEDIKIT", left: KIRI + 12, top: H - BAWAH - 34, warna: C.biru, rata: "flex-start" as const },
    { teks: "PERLU PENDAMPINGAN", left: xs + 12, top: H - BAWAH - 34, warna: C.merah, rata: "flex-start" as const },
  ];
  return (
    <div style={{ display: "flex", position: "relative", width: W, height: H }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", left: 0, top: 0 }}>
        <rect x={KIRI} y={14} width={xs - KIRI} height={ym - 14} fill={C.hijau} fillOpacity={0.06} />
        <rect x={xs} y={ym} width={KIRI + lw - xs} height={14 + lh - ym} fill={C.merah} fillOpacity={0.05} />
        {kisiY.map((v) => <line key={`y${v}`} x1={KIRI} x2={KIRI + lw} y1={y(v)} y2={y(v)} stroke="#DCE6F2" strokeDasharray="4 6" />)}
        {kisiX.map((v) => <line key={`x${v}`} x1={x(v)} x2={x(v)} y1={14} y2={14 + lh} stroke="#DCE6F2" strokeDasharray="4 6" />)}
        <line x1={xs} x2={xs} y1={8} y2={14 + lh} stroke={C.navyTua} strokeWidth={2.5} strokeDasharray="9 6" />
        <line x1={KIRI} x2={KIRI + lw} y1={ym} y2={ym} stroke={ABU} strokeWidth={2.5} strokeDasharray="9 6" />
        <line x1={KIRI} x2={KIRI + lw} y1={14 + lh} y2={14 + lh} stroke="#9FB3CC" strokeWidth={2} />
        {[...titik].sort((a, b) => b.peringkat - a.peringkat).map((p) => {
          const w = warnaSkor(p.skor);
          const atas = sorot.has(p.nama);
          return <circle key={p.nama} cx={x(p.nilai.response!)} cy={y(p.totalWO)} r={atas ? 7 : r(p.adaRating)} fill={atas ? w : C.putih} fillOpacity={0.95} stroke={w} strokeWidth={2.5} />;
        })}
        {lencana.map((l) => (
          <g key={`l${l.nama}`}>
            {l.lx !== l.px && <line x1={l.px} y1={l.py} x2={l.lx} y2={l.ly} stroke={C.navy} strokeWidth={2} />}
            <circle cx={l.lx} cy={l.ly} r={14} fill={C.navy} stroke={C.putih} strokeWidth={2.5} />
          </g>
        ))}
      </svg>
      {kisiY.map((v) => (
        <div key={`ly${v}`} style={{ position: "absolute", left: 0, width: KIRI - 12, top: y(v) - 10, display: "flex", justifyContent: "flex-end", fontSize: 14, fontWeight: 600, color: C.pudar }}>{fmt(v)}</div>
      ))}
      {kisiX.map((v) => (
        <div key={`lx${v}`} style={{ position: "absolute", left: x(v) - 40, width: 80, top: 14 + lh + 8, display: "flex", justifyContent: "center", fontSize: 14, fontWeight: 600, color: C.pudar }}>{`${fmt(v)} mnt`}</div>
      ))}
      <div style={{ position: "absolute", left: xs - 60, width: 120, top: -14, display: "flex", justifyContent: "center" }}>
        <span style={{ fontSize: 13, fontWeight: 800, color: C.putih, background: C.navyTua, borderRadius: 8, padding: "1px 8px" }}>{`SLA ${sla} mnt`}</span>
      </div>
      <div style={{ position: "absolute", left: KIRI + lw - 170, width: 170, top: ym - 24, display: "flex", justifyContent: "flex-end", fontSize: 13, fontWeight: 700, color: C.pudar }}>{`median ${fmt(yMed)} WO`}</div>
      {kuadran.map((k) => (
        <div key={k.teks} style={{ position: "absolute", left: k.left, top: k.top, display: "flex", fontSize: 14, fontWeight: 800, letterSpacing: 1.2, color: k.warna }}>{k.teks}</div>
      ))}
      {lencana.map((l) => (
        <div key={`n${l.nama}`} style={{ position: "absolute", left: l.lx - 15, width: 30, top: l.ly - 11, display: "flex", justifyContent: "center", fontSize: 15, fontWeight: 800, color: C.putih }}>{String(l.peringkat)}</div>
      ))}
    </div>
  );
}

export async function buatGrafikPerformaYantek(ulp: string | null, tahun: number, bulan: number) {
  const kini = kiniTanggal();
  const periode = `${tahun}-${String(bulan).padStart(2, "0")}`;
  if (periode > kini.tgl.slice(0, 7)) throw new GagalLaporan(`Bulan ${periode} belum dimulai.`);
  const kode = ulp ? POSKO_MAP.find((p) => p.ulp === ulp)?.kode : null;
  if (ulp && !kode) throw new GagalLaporan(`ULP tidak dikenal: ${ulp}`);

  const [isi, sla] = await Promise.all([ambilRentang(supabaseAdmin, `${periode}-01`, `${periode}-31`), slaUlp(ulp)]);
  const rows = isi
    .flatMap((x) => x.rows as YantekRow[])
    .filter((r) => r.waktu_lapor && toDateStr(r.waktu_lapor).startsWith(periode) && (!kode || extractPrefix(r.personil_yantek ?? "") === kode));
  if (!rows.length) throw new GagalLaporan(`Belum ada data yantek ${namaUlp(ulp)} untuk ${periode}.`);

  const { papan, totalPetugas } = buildPapanJuara(rows, MIN_WO);
  if (!papan.length) throw new GagalLaporan(`Belum ada petugas dengan ≥ ${MIN_WO} WO di ${namaUlp(ulp)} ${periode}.`);
  const sorot = new Set(papan.slice(0, 6).map((p) => p.nama));
  // Petugas bantuan (WO < ¼ median) memampatkan sumbu tegak sampai 0 — tidak
  // digambar, tapi jumlahnya disebut di pita keterangan.
  const medWo = median(papan.map((p) => p.totalWO));
  const dipeta = papan.filter((p) => p.totalWO >= medWo / 4 || sorot.has(p.nama));
  const tersisih = papan.length - dipeta.length;

  // Ringkasan per nomor WO unik (satu G bisa beberapa petugas).
  const unik = [...new Map(rows.filter((r) => r.no_laporan).map((r) => [r.no_laporan, r])).values()];
  const resp = durasiSah(unik, "durasi_menit_response");
  const reco = durasiSah(unik, "durasi_menit_recovery");
  const dalamSla = resp.length ? Math.round((resp.filter((m) => m <= sla.response).length / resp.length) * 100) : null;
  const bintang = unik.map((r) => r.rating).filter((v): v is number => typeof v === "number" && v >= 1);
  const rataBintang = bintang.length ? bintang.reduce((a, b) => a + b, 0) / bintang.length : null;
  const negatif = bintang.filter((v) => v <= 2).length;

  const nHari = hariDalamBulan(periode);
  const perHari = jumlahPerHari(unik, nHari);
  const hariIni = periode === kini.tgl.slice(0, 7) ? Number(kini.tgl.slice(8, 10)) : nHari;
  const harian = Array.from({ length: nHari }, (_, i) => (i < hariIni ? perHari.get(i + 1) ?? 0 : null));
  const rataHarian = unik.length / hariIni;
  const cepat = papan.filter((p) => p.nilai.response !== null && p.nilai.response <= sla.response).length;

  const insight = [
    `${fmt(unik.length)} WO gangguan · ${totalPetugas} petugas`,
    dalamSla !== null ? `${dalamSla}% tertangani ≤ SLA ${sla.response} menit` : null,
    `${cepat} dari ${papan.length} petugas median-nya di bawah SLA`,
  ].filter(Boolean).join(" · ");

  return renderGrafik((gambar, dibuat) => (
    <Bingkai
      gambar={gambar}
      unit={namaUlp(ulp).toUpperCase()}
      judul="PERFORMA"
      judulAksen="YANTEK"
      meta={[
        { ikon: "kalender", teks: `${BULAN[bulan - 1]} ${tahun}` },
        { ikon: "lokasi", teks: namaUlp(ulp) },
        { ikon: "dokumen", teks: "Data APKT · rumus Papan Juara" },
      ]}
      keterangan={
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <span>{`Titik = petugas (≥ 5 WO${tersisih ? `; ${tersisih} petugas bantuan tidak digambar` : ""})`}</span>
          <span>·</span>
          <span>besar = banyak penilaian pelanggan</span>
          <span>·</span>
          <span>warna = skor Papan Juara</span>
          <span>·</span>
          <span>lencana = peringkat Papan Juara</span>
        </div>
      }
      dibuat={dibuat}
    >
      <AreaUtama>
        <KepalaPanel
          judul="Peta kinerja petugas — kecepatan × produktivitas"
          insight={insight}
          legenda={<Legenda butir={[{ teks: "skor ≥ 90", warna: C.hijau }, { teks: "80–89", warna: C.biru }, { teks: "70–79", warna: C.oranye }, { teks: "< 70", warna: C.merah }]} />}
        />
        <div style={{ display: "flex", marginTop: 26 }}>
          <PetaKinerja papan={dipeta} sla={sla.response} sorot={sorot} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 10, paddingTop: 10, borderTop: `1px dashed ${C.garis}` }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 12 }}>
            <span style={{ fontFamily: HURUF_JUDUL, fontSize: 22, fontWeight: 800, color: C.navy }}>WO gangguan per hari</span>
            <span style={{ fontSize: 15, fontWeight: 600, color: C.tintaLembut }}>{`tertinggi ${fmt(Math.max(...harian.map((v) => v ?? 0)))} WO · oranye = > 25% di atas rata-rata`}</span>
          </div>
          <BatangTegak
            id="yh"
            lebar={W}
            tinggi={170}
            ruangAtas={14}
            label={harian.map((_, i) => String(i + 1))}
            nilai={harian}
            warna={harian.map((v) => ((v ?? 0) > rataHarian * 1.25 ? C.oranye : C.biru))}
            sorot={hariIni < nHari ? hariIni - 1 : undefined}
            garis={{ nilai: rataHarian, teks: `rata-rata ${fmt(rataHarian, 1)}`, warna: C.navyTua }}
          />
        </div>
      </AreaUtama>
      <Panel>
        <KartuUtama ikon="petir" judul="WO gangguan" nilai={fmt(unik.length)} keterangan={`ditangani ${totalPetugas} petugas`} />
        <KartuInsight judul={`Tertangani ≤ SLA ${sla.response} menit`} nilai={dalamSla === null ? "–" : `${dalamSla}%`} ket={`median ${resp.length ? fmt(median(resp)) : "–"} mnt · recovery ${reco.length ? fmt(median(reco)) : "–"} mnt`} warna={dalamSla === null ? C.pudar : dalamSla >= 80 ? C.hijau : dalamSla >= 60 ? C.oranye : C.merah} tinggi={110} />
        <KartuInsight judul="Rata-rata bintang pelanggan" nilai={rataBintang === null ? "–" : fmt(rataBintang, 2)} ket={`${fmt(bintang.length)} penilaian · ${negatif} bernilai 1–2`} warna={warnaRating(rataBintang)} tinggi={110} />
        <KartuPeringkat judul="Papan Juara (skor)" butir={papan.slice(0, 5).map((p) => ({ nama: p.nama, nilai: p.skor, teks: fmt(p.skor) }))} warna={C.hijau} />
      </Panel>
    </Bingkai>
  ));
}
