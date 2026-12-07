"use client";

import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { UNITS } from "@/lib/roles";

interface Props {
  /** ULP aktif; "ALL" = keempat ULP. */
  ulp: string;
  bolehAtur: boolean;
}

const INPUT =
  "w-20 border border-line rounded-lg px-2 py-1.5 text-sm text-ink focus:outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-500/15 bg-white disabled:bg-surface";

/**
 * Batas tegangan netral–ground per ULP (`anomali_settings.max_teg_ng_v`).
 * Pengukuran dari HP di atas batas ini menjadi temuan gardu di Perlu
 * Perbaikan; batasnya dibekukan saat dikirim. Kosong = tidak jadi temuan.
 * Disimpan terpisah dari kriteria anomali: Reset anomali tidak menyentuhnya.
 */
export default function BatasTegNg({ ulp, bolehAtur }: Props) {
  const daftarUlp = ulp === "ALL" ? UNITS.map((u) => u.value as string) : [ulp];
  const kunci = daftarUlp.join(",");
  const [nilai, setNilai] = useState<Record<string, string>>({});
  const [simpan, setSimpan] = useState<string | null>(null);
  const [pesan, setPesan] = useState<string | null>(null);

  useEffect(() => {
    let hidup = true;
    supabaseBrowser
      .from("anomali_settings")
      .select("ulp,max_teg_ng_v")
      .in("ulp", kunci.split(","))
      .then(({ data, error }) => {
        if (!hidup) return;
        if (error) { setPesan(error.message); return; }
        setNilai(Object.fromEntries((data ?? []).map((r) => [r.ulp, r.max_teg_ng_v == null ? "" : String(r.max_teg_ng_v)])));
      });
    return () => { hidup = false; };
  }, [kunci]);

  async function simpanUlp(u: string) {
    const teks = (nilai[u] ?? "").trim().replace(",", ".");
    const angka = teks === "" ? null : Number(teks);
    if (angka !== null && (!Number.isFinite(angka) || angka <= 0)) {
      setPesan("Batas harus angka lebih dari 0, atau kosong.");
      return;
    }
    setSimpan(u);
    const { error } = await supabaseBrowser
      .from("anomali_settings")
      .upsert({ ulp: u, max_teg_ng_v: angka, updated_at: new Date().toISOString() }, { onConflict: "ulp" });
    setSimpan(null);
    setPesan(error ? error.message : `Batas ${u} tersimpan.`);
  }

  return (
    <div className="rounded-xl border border-line p-4 bg-white">
      <p className="text-sm font-semibold text-ink">Batas tegangan netral–ground (temuan gardu)</p>
      <p className="text-[11px] text-ink-muted mb-3">
        Pengukuran di atas batas ini menjadi temuan gardu di Pemeliharaan Gardu → Perlu Perbaikan. Kosong = tidak jadi temuan.
      </p>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {daftarUlp.map((u) => (
          <label key={u} className="flex items-center gap-2 text-sm text-ink-soft">
            {daftarUlp.length > 1 && <span className="w-24">{u}</span>}
            <span>&gt;</span>
            <input
              type="number" inputMode="decimal" min={0} step="0.5" aria-label={`Batas N–G ${u} (V)`}
              value={nilai[u] ?? ""} disabled={!bolehAtur}
              onChange={(e) => setNilai((p) => ({ ...p, [u]: e.target.value }))}
              className={INPUT}
            />
            V
            {bolehAtur && (
              <button
                type="button" onClick={() => simpanUlp(u)} disabled={simpan === u}
                className="px-2.5 py-1 text-xs rounded-lg bg-navy-600 text-white hover:bg-navy-500 disabled:opacity-50"
              >
                {simpan === u ? "…" : "Simpan"}
              </button>
            )}
          </label>
        ))}
      </div>
      {pesan && <p className="text-[11px] text-ink-muted mt-2">{pesan}</p>}
    </div>
  );
}
