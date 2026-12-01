import { cekPenyulangTiang, type PetaTiang } from "@/lib/garduTiang";

interface Props {
  peta: PetaTiang | null;
  ulp: string;
  kode: string;
  penyulang: string;
}

/**
 * G3 (rencana-kalender-pekerjaan.md): penyulang master gardu ≠ penyulang tiang
 * JTM-nya, atau gardu belum ditemukan di tiang. Dipakai Susun WO gardu & kalender gardu.
 */
export default function TandaTiang({ peta, ulp, kode, penyulang }: Props) {
  if (!peta) return null;
  const t = cekPenyulangTiang(peta, ulp, kode, penyulang);
  if (!t) return <span className="ml-1.5 rounded-full border border-line px-1.5 py-px text-[10px] text-ink-muted">belum dititik</span>;
  if (t.sesuai) return null;
  return (
    <span title={`Master gardu: ${penyulang}. Penitikan JTM: gardu ini di tiang ${t.utama}. Betulkan lewat Peta → Gardu janggal.`}
      className="ml-1.5 rounded-full border border-amber-300 bg-amber-50 px-1.5 py-px text-[10px] font-semibold text-amber-700">
      di tiang {t.utama}
    </span>
  );
}
