import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { canSeeAllUnits } from "@/lib/roles";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { buatPdfSld } from "@/lib/sldCetak/buatPdf";
import { cariPenyulang } from "@/lib/sldCetak/muatData";
import { PILIHAN_LATAR, type Latar } from "@/app/peta/_hooks/useLatarPeta";

/**
 * PDF SLD A3 satu penyulang — tombol "Unduh PDF" di /peta/sld-cetak.
 *   GET /api/sld-pdf?penyulang=BATU%20DAWA[&latar=pudar|jalan|citra|terang|kosong]
 * Selain UP3 hanya penyulang ULP sendiri. Isinya sama dengan WA #SLD.
 */

export const maxDuration = 120;

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const sp = req.nextUrl.searchParams;
  const latar = (PILIHAN_LATAR.find((l) => l.kode === sp.get("latar"))?.kode ?? "pudar") as Latar;
  const { cocok } = await cariPenyulang(supabaseAdmin, sp.get("penyulang") ?? "", canSeeAllUnits(user.role) ? null : user.unit);
  if (!cocok) return NextResponse.json({ error: "Penyulang tidak ditemukan di ULP Anda." }, { status: 404 });

  try {
    const h = await buatPdfSld(cocok, latar);
    return new NextResponse(new Uint8Array(h.pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="SLD ${h.penyulang.replace(/[^A-Za-z0-9 ._-]+/g, "")}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
