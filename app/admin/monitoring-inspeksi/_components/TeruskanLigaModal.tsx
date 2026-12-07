"use client";

import { useEffect, useState } from "react";
import { Loader2, Trophy } from "lucide-react";
import ModalShell from "@/app/admin/_components/ModalShell";
import { useToast } from "@/app/admin/_components/Toast";
import { BTN_GHOST, BTN_PRIMARY, EYEBROW, FIELD } from "@/app/admin/_ui";
import { supabaseBrowser } from "@/lib/supabase-browser";
import type { TemuanGabung } from "../_hooks/useTemuanPenyulang";

/**
 * "Teruskan ke LIGA" — temuan apa pun (juga yang sudah diteruskan ke regu ULP
 * sendiri) masuk menu LIGA, status Menunggu. Di menu LIGA admin menentukan
 * ULP + regu yang mengerjakannya (tahap 2). Paket: pilih paket LIGA yang masih
 * berjalan (temuan ditambahkan ke sana) atau buat paket baru.
 */

/** Pilihan "paket baru" di dropdown paket. */
const BARU = "__baru";
const TANPA = "";

interface Props {
  pilih: TemuanGabung[];
  onTutup: () => void;
  teruskan: (pilih: TemuanGabung[], paket: string, catatan: string) => Promise<{ disimpan: number; dilewati: number }>;
}

export default function TeruskanLigaModal({ pilih, onTutup, teruskan }: Props) {
  const toast = useToast();
  const [paketAda, setPaketAda] = useState<{ nama: string; n: number }[] | null>(null);
  const [pilihPaket, setPilihPaket] = useState(TANPA);
  const [paketBaru, setPaketBaru] = useState("");
  const paket = pilihPaket === BARU ? paketBaru : pilihPaket;

  // Paket LIGA yang masih berjalan (ada temuan Menunggu/Ditugaskan), semua ULP.
  useEffect(() => {
    let hidup = true;
    supabaseBrowser
      .from("temuan_tanda").select("paket")
      .eq("liga", true).in("liga_status", ["Menunggu", "Ditugaskan"]).not("paket", "is", null)
      .limit(5000)
      .then(({ data }) => {
        if (!hidup) return;
        const h = new Map<string, number>();
        for (const r of data ?? []) h.set(r.paket as string, (h.get(r.paket as string) ?? 0) + 1);
        setPaketAda([...h].map(([nama, n]) => ({ nama, n })).sort((a, b) => a.nama.localeCompare(b.nama, "id")));
      });
    return () => { hidup = false; };
  }, []);
  const [catatan, setCatatan] = useState("");
  const [sibuk, setSibuk] = useState(false);
  const sudah = pilih.filter((x) => x.liga === "Menunggu" || x.liga === "Ditugaskan").length;
  const sudahDitugaskan = pilih.filter((x) => x.status === "Ditugaskan").length;

  const kirim = async () => {
    setSibuk(true);
    try {
      const h = await teruskan(pilih, paket.trim(), catatan.trim());
      toast.success(`${h.disimpan} temuan masuk LIGA${h.dilewati ? ` · ${h.dilewati} sudah ada di LIGA` : ""}.`);
      onTutup();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal meneruskan ke LIGA.");
    } finally {
      setSibuk(false);
    }
  };

  return (
    <ModalShell
      title="Teruskan ke LIGA"
      subtitle={`${pilih.length} temuan terpilih`}
      maxWidth="max-w-2xl"
      onClose={onTutup}
      footer={
        <>
          <button onClick={onTutup} className={BTN_GHOST} disabled={sibuk}>Batal</button>
          <button onClick={() => void kirim()} className={BTN_PRIMARY} disabled={sibuk || sudah === pilih.length || (pilihPaket === BARU && !paketBaru.trim())}>
            {sibuk ? <Loader2 size={14} className="animate-spin" /> : <Trophy size={14} />} Teruskan ke LIGA
          </button>
        </>
      }
    >
      <p className="text-xs text-ink-soft">
        Temuan masuk menu <b>LIGA</b> (di bawah PDKB). Di sana admin menentukan ULP dan regu yang mengerjakannya.
        {sudahDitugaskan > 0 && <> {sudahDitugaskan} temuan sudah ditugaskan — penugasannya tetap sampai dipindah di menu LIGA.</>}
        {sudah > 0 && <> {sudah} temuan sudah ada di LIGA dan dilewati.</>}
      </p>
      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <label className={EYEBROW}>Paket LIGA</label>
          <select value={pilihPaket} onChange={(e) => setPilihPaket(e.target.value)} className={`${FIELD} mt-1 block w-full`}>
            <option value={TANPA}>Tanpa paket</option>
            {paketAda === null && <option disabled>Memuat paket…</option>}
            {paketAda?.map((p) => <option key={p.nama} value={p.nama}>{p.nama} · {p.n} temuan</option>)}
            <option value={BARU}>+ Paket baru…</option>
          </select>
          {pilihPaket === BARU && (
            <input autoFocus value={paketBaru} onChange={(e) => setPaketBaru(e.target.value)} placeholder="mis. Gerebek AMPENAN-03 12 Des"
              className={`${FIELD} mt-2 block w-full`} />
          )}
        </div>
        <div>
          <label className={EYEBROW}>Catatan (opsional)</label>
          <input value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder="mis. padam 12 Des 08.00–15.00" className={`${FIELD} mt-1 block w-full`} />
        </div>
      </div>
      <div className="rounded-xl border border-line overflow-hidden">
        <ul className="max-h-52 overflow-y-auto divide-y divide-line">
          {pilih.map((x) => (
            <li key={x.kunci} className="px-4 py-2 text-sm flex flex-wrap gap-x-2">
              <span className="font-semibold text-ink">{x.jenis === "GARDU" ? "Gardu" : x.jenis} {x.objek}</span>
              <span className="text-ink-soft">{x.uraian}</span>
              {x.penerima && <span className="text-[11px] text-ink-muted">→ {x.penerima}</span>}
            </li>
          ))}
        </ul>
      </div>
    </ModalShell>
  );
}
