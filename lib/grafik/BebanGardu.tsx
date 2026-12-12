import { supabaseAdmin } from "@/lib/supabase-admin";
import { Bingkai } from "@/lib/gambar/Bingkai";
import { C, HURUF_JUDUL, tglPanjang } from "@/lib/gambar/gaya";
import { AreaUtama, Panel } from "@/lib/gambar/kartu";
import { GagalLaporan } from "@/lib/gambar/laporan";
import { arsir, awalKumulatif, BatangTegak, Donat, fmt, KartuInsight, KartuPeringkat, KepalaPanel, Legenda } from "./kit";
import { kiniTanggal, namaUlp, renderGrafik } from "./render";

/**
 * Grafik Kesehatan Beban Gardu (12 Des 2026) — pengukuran TERAKHIR tiap gardu
 * (`gardu_latest_state`, sama dengan alat data_gardu & menu Pengukuran Gardu).
 * Atas: sebaran % beban per 10% berwarna pita. Bawah: komposisi pita per ULP
 * (UP3) atau per penyulang (satu ULP), diurut dari porsi overload terbesar.
 * Ambang overload 80% & suhu 60 °C sama dengan Morning Brief / data_gardu.
 */

const OVERLOAD = 80;
const SUHU = 60;
const W = 1398;

const PITA = [
  { nama: "Ringan", ket: "< 40%", dari: -Infinity, warna: C.biruTerang },
  { nama: "Normal", ket: "40–59%", dari: 40, warna: C.hijau },
  { nama: "Waspada", ket: "60–79%", dari: 60, warna: C.amber },
  { nama: "Overload", ket: "80–99%", dari: 80, warna: C.oranye },
  { nama: "Kritis", ket: "≥ 100%", dari: 100, warna: C.merah },
];
const pitaKe = (p: number) => PITA.reduce((k, b, i) => (p >= b.dari ? i : k), 0);

interface Gardu { no: string; penyulang: string; ulp: string; persen: number; suhu: number | null; tgl: string | null; wo: boolean }

async function muat(ulp: string | null): Promise<Gardu[]> {
  const hasil: Gardu[] = [];
  // PostgREST membatasi 1000 baris per respons — tarik per halaman.
  for (let mulai = 0; ; mulai += 1000) {
    let q = supabaseAdmin.from("gardu_latest_state")
      .select("no_gardu,penyulang,petugas_unit,persen_beban,suhu_trafo,event_date,wo_sent_at")
      .not("persen_beban", "is", null)
      .order("no_gardu")
      .range(mulai, mulai + 999);
    if (ulp) q = q.eq("petugas_unit", ulp);
    const { data, error } = await q;
    if (error) throw new Error(`gardu_latest_state gagal: ${error.message}`);
    for (const r of data ?? []) {
      hasil.push({
        no: String(r.no_gardu), penyulang: String(r.penyulang ?? "—").toUpperCase(), ulp: String(r.petugas_unit ?? "—"),
        persen: Number(r.persen_beban), suhu: r.suhu_trafo === null ? null : Number(r.suhu_trafo),
        tgl: r.event_date ? String(r.event_date).slice(0, 10) : null, wo: !!r.wo_sent_at,
      });
    }
    if ((data ?? []).length < 1000) break;
  }
  return hasil;
}

