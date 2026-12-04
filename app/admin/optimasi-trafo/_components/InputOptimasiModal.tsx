"use client";

import { useState } from "react";
import { Check, Loader2, Search } from "lucide-react";
import ModalShell from "@/app/admin/_components/ModalShell";
import { useToast } from "@/app/admin/_components/Toast";
import { BTN_GHOST, BTN_PRIMARY, EYEBROW, FIELD } from "@/app/admin/_ui";
import type { AlasanRef, GarduMaster, KoreksiOptimasi } from "../_hooks/useOptimasiTrafo";
import IsianOptimasi, { Kolom, keIsian, type NilaiIsian } from "./IsianOptimasi";
import { awalBulanLalu, hariIniWita, tampilTgl } from "../_lib/tanggal";

/**
 * Input di luar WO oleh admin (4 Des 2026) — untuk pekerjaan yang tidak
 * tercatat lewat HP. Foto papan nama tetap wajib: nomor seri tanpa bukti tidak
 * bisa diperiksa siapa pun. Hasilnya "Menunggu verifikasi", sama seperti
 * kiriman HP.
 *
 * Tanggal pekerjaan boleh mundur, paling jauh TANGGAL 1 BULAN LALU (WITA).
 * Batas di sini hanya kenyamanan; penjaganya di server.
 */

const ID_FORM = "form-input-optimasi";
const ULP = ["AMPENAN", "CAKRANEGARA", "GERUNG", "TANJUNG"];


interface Props {
  ulpAwal: string;
  bolehSemua: boolean;
  alasan: AlasanRef[];
  oleh: string;
  onTutup: () => void;
  cariGardu: (kode: string, ulp: string) => Promise<GarduMaster | null>;
  onSimpan: (g: GarduMaster, v: KoreksiOptimasi, fotoLama: File, fotoBaru: File, oleh: string) => Promise<{ terkaitWo: boolean }>;
}

export default function InputOptimasiModal({ ulpAwal, bolehSemua, alasan, oleh, onTutup, cariGardu, onSimpan }: Props) {
  const toast = useToast();
  const hariIni = hariIniWita();
  const tglMin = awalBulanLalu(hariIni);

  const [kode, setKode] = useState("");
  const [ulpGardu, setUlpGardu] = useState(ulpAwal);
  const [gardu, setGardu] = useState<GarduMaster | null>(null);
  const [pesanGardu, setPesanGardu] = useState<string | null>(null);
  const [mencari, setMencari] = useState(false);
  const [fotoLama, setFotoLama] = useState<File | null>(null);
  const [fotoBaru, setFotoBaru] = useState<File | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [v, setV] = useState<NilaiIsian>({
    kvaLama: "", kvaBaru: "", noSeriLama: "", seriLamaTakTerbaca: false, noSeriBaru: "",
    merkBaru: "", tahunBaru: "", asal: "GUDANG", asalKode: "", asalUlp: ulpAwal,
    tujuan: "GUDANG", tujuanKode: "", tujuanUlp: ulpAwal, alasan: "", tglOperasi: hariIni, catatan: "",
  });
  const ubah = (p: Partial<NilaiIsian>) => setV((x) => ({ ...x, ...p }));

  const cari = async () => {
    if (!kode.trim()) return;
    setMencari(true);
    setPesanGardu(null);
    try {
      const g = await cariGardu(kode, ulpGardu);
      setGardu(g);
      if (!g) {
        setPesanGardu(`Gardu ${kode.trim().toUpperCase()} tidak ada di master ULP ${ulpGardu}.`);
        return;
      }
      // Isian trafo lama diawali dari master; tetap bisa diubah sesuai papan nama.
      ubah({
        kvaLama: v.kvaLama || (g.kva ? String(g.kva) : ""),
        noSeriLama: v.noSeriLama || (g.noSeri ?? ""),
      });
    } catch (e) {
      setPesanGardu(e instanceof Error ? e.message : "Gagal mencari gardu.");
    } finally {
      setMencari(false);
    }
  };

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gardu) return toast.error("Cari dan pilih gardunya dulu.");
    if (!fotoLama || !fotoBaru) return toast.error("Foto papan nama trafo lama dan baru dua-duanya wajib.");
    setSibuk(true);
    try {
      const { terkaitWo } = await onSimpan(gardu, keIsian(v), fotoLama, fotoBaru, oleh);
      toast.success(
        `Optimasi ${gardu.kode} tercatat tgl ${tampilTgl(v.tglOperasi)} — menunggu verifikasi` +
          (terkaitWo ? ", dikaitkan ke WO yang masih terbuka." : "."),
      );
      onTutup();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setSibuk(false);
    }
  };

  const footer = (
    <>
      <button onClick={onTutup} className={BTN_GHOST} disabled={sibuk}>Batal</button>
      <button type="submit" form={ID_FORM} className={BTN_PRIMARY} disabled={sibuk || !gardu}>
        {sibuk ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Simpan
      </button>
    </>
  );

  return (
    <ModalShell title="Input optimasi trafo di luar WO" subtitle="Dicatat admin · masuk sebagai Menunggu verifikasi" maxWidth="max-w-4xl" onClose={onTutup} footer={footer}>
      <form id={ID_FORM} onSubmit={simpan} className="flex flex-col gap-5">
        <section className="flex flex-col gap-2">
          <p className={EYEBROW}>Gardu</p>
          <div className="flex flex-wrap items-end gap-2">
            <Kolom label="Kode gardu">
              <input
                value={kode}
                onChange={(e) => { setKode(e.target.value); setGardu(null); }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void cari(); } }}
                placeholder="mis. AM053"
                className={`${FIELD} w-40 font-mono uppercase`}
              />
            </Kolom>
            <Kolom label="ULP">
              <select
                value={ulpGardu}
                disabled={!bolehSemua}
                onChange={(e) => { setUlpGardu(e.target.value); setGardu(null); }}
                className={`${FIELD} disabled:bg-surface`}
              >
                {(bolehSemua ? ULP : [ulpAwal]).map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </Kolom>
            <button type="button" onClick={() => void cari()} disabled={mencari || !kode.trim()} className={BTN_GHOST}>
              {mencari ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />} Cari
            </button>
          </div>
          {gardu && (
            <p className="text-xs text-ink-soft">
              <b className="text-ink">{gardu.kode}</b> · {gardu.ulp}
              {gardu.penyulang && ` · ${gardu.penyulang}`}
              {gardu.alamat && ` · ${gardu.alamat}`} · master {gardu.kva ?? "?"} kVA, seri {gardu.noSeri ?? "-"}
            </p>
          )}
          {pesanGardu && <p className="text-xs text-red-600">{pesanGardu}</p>}
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Kolom label="Foto papan nama trafo LAMA">
            <input type="file" accept="image/*" required onChange={(e) => setFotoLama(e.target.files?.[0] ?? null)} className="text-xs" />
          </Kolom>
          <Kolom label="Foto papan nama trafo BARU">
            <input type="file" accept="image/*" required onChange={(e) => setFotoBaru(e.target.files?.[0] ?? null)} className="text-xs" />
          </Kolom>
        </section>

        <IsianOptimasi
          v={v}
          ubah={ubah}
          pilihanAlasan={alasan.filter((a) => a.aktif)}
          tglMin={tglMin}
          tglMax={hariIni}
          keteranganTgl={`Boleh mundur sampai ${tampilTgl(tglMin)} (awal bulan lalu).`}
        />
      </form>
    </ModalShell>
  );
}
