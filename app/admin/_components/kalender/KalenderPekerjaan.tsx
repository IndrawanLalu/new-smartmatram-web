"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CalendarDays, Loader2, TriangleAlert } from "lucide-react";
import { useCurrentUser } from "@/app/admin/_context/UserContext";
import { useToast } from "@/app/admin/_components/Toast";
import { bulanWoBawaan } from "@/app/admin/_components/SusunWoSegmen";
import { BTN_PRIMARY, CARD, CHIP, CHIP_OFF, CHIP_ON, FIELD, PANEL_HEAD } from "@/app/admin/_ui";
import { LABEL_SUMBER, labelSumber } from "@/lib/sumberSegmen";
import { muatPenyulangTiang, type PetaTiang } from "@/lib/garduTiang";
import TandaTiang from "@/app/admin/_components/TandaTiang";
import { useKalenderPekerjaan, type KunciKalender } from "@/app/admin/_hooks/useKalenderPekerjaan";
import BarisKalender, { km } from "./BarisKalender";
import PadankanModal from "./PadankanModal";

/**
 * Kalender pekerjaan per penyulang (rencana-kalender-pekerjaan.md): bulan apa
 * penyulang/objeknya dikerjakan, supaya admin tidak lupa me-WO-kan. Sel
 * penyulang = % km yang dikerjakan bulan itu; klik penyulang untuk objeknya.
 *
 * K1: satu baris per penyulang × sumber segmen, centang → Susun WO. Kalender
 * hanya MEMILIH; WO tetap terbit lewat Susun WO beserta semua penjaganya.
 * K3: dipakai Perabasan, Inspeksi JTM Tier 1/2, Inspeksi JTR. Siklus diatur
 * MANUAL per ULP (UP3 semua ULP, admin ULP sendiri), 1–24 bulan.
 * K4: Inspeksi Gardu Tier 1/2 & Pemeliharaan Gardu — objek gardu, dihitung
 * jumlah gardu (bukan km), bertanda tiang JTM (G3). Siklus Pemeliharaan =
 * 12 ÷ frekuensi di Kriteria WO Pemeliharaan (satu angka, kalender-gardu.sql).
 */

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const BULAN_PANJANG = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const TH = "px-2 py-2 text-[11px] font-semibold text-ink-soft border-b border-line whitespace-nowrap";
const URUT_SUMBER = Object.keys(LABEL_SUMBER);
const SIKLUS_BEBAS = Array.from({ length: 24 }, (_, i) => i + 1);
/** Pemeliharaan Gardu: 12 ÷ frekuensi per tahun (1–12 kali). */
const SIKLUS_FREKUENSI = [1, 2, 3, 4, 6, 12];
const BANTU_SIKLUS = "Diatur manual per ULP — UP3 semua ULP, admin ULP-nya sendiri";

interface Istilah {
  label: string;
  judul: string;
  kerja: string;
  siklus: string;
  satuan: "segmen" | "gardu";
  /** false = dihitung jumlah gardu, tanpa km. */
  km: boolean;
  pilihanSiklus: number[];
  bantuSiklus: string;
}
const ISTILAH: Record<KunciKalender, Istilah> = {
  perabasan: { label: "Perabasan", judul: "Kalender perabasan", kerja: "dirabas", siklus: "Siklus rabas", satuan: "segmen", km: true, pilihanSiklus: SIKLUS_BEBAS, bantuSiklus: BANTU_SIKLUS },
  jtm: { label: "Tier 1", judul: "Kalender inspeksi JTM Tier 1", kerja: "diinspeksi", siklus: "Siklus Tier 1", satuan: "segmen", km: true, pilihanSiklus: SIKLUS_BEBAS, bantuSiklus: BANTU_SIKLUS },
  jtm2: { label: "Tier 2", judul: "Kalender inspeksi JTM Tier 2", kerja: "diinspeksi", siklus: "Siklus Tier 2", satuan: "segmen", km: true, pilihanSiklus: SIKLUS_BEBAS, bantuSiklus: BANTU_SIKLUS },
  jtr: { label: "JTR", judul: "Kalender inspeksi JTR", kerja: "diinspeksi", siklus: "Siklus JTR", satuan: "gardu", km: true, pilihanSiklus: SIKLUS_BEBAS, bantuSiklus: BANTU_SIKLUS },
  igardu1: { label: "Tier 1", judul: "Kalender inspeksi gardu Tier 1", kerja: "diinspeksi", siklus: "Siklus Tier 1", satuan: "gardu", km: false, pilihanSiklus: SIKLUS_BEBAS, bantuSiklus: BANTU_SIKLUS },
  igardu2: { label: "Tier 2", judul: "Kalender inspeksi gardu Tier 2", kerja: "diinspeksi", siklus: "Siklus Tier 2", satuan: "gardu", km: false, pilihanSiklus: SIKLUS_BEBAS, bantuSiklus: BANTU_SIKLUS },
  hargardu: {
    label: "Pemeliharaan", judul: "Kalender pemeliharaan gardu", kerja: "dipelihara", siklus: "Siklus pemeliharaan", satuan: "gardu", km: false,
    pilihanSiklus: SIKLUS_FREKUENSI,
    bantuSiklus: "Sama dengan frekuensi per tahun di Kriteria WO Pemeliharaan (siklus = 12 ÷ frekuensi) — mengubah di sini mengubah Kriteria",
  },
};
const GARDU_SAJA = new Set<KunciKalender>(["igardu1", "igardu2", "hargardu"]);

