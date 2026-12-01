"use client";

import { useMemo, useState } from "react";
import { FileWarning, Loader2, Send, TriangleAlert, Users } from "lucide-react";
import { BTN_PRIMARY, CARD, CHIP, CHIP_OFF, CHIP_ON, EYEBROW, FIELD } from "@/app/admin/_ui";
import { canSeeAllUnits, UNITS, type CurrentUser } from "@/lib/roles";
import ConfirmDialog from "@/app/admin/_components/ConfirmDialog";
import LencanaGaransi from "@/app/admin/_components/LencanaGaransi";
import { bulanTahun, useGaransiObjek, type KunciGaransi } from "@/app/admin/_hooks/useGaransi";
import { labelSumber } from "@/lib/sumberSegmen";
/** Segmen yang bisa dipilih — baris `master_segmen`. */
export interface SegmenPilihan {
  segmen_id: string;
  nama: string;
  penyulang: string;
  ulp: string;
  panjang_pakai_km: number | null;
  panjang_dari: "hitungan" | "ketikan" | "kosong";
  umur_inspeksi_bulan: number | null;
  /** 'tempelan' = dibuat dari tempelan WO Excel, belum dititik di lapangan. */
  sumber?: string;
}

/** Regu/tim yang bisa ditugasi, beserta beban yang sedang dipikulnya. */
export interface ReguPilihan {
  regu: string;
  ulp: string;
  km_berjalan: number;
}

/** WO yang masih terbuka — tujuan "Tambah ke WO". */
export interface WoTerbuka {
  wo_id: string;
  ulp: string;
  nama: string;
  tgl_wo: string;
  target_km: number;
  item: number;
  rencana_km: number;
}

/** Kata-kata yang berbeda antar jenis WO (perabasan, inspeksi JTM, …). */
export interface IstilahWo {
  /** "Susun WO perabasan" */
  judul: string;
  /** "Perabasan Oktober 2026" */
  contohNama: string;
  /** true = segmen tanpa regu TIDAK muncul di HP siapa pun (perabasan).
   *  false = regu cuma penanda; semua tim se-ULP bisa mengerjakan (inspeksi). */
  reguWajib: boolean;
  /** Pesan saat ULP belum punya regu/tim aktif. */
  reguKosong: (ulp: string) => string;
  /** Satuan objek WO — "segmen" (bawaan) atau "gardu" (inspeksi JTR). */
  satuan?: string;
  /** Nama WO gardu yang tak bernama (lencana garansi) — "WO Pemeliharaan". */
  woGardu?: string;
}

/** Dibuka dari kalender: pilihan & bulan WO sudah terisi. `kunci` memaksa
 *  susunan baru tiap kali dibuka. */
export interface SusunAwal {
  ulp: string;
  segmen: string[];
  /** "YYYY-MM" */
  bulan: string;
  kunci: string;
}

/** SLA bulan WO & KMS yang sudah terbit di bulan itu (permintaan user
 *  25 Sep 2026: "saat buat WO, tampilkan SLA per bulannya"). */
export interface InfoSla {
  sla: number | null;
  terbit: number;
}

const NAMA_BULAN = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];
const kms = (v: number) => v.toFixed(2).replace(".", ",");
const dua = (n: number) => String(n).padStart(2, "0");

/** Bulan WO bawaan: WO bulan depan disusun di akhir bulan (mulai tgl 20),
 *  selain itu bulan berjalan. */
export function bulanWoBawaan() {
  const d = new Date();
  if (d.getDate() >= 20) d.setMonth(d.getMonth() + 1, 1);
  return `${d.getFullYear()}-${dua(d.getMonth() + 1)}`;
}

type SaringSumber = "" | "sistem" | "tempelan";
/** Daftar pilihan dibuka bertahap — satu ULP bisa ratusan gardu. */
const LANGKAH_TAMPIL = 100;

