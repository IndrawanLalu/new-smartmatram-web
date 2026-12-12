import { supabaseAdmin } from "@/lib/supabase-admin";
import { muatLmMingguan } from "@/app/admin/realisasi-harian-lm/_lib/muatMingguan";
import { barisKosong, mingguanDesimal, punyaRincian, susunMingguan, targetRentang } from "@/app/admin/realisasi-harian-lm/_lib/barisMingguan";
import { bagiMinggu, mingguKe, SISTEM_MINGGU, teksRentang, type SistemMinggu } from "@/app/admin/realisasi-harian-lm/_lib/mingguLm";
import { ATAS_ISI, Bingkai, TINGGI_FOOTER } from "@/lib/gambar/Bingkai";
import { BULAN, C, G_LEBAR, G_TINGGI, HURUF_JUDUL } from "@/lib/gambar/gaya";
import { GagalLaporan } from "@/lib/gambar/laporan";
import { CHART_SERIES } from "@/lib/chartColors";
import { BatangTegak, fmt, Panah } from "./kit";
import { kiniTanggal, namaUlp, renderGrafik } from "./render";

/**
 * Grafik Realisasi LM Mingguan (12 Des 2026) — satu kartu per baris utama LM
 * Mingguan (kelipatan kecil): batang M1–M4 berarsir, penanda target minggu
 * (SLA dibagi per hari), capaian total, dan rincian. Hitungannya sama dengan
 * tab LM Mingguan & gambar tabelnya (`muatLmMingguan` + `susunMingguan`).
 */

const KIRI = 24;
const LEBAR = G_LEBAR - 2 * KIRI;
const TINGGI = G_TINGGI - TINGGI_FOOTER - 12 - ATAS_ISI;
const JARAK = 16;

