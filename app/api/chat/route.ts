import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServer } from "@/lib/supabase-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { canSeeAllUnits, type Role } from "@/lib/roles";
import { normUlp } from "@/lib/tanyaAi/argumen";
import { instruksi } from "@/lib/tanyaAi/prompt";
import { modelLokal, MODELS, terkonfigurasi } from "@/lib/tanyaAi/llm";
import { jawab } from "@/lib/tanyaAi/jawab";
import type { GambarAi, KonteksAlat, Penanya } from "@/lib/tanyaAi/jenis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Tanya AI (tombol di topbar admin, `AskAi.tsx`).
 *
 * Alur: model memilih alat → server menjalankan dengan sesi pengguna (RLS) →
 * model boleh memanggil alat lagi (lib/tanyaAi/jawab.ts) → jawaban di-stream.
 * Alat & instruksi di `lib/tanyaAi/`. Rancangan: `rencana-tanya-ai-lokal.md`.
 *
 * Stream ke klien berupa teks jawaban, diselipi peristiwa berbingkai
 * \u001E{json}\u001F: {"status": "..."} saat alat berjalan, {"ulang": true} =
 * buang teks sebelumnya (panggilan alat yang bocor sebagai teks), dan
 * {"sumber": [...]} di akhir, {"gambar": {url, judul}} dari alat gambar_laporan.
 * Klien membuang bingkai itu dari teks.
 *
 * HP (12 Des 2026, menu Tanya AI admin & UP3) masuk dengan
 * `Authorization: Bearer <access_token Supabase>` — tanpa cookie. Alat tetap
 * berjalan dengan sesi pengguna itu (RLS berlaku).
 */

// Pagar kuota harian — hanya bermakna untuk API berbayar. Model lokal: tanpa batas.
const BATAS_GLOBAL = Number(process.env.CHAT_DAILY_LIMIT ?? (modelLokal() ? 0 : 250));
const BATAS_USER = Number(process.env.CHAT_USER_DAILY_LIMIT ?? (modelLokal() ? 0 : 25));
let hariPakai = "";
let pakaiGlobal = 0;
const pakaiUser = new Map<string, number>();

function cekKuota(userId: string): string | null {
  const hari = new Date().toISOString().slice(0, 10);
  if (hari !== hariPakai) { hariPakai = hari; pakaiGlobal = 0; pakaiUser.clear(); }
  if (BATAS_GLOBAL > 0 && pakaiGlobal >= BATAS_GLOBAL) return "Kuota harian asisten sudah habis. Coba lagi besok.";
  const n = pakaiUser.get(userId) ?? 0;
  if (BATAS_USER > 0 && n >= BATAS_USER) return `Batas ${BATAS_USER} pertanyaan per hari sudah tercapai. Coba lagi besok.`;
  pakaiGlobal += 1;
  pakaiUser.set(userId, n + 1);
  return null;
}

const peristiwa = (isi: object) => `\u001E${JSON.stringify(isi)}\u001F`;

/** Klien Supabase atas nama pemilik token HP — RLS berlaku seperti sesi web. */
const klienToken = (token: string) =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

async function penanya(req: Request): Promise<{ p: Penanya; sb: SupabaseClient } | null> {
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const sb = token ? klienToken(token) : await createSupabaseServer();
  const { data: { user } } = token ? await supabaseAdmin.auth.getUser(token) : await sb.auth.getUser();
  if (!user) return null;
  const { data: r } = await supabaseAdmin.from("user_roles").select("role,unit,name").eq("user_id", user.id).maybeSingle();
  return {
    sb,
    p: {
      id: user.id,
      nama: r?.name || user.email?.split("@")[0] || "Pengguna",
      role: ((r?.role as Role) ?? "inspektor"),
      unit: (r?.unit as string | null) ?? null,
    },
  };
}

/**
 * Riwayat yang dikirim ke model. Konteks qwen3-smart:14b hanya 12k token dan
 * Ollama memotong dari DEPAN bila penuh — instruksi sistem ikut terbuang, lalu
 * model mengarang data (uji nyata 10 Des 2026: setelah ±12 tanya-jawab berisi
 * tabel). Maka: 8 pesan terakhir saja, jawaban lama dipangkas; angka di jawaban
 * lama cukup sebagai ingatan percakapan, data segar selalu dibaca ulang lewat alat.
 */