/**
 * Menerbitkan WO bersatuan SEGMEN, diukur KILOMETER — dipakai WO Perabasan dan
 * WO Inspeksi JTM (`rencana-mobile-jtm-jtr.md` J4). Yang berbeda hanya
 * istilahnya dan apakah regu wajib (lihat `IstilahWo`).
 *
 * Yang harus terlihat SAAT MENCENTANG, bukan sesudah terbit:
 *
 *   1. Total km berjalan — karena targetnya km, bukan jumlah segmen.
 *   2. Berapa km di antaranya yang masih angka KETIKAN. Capaian dari segmen
 *      berpanjang ketikan tidak sebanding dengan yang diukur dari bentang
 *      tiang, dan WO yang seluruhnya ketikan menghasilkan laporan yang tidak
 *      bisa dibandingkan dengan bulan lalu.
 *   3. Segmen yang belum punya panjang SAMA SEKALI. Yang ini menyumbang 0 km
 *      ke rencana — tanpa penanda, WO terlihat kurang dari targetnya tanpa
 *      sebab yang jelas.
 *   4. Berapa yang belum dibagi ke REGU. Segmen tanpa regu tidak muncul di HP
 *      siapa pun, dan dari layar WO ia terlihat persis sama dengan yang sedang
 *      dikerjakan.
 */

