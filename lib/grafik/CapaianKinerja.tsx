import { supabaseAdmin } from "@/lib/supabase-admin";
import { META } from "@/app/admin/kinerja-yantek/_lib/kinerjaMeta";
import { Bingkai } from "@/lib/gambar/Bingkai";
import { BULAN, C } from "@/lib/gambar/gaya";
import { AreaUtama, Panel } from "@/lib/gambar/kartu";
import { GagalLaporan } from "@/lib/gambar/laporan";
import { BatangMendatar, fmt, KartuInsight, KartuPeringkat, KepalaPanel, Legenda, Meteran } from "./kit";
import { kiniTanggal, namaUlp, renderGrafik } from "./render";

/**
 * Grafik Capaian Kinerja Pelayanan Teknik (12 Des 2026) — "grafik peluru":
 * capaian SLA tiap jenis pekerjaan (realisasi ÷ SLA, sama dengan Rekap
 * Kinerja), garis putus = laju hari berjalan (porsi bulan yang sudah lewat).
 * Batang di kiri garis laju = tertinggal dari jalur. Angka dari `rekap_kinerja`.
 *
 * Warna: bulan selesai = ambang 80/50 (sama dengan gambar Rekap Kinerja).
 * Bulan BERJALAN = relatif terhadap laju (capaian ÷ laju ≥ 1 hijau, ≥ 0,7
 * oranye, sisanya merah) — di tengah bulan ambang absolut membuat semua merah,
 * padahal sebagian sesuai jalur.
 */

const ULP = ["AMPENAN", "CAKRANEGARA", "GERUNG", "TANJUNG"];

interface Baris { kunci: string; sla: number | null; realisasi: number | null; belum: number }

async function rekap(ulp: string | null, tahun: number, bulan: number): Promise<Map<string, Baris>> {
  const { data, error } = await supabaseAdmin.rpc("rekap_kinerja", { p_ulp: ulp, p_tahun: tahun, p_bulan: bulan });
  // Gagal baca ≠ nol (teknisaplikasi butir 6).
  if (error) throw new Error(`rekap_kinerja gagal: ${error.message}`);
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return new Map(((data ?? []) as Record<string, unknown>[]).map((r) => [String(r.kunci), {
    kunci: String(r.kunci), sla: n(r.sla), realisasi: n(r.realisasi), belum: Number(r.belum_disetujui ?? 0),
  }]));
}

const capaian = (b?: Baris) => (b && b.sla && b.realisasi !== null ? Math.round((b.realisasi / b.sla) * 100) : null);
const warnaAbsolut = (p: number | null) => (p === null ? C.pudar : p >= 80 ? C.hijau : p >= 50 ? C.oranye : C.merah);
const warnaLaju = (p: number | null, laju: number | null) => {
  if (laju === null || p === null) return warnaAbsolut(p);
  const r = p / 100 / laju;
  return r >= 1 ? C.hijau : r >= 0.7 ? C.oranye : C.merah;
};
const rata = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + Math.min(b, 100), 0) / xs.length) : null);

