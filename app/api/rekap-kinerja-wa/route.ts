import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { fetchAllRows } from "@/lib/supabasePaginate";
import { gatewayEnabled, gatewaySend } from "@/lib/wa/gateway";
import { buatGambarRealisasiHarian } from "@/lib/gambar/buatRealisasiHarian";
import { BULAN, META } from "@/app/admin/kinerja-yantek/_lib/kinerjaMeta";
import { tanggalPanjang } from "@/app/admin/kinerja-yantek/_lib/realisasiHarian";
import { bulanIniWita, ikutRekapKinerja, keBarisBulanan, rekapBulanan, teksWaBulanan } from "@/app/admin/kinerja-yantek/_lib/realisasiBulanan";

/**
 * Rekap Kinerja bulan berjalan, keempat ULP dalam satu pesan, ke grup WA UP3
 * (`wa_settings` kategori `rekap_kinerja`, satu baris untuk UP3).
 * Dipicu container `pekerja` jam 18.00 WITA:
 *   POST /api/rekap-kinerja-wa   header X-Cron-Secret: <CRON_SECRET>
 *   ?coba=1  → hanya mengembalikan teksnya, tidak mengirim.
 * Bentuk teksnya sama dengan tombol "Kirim ke WA" di Rekap Kinerja → Per bulan,
 * tetapi ANGKANYA = kolom Realisasi Rekap Kinerja (`rekap_kinerja`: gardu WO,
 * tanpa di luar WO, pengukuran menunggu tegangan ujung disetujui) — keluhan
 * user 16 Des 2026: WA jam 18.00 tidak sama dengan Rekap Kinerja. Tab Per bulan
 * tetap menghitung semua kiriman regu (memang begitu tujuannya).
 *
 * Sesudah teks, gambar Realisasi Harian SMART Mataram hari ini (lib/gambar,
 * sama dengan halaman Gambar Laporan) ikut dikirim ke grup yang sama. Gateway
 * menerima gambar lewat URL, jadi PNG-nya disimpan dulu di bucket publik
 * `inspections/gambar-laporan/`. Gambar gagal tidak membatalkan teks yang
 * sudah terkirim — dilaporkan di `gambarGagal`, supaya pemicu tidak mengulang
 * (dan menggandakan) teksnya.
 */

const UNIT = ["AMPENAN", "CAKRANEGARA", "GERUNG", "TANJUNG"];

export async function POST(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get("x-cron-secret") !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const coba = req.nextUrl.searchParams.get("coba") === "1";

  const { tahun, bulan } = bulanIniWita();
  let rows: Record<string, unknown>[];
  let realisasi: Record<string, Record<string, number>>;
  try {
    [rows, realisasi] = await Promise.all([
      fetchAllRows<Record<string, unknown>>(() =>
        supabaseAdmin
          .rpc("realisasi_bulanan", { p_ulp: "SEMUA", p_tahun: tahun, p_bulan: bulan })
          .order("ulp")
          .order("kunci")
          .order("tgl"),
      ),
      realisasiRekapKinerja(tahun, bulan),
    ]);
  } catch (e) {
    // Gagal baca ≠ nol: jangan kirim rekap kosong ke grup (teknisaplikasi butir 6).
    return NextResponse.json({ error: `rekap gagal dibaca: ${(e as Error).message}` }, { status: 500 });
  }

  const wita = new Date(Date.now() + 8 * 3600 * 1000);
  const hariIni = wita.toISOString().slice(0, 10);
  const jam = `${String(wita.getUTCHours()).padStart(2, "0")}.${String(wita.getUTCMinutes()).padStart(2, "0")}`;
  const teks = teksWaBulanan(
    `${BULAN[bulan - 1]} ${tahun}`,
    ikutRekapKinerja(rekapBulanan(rows.map(keBarisBulanan), META), realisasi, META),
    META,
    UNIT,
    `Data s.d. ${tanggalPanjang(hariIni)} pukul ${jam} WITA`,
    "Angka = kolom Realisasi di Rekap Kinerja. Per hari = realisasi ÷ jumlah hari yang ada pekerjaannya. ⭐ rata-rata per hari tertinggi.",
  );
  if (coba) return NextResponse.json({ teks });

  const { data: tujuan, error } = await supabaseAdmin
    .from("wa_settings")
    .select("group_id")
    .eq("category", "rekap_kinerja")
    .eq("enabled", true)
    .neq("group_id", "");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!tujuan?.length) return NextResponse.json({ skipped: true, reason: "grup rekap_kinerja belum diisi / nonaktif" });
  if (!gatewayEnabled()) return NextResponse.json({ error: "WA gateway tidak aktif (WA_USE_GATEWAY)" }, { status: 503 });

  const terkirim: string[] = [];
  for (const { group_id } of tujuan) {
    try {
      await gatewaySend({ to: group_id, text: teks });
      terkirim.push(group_id);
    } catch (e) {
      return NextResponse.json({ error: `kirim ke ${group_id} gagal: ${(e as Error).message}`, terkirim }, { status: 502 });
    }
  }
  const periode = `${tahun}-${String(bulan).padStart(2, "0")}`;
  try {
    const url = await simpanGambarHarian(hariIni, jam);
    const caption = `*REALISASI HARIAN SMART MATARAM*
${tanggalPanjang(hariIni)} · data pukul ${jam} WITA`;
    for (const group_id of terkirim) await gatewaySend({ to: group_id, mediaUrl: url, caption });
  } catch (e) {
    return NextResponse.json({ ok: true, terkirim, periode, gambarGagal: (e as Error).message });
  }
  return NextResponse.json({ ok: true, terkirim, periode, gambar: true });
}

/**
 * Kolom Realisasi Rekap Kinerja per ULP (`rekap_kinerja`, sama dengan
 * useKinerjaYantek). Satu ULP gagal = seluruhnya gagal: rekap tiga ULP yang
 * dikirim seolah lengkap lebih menyesatkan daripada tidak terkirim.
 */
async function realisasiRekapKinerja(tahun: number, bulan: number) {
  const hasil: Record<string, Record<string, number>> = {};
  await Promise.all(
    UNIT.map(async (u) => {
      const { data, error } = await supabaseAdmin.rpc("rekap_kinerja", { p_ulp: u, p_tahun: tahun, p_bulan: bulan });
      if (error) throw new Error(`rekap_kinerja ${u}: ${error.message}`);
      hasil[u] = Object.fromEntries(
        ((data ?? []) as { kunci: string; realisasi: number | string | null }[]).map((r) => [r.kunci, Number(r.realisasi ?? 0)]),
      );
    }),
  );
  return hasil;
}

/** Buat PNG Realisasi Harian lalu simpan di bucket publik; kembalikan URL-nya. */
async function simpanGambarHarian(tgl: string, jam: string) {
  const { gambar } = await buatGambarRealisasiHarian(tgl);
  const isi = Buffer.from(await gambar.arrayBuffer());
  // Nama berjam: URL baru tiap kirim, jadi tembolok CDN tidak menyajikan gambar lama.
  const jalur = `gambar-laporan/realisasi-harian/${tgl}-${jam.replace(".", "")}.png`;
  const { error } = await supabaseAdmin.storage.from("inspections").upload(jalur, isi, { contentType: "image/png", upsert: true });
  if (error) throw new Error(`simpan gambar gagal: ${error.message}`);
  return supabaseAdmin.storage.from("inspections").getPublicUrl(jalur).data.publicUrl;
}