export default function SusunWoSegmen({
  user,
  istilah,
  segmen,
  segmenTerikat,
  regu,
  woTerbuka,
  onTerbitkan,
  onTambah,
  infoSla,
  woAwal,
  awal,
  garansi,
  terkunci,
}: {
  user: CurrentUser;
  /** Tampil tapi tidak bisa dipilih — WO Tier 2: segmen belum dititik Tier 1. */
  terkunci?: { segmen: Set<string>; label: string };
  /** Jenis pekerjaan untuk peringatan masa garansi (wo-daftar-garansi.sql). */
  garansi?: KunciGaransi;
  istilah: IstilahWo;
  /** SLA ULP di bulan WO + yang sudah terbit bulan itu. */
  infoSla?: (ulp: string, tglWo: string) => InfoSla;
  /** Dibuka dari Daftar WO: langsung ke "Tambah ke WO" untuk WO ini. */
  woAwal?: { id: string; ulp: string } | null;
  awal?: SusunAwal | null;
  segmen: SegmenPilihan[];
  segmenTerikat: Set<string>;
  regu: ReguPilihan[];
  /** WO yang masih berstatus Terbit — satu-satunya yang boleh ditambah. */
  woTerbuka: WoTerbuka[];
  onTerbitkan: (v: {
    ulp: string;
    nama: string;
    targetKm: number;
    segmen: string[];
    regu: Record<string, string>;
    tglWo: string;
  }) => Promise<{ item: number; dilewati: { segmen: string; sebab: string }[] } | null>;
  /** Tidak diisi = jenis WO ini belum bisa ditambah; pilihannya disembunyikan. */
  onTambah?: (v: {
    woId: string;
    segmen: string[];
    regu: Record<string, string>;
    targetKm: number | null;
  }) => Promise<{ item: number } | null>;
}) {
  const bolehSemua = canSeeAllUnits(user.role);
  const [ulp, setUlp] = useState(woAwal?.ulp ?? awal?.ulp ?? (bolehSemua ? "" : (user.unit ?? "")));
  const [nama, setNama] = useState("");
  const [target, setTarget] = useState("");
  // Bulan WO, bukan tanggal pembuatan: WO Oktober yang disusun 29 September
  // harus terhitung Oktober di rekap dan surat. Disimpan sebagai tanggal 1.
  const [bulanWo, setBulanWo] = useState(awal?.bulan ?? bulanWoBawaan);
  const tgl = `${bulanWo}-01`;
  const [saringSumber, setSaringSumber] = useState<SaringSumber>("");
  const [pilih, setPilih] = useState<Set<string>>(() => new Set(awal?.segmen));
  /** segmen_id → nama regu. Kosong berarti belum dibagi. */
  const [bagi, setBagi] = useState<Record<string, string>>({});
  const [saringPenyulang, setSaringPenyulang] = useState("");
  const [cari, setCari] = useState("");
  const [batasTampil, setBatasTampil] = useState(LANGKAH_TAMPIL);
  const [sibuk, setSibuk] = useState(false);
  /** Konfirmasi terbit saat ada pilihan yang masih bergaransi. */
  const [tanyaGaransi, setTanyaGaransi] = useState(false);
  const satuan = istilah.satuan ?? "segmen";

  /**
   * "baru" = terbitkan WO sendiri · "tambah" = sisipkan ke WO yang sudah ada.
   *
   * Yang kedua ada karena memaksa membuat WO kedua memecah capaian satu bulan
   * jadi dua angka yang harus dijumlah orang — dan yang harus dijumlah orang
   * cepat atau lambat salah dijumlah.
   */
  const [mode, setMode] = useState<"baru" | "tambah">(woAwal ? "tambah" : "baru");
  const [woTujuan, setWoTujuan] = useState(woAwal?.id ?? "");

  const tersedia = useMemo(
    () =>
      segmen
        .filter((s) => (!ulp || s.ulp === ulp) && !segmenTerikat.has(s.segmen_id))
        .filter((s) => !saringPenyulang || s.penyulang === saringPenyulang)
        .filter((s) => !saringSumber || (s.sumber === "tempelan") === (saringSumber === "tempelan"))
        .filter((s) => !cari.trim() || `${s.nama} ${s.penyulang}`.toUpperCase().includes(cari.trim().toUpperCase()))
        // Paling lama tidak diinspeksi di atas — sepola Master Segmen, supaya
        // yang paling perlu dirabas tidak harus dicari.
        .sort((a, b) => {
          const ka = terkunci?.segmen.has(a.segmen_id) ? 1 : 0;
          const kb = terkunci?.segmen.has(b.segmen_id) ? 1 : 0;
          if (ka !== kb) return ka - kb;
          const ua = a.umur_inspeksi_bulan ?? Number.MAX_SAFE_INTEGER;
          const ub = b.umur_inspeksi_bulan ?? Number.MAX_SAFE_INTEGER;
          return ub - ua || a.penyulang.localeCompare(b.penyulang);
        }),
    [segmen, ulp, segmenTerikat, saringPenyulang, saringSumber, cari, terkunci],
  );
  const bisaDipilih = useMemo(() => tersedia.filter((s) => !terkunci?.segmen.has(s.segmen_id)), [tersedia, terkunci]);

  const reguUlp = useMemo(() => regu.filter((g) => g.ulp === ulp), [regu, ulp]);
  const woUlp = useMemo(() => woTerbuka.filter((w) => w.ulp === ulp), [woTerbuka, ulp]);
  const woDipilih = useMemo(
    () => woUlp.find((w) => w.wo_id === woTujuan) ?? null,
    [woUlp, woTujuan],
  );

  /** Saringan sumber hanya muncul kalau ULP ini memang punya segmen tempelan. */
  const adaTempelan = useMemo(
    () => segmen.some((s) => s.sumber === "tempelan" && (!ulp || s.ulp === ulp)),
    [segmen, ulp],
  );

  const daftarPenyulang = useMemo(
    () => [...new Set(segmen.filter((s) => !ulp || s.ulp === ulp).map((s) => s.penyulang))].sort(),
    [segmen, ulp],
  );

  // Dari seluruh ULP, bukan dari daftar yang sedang tersaring: mencentang lalu
  // mencari yang lain tidak boleh diam-diam mengeluarkan yang sudah dicentang.
  const dipilih = useMemo(
    () => segmen.filter((s) =>
      pilih.has(s.segmen_id) && (!ulp || s.ulp === ulp) && !segmenTerikat.has(s.segmen_id) && !terkunci?.segmen.has(s.segmen_id)),
    [segmen, pilih, ulp, segmenTerikat, terkunci],
  );
  const semuaTersaringDipilih = bisaDipilih.length > 0 && bisaDipilih.every((s) => pilih.has(s.segmen_id));
  const totalKm = dipilih.reduce((n, s) => n + (s.panjang_pakai_km ?? 0), 0);
  const kmKetikan = dipilih
    .filter((s) => s.panjang_dari === "ketikan")
    .reduce((n, s) => n + (s.panjang_pakai_km ?? 0), 0);
  const tanpaPanjang = dipilih.filter((s) => s.panjang_dari === "kosong").length;
  const tanpaRegu = dipilih.filter((s) => !bagi[s.segmen_id]).length;
  /** Penyulang yang dipilih dari dua sumber — jalur yang sama bisa ter-WO dua kali. */
  const sumberCampur = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const s of dipilih) m.set(s.penyulang, (m.get(s.penyulang) ?? new Set()).add(s.sumber ?? ""));
    return [...m].filter(([, v]) => v.size > 1).map(([p, v]) => `${p} (${[...v].map(labelSumber).join(" + ")})`);
  }, [dipilih]);

  /** Km yang akan dipikul tiap regu — supaya pembagian timpang terlihat. */
  const bebanRegu = useMemo(() => {
    const n: Record<string, number> = {};
    for (const s of dipilih) {
      const g = bagi[s.segmen_id];
      if (g) n[g] = (n[g] ?? 0) + (s.panjang_pakai_km ?? 0);
    }
    return n;
  }, [dipilih, bagi]);

  const targetNum = Number(target.replace(",", ".")) || 0;

  // Tanggal acuan SLA: tanggal WO baru, atau tanggal WO tujuan saat menambah.
  const tglAcuan = mode === "baru" ? tgl : (woDipilih?.tgl_wo ?? tgl);
  const sla = ulp && infoSla ? infoSla(ulp, tglAcuan) : null;
  // Masa garansi di bulan WO (baru) atau bulan WO tujuan (tambah).
  const bergaransi = useGaransiObjek(garansi ?? null, ulp, tglAcuan);
  const dipilihGaransi = dipilih.filter((s) => bergaransi.has(s.segmen_id));
  const bulanAcuan = `${NAMA_BULAN[Number(tglAcuan.slice(5, 7)) - 1]} ${tglAcuan.slice(0, 4)}`;
  const siap =
    !!ulp &&
    dipilih.length > 0 &&
    (mode === "baru" ? nama.trim().length > 2 && targetNum > 0 : !!woTujuan);

  const petaRegu = () =>
    Object.fromEntries(
      dipilih.filter((s) => bagi[s.segmen_id]).map((s) => [s.segmen_id, bagi[s.segmen_id]]),
    );

  const kirim = async () => {
    setSibuk(true);
    const h =
      mode === "baru"
        ? await onTerbitkan({
            ulp,
            nama: nama.trim(),
            targetKm: targetNum,
            segmen: dipilih.map((s) => s.segmen_id),
            regu: petaRegu(),
            tglWo: tgl,
          })
        : await onTambah!({
            woId: woTujuan,
            segmen: dipilih.map((s) => s.segmen_id),
            regu: petaRegu(),
            // Kosong = biarkan targetnya apa adanya. Menaikkannya opsional
            // supaya WO bertarget 2 km yang diisi 12 km tidak menampilkan
            // capaian 600% — angka yang benar secara hitungan tapi tidak
            // berarti apa-apa bagi yang membacanya.
            targetKm: targetNum > 0 ? targetNum : null,
          });
    setSibuk(false);
    if (h) {
      setPilih(new Set());
      setBagi({});
      setNama("");
      setTarget("");
    }
  };

  return (
    <div className="space-y-4">
      <div className={`${CARD} p-5`}>
        <p className={EYEBROW}>{istilah.judul}</p>
        <p className="text-xs text-ink-soft mt-1 max-w-3xl">
          Satu WO boleh memuat {satuan} dari beberapa penyulang, dan boleh terbit beberapa kali
          sebulan. Ukurannya <b>total kilometer</b> — bukan jumlah {satuan}, karena 7 km dan
          0,3 km bukan pekerjaan yang sebanding.
        </p>

        {onTambah && <div className="mt-3 flex flex-wrap gap-2">
          {(
            [
              ["baru", "Buat WO baru"],
              ["tambah", "Tambah ke WO yang sudah ada"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setMode(k)}
              disabled={k === "tambah" && woUlp.length === 0}
              className={`${CHIP} ${mode === k ? CHIP_ON : CHIP_OFF} disabled:opacity-40`}
              title={
                k === "tambah" && woUlp.length === 0
                  ? "Belum ada WO berjalan di ULP ini"
                  : undefined
              }
            >
              {label}
            </button>
          ))}
        </div>}

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div>
            <label className={EYEBROW}>ULP</label>
            <select
              value={ulp}
              onChange={(e) => {
                setUlp(e.target.value);
                setPilih(new Set());
              }}
              disabled={!bolehSemua}
              className={`${FIELD} mt-1 block w-[170px] disabled:opacity-60`}
            >
              <option value="">— pilih ULP —</option>
              {UNITS.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>
          {mode === "baru" ? (
            <>
              <div>
                <label className={EYEBROW}>Nama WO</label>
                <input
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  placeholder={istilah.contohNama}
                  className={`${FIELD} mt-1 block w-[250px]`}
                />
              </div>
              <div>
                <label className={EYEBROW}>Target (km)</label>
                <input
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  placeholder="25"
                  className={`${FIELD} mt-1 block w-[110px] text-right font-mono`}
                />
              </div>
              <div>
                <label className={EYEBROW}>Bulan WO</label>
                <input
                  type="month"
                  value={bulanWo}
                  onChange={(e) => e.target.value && setBulanWo(e.target.value)}
                  className={`${FIELD} mt-1 block w-[170px]`}
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className={EYEBROW}>WO tujuan</label>
                <select
                  value={woTujuan}
                  onChange={(e) => setWoTujuan(e.target.value)}
                  className={`${FIELD} mt-1 block w-[280px]`}
                >
                  <option value="">— pilih WO —</option>
                  {woUlp.map((w) => (
                    <option key={w.wo_id} value={w.wo_id}>
                      {w.nama} · {NAMA_BULAN[Number(w.tgl_wo.slice(5, 7)) - 1]} {w.tgl_wo.slice(0, 4)} · {w.item} {satuan}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={EYEBROW}>Ubah target (km)</label>
                <input
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  placeholder={woDipilih ? woDipilih.target_km.toFixed(2) : "opsional"}
                  className={`${FIELD} mt-1 block w-[130px] text-right font-mono`}
                />
              </div>
            </>
          )}
        </div>

        {/* SLA bulan ini — pembanding target WO, terlihat SAAT menyusun. */}
        {sla && (
          <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-xl border border-navy-100 bg-navy-50/40 px-3 py-2 text-xs text-ink-soft">
            <span>
              <b className="text-ink">SLA {ulp} · {bulanAcuan}:</b>{" "}
              {sla.sla === null ? (
                <span className="text-amber-700">belum diisi (Rekap Kinerja → Atur SLA)</span>
              ) : (
                <b className="text-ink tabular-nums">{kms(sla.sla)} KMS</b>
              )}
            </span>
            <span>
              sudah terbit bulan ini <b className="text-ink tabular-nums">{kms(sla.terbit)}</b> KMS
            </span>
            {sla.sla !== null && totalKm > 0 && (
              <span>
                + pilihan ini {kms(totalKm)} → <b className="text-ink tabular-nums">{kms(sla.terbit + totalKm)}</b> KMS
                <span className={sla.terbit + totalKm >= sla.sla ? " text-emerald-700" : " text-amber-700"}>
                  {" "}({sla.sla > 0 ? Math.round(((sla.terbit + totalKm) / sla.sla) * 100) : 0}% SLA)
                </span>
              </span>
            )}
          </div>
        )}

        {/* Isi WO tujuan diperlihatkan apa adanya. Menambah segmen ke WO yang
            sudah penuh tanpa melihat isinya adalah cara paling mudah membuat
            targetnya jadi angka yang tidak berarti apa-apa. */}
        {mode === "tambah" && woDipilih && (
          <p className="text-xs text-ink-soft mt-3">
            <b className="text-ink">{woDipilih.nama}</b> sekarang berisi {woDipilih.item} {satuan} ·{" "}
            rencana <b className="text-ink tabular-nums">{woDipilih.rencana_km.toFixed(2)}</b> km
            dari target {woDipilih.target_km.toFixed(2)} km
            {totalKm > 0 && (
              <>
                {" → jadi "}
                <b className="text-ink tabular-nums">
                  {(woDipilih.rencana_km + totalKm).toFixed(2)}
                </b>{" "}
                km
                {targetNum === 0 && woDipilih.rencana_km + totalKm > woDipilih.target_km && (
                  <span className="text-amber-700">
                    {" "}
                    — melewati target; isi “Ubah target” kalau memang naik
                  </span>
                )}
              </>
            )}
          </p>
        )}
      </div>

      {/* Angka berjalan, menempel di atas daftar supaya terbaca saat mencentang
          — bukan setelah menggulir ke bawah. */}
      {tanyaGaransi && (
        <ConfirmDialog
          title={`${dipilihGaransi.length} ${satuan} masih dalam masa garansi — tetap ${mode === "baru" ? "terbitkan" : "tambahkan"}?`}
          message={
            <span className="block space-y-1">
              {dipilihGaransi.slice(0, 5).map((s) => (
                <span key={s.segmen_id} className="block">
                  <b className="text-ink">{s.nama}</b> · masa garansi s.d. {bulanTahun(bergaransi.get(s.segmen_id)!.garansi_sampai)}
                </span>
              ))}
              {dipilihGaransi.length > 5 && <span className="block">… dan {dipilihGaransi.length - 5} lainnya</span>}
              <span className="block pt-1">Boleh tetap di-WO-kan; tandanya ikut tampil di tabel WO.</span>
            </span>
          }
          confirmLabel={mode === "baru" ? "Tetap terbitkan" : "Tetap tambahkan"}
          onConfirm={() => void kirim()}
          onClose={() => setTanyaGaransi(false)}
        />
      )}

      <div className={`${CARD} p-4 sticky top-2 z-10`}>
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
          <span className="text-sm">
            <b className="text-ink tabular-nums text-lg">{dipilih.length}</b>{" "}
            <span className="text-ink-soft">{satuan} dipilih</span>
          </span>
          <span className="text-sm">
            <b className="text-ink tabular-nums text-lg">{totalKm.toFixed(2)}</b>{" "}
            <span className="text-ink-soft">km</span>
            {targetNum > 0 && (
              <span className={`ml-1.5 text-xs ${totalKm > targetNum ? "text-amber-700" : "text-ink-muted"}`}>
                dari target {targetNum.toFixed(2)} km
              </span>
            )}
          </span>
          {kmKetikan > 0 && (
            <span className="text-xs text-amber-700">
              ✎ <b className="tabular-nums">{kmKetikan.toFixed(2)}</b> km masih angka ketikan
            </span>
          )}
          {tanpaPanjang > 0 && (
            <span className="inline-flex items-center gap-1 text-xs text-red-700">
              <FileWarning size={13} />
              {tanpaPanjang} {satuan} belum punya panjang — menyumbang 0 km ke rencana
            </span>
          )}
          {dipilihGaransi.length > 0 && (
            <span className="inline-flex items-center gap-1 text-xs text-amber-700">
              <TriangleAlert size={13} />
              {dipilihGaransi.length} {satuan} masih dalam masa garansi
            </span>
          )}
          {sumberCampur.length > 0 && (
            <span className="inline-flex items-center gap-1 text-xs text-amber-700" title="Jalur yang sama bisa tercatat dari penitikan dan dari impor/tempelan">
              <TriangleAlert size={13} />
              {sumberCampur.join(", ")}: dipilih dari dua sumber — pastikan bukan jalur yang sama
            </span>
          )}
          {tanpaRegu > 0 && istilah.reguWajib && (
            <span className="inline-flex items-center gap-1 text-xs text-red-700">
              <Users size={13} />
              {tanpaRegu} belum dibagi regu — tidak akan muncul di HP siapa pun
            </span>
          )}
          <button
            onClick={() => (dipilihGaransi.length > 0 ? setTanyaGaransi(true) : void kirim())}
            disabled={!siap || sibuk}
            className={`${BTN_PRIMARY} ml-auto`}
          >
            {sibuk ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
            {mode === "baru" ? "Terbitkan WO" : "Tambahkan ke WO"}
          </button>
        </div>
      </div>

      {dipilih.length > 0 && reguUlp.length > 0 && (
        <div className={`${CARD} p-4`}>
          <p className={EYEBROW}>Bagi ke regu</p>
          <p className="text-[11px] text-ink-muted mt-1">
            {istilah.reguWajib
              ? `Tiap ${satuan} hanya muncul di HP regu yang ditugasi — sepola temuan, tidak bercampur. Yang tidak dibagi tidak muncul di mana pun.`
              : "Opsional. Semua tim se-ULP tetap bisa mengerjakannya; tim yang ditugasi melihatnya ditandai \"untuk tim ini\"."}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <span className="text-xs text-ink-soft">Semua yang dipilih ke:</span>
            {reguUlp.map((g) => (
              <button
                key={g.regu}
                onClick={() =>
                  setBagi((p) => ({
                    ...p,
                    ...Object.fromEntries(dipilih.map((s) => [s.segmen_id, g.regu])),
                  }))
                }
                className={`${CHIP} ${CHIP_OFF}`}
              >
                {g.regu}
                {/* Beban yang SUDAH dipikul regu itu di WO lain. Tanpa angka ini,
                    pembagian terasa adil di layar ini padahal satu regu sedang
                    memikul tiga WO sekaligus. */}
                {g.km_berjalan > 0 && (
                  <span className="text-ink-muted">+{Number(g.km_berjalan).toFixed(1)} km berjalan</span>
                )}
              </button>
            ))}
            <button onClick={() => setBagi({})} className={`${CHIP} ${CHIP_OFF}`}>
              Kosongkan
            </button>
          </div>

          {Object.keys(bebanRegu).length > 0 && (
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
              {Object.entries(bebanRegu)
                .sort((a, b) => b[1] - a[1])
                .map(([g, km]) => (
                  <span key={g} className="text-xs text-ink-soft">
                    <b className="text-ink">{g}</b> {km.toFixed(2)} km
                  </span>
                ))}
            </div>
          )}
        </div>
      )}

      <div className={`${CARD} p-5`}>
        <input
          value={cari}
          onChange={(e) => {
            setCari(e.target.value);
            setBatasTampil(LANGKAH_TAMPIL);
          }}
          placeholder={`Cari ${satuan} atau penyulang`}
          className={`${FIELD} mb-3 w-[260px]`}
        />
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setSaringPenyulang("")}
            className={`${CHIP} ${saringPenyulang === "" ? CHIP_ON : CHIP_OFF}`}
          >
            Semua penyulang
          </button>
          {daftarPenyulang.map((p) => (
            <button
              key={p}
              onClick={() => setSaringPenyulang(p)}
              className={`${CHIP} ${saringPenyulang === p ? CHIP_ON : CHIP_OFF}`}
            >
              {p}
            </button>
          ))}
        </div>

        {adaTempelan && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-ink-muted mr-1">Sumber segmen:</span>
            {(
              [
                ["", "Semua"],
                ["sistem", "Sistem"],
                ["tempelan", "Tempelan"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setSaringSumber(k)}
                className={`${CHIP} ${saringSumber === k ? CHIP_ON : CHIP_OFF}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {ulp && reguUlp.length === 0 && (
          <p className={`text-xs mt-3 ${istilah.reguWajib ? "text-red-700" : "text-ink-muted"}`}>
            {istilah.reguKosong(ulp)}
          </p>
        )}

        {!ulp ? (
          <p className="text-xs text-ink-muted py-10 text-center">Pilih ULP dulu.</p>
        ) : tersedia.length === 0 ? (
          <p className="text-xs text-ink-muted py-10 text-center">
            Tidak ada {satuan} yang bisa dipilih. Yang sudah terikat WO lain tidak muncul di sini —
            batalkan dulu di sana kalau memang mau dipindahkan.
          </p>
        ) : (
          <div className="mt-3 space-y-1">
            {/* Berlaku untuk SELURUH hasil saringan (penyulang / pencarian),
                bukan hanya yang sudah tampil — daftar dibuka bertahap. */}
            <label className="flex items-center gap-3 px-3 py-2 rounded-xl bg-surface cursor-pointer">
              <input
                type="checkbox"
                checked={semuaTersaringDipilih}
                onChange={() =>
                  setPilih((prev) => {
                    const n = new Set(prev);
                    for (const s of bisaDipilih) {
                      if (semuaTersaringDipilih) n.delete(s.segmen_id);
                      else n.add(s.segmen_id);
                    }
                    return n;
                  })
                }
                className="accent-navy-600"
              />
              <span className="text-xs font-semibold text-ink">
                Pilih semua {bisaDipilih.length} {satuan}
                {saringPenyulang ? ` di penyulang ${saringPenyulang}` : ""}
                {cari.trim() ? ` yang cocok dengan "${cari.trim()}"` : ""}
              </span>
            </label>
            {tersedia.slice(0, batasTampil).map((s) => {
              const kunci = !!terkunci?.segmen.has(s.segmen_id);
              const aktif = !kunci && pilih.has(s.segmen_id);
              return (
                <label
                  key={s.segmen_id}
                  className={`flex flex-wrap items-center gap-3 px-3 py-2 rounded-xl border transition-colors ${
                    kunci ? "border-line opacity-60 cursor-not-allowed"
                      : aktif ? "border-navy-300 bg-navy-50/50 cursor-pointer" : "border-line hover:bg-surface cursor-pointer"
                  }`}
                  title={kunci ? terkunci?.label : undefined}
                >
                  <input
                    type="checkbox"
                    checked={aktif}
                    disabled={kunci}
                    onChange={() =>
                      setPilih((prev) => {
                        const n = new Set(prev);
                        if (n.has(s.segmen_id)) n.delete(s.segmen_id);
                        else n.add(s.segmen_id);
                        return n;
                      })
                    }
                    className="accent-navy-600"
                  />
                  <span className="text-xs text-ink-soft w-[130px] truncate">{s.penyulang}</span>
                  <span className="text-sm text-ink flex-1 min-w-[200px]">
                    {s.nama}
                    {kunci && (
                      <span className="ml-1.5 px-1.5 py-px rounded-full border border-line bg-surface text-[10px] font-semibold text-ink-muted">
                        {terkunci?.label}
                      </span>
                    )}
                    {s.sumber && s.sumber !== "lapangan" && (
                      <span className="ml-1.5 px-1.5 py-px rounded-full border border-sky-200 bg-sky-50 text-[10px] font-semibold text-sky-700">
                        {labelSumber(s.sumber).toLowerCase()}
                      </span>
                    )}
                  </span>
                  <span className="text-sm font-mono tabular-nums text-ink w-[80px] text-right">
                    {s.panjang_pakai_km !== null ? s.panjang_pakai_km.toFixed(2) : "—"}
                    {s.panjang_dari === "ketikan" && <span className="text-amber-600"> ✎</span>}
                  </span>
                  {bergaransi.has(s.segmen_id) && <LencanaGaransi g={bergaransi.get(s.segmen_id)!} namaWoGardu={istilah.woGardu} />}
                  <span className="w-[110px] text-right text-[11px]">
                    {s.umur_inspeksi_bulan === null ? (
                      <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                        <TriangleAlert size={11} /> belum diinspeksi
                      </span>
                    ) : (
                      <span className="text-ink-muted">{s.umur_inspeksi_bulan} bln lalu</span>
                    )}
                  </span>

                  {/* Hanya muncul setelah dicentang: dropdown di baris yang tidak
                      dipilih cuma menambah kebisingan pada daftar yang sudah panjang. */}
                  {aktif && reguUlp.length > 0 && (
                    <select
                      value={bagi[s.segmen_id] ?? ""}
                      onChange={(e) =>
                        setBagi((p) => ({ ...p, [s.segmen_id]: e.target.value }))
                      }
                      onClick={(e) => e.preventDefault()}
                      className={`${FIELD} w-[120px] h-8 text-xs ${
                        bagi[s.segmen_id] || !istilah.reguWajib ? "" : "border-red-300 text-red-700"
                      }`}
                    >
                      <option value="">{istilah.reguWajib ? "— belum dibagi —" : "— semua tim —"}</option>
                      {reguUlp.map((g) => (
                        <option key={g.regu} value={g.regu}>
                          {g.regu}
                        </option>
                      ))}
                    </select>
                  )}
                </label>
              );
            })}
            {tersedia.length > batasTampil && (
              <button
                onClick={() => setBatasTampil((n) => n + LANGKAH_TAMPIL)}
                className="w-full py-2.5 rounded-xl border border-dashed border-navy-200 text-xs font-semibold text-navy-600 hover:bg-navy-50/50"
              >
                Tampilkan {Math.min(LANGKAH_TAMPIL, tersedia.length - batasTampil)} lagi · sisa{" "}
                {tersedia.length - batasTampil} {satuan}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
