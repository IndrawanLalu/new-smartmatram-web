"use client";

import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { bacaSection } from "@/lib/sldCetak/muatData";
import type { DataSection } from "@/lib/sldCetak/susunLembar";

/**
 * Section satu penyulang untuk SLD cetak — pembacanya sama dengan PDF di
 * server (`bacaSection`). `null` = belum terbaca; DataSection kosong =
 * penyulang ini belum ber-section.
 */
export function useSectionSld(penyulang: string, ulp: string | null) {
  const [hasil, setHasil] = useState<{ kunci: string; data: DataSection } | null>(null);
  const kunci = `${penyulang}|${ulp ?? ""}`;

  useEffect(() => {
    if (!penyulang || !ulp) return;
    let hidup = true;
    void bacaSection(supabaseBrowser, penyulang, ulp).then((data) => hidup && setHasil({ kunci, data }));
    return () => { hidup = false; };
  }, [kunci, penyulang, ulp]);

  return hasil?.kunci === kunci ? hasil.data : null;
}
