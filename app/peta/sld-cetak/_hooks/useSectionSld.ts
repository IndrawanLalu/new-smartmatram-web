"use client";

import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { fetchAllRows } from "@/lib/supabasePaginate";
import type { DataSection } from "@/lib/sldCetak/susunLembar";

/**
 * Section satu penyulang untuk SLD cetak — sumber dan urutannya sama dengan
 * lapisan Section di /peta (`useSectionPeta`: urut nama), jadi nama & nomor
 * warnanya cocok. Section yang kotor disusun ulang dulu di server.
 * `null` = belum terbaca; DataSection kosong = penyulang ini belum ber-section.
 */
export function useSectionSld(penyulang: string, ulp: string | null) {
  const [hasil, setHasil] = useState<{ kunci: string; data: DataSection } | null>(null);
  const kunci = `${penyulang}|${ulp ?? ""}`;

  useEffect(() => {
    if (!penyulang || !ulp) return;
    let hidup = true;
    void (async () => {
      const kosong: DataSection = { nama: [], dariTiang: new Map(), hulu: new Set() };
      try {
        await supabaseBrowser.rpc("segarkan_section_kotor", { p_ulp: ulp, p_batas: 50 });
        const { data, error } = await supabaseBrowser
          .from("section")
          .select("id,nama,tiang_hulu_id")
          .eq("penyulang", penyulang)
          .eq("ulp", ulp.toUpperCase())
          .order("nama");
        if (error) throw error;
        const baris = (data ?? []) as { id: string; nama: string; tiang_hulu_id: string }[];
        const nomor = new Map(baris.map((s, i) => [s.id, i]));
        const isi = baris.length
          ? await fetchAllRows<{ section_id: string; tiang_id: string }>(() =>
              supabaseBrowser.from("section_tiang").select("section_id,tiang_id").in("section_id", baris.map((s) => s.id)).order("tiang_id"))
          : [];
        if (!hidup) return;
        setHasil({
          kunci,
          data: {
            nama: baris.map((s) => s.nama),
            dariTiang: new Map(isi.map((x) => [x.tiang_id, nomor.get(x.section_id)!])),
            hulu: new Set(baris.map((s) => s.tiang_hulu_id)),
          },
        });
      } catch {
        // Section belum terpasang/terbaca — SLD tetap jalan dengan pembagian keypoint.
        if (hidup) setHasil({ kunci, data: kosong });
      }
    })();
    return () => { hidup = false; };
  }, [kunci, penyulang, ulp]);

  return hasil?.kunci === kunci ? hasil.data : null;
}
