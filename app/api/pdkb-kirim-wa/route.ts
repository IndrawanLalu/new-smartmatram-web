import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { canSeeAllUnits } from "@/lib/roles";
import { gatewayEnabled, gatewaySend } from "@/lib/wa/gateway";
import { grupWa } from "@/lib/wa/kirimGrup";

/**
 * Tugas PDKB → grup WA PDKB ULP tugas itu (`wa_settings` kategori `pdkb`),
 * lewat bot SMART: gambar gabungan (foto temuan | foto lokasi) dengan teks
 * sebagai keterangan — SATU pesan. Dipanggil tombol "Kirim ke grup WA PDKB"
 * (KirimWaPdkbModal); gambar sudah diunggah peramban ke bucket `inspections`.
 * Dikirim sekali, tanpa coba ulang: coba ulang bisa menggandakan pesan bila
 * gateway lambat menjawab padahal sudah terkirim.
 */

const ASAL_FOTO = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/inspections/`;

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum masuk." }, { status: 401 });

  const { ulp, teks, gambar } = (await req.json().catch(() => ({}))) as { ulp?: string; teks?: string; gambar?: string | null };
  const unit = (ulp ?? "").toUpperCase();
  if (!unit || !teks?.trim()) return NextResponse.json({ error: "ULP dan teks wajib." }, { status: 400 });
  if (!canSeeAllUnits(user.role) && (user.unit ?? "").toUpperCase() !== unit) {
    return NextResponse.json({ error: `Hanya bisa mengirim tugas ULP ${user.unit}.` }, { status: 403 });
  }
  if (gambar && !gambar.startsWith(ASAL_FOTO)) return NextResponse.json({ error: "Alamat gambar tidak dikenal." }, { status: 400 });
  if (!gatewayEnabled()) return NextResponse.json({ error: "Bot WA sedang tidak aktif." }, { status: 503 });

  const grup = await grupWa("pdkb", unit);
  if (!grup) {
    return NextResponse.json({ error: `Grup WA PDKB ULP ${unit} belum diatur — isi di Pengaturan › WA.` }, { status: 400 });
  }
  try {
    await (gambar ? gatewaySend({ to: grup, mediaUrl: gambar, caption: teks }) : gatewaySend({ to: grup, text: teks }));
  } catch (e) {
    return NextResponse.json({ error: `Bot gagal mengirim: ${(e as Error).message}` }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