export async function buatGrafikLmMingguan(ulp: string, tahun: number, bulan: number, sistemArg = "tetap") {
  const sistem = SISTEM_MINGGU.find((s) => s.kunci === sistemArg) ?? SISTEM_MINGGU[0];
  const kini = kiniTanggal();
  const periode = `${tahun}-${String(bulan).padStart(2, "0")}`;
  if (periode > kini.tgl.slice(0, 7)) throw new GagalLaporan(`Bulan ${periode} belum dimulai.`);
  const minggu = bagiMinggu(periode, sistem.kunci as SistemMinggu);
  const dari = minggu[0].dari;
  const sampai = minggu[minggu.length - 1].sampai;
  const d = await muatLmMingguan(supabaseAdmin, ulp, dari, sampai);
  const nilai = susunMingguan(d.baris, d.item, (t) => mingguKe(minggu, t), minggu.length);
  const sekarang = mingguKe(minggu, kini.tgl);

  const kartu = d.baris
    .filter((b) => !b.induk && !barisKosong(b, d.baris))
    .map((b, i) => {
      const isi = nilai.get(b.id) ?? [];
      const target = minggu.map((w) => targetRentang(b, d.sla, w.dari, w.sampai));
      const desimal = mingguanDesimal(b, d.baris);
      const total = isi.reduce((a, n) => a + n, 0);
      // Target s.d. minggu berjalan — pembanding yang adil di tengah bulan.
      const batas = sekarang >= 0 ? sekarang + 1 : minggu.length;
      const targetSd = target.slice(0, batas).reduce<number | null>((a, t) => (t === null ? a : (a ?? 0) + t), null);
      const totalSd = isi.slice(0, batas).reduce((a, n) => a + n, 0);
      return {
        id: b.id, uraian: b.uraian, satuan: b.satuan || (desimal ? "KMS" : "pekerjaan"), desimal, isi, target, total,
        capaian: targetSd ? Math.round((totalSd / targetSd) * 100) : null, targetSd,
        warna: CHART_SERIES[i % CHART_SERIES.length],
        rincian: punyaRincian(b, d.baris)
          ? d.baris.filter((x) => x.induk === b.id).map((x) => ({ nama: x.uraian, n: (nilai.get(x.id) ?? []).reduce((a, v) => a + v, 0) }))
          : [],
      };
    });
  if (!kartu.length) throw new GagalLaporan(`Belum ada baris LM Mingguan ber-sumber untuk ${namaUlp(ulp)}.`);

  const kolom = kartu.length <= 2 ? kartu.length : kartu.length <= 4 ? 2 : 3;
  const barisGrid = Math.ceil(kartu.length / kolom);
  const lk = Math.floor((LEBAR - JARAK * (kolom - 1)) / kolom);
  const tk = Math.floor((TINGGI - JARAK * (barisGrid - 1)) / barisGrid);
  const label = minggu.map((w) => w.label);
  const sub = minggu.map((w) => teksRentang(w));

  return renderGrafik((gambar, dibuat) => (
    <Bingkai
      gambar={gambar}
      unit={namaUlp(ulp).toUpperCase()}
      judul="LM MINGGUAN"
      judulAksen={namaUlp(ulp).toUpperCase()}
      meta={[
        { ikon: "kalender", teks: `${BULAN[bulan - 1]} ${tahun}` },
        { ikon: "lapisan", teks: `Minggu: ${sistem.label}` },
        { ikon: "sasaran", teks: "Target = SLA dibagi per hari" },
      ]}
      keterangan={
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <span>Batang = realisasi per minggu</span>
          <span>·</span>
          <div style={{ width: 26, height: 0, borderTop: `4px solid ${C.navyTua}` }} />
          <span>target minggu</span>
          <span>·</span>
          <span>capaian = s.d. minggu berjalan</span>
          <span>·</span>
          <span>termasuk yang belum diverifikasi</span>
        </div>
      }
      dibuat={dibuat}
    >
      <div style={{ position: "absolute", top: ATAS_ISI, left: KIRI, width: LEBAR, height: TINGGI, display: "flex", flexWrap: "wrap", gap: JARAK }}>
        {kartu.map((k) => {
          const capai = k.capaian;
          const wc = capai === null ? C.pudar : capai >= 100 ? C.hijau : capai >= 70 ? C.oranye : C.merah;
          return (
            <div key={k.id} style={{ width: lk, height: tk, display: "flex", flexDirection: "column", background: C.putih, borderRadius: 18, border: "1px solid #CFDDF0", borderTop: `6px solid ${k.warna}`, padding: "12px 18px 8px" }}>
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <span style={{ fontFamily: HURUF_JUDUL, fontSize: 30, fontWeight: 800, color: C.navy, lineHeight: 1.05 }}>{k.uraian}</span>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 2 }}>
                    <span style={{ fontFamily: HURUF_JUDUL, fontSize: 44, fontWeight: 800, color: k.warna, lineHeight: 1 }}>{fmt(k.total, k.desimal ? 2 : 0)}</span>
                    <span style={{ fontSize: 16, fontWeight: 700, color: C.tintaLembut }}>{`${k.satuan} bulan ini`}</span>
                  </div>
                </div>
                {capai === null && (
                  <span style={{ fontSize: 15, fontWeight: 700, color: C.pudar, padding: "4px 12px", borderRadius: 12, background: "#EEF3FA" }}>belum ada SLA</span>
                )}
                {capai !== null && (
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 14px", borderRadius: 14, background: capai >= 100 ? C.hijauMuda : capai >= 70 ? C.oranyeMuda : C.merahMuda }}>
                      <Panah naik={capai >= 100} warna={wc} ukuran={22} />
                      <span style={{ fontFamily: HURUF_JUDUL, fontSize: 36, fontWeight: 800, color: wc }}>{`${capai}%`}</span>
                    </div>
                    <span style={{ fontSize: 14, fontWeight: 600, color: C.pudar, marginTop: 3 }}>{`dari target ${fmt(k.targetSd ?? 0, 1)} s.d. minggu ini`}</span>
                  </div>
                )}
              </div>
              <BatangTegak
                id={`lm${k.id.slice(0, 6)}`}
                lebar={lk - 36}
                tinggi={tk - (k.rincian.length ? 150 : 118)}
                label={label}
                subLabel={sub}
                nilai={k.isi}
                target={k.target.some((t) => t !== null) ? k.target : undefined}
                warna={k.warna}
                sorot={sekarang >= 0 ? sekarang : undefined}
                desimal={k.desimal ? 1 : 0}
              />
              {k.rincian.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 2 }}>
                  {k.rincian.map((r) => (
                    <div key={r.nama} style={{ display: "flex", alignItems: "center", gap: 6, padding: "3px 10px", borderRadius: 10, background: "#EEF3FA" }}>
                      <span style={{ fontSize: 14, fontWeight: 700, color: C.tintaLembut }}>{r.nama}</span>
                      <span style={{ fontSize: 15, fontWeight: 800, color: r.n ? C.navy : C.pudar }}>{r.n ? fmt(r.n, k.desimal ? 2 : 0) : "–"}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Bingkai>
  ));
}
