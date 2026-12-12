import { kejadianSheet } from "@/lib/tanyaAi/alat/gangguan";
import { Bingkai } from "@/lib/gambar/Bingkai";
import { BULAN, C } from "@/lib/gambar/gaya";
import { AreaUtama, KartuUtama, Panel } from "@/lib/gambar/kartu";
import { GagalLaporan } from "@/lib/gambar/laporan";
import { CHART_SERIES } from "@/lib/chartColors";
import { ABU, BatangTegak, fmt, KartuInsight, KartuPeringkat, KepalaPanel, Legenda, PitaKomposisi } from "./kit";
import { kiniTanggal, namaUlp, renderGrafik } from "./render";

/**
 * Grafik Tren Gangguan Penyulang (12 Des 2026) — kejadian per bulan Jan–Des
 * (data resmi Sheet gangguanPenyulang, sama dengan alat statistik_gangguan),
 * garis putus = tahun lalu. Bulan yang belum datang tetap digambar (garis tahun
 * lalu di atasnya = bentuk musiman), tapi perbandingan hanya s.d. bulan ini.
 */

const BLN = BULAN.map((b) => b.slice(0, 3));

function perBulan<T extends { date: Date }>(rows: T[]) {
  const n = Array<number>(12).fill(0);
  for (const r of rows) n[r.date.getMonth()]++;
  return n;
}

function teratas(kunci: string[], batas: number) {
  const m = new Map<string, number>();
  for (const k of kunci) m.set(k || "(tidak tercatat)", (m.get(k || "(tidak tercatat)") ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]).slice(0, batas).map(([nama, nilai]) => ({ nama, nilai, teks: `${nilai}×` }));
}

