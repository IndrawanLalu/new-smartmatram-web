import type { GambarBingkai } from "./aset";
import { ATAS_ISI, Bingkai, TINGGI_FOOTER } from "./Bingkai";
import { C, G_LEBAR, G_TINGGI, tglPanjang } from "./gaya";
import { Ikon } from "./ikon";
import { Sel } from "./Tabel";

/**
 * Gambar Realisasi LM Mingguan (12 Des 2026) — isi tab LM Mingguan di
 * Realisasi Harian LM: baris total + rincian × M1–M4 (ISO bisa M5) + Total.
 * Sel = realisasi besar, di sampingnya "T 14 · 86%" bila baris diberi SLA
 * (hijau ≥ target, oranye di bawahnya — sama dengan layar).
 */

export interface BarisGambarMingguan {
  id: string;
  uraian: string;
  keterangan: string;
  satuan: string;
  /** Baris utama (bukan rincian). */
  kepala: boolean;
  /** Belum ada sumber di SMART — sel dikosongkan. */
  kosong: boolean;
  desimal: boolean;
  nilai: number[];
  target: (number | null)[];
  total: number;
  targetTotal: number | null;
}

export interface KolomMinggu {
  label: string;
  rentang: string;
}

interface Props {
  gambar: GambarBingkai;
  ulp: string;
  /** "November 2026" */
  periode: string;
  sistem: string;
  ketSistem: string;
  /** YYYY-MM-DD — hari terakhir yang datanya ikut. */
  dataSampai: string;
  minggu: KolomMinggu[];
  /** Indeks minggu berjalan, -1 = bulan sudah lewat. */
  sekarang: number;
  baris: BarisGambarMingguan[];
  halaman: number;
  jumlahHalaman: number;
  dibuat: string;
}

// Tata letak: satu tabel selebar gambar.
const KIRI = 24;
const LEBAR = G_LEBAR - 2 * KIRI;
const DALAM = LEBAR - 32;
const BAWAH = G_TINGGI - TINGGI_FOOTER - 12;
const L_URAIAN = 560;
const L_SATUAN = 150;
const L_TOTAL = 250;
const T_KEPALA = 62;
const T_CATATAN = 34;
/** Ruang baris = tinggi kotak − padding − kepala − catatan. */
export const RUANG_BARIS = BAWAH - ATAS_ISI - 28 - T_KEPALA - 6 - T_CATATAN;
export const T_BARIS_MIN = 42;
const T_BARIS_MAKS = 64;

const angka = (n: number, desimal: boolean) =>
  n === 0 ? "–" : n.toLocaleString("id-ID", { maximumFractionDigits: desimal ? 2 : 0 });
const angkaTarget = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 1 });