const namaBulan = (ym: string) => `${BULAN_PANJANG[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
/** Pilihan bulan usulan: bulan ini dan bulan depan ("YYYY-MM"). */
function duaBulan() {
  const d = new Date();
  const ym = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`;
  return [ym(d), ym(new Date(d.getFullYear(), d.getMonth() + 1, 1))];
}

export interface PilihanKalender {
  jenis: KunciKalender;
  ulp: string;
  segmen: string[];
  /** "YYYY-MM" */
  bulan: string;
}

interface Props {
  /** Lebih dari satu = chip pilihan (JTM: Tier 1 / Tier 2). */
  jenis: KunciKalender[];
  ulp: string;
  tahun: number;
  onSusun: (v: PilihanKalender) => void;
}

export default function KalenderPekerjaan({ jenis: daftarJenis, ulp, tahun, onSusun }: Props) {
  const user = useCurrentUser();
  const toast = useToast();
  const [jenis, setJenis] = useState(daftarJenis[0]);
  const [bulanWo, setBulanWo] = useState(bulanWoBawaan);
  const d = useKalenderPekerjaan(jenis, ulp, tahun, `${bulanWo}-01`);
  const [buka, setBuka] = useState<Set<string>>(new Set());
  const [hanyaUsulan, setHanyaUsulan] = useState(false);
  const [sumber, setSumber] = useState<string | null>("");
  const [pilih, setPilih] = useState<Set<string>>(new Set());
  /** "ULP|PENYULANG" yang modal Padankan-nya terbuka. */
  const [padan, setPadan] = useState<string | null>(null);
  const ist = ISTILAH[jenis];
  const segmenan = ist.satuan === "segmen";
  /** G3: penyulang gardu menurut tiang JTM, dicap ULP-nya (gagal = tanpa tanda). */
  const [tiang, setTiang] = useState<{ ulp: string; peta: PetaTiang } | null>(null);
  const perluTiang = daftarJenis.some((j) => GARDU_SAJA.has(j));
  useEffect(() => {
    if (!perluTiang) return;
    let hidup = true;
    muatPenyulangTiang(ulp === "SEMUA" ? undefined : ulp).then((peta) => { if (hidup) setTiang({ ulp, peta }); }, () => {});
    return () => { hidup = false; };
  }, [perluTiang, ulp]);
  const petaTiang = GARDU_SAJA.has(jenis) && tiang?.ulp === ulp ? tiang.peta : null;

  const daftarUlp = useMemo(() => [...new Set(d.penyulang.map((p) => p.ulp))].sort(), [d.penyulang]);
  const hitungSumber = useMemo(() => {
    const n = new Map<string | null, number>();
    for (const p of d.penyulang) n.set(p.sumber, (n.get(p.sumber) ?? 0) + p.segmen.length);
    return [...n].sort((a, b) => URUT_SUMBER.indexOf(a[0] ?? "") - URUT_SUMBER.indexOf(b[0] ?? ""));
  }, [d.penyulang]);
  const banyakSumber = hitungSumber.length > 1;
  const sesuai = useMemo(() => d.penyulang.filter((p) => sumber === "" || p.sumber === sumber), [d.penyulang, sumber]);
  const tampil = useMemo(
    () => (hanyaUsulan ? sesuai.filter((p) => p.usulan.length > 0).sort((a, b) => b.usulanKm - a.usulanKm) : sesuai),
    [sesuai, hanyaUsulan],
  );
  const totalUsulan = sesuai.reduce((a, p) => ({ km: a.km + p.usulanKm, n: a.n + (p.usulan.length > 0 ? 1 : 0) }), { km: 0, n: 0 });

  // Yang dipilih dibaca dari data hidup; WO satu ULP, jadi ULP lain dikunci.
  const dipilih = useMemo(() => d.penyulang.flatMap((p) => p.segmen).filter((s) => pilih.has(s.id) && !s.wo_aktif), [d.penyulang, pilih]);
  const ulpPilih = dipilih[0]?.ulp ?? null;
  const kmPilih = dipilih.reduce((a, s) => a + (s.km ?? 0), 0);
  const nPenyulangPilih = new Set(dipilih.map((s) => `${s.ulp}|${s.penyulang}`)).size;

  const adaPadanan = useMemo(() => new Set(d.padanan.map((x) => `${x.ulp}|${x.penyulang}`)), [d.padanan]);
  const oleh = user.name ?? user.email ?? "";
  /** Toast + true/false — modal menutup pilihannya hanya bila berhasil. */
  const aksi = async (fn: () => Promise<void>, ok: string) => {
    try { await fn(); toast.success(ok); return true; } catch (e) { toast.error(e instanceof Error ? e.message : "Gagal"); return false; }
  };

  const bolehAtur = (u: string) => user.role === "UP3" || (user.role === "admin" && user.unit?.toUpperCase() === u);
  const ubahPilih = (id: string[], aktif: boolean) =>
    setPilih((p) => { const n = new Set(p); for (const x of id) { if (aktif) n.add(x); else n.delete(x); } return n; });
  const tukar = (k: string) => setBuka((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  // Ganti jenis = objek lain sama sekali: pilihan & saringan sumber mulai baru.
  const gantiJenis = (j: KunciKalender) => { setJenis(j); setPilih(new Set()); setSumber(""); };

  const ubahSiklus = (u: string, bulan: number) =>
    void aksi(() => d.simpanSiklus(u, bulan, oleh), `${ist.siklus} ${u}: ${bulan} bulan`);

  return (
    <>
    <div className={`${CARD} overflow-hidden`}>
      <div className={PANEL_HEAD}>
        <CalendarDays size={14} className="text-white/80" />
        <span className="text-white font-semibold text-xs">{ist.judul} per penyulang · {tahun}</span>
      </div>

      <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-line">
        {daftarJenis.length > 1 && (
          <>
            {daftarJenis.map((j) => (
              <button key={j} onClick={() => gantiJenis(j)} className={`${CHIP} ${jenis === j ? CHIP_ON : CHIP_OFF}`}>{ISTILAH[j].label}</button>
            ))}
            <span className="mx-1 h-5 w-px bg-line" />
          </>
        )}
        {banyakSumber && (
          <>
            <button onClick={() => setSumber("")} className={`${CHIP} ${sumber === "" ? CHIP_ON : CHIP_OFF}`}>Semua sumber</button>
            {hitungSumber.map(([k, n]) => (
              <button key={k ?? "-"} onClick={() => setSumber(k)} className={`${CHIP} ${sumber === k ? CHIP_ON : CHIP_OFF}`}>
                {labelSumber(k)} <span className="opacity-70">{n}</span>
              </button>
            ))}
            <span className="mx-1 h-5 w-px bg-line" />
          </>
        )}
        <button onClick={() => setHanyaUsulan(false)} className={`${CHIP} ${!hanyaUsulan ? CHIP_ON : CHIP_OFF}`}>
          Semua penyulang <span className="opacity-70">{sesuai.length}</span>
        </button>
        <button onClick={() => setHanyaUsulan(true)} className={`${CHIP} ${hanyaUsulan ? CHIP_ON : CHIP_OFF}`}>
          Usulan WO <span className="opacity-70">{ist.km ? `${totalUsulan.n} · ${km(totalUsulan.km)} km` : totalUsulan.n}</span>
        </button>
        <label className="flex items-center gap-1.5 text-xs text-ink-soft">
          untuk
          <select value={bulanWo} onChange={(e) => setBulanWo(e.target.value)} className={`${FIELD} h-8 py-0`} aria-label="Bulan WO usulan">
            {duaBulan().map((b) => <option key={b} value={b}>{namaBulan(b)}</option>)}
          </select>
        </label>
        <div className="ml-auto flex flex-wrap items-center gap-3 text-xs text-ink-soft">
          {daftarUlp.map((u) => (
            <label key={u} className="flex items-center gap-1.5" title={ist.bantuSiklus}>
              {ist.siklus} {daftarUlp.length > 1 ? u : ""}
              <select value={d.siklusUlp(u)} disabled={!bolehAtur(u)} onChange={(e) => ubahSiklus(u, Number(e.target.value))}
                className={`${FIELD} h-8 py-0 disabled:opacity-60`} aria-label={`${ist.siklus} ${u}`}>
                {ist.pilihanSiklus.map((n) => <option key={n} value={n}>{n} bulan</option>)}
              </select>
            </label>
          ))}
        </div>
      </div>
      <p className="px-4 pt-2 text-[11px] text-ink-muted">
        Angka = % {ist.km ? "km" : "gardu"} yang {ist.kerja} bulan itu{jenis === "perabasan" ? " (diverifikasi)" : " (dikirim regu)"}
        {banyakSumber && <>, dihitung per sumber segmen — km dari sumber berbeda tidak dijumlah karena jalur yang sama bisa tercatat dua kali (<TriangleAlert size={10} className="inline text-amber-600" />)</>}.{" "}
        <b className="text-amber-700">WO</b> = di-WO-kan, belum selesai. Usulan = sudah lewat siklus, tidak sedang di-WO, dan tidak
        dalam masa garansi. Centang penyulang untuk memilih {ist.satuan} usulannya, atau buka penyulang untuk memilih per {ist.satuan}.
      </p>

      {d.galat ? (
        <p className="m-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" /> Kalender gagal dimuat: {d.galat}
        </p>
      ) : d.loading ? (
        <p className="p-8 flex items-center justify-center gap-2 text-sm text-ink-soft"><Loader2 size={16} className="animate-spin" /> Memuat kalender…</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="bg-surface">
              <tr>
                <th className={TH} />
                <th className={`${TH} text-left`}>Penyulang</th>
                <th className={`${TH} text-right`}>{segmenan ? "Segmen" : "Gardu"}{ist.km ? " · km" : ""}</th>
                {BULAN.map((b) => <th key={b} className={`${TH} text-center`}>{b}</th>)}
                <th className={`${TH} text-left`}>Terakhir {ist.kerja}</th>
                <th className={`${TH} text-right`}>Usulan {namaBulan(bulanWo).split(" ")[0]}</th>
              </tr>
            </thead>
            <tbody>
              {tampil.map((p) => (
                <BarisKalender
                  key={p.kunci} p={p} terbuka={buka.has(p.kunci)} onTukar={() => tukar(p.kunci)}
                  tampilUlp={daftarUlp.length > 1} tampilSumber={banyakSumber && sumber === ""} satuan={segmenan ? "seg" : "gardu"} pakaiKm={ist.km}
                  tanda={petaTiang ? (s) => <TandaTiang peta={petaTiang} ulp={s.ulp} kode={s.id.slice(s.id.indexOf("|") + 1)} penyulang={s.penyulang} /> : undefined}
                  pilih={bolehAtur(p.ulp) && (!ulpPilih || ulpPilih === p.ulp) ? pilih : null}
                  onPilih={ubahPilih}
                  onPadankan={segmenan && bolehAtur(p.ulp) && (p.campur || adaPadanan.has(`${p.ulp}|${p.penyulang}`)) ? () => setPadan(`${p.ulp}|${p.penyulang}`) : undefined}
                />
              ))}
              {tampil.length === 0 && (
                <tr><td colSpan={17} className="p-8 text-center text-ink-muted">{hanyaUsulan ? `Tidak ada penyulang yang perlu di-WO-kan ${namaBulan(bulanWo)}.` : `Tidak ada ${ist.satuan} aktif.`}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>

      {padan && (
        <PadankanModal
          ulp={padan.split("|")[0]}
          penyulang={padan.slice(padan.indexOf("|") + 1)}
          segmen={d.penyulang.filter((p) => `${p.ulp}|${p.penyulang}` === padan).flatMap((p) => p.segmen)}
          padanan={d.padanan.filter((x) => `${x.ulp}|${x.penyulang}` === padan)}
          onPadankan={(lama, baru) => aksi(() => d.padankan(lama, baru, oleh), "Segmen dipadankan — riwayatnya diwariskan.")}
          onBatal={(lama) => aksi(() => d.batalkanPadanan(lama, oleh), "Padanan dibatalkan.")}
          onClose={() => setPadan(null)}
        />
      )}

      {/* Di luar kartu: kartu ber-overflow-hidden mematikan sticky. */}
      {dipilih.length > 0 && ulpPilih && (
        <div className="sticky bottom-2 z-10 flex flex-wrap items-center gap-3 rounded-2xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm shadow-md">
          <span>
            <b className="tabular-nums">{dipilih.length}</b> {ist.satuan} dari {nPenyulangPilih} penyulang
            {ist.km && <> · <b className="tabular-nums">{km(kmPilih)}</b> km</>} · {ulpPilih}
          </span>
          <button onClick={() => setPilih(new Set())} className="text-xs text-ink-soft hover:text-ink">Batal pilih</button>
          <button onClick={() => onSusun({ jenis, ulp: ulpPilih, segmen: dipilih.map((s) => s.id), bulan: bulanWo })} className={`${BTN_PRIMARY} ml-auto`}>
            Lanjut ke Susun WO {ist.label === "Perabasan" ? "" : `${ist.label} `}{namaBulan(bulanWo)} <ArrowRight size={15} />
          </button>
        </div>
      )}
    </>
  );
}