export async function buatGrafikTrenGangguan(ulp: string | null, tahun: number, penyulang?: string) {
  const kini = kiniTanggal();
  if (tahun > kini.tahun) throw new GagalLaporan(`Tahun ${tahun} belum berjalan.`);
  const cocok = <T extends { penyulang: string }>(rows: T[]) =>
    penyulang ? rows.filter((r) => r.penyulang.toUpperCase().includes(penyulang.toUpperCase())) : rows;
  const [ini, lalu] = await Promise.all([
    kejadianSheet({ tahun, bulan: 0, label: "" }, ulp).then(cocok),
    kejadianSheet({ tahun: tahun - 1, bulan: 0, label: "" }, ulp).then(cocok),
  ]);
  if (!ini.length && !lalu.length) throw new GagalLaporan(`Belum ada data gangguan${penyulang ? ` penyulang ${penyulang}` : ""} untuk ${tahun}.`);

  const sampai = tahun === kini.tahun ? kini.bulan : 12;
  const nIni = perBulan(ini);
  const nLalu = perBulan(lalu);
  const totalIni = nIni.slice(0, sampai).reduce((a, b) => a + b, 0);
  const totalLalu = nLalu.slice(0, sampai).reduce((a, b) => a + b, 0);
  const selisih = totalLalu ? Math.round(((totalIni - totalLalu) / totalLalu) * 100) : null;
  const jamPadam = ini.reduce((a, r) => a + (r.durasiMnt ?? 0), 0) / 60;
  const puncak = nIni.slice(0, sampai).reduce((m, v, i, a) => (v > a[m] ? i : m), 0);
  const adaLalu = nLalu.some((v) => v > 0);
  const turun = selisih !== null && selisih < 0;
  // Komposisi: UP3 per ULP; satu ULP / penyulang per indikator rele (EF/OC/AR).
  // Bukan penyebab: kolom itu diketik bebas, 60%+ jadi "Lainnya" (uji 12 Des).
  const perUlp = !ulp && !penyulang;
  const komp = teratas(ini.map((r) => (perUlp ? r.ulp : r.indikator.toUpperCase())), Infinity);
  const komposisi = [
    ...komp.slice(0, 4).map((b, i) => ({ nama: b.nama, nilai: b.nilai, warna: CHART_SERIES[i] })),
    ...(komp.length > 4 ? [{ nama: "Lainnya", nilai: komp.slice(4).reduce((a, b) => a + b.nilai, 0), warna: ABU }] : []),
  ];
  const judulLingkup = penyulang ? `Penyulang ${penyulang.toUpperCase()}` : namaUlp(ulp);

  const insight = [
    `${fmt(totalIni)} kejadian s.d. ${BULAN[sampai - 1]} ${tahun}`,
    selisih === null ? null : `${turun ? "turun" : selisih > 0 ? "naik" : "sama dengan"} ${selisih ? `${Math.abs(selisih)}% ` : ""}dari periode sama ${tahun - 1}`,
    totalIni ? `puncak ${BULAN[puncak]} (${nIni[puncak]})` : null,
  ].filter(Boolean).join(" · ");

  return renderGrafik((gambar, dibuat) => (
    <Bingkai
      gambar={gambar}
      unit={namaUlp(ulp).toUpperCase()}
      judul="TREN GANGGUAN"
      judulAksen="PENYULANG"
      meta={[
        { ikon: "kalender", teks: `Januari–Desember ${tahun}` },
        { ikon: "lokasi", teks: judulLingkup },
        { ikon: "dokumen", teks: "Data resmi gangguan penyulang" },
      ]}
      keterangan={
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <span>Batang = kejadian per bulan</span>
          <span>·</span>
          <span>{`garis putus = ${tahun - 1} (periode sama)`}</span>
          <span>·</span>
          <span>bulan berjalan diarsir rapat</span>
        </div>
      }
      dibuat={dibuat}
    >
      <AreaUtama>
        <KepalaPanel
          judul={`Kejadian gangguan per bulan — ${judulLingkup}`}
          insight={insight}
          legenda={<Legenda butir={[{ teks: String(tahun), warna: C.biru }, ...(adaLalu ? [{ teks: `${tahun - 1}`, warna: ABU, garis: true }] : [])]} />}
        />
        <BatangTegak
          id="tg"
          lebar={1398}
          tinggi={540}
          label={BLN}
          nilai={nIni.map((v, i) => (i < sampai ? v : null))}
          pembanding={adaLalu ? nLalu : undefined}
          warna={BLN.map((_, i) => (totalIni && i === puncak ? C.merah : C.biru))}
          sorot={tahun === kini.tahun ? kini.bulan - 1 : undefined}
          delta={adaLalu ? nIni.map((v, i) => (i < sampai ? v - nLalu[i] : null)) : undefined}
          baikTurun
          catatan={totalIni ? { indeks: puncak, teks: "PUNCAK", warna: C.merah } : undefined}
        />
        {komposisi.length > 0 && (
          <div style={{ display: "flex", marginTop: 14, paddingTop: 14, borderTop: `1px dashed ${C.garis}` }}>
            <PitaKomposisi id="pk" lebar={1398} judul={perUlp ? "Komposisi per ULP" : "Indikator rele"} potong={komposisi} />
          </div>
        )}
      </AreaUtama>
      <Panel>
        <KartuUtama ikon="peringatan" judul={`Gangguan ${tahun}`} nilai={fmt(totalIni)} keterangan={`kejadian s.d. ${BLN[sampai - 1]}`} />
        <KartuInsight
          judul={`Dibanding ${tahun - 1} (periode sama)`}
          nilai={selisih === null ? "–" : `${Math.abs(selisih)}%`}
          arah={selisih ? (selisih > 0 ? "naik" : "turun") : undefined}
          ket={`${fmt(totalLalu)} kejadian ${tahun - 1}`}
          warna={selisih === null ? C.pudar : turun ? C.hijau : selisih > 0 ? C.merah : C.biru}
        />
        <KartuInsight judul="Total lama padam" nilai={fmt(jamPadam, 1)} ket={`jam · rata-rata ${ini.length ? fmt((jamPadam * 60) / ini.length) : "–"} menit`} warna={C.oranye} />
        <KartuPeringkat
          judul={penyulang ? "Keypoint paling sering trip" : "Penyulang paling sering gangguan"}
          butir={penyulang ? teratas(ini.map((r) => r.keypoint), 5) : teratas(ini.map((r) => r.penyulang), 5)}
          warna={C.merah}
        />
      </Panel>
    </Bingkai>
  ));
}