export function LmMingguan(p: Props) {
  const lMinggu = Math.floor((DALAM - L_URAIAN - L_SATUAN - L_TOTAL) / p.minggu.length);
  const tBaris = Math.max(T_BARIS_MIN, Math.min(T_BARIS_MAKS, Math.floor(RUANG_BARIS / Math.max(p.baris.length, 1))));
  const lega = tBaris >= 52;
  const semua = p.ulp === "SEMUA";

  return (
    <Bingkai
      gambar={p.gambar}
      unit={semua ? "UP3 MATARAM" : `ULP ${p.ulp}`}
      judul="REALISASI LM MINGGUAN"
      judulAksen={semua ? "UP3 MATARAM" : `ULP ${p.ulp}`}
      meta={[
        { ikon: "kalender", teks: p.periode },
        { ikon: "lapisan", teks: `Minggu: ${p.sistem}` },
        { ikon: "jamPasir", teks: `Data s.d. ${tglPanjang(p.dataSampai).replace(/ \d{4}$/, "")}` },
        ...(p.jumlahHalaman > 1 ? [{ ikon: "dokumen" as const, teks: `Hal. ${p.halaman}/${p.jumlahHalaman}` }] : []),
      ]}
      keterangan={
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <span>Angka besar = realisasi</span>
          <span>·</span>
          <span>T = target (SLA bulanan dibagi per hari)</span>
          {([[C.hijau, "≥ target"], [C.oranye, "di bawah target"]] as const).map(([w, t]) => (
            <div key={t} style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <div style={{ width: 13, height: 13, borderRadius: 7, background: w }} />
              <span>{t}</span>
            </div>
          ))}
          <span>·</span>
          <div style={{ width: 16, height: 16, borderRadius: 4, background: C.biruTerang }} />
          <span>minggu berjalan · – nihil</span>
        </div>
      }
      dibuat={p.dibuat}
    >
      <div
        style={{
          position: "absolute", top: ATAS_ISI, left: KIRI, width: LEBAR, height: BAWAH - ATAS_ISI,
          display: "flex", flexDirection: "column", background: C.putih, borderRadius: 18, border: "1px solid #CFDDF0",
          padding: "14px 16px",
        }}
      >
        {/* Kepala */}
        <div style={{ display: "flex", height: T_KEPALA, flexShrink: 0, color: C.putih, fontSize: 20, fontWeight: 700, borderRadius: 8, overflow: "hidden" }}>
          <Sel k={{ lebar: L_URAIAN, rata: "kiri" }} style={{ background: C.navy, gap: 9 }}>
            <Ikon nama="lapisan" ukuran={22} warna={C.putih} />
            <span>Uraian Pekerjaan</span>
          </Sel>
          <Sel k={{ lebar: L_SATUAN }} style={{ background: C.navy, borderLeft: "1px solid rgba(255,255,255,.25)" }}>
            <span>Satuan</span>
          </Sel>
          {p.minggu.map((w, i) => (
            <Sel
              key={w.label}
              k={{ lebar: lMinggu }}
              style={{ background: i === p.sekarang ? C.biruTerang : C.navy, borderLeft: "1px solid rgba(255,255,255,.25)", flexDirection: "column" }}
            >
              <span>{w.label}</span>
              <span style={{ fontSize: 14, fontWeight: 600, opacity: 0.9 }}>{w.rentang}</span>
            </Sel>
          ))}
          <Sel k={{ lebar: L_TOTAL }} style={{ background: C.hijau, borderLeft: "1px solid rgba(255,255,255,.25)" }}>
            <span>Total Bulan</span>
          </Sel>
        </div>

        {/* Badan */}
        <div style={{ display: "flex", flexDirection: "column", marginTop: 4, flexGrow: 1 }}>
          {p.baris.map((b) => (
            <div
              key={b.id}
              style={{ display: "flex", height: tBaris, flexShrink: 0, background: b.kepala ? C.biruMuda : C.putih, borderBottom: `1px solid ${C.garis}` }}
            >
              <Sel k={{ lebar: L_URAIAN, rata: "kiri" }} style={{ paddingLeft: b.kepala ? 16 : 46 }}>
                <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                  <div style={{ display: "block", fontSize: b.kepala ? 19 : 17.5, fontWeight: b.kepala ? 800 : 600, color: C.tinta, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: L_URAIAN - 60 }}>
                    {b.uraian}
                  </div>
                  {lega && (
                    <div style={{ display: "block", fontSize: 12.5, fontWeight: 600, color: C.pudar, fontStyle: b.kosong ? "italic" : "normal", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: L_URAIAN - 60 }}>
                      {b.keterangan}
                    </div>
                  )}
                </div>
              </Sel>
              <Sel k={{ lebar: L_SATUAN }} style={{ borderLeft: `1px solid ${C.garis}`, fontSize: 15, fontWeight: 600, color: C.tintaLembut }}>
                <span>{b.satuan}</span>
              </Sel>
              {b.nilai.map((n, i) => (
                <Sel key={i} k={{ lebar: lMinggu }} style={{ borderLeft: `1px solid ${C.garis}`, ...(i === p.sekarang ? { background: "#EAF3FE" } : {}) }}>
                  {b.kosong ? <span /> : <Isi n={n} target={b.target[i]} desimal={b.desimal} tebal={b.kepala} nanti={p.sekarang >= 0 && i > p.sekarang} sempit={lMinggu < 220} />}
                </Sel>
              ))}
              <Sel k={{ lebar: L_TOTAL }} style={{ borderLeft: `2px solid ${C.hijau}55`, background: C.hijauMuda }}>
                {b.kosong ? <span /> : <Isi n={b.total} target={b.targetTotal} desimal={b.desimal} tebal warna={C.hijauTua} />}
              </Sel>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", height: T_CATATAN, alignItems: "flex-end", gap: 6, fontSize: 15.5, fontWeight: 500, color: C.tintaLembut }}>
          <span style={{ fontWeight: 700 }}>{`Minggu ${p.sistem}:`}</span>
          <span>{`${p.ketSistem} · semua pekerjaan yang sudah dikirim, termasuk yang belum diverifikasi · baris tanpa SLA tidak diberi target`}</span>
        </div>
      </div>
    </Bingkai>
  );
}

/** Realisasi besar + pil "T 14 · 86%" di sampingnya. Minggu yang belum tiba: target saja, tanpa persen. */
function Isi({ n, target, desimal, tebal, nanti, sempit, warna = C.tinta }: { n: number; target: number | null; desimal: boolean; tebal?: boolean; nanti?: boolean; sempit?: boolean; warna?: string }) {
  const persen = target && !nanti ? Math.round((n / target) * 100) : null;
  const capai = target !== null && (nanti || n >= target);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: sempit ? 6 : 9 }}>
      <span style={{ fontSize: (tebal ? 24 : 21) - (sempit ? 2 : 0), fontWeight: tebal ? 800 : 700, color: n ? warna : C.pudar }}>{angka(n, desimal)}</span>
      {target !== null && (
        <div
          style={{
            display: "flex", alignItems: "center", gap: 5, fontSize: sempit ? 12.5 : 13.5, fontWeight: 700, borderRadius: 9, padding: sempit ? "2px 6px" : "2px 8px",
            color: capai ? C.hijauTua : C.oranyeTua, background: nanti ? C.zebra : capai ? C.hijauMuda : C.oranyeMuda,
            border: `1px solid ${nanti ? C.garis : capai ? C.hijau + "44" : C.oranye + "44"}`,
          }}
        >
          <span style={{ color: C.tintaLembut, fontWeight: 600 }}>{`T ${angkaTarget(target)}`}</span>
          {persen !== null && <span>{`${persen}%`}</span>}
        </div>
      )}
    </div>
  );
}
