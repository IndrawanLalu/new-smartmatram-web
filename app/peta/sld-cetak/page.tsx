import SldCetak from "./_components/SldCetak";

export const metadata = { title: "SLD bergambar peta — SMART Mataram" };

/** Pratinjau SLD bergambar peta. Penjagaan login di `app/peta/layout.tsx`. */
export default async function SldCetakPage({ searchParams }: { searchParams: Promise<{ penyulang?: string }> }) {
  const sp = await searchParams;
  return <SldCetak awal={sp.penyulang ?? null} />;
}
