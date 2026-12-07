"use client";

import { useEffect, useState } from "react";
import { muatUjungGardu, type UjungGardu } from "@/lib/teganganUjung";

/** Tegangan ujung terendah per gardu (kunci `kunciUjung`), dibaca saat `aktif`. */
export function useUjungGardu(aktif: boolean, unit: string) {
  const [peta, setPeta] = useState<Map<string, UjungGardu>>(new Map());
  const [kunciSelesai, setKunciSelesai] = useState<string | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const kunci = `${unit}|${aktif}`;

  useEffect(() => {
    if (!aktif) return;
    let hidup = true;
    muatUjungGardu(unit)
      .then((p) => { if (hidup) { setPeta(p); setGalat(null); } })
      .catch((e) => { if (hidup) setGalat(e instanceof Error ? e.message : "Gagal memuat tegangan ujung"); })
      .finally(() => { if (hidup) setKunciSelesai(kunci); });
    return () => { hidup = false; };
  }, [aktif, unit, kunci]);

  return { ujung: peta, memuat: aktif && kunciSelesai !== kunci, galat };
}