const MAKS_PESAN = 8;
const MAKS_JAWABAN_LAMA = 1200;
function pangkasRiwayat(riwayat: { role: string; content: string }[]) {
  return riwayat.slice(-MAKS_PESAN).map((m, i, arr) =>
    m.role === "assistant" && i < arr.length - 1 && m.content.length > MAKS_JAWABAN_LAMA
      ? { role: m.role, content: `${m.content.slice(0, MAKS_JAWABAN_LAMA)}\n…(dipangkas)` }
      : { role: m.role, content: m.content.slice(0, 2000) });
}

export async function GET(req: Request) {
  const siapa = await penanya(req);
  if (!siapa) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ model: MODELS[0], models: MODELS, online: terkonfigurasi(), installed: terkonfigurasi() });
}

export async function POST(req: Request) {
  const siapa = await penanya(req);
  if (!siapa) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { p, sb } = siapa;

  const body = (await req.json().catch(() => ({}))) as { messages?: { role: string; content: string }[]; model?: string };
  const riwayat = (body.messages ?? []).filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string");
  const pertanyaan = riwayat.at(-1)?.role === "user" ? riwayat.at(-1)!.content.slice(0, 2000) : "";
  if (!pertanyaan) return NextResponse.json({ error: "Pertanyaan kosong." }, { status: 400 });
  if (!terkonfigurasi()) return NextResponse.json({ error: "Asisten belum dikonfigurasi di server (CHAT_API_KEY)." }, { status: 503 });
  const kuota = cekKuota(p.id);
  if (kuota) return NextResponse.json({ error: kuota }, { status: 429 });

  const gambar: GambarAi[] = [];
  const urutan = body.model && MODELS.includes(body.model) ? [body.model, ...MODELS.filter((m) => m !== body.model)] : MODELS;
  const semuaUlp = canSeeAllUnits(p.role);
  const konteks: KonteksAlat = {
    sb,
    penanya: p,
    // Selain UP3 dikunci ke ULP sendiri — argumen model diabaikan.
    ulp: (dariModel) => (semuaUlp ? normUlp(dariModel) : p.unit),
    pertanyaan,
    kirimGambar: (g) => { gambar.push(g); kirimKeKlien(peristiwa({ gambar: g })); },
  };

  const messages: unknown[] = [{ role: "system", content: instruksi(p) }, ...pangkasRiwayat(riwayat)];
  const enc = new TextEncoder();
  const mulaiMs = Date.now();
  // Stop dari pengguna (fetch klien dibatalkan) → hentikan juga model & alat.
  const henti = new AbortController();
  req.signal.addEventListener("abort", () => henti.abort());

  // Diisi saat stream mulai — alat gambar_laporan memanggilnya lewat konteks.
  let kirimKeKlien: (t: string) => void = () => {};
  const stream = new ReadableStream<Uint8Array>({
    async start(ctl) {
      const kirim = (t: string) => {
        if (henti.signal.aborted) return;
        try { ctl.enqueue(enc.encode(t)); } catch { henti.abort(); }
      };
      kirimKeKlien = kirim;
      const h = await jawab(messages, urutan, konteks, kirim, (e) => kirim(peristiwa(e)), henti.signal);
      if (h.galat) kirim(peristiwa({ galat: h.galat }));
      if (h.sumber.length) kirim(peristiwa({ sumber: h.sumber }));
      try { ctl.close(); } catch { /* klien sudah pergi */ }

      // Riwayat (keputusan user 10 Des 2026) — gagal simpan tidak mengganggu jawaban.
      const { error } = await supabaseAdmin.from("tanya_ai_riwayat").insert({
        user_id: p.id, nama: p.nama, role: p.role, unit: p.unit, pertanyaan,
        jawaban: [h.jawaban, ...gambar.map((g) => `[gambar] ${g.judul}: ${g.url}`)].join("\n").slice(0, 20_000), alat: h.alat, model: h.model, durasi_ms: Date.now() - mulaiMs, galat: h.galat,
      });
      if (error) console.error("[tanya-ai] simpan riwayat:", error.message);
    },
    cancel() { henti.abort(); },
  });

  return new Response(stream, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