export async function buatGrafikCapaianKinerja(ulp: string | null, tahun: number, bulan: number) {
  const kini = kiniTanggal();
  const periode = `${tahun}-${String(bulan).padStart(2, "0")}`;
  if (periode > kini.tgl.slice(0, 7)) throw new GagalLaporan(`Bulan ${periode} belum dimulai.`);
  const hariBulan = new Date(tahun, bulan, 0).getDate();
  const berjalan = periode === kini.tgl.slice(0, 7);
  const laju = berjalan ? Number(kini.tgl.slice(8, 10)) / hariBulan : null;

  const [utama, ...perUlp] = await Promise.all([
    rekap(ulp, tahun, bulan),
    ...(ulp ? [] : ULP.map((u) => rekap(u, tahun, bulan))),
  ]);

  const baris = META.map((m) => ({ m, b: utama.get(m.kunci), p: capaian(utama.get(m.kunci)) }));
  const berSla = baris.filter((x) => x.p !== null);
  if (!berSla.length) throw new GagalLaporan(`Belum ada SLA untuk ${namaUlp(ulp)} ${BULAN[bulan - 1]} ${tahun} — atur di Rekap Kinerja.`);
  // Urut capaian terendah di atas: yang perlu dikejar terbaca lebih dulu.
  const urut = [...berSla].sort((a, b) => a.p! - b.p!);
  const rataan = rata(berSla.map((x) => x.p!));
  const tercapai = berSla.filter((x) => x.p! >= 80).length;
  const tertinggal = laju === null ? berSla.filter((x) => x.p! < 100).length : berSla.filter((x) => x.p! / 100 < laju).length;
  const menunggu = baris.reduce((a, x) => a + (x.b?.belum ?? 0), 0);
  const peringkatUlp = perUlp
    .map((peta, i) => ({ nama: ULP[i], nilai: rata(META.map((m) => capaian(peta.get(m.kunci))).filter((v): v is number => v !== null)) ?? 0 }))
    .sort((a, b) => b.nilai - a.nilai)
    .map((x) => ({ ...x, teks: `${x.nilai}%` }));

  const terendah = urut[0];
  const insight = [
    laju !== null ? `${berSla.length - tertinggal} dari ${berSla.length} jenis di depan jalur` : `${tercapai} dari ${berSla.length} jenis pekerjaan ≥ 80%`,
    laju !== null ? `${tertinggal} di bawah laju hari ke-${Number(kini.tgl.slice(8, 10))}` : null,
    `terendah: ${terendah.m.jenis} (${terendah.p}%)`,
  ].filter(Boolean).join(" · ");
  const tinggiBaris = Math.min(64, Math.floor(600 / urut.length));
  const warnaCapaian = (p: number | null) => warnaLaju(p, laju);

  return renderGrafik((gambar, dibuat) => (
    <Bingkai
      gambar={gambar}
      unit={namaUlp(ulp).toUpperCase()}
      judul="CAPAIAN KINERJA"
      judulAksen="PELAYANAN TEKNIK"
      meta={[
        { ikon: "kalender", teks: `${BULAN[bulan - 1]} ${tahun}` },
        { ikon: "lokasi", teks: namaUlp(ulp) },
        { ikon: "sasaran", teks: "Capaian = realisasi ÷ SLA" },
      ]}
      keterangan={
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          {(laju !== null
            ? ([[C.hijau, "di depan jalur"], [C.oranye, "sedikit tertinggal"], [C.merah, "jauh tertinggal"]] as const)
            : ([[C.hijau, "≥ 80%"], [C.oranye, "50–79%"], [C.merah, "< 50%"]] as const)
          ).map(([w, t]) => (
            <div key={t} style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <div style={{ width: 13, height: 13, borderRadius: 7, background: w }} />
              <span>{t}</span>
            </div>
          ))}
          {laju !== null && <span>{`· laju = hari ke-${Number(kini.tgl.slice(8, 10))} dari ${hariBulan} (${Math.round(laju * 100)}%)`}</span>}
          <span>· termasuk yang belum disetujui</span>
        </div>
      }
      dibuat={dibuat}
    >
      <AreaUtama>
        <KepalaPanel
          judul={`Capaian SLA per jenis pekerjaan — ${namaUlp(ulp)}`}
          insight={insight}
          legenda={<Legenda butir={[{ teks: "Capaian SLA", warna: C.biru }, ...(laju !== null ? [{ teks: "Laju hari berjalan", warna: C.navyTua, garis: true }] : []), { teks: "Target 100%", warna: C.hijau, garis: true }]} />}
        />
        <div style={{ display: "flex", marginTop: 6 }}>
          <BatangMendatar
            id="ck"
            lebar={1398}
            skala={120}
            tinggiBaris={tinggiBaris}
            lebarLabel={400}
            acuan={[
              ...(laju !== null ? [{ nilai: laju * 100, teks: `laju ${Math.round(laju * 100)}%`, warna: C.navyTua }] : []),
              { nilai: 100, teks: "target 100%", warna: C.hijau },
            ]}
            baris={urut.map(({ m, b, p }) => ({
              label: m.jenis,
              sub: `${fmt(b!.realisasi ?? 0, m.desimal ? 2 : 0)} dari SLA ${fmt(b!.sla ?? 0, m.desimal ? 2 : 0)} ${m.satuan}`,
              nilai: p,
              warna: warnaCapaian(p),
              teks: `${p}%`,
              teksKecil: p! >= 100 ? "tercapai" : laju === null ? undefined : p! / 100 < laju ? "tertinggal" : "di depan jalur",
            }))}
          />
        </div>
      </AreaUtama>
      <Panel>
        <div style={{ height: 250, flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: C.putih, border: "2px solid #C6DBF3", borderRadius: 16 }}>
          <div style={{ fontSize: 19, fontWeight: 800, color: C.navy, marginBottom: 4 }}>Rata-rata capaian SLA</div>
          <Meteran lebar={330} persen={rataan} warna={warnaCapaian(rataan)} label={`${berSla.length} jenis · maks 100% per jenis`} laju={laju} />
        </div>
        <KartuInsight judul="Tertinggal dari jalur" nilai={String(tertinggal)} ket={`dari ${berSla.length} jenis pekerjaan`} warna={tertinggal ? C.merah : C.hijau} tinggi={110} />
        <KartuInsight judul="Menunggu persetujuan" nilai={fmt(menunggu)} ket="pekerjaan belum disetujui admin" warna={C.oranye} tinggi={110} />
        {peringkatUlp.length > 0 ? (
          <KartuPeringkat judul="Peringkat ULP (rata-rata capaian)" butir={peringkatUlp} warna={C.biru} />
        ) : (
          <KartuPeringkat
            judul="Sisa menuju SLA (terjauh)"
            butir={urut.filter((x) => x.p! < 100).slice(0, 4).map(({ m, b, p }) => ({
              nama: m.jenis.replace("Pengukuran Beban Gardu dan Tegangan Ujung", "Pengukuran Gardu"),
              nilai: 100 - p!,
              teks: `${fmt((b!.sla ?? 0) - (b!.realisasi ?? 0), m.desimal ? 1 : 0)} ${m.satuan}`,
            }))}
            warna={C.merah}
          />
        )}
      </Panel>
    </Bingkai>
  ));
}