/** Baris komposisi pita: label, batang 100% bersegmen berarsir, angka overload di kanan. */
function BarisTumpuk({ grup, tinggi }: { grup: { nama: string; n: number[]; total: number }[]; tinggi: number }) {
  const LABEL = 250;
  const KANAN = 170;
  const lb = W - LABEL - KANAN;
  return (
    <div style={{ display: "flex", flexDirection: "column", width: W }}>
      {grup.map((g, gi) => {
        const lebarSeg = g.n.map((v) => (v / (g.total || 1)) * lb);
        const awal = awalKumulatif(lebarSeg);
        const over = g.n[3] + g.n[4];
        return (
          <div key={g.nama} style={{ display: "flex", alignItems: "center", height: tinggi }}>
            <div style={{ width: LABEL, display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 18, fontWeight: 800, color: C.navy }}>{g.nama}</span>
              <span style={{ fontSize: 13.5, fontWeight: 600, color: C.pudar }}>{`${fmt(g.total)} gardu`}</span>
            </div>
            <svg width={lb} height={tinggi - 14} viewBox={`0 0 ${lb} ${tinggi - 14}`}>
              <defs>{PITA.map((b, k) => arsir(`bt${gi}${k}`, b.warna, k >= 3))}</defs>
              {lebarSeg.map((w, k) => {
                const x = awal[k];
                return w < 1 ? null : <rect key={k} x={x + 1.5} y={2} width={Math.max(w - 3, 1)} height={tinggi - 18} rx={6} fill={`url(#bt${gi}${k})`} stroke={PITA[k].warna} strokeWidth={2.5} />;
              })}
            </svg>
            <div style={{ width: KANAN, display: "flex", alignItems: "baseline", justifyContent: "flex-end", gap: 6 }}>
              <span style={{ fontFamily: HURUF_JUDUL, fontSize: 30, fontWeight: 800, color: over ? C.merah : C.hijau }}>{fmt(over)}</span>
              <span style={{ fontSize: 14, fontWeight: 700, color: C.tintaLembut }}>{`≥80% · ${g.total ? Math.round((over / g.total) * 100) : 0}%`}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export async function buatGrafikBebanGardu(ulp: string | null) {
  const kini = kiniTanggal();
  const gardu = await muat(ulp);
  if (!gardu.length) throw new GagalLaporan(`Belum ada pengukuran gardu untuk ${namaUlp(ulp)}.`);

  // Sebaran per 10%: 0–9 … 110–119, ≥120.
  const LACI = 13;
  const laci = Array<number>(LACI).fill(0);
  for (const g of gardu) laci[Math.min(Math.max(Math.floor(g.persen / 10), 0), LACI - 1)]++;
  const labelLaci = laci.map((_, i) => (i === LACI - 1 ? "≥120" : `${i * 10}–${i * 10 + 9}`));
  const warnaLaci = laci.map((_, i) => PITA[pitaKe(i * 10)].warna);

  const perPita = PITA.map((_, k) => gardu.filter((g) => pitaKe(g.persen) === k).length);
  const over = gardu.filter((g) => g.persen >= OVERLOAD);
  const overBelumWo = over.filter((g) => !g.wo).length;
  const panas = gardu.filter((g) => g.suhu !== null && g.suhu > SUHU).length;
  const enamBulan = new Date(Date.now() - 183 * 86_400_000).toISOString().slice(0, 10);
  const segar = gardu.filter((g) => g.tgl && g.tgl >= enamBulan).length;

  // Komposisi per ULP (UP3) atau per penyulang (ULP) — 8 kelompok dengan porsi overload terbesar.
  const kunci = (g: Gardu) => (ulp ? g.penyulang : g.ulp);
  const peta = new Map<string, number[]>();
  for (const g of gardu) {
    const n = peta.get(kunci(g)) ?? Array<number>(PITA.length).fill(0);
    n[pitaKe(g.persen)]++;
    peta.set(kunci(g), n);
  }
  const grup = [...peta]
    .map(([nama, n]) => ({ nama, n, total: n.reduce((a, v) => a + v, 0) }))
    .filter((g) => g.total >= (ulp ? 5 : 1))
    .sort((a, c) => (c.n[3] + c.n[4]) / c.total - (a.n[3] + a.n[4]) / a.total || c.total - a.total)
    .slice(0, ulp ? 6 : 4);
  const tinggiBaris = ulp ? 44 : 58;

  const pctOver = Math.round((over.length / gardu.length) * 100);
  const terburuk = grup[0];
  const insight = [
    `${fmt(over.length)} dari ${fmt(gardu.length)} gardu (${pctOver}%) berbeban ≥ ${OVERLOAD}%`,
    `${fmt(perPita[4])} di atas 100%`,
    terburuk ? `porsi overload terbesar: ${terburuk.nama} (${Math.round(((terburuk.n[3] + terburuk.n[4]) / terburuk.total) * 100)}%)` : null,
  ].filter(Boolean).join(" · ");

  return renderGrafik((gambar, dibuat) => (
    <Bingkai
      gambar={gambar}
      unit={namaUlp(ulp).toUpperCase()}
      judul="KESEHATAN"
      judulAksen="BEBAN GARDU"
      meta={[
        { ikon: "kalender", teks: `Keadaan ${tglPanjang(kini.tgl)}` },
        { ikon: "lokasi", teks: namaUlp(ulp) },
        { ikon: "petir", teks: "Pengukuran terakhir tiap gardu" },
      ]}
      keterangan={
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          {PITA.map((p) => (
            <div key={p.nama} style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <div style={{ width: 13, height: 13, borderRadius: 7, background: p.warna }} />
              <span>{`${p.nama} ${p.ket}`}</span>
            </div>
          ))}
          <span>{`· ${Math.round((segar / gardu.length) * 100)}% diukur ≤ 6 bulan terakhir`}</span>
        </div>
      }
      dibuat={dibuat}
    >
      <AreaUtama>
        <KepalaPanel
          judul={`Sebaran beban gardu — ${namaUlp(ulp)}`}
          insight={insight}
          legenda={<Legenda butir={[{ teks: "jumlah gardu per rentang % beban", warna: C.biru }]} />}
        />
        <BatangTegak id="bg" lebar={W} tinggi={ulp ? 310 : 330} label={labelLaci} nilai={laci} warna={warnaLaci} />
        <div style={{ display: "flex", flexDirection: "column", marginTop: 6, paddingTop: 10, borderTop: `1px dashed ${C.garis}` }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 12, marginBottom: 4 }}>
            <span style={{ fontFamily: HURUF_JUDUL, fontSize: 22, fontWeight: 800, color: C.navy }}>{ulp ? "Penyulang dengan porsi overload terbesar" : "Komposisi beban per ULP"}</span>
            <span style={{ fontSize: 15, fontWeight: 600, color: C.tintaLembut }}>{ulp ? "penyulang ≥ 5 gardu terukur" : "diurut dari porsi ≥ 80% terbesar"}</span>
          </div>
          <BarisTumpuk grup={grup} tinggi={tinggiBaris} />
        </div>
      </AreaUtama>
      <Panel>
        <div style={{ height: 244, flexShrink: 0, display: "flex", alignItems: "center", gap: 14, background: C.putih, border: "2px solid #C6DBF3", borderRadius: 16, padding: "0 16px" }}>
          <Donat ukuran={200} potong={PITA.map((p, k) => ({ nilai: perPita[k], warna: p.warna }))} tengah={fmt(gardu.length)} bawah="gardu" />
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {PITA.map((p, k) => (
              <div key={p.nama} style={{ display: "flex", alignItems: "center", gap: 7 }}>
                <div style={{ width: 11, height: 11, borderRadius: 6, background: p.warna }} />
                <span style={{ width: 82, fontSize: 15, fontWeight: 700, color: C.tintaLembut }}>{p.nama}</span>
                <span style={{ fontSize: 16, fontWeight: 800, color: C.navy }}>{perPita[k] && perPita[k] / gardu.length < 0.005 ? "<1%" : `${Math.round((perPita[k] / gardu.length) * 100)}%`}</span>
              </div>
            ))}
          </div>
        </div>
        <KartuInsight judul={`Overload ≥ ${OVERLOAD}% belum di-WO`} nilai={fmt(overBelumWo)} ket={`dari ${fmt(over.length)} gardu overload`} warna={overBelumWo ? C.merah : C.hijau} tinggi={110} />
        <KartuInsight judul={`Suhu trafo > ${SUHU} °C`} nilai={fmt(panas)} ket="gardu pada pengukuran terakhir" warna={panas ? C.oranye : C.hijau} tinggi={110} />
        <KartuPeringkat
          judul="Beban tertinggi"
          butir={[...gardu].sort((a, c) => c.persen - a.persen).slice(0, 4).map((g) => ({ nama: `${g.no} · ${g.penyulang}`, nilai: g.persen, teks: `${fmt(g.persen)}%` }))}
          warna={C.merah}
        />
      </Panel>
    </Bingkai>
  ));
}
