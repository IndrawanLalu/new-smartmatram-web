/**
 * Sambungan ke LLM — endpoint apa pun yang OpenAI-compatible (Ollama homelab,
 * Groq, Gemini). Pindah penyedia = ubah env, tanpa sentuh kode.
 *
 *   CHAT_BASE_URL   mis. http://172.19.0.1:11434/v1 (Ollama homelab)
 *   CHAT_API_KEY    Ollama: isi bebas ("ollama")
 *   CHAT_MODELS     dipisah koma = rantai cadangan, mis. "qwen3:14b,qwen3:8b"
 *   CHAT_EXTRA      JSON yang ikut dikirim di badan permintaan (mis. mematikan
 *                   mode berpikir), opsional
 *   CHAT_TIMEOUT_MS batas menunggu jawaban pertama per model (bawaan 60 dtk —
 *                   model lokal perlu ±10 dtk untuk dimuat ke GPU)
 */

export const BASE = process.env.CHAT_BASE_URL ?? "https://generativelanguage.googleapis.com/v1beta/openai";
const API_KEY = process.env.CHAT_API_KEY ?? process.env.GEMINI_API_KEY ?? "";
export const MODELS = (process.env.CHAT_MODELS ?? process.env.CHAT_MODEL ?? "gemini-2.5-flash")
  .split(",").map((s) => s.trim()).filter(Boolean);
const TIMEOUT_MS = Number(process.env.CHAT_TIMEOUT_MS ?? 60_000);
// Model penalar menghabiskan sebagian anggaran ini untuk token berpikir yang tidak
// tampil; 4096 terukur cukup (catatan lama: 2048 memotong jawaban gpt-oss).
const MAX_TOKENS = Number(process.env.CHAT_MAX_TOKENS ?? 4096);
const EXTRA: Record<string, unknown> = (() => {
  try { return JSON.parse(process.env.CHAT_EXTRA ?? "{}"); } catch { return {}; }
})();

export const terkonfigurasi = () => Boolean(API_KEY);

/** Model lokal (Ollama) gratis — tidak perlu pagar kuota harian. */
export const modelLokal = () => /:11434\b/.test(BASE);

/** reasoning_effort hanya untuk Gemini "thinking"; penyedia lain menolak atau memaknainya lain. */
const geminiBerpikir = (m: string) => /gemini/i.test(m) && /2\.5|gemini-3|flash-latest/.test(m);

export interface PanggilanAlat { id: string; nama: string; argumen: string }

/**
 * Mulai satu permintaan stream; model dicoba berurutan sampai ada yang
 * menjawab (timeout / 429 / 5xx / model tak ada → model berikutnya).
 */
export async function mulai(
  models: string[], messages: unknown[], tools: unknown[] | null, batal?: AbortSignal,
): Promise<{ res: Response; model: string } | { galat: string }> {
  let terakhir = "";
  for (const model of models) {
    if (batal?.aborted) return { galat: "dihentikan pengguna" };
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${BASE}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${API_KEY}` },
        // `batal` (pengguna menekan Stop) ikut memutus stream yang sedang dibaca,
        // supaya GPU homelab berhenti menulis jawaban yang tak lagi ditunggu.
        signal: batal ? AbortSignal.any([ac.signal, batal]) : ac.signal,
        body: JSON.stringify({
          model,
          messages,
          stream: true,
          max_tokens: MAX_TOKENS,
          ...(geminiBerpikir(model) ? { reasoning_effort: "none" } : {}),
          ...(tools ? { tools, tool_choice: "auto" } : {}),
          ...EXTRA,
        }),
      });
      if (res.ok && res.body) return { res, model };
      terakhir = `${model} HTTP ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}`;
    } catch (e) {
      terakhir = `${model}: ${(e as Error).name === "AbortError" ? "tidak menjawab" : (e as Error).message}`;
    } finally {
      clearTimeout(timer);
    }
    console.error(`[tanya-ai] ${terakhir}`);
  }
  return { galat: terakhir || "tidak ada model" };
}

/**
 * Baca stream SSE OpenAI: teks diteruskan ke `onTeks` begitu datang, panggilan
 * alat dikumpulkan (argumennya bisa datang terpotong-potong per indeks).
 *
 * Blok <think>…</think> dibuang — sebagian model/penyedia menaruh pikirannya di
 * dalam teks jawaban. Tagnya bisa terbelah di antara potongan stream, jadi
 * teks ditahan sampai jelas bukan bagian tag.
 */
export async function baca(res: Response, onTeks: (t: string) => void): Promise<{ teks: string; alat: PanggilanAlat[] }> {
  const reader = res.body!.getReader();
  const dekoder = new TextDecoder();
  const alat: PanggilanAlat[] = [];
  let sisa = "";
  let teks = "";
  let tahan = "";
  let dalamPikir = false;

  const salurkan = (potong: string) => {
    tahan += potong;
    for (;;) {
      if (dalamPikir) {
        const tutup = tahan.indexOf("</think>");
        if (tutup < 0) { tahan = tahan.slice(-8); return; }
        tahan = tahan.slice(tutup + 8).replace(/^\s+/, "");
        dalamPikir = false;
        continue;
      }
      const buka = tahan.indexOf("<think>");
      if (buka >= 0) {
        keluarkan(tahan.slice(0, buka));
        tahan = tahan.slice(buka + 7);
        dalamPikir = true;
        continue;
      }
      // Simpan ekor yang mungkin awal "<think>" yang belum lengkap.
      const aman = tahan.lastIndexOf("<");
      if (aman >= 0 && "<think>".startsWith(tahan.slice(aman))) {
        keluarkan(tahan.slice(0, aman));
        tahan = tahan.slice(aman);
      } else {
        keluarkan(tahan);
        tahan = "";
      }
      return;
    }
  };
  const keluarkan = (t: string) => {
    if (!t) return;
    // Jawaban jangan diawali baris kosong sisa blok pikir.
    const x = teks ? t : t.replace(/^\s+/, "");
    if (!x) return;
    teks += x;
    onTeks(x);
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    sisa += dekoder.decode(value, { stream: true });
    const baris = sisa.split("\n");
    sisa = baris.pop() ?? "";
    for (const b of baris) {
      const s = b.trim();
      if (!s.startsWith("data:")) continue;
      const isi = s.slice(5).trim();
      if (isi === "[DONE]") continue;
      try {
        const j = JSON.parse(isi) as {
          choices?: { delta?: { content?: string; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[] } }[];
        };
        const d = j.choices?.[0]?.delta;
        if (d?.content) salurkan(d.content);
        for (const tc of d?.tool_calls ?? []) {
          const i = tc.index ?? alat.length;
          const a = (alat[i] ??= { id: tc.id ?? `alat_${i}`, nama: "", argumen: "" });
          if (tc.id) a.id = tc.id;
          if (tc.function?.name) a.nama += tc.function.name;
          if (tc.function?.arguments) a.argumen += tc.function.arguments;
        }
      } catch { /* keep-alive / potongan tak utuh */ }
    }
  }
  if (!dalamPikir) keluarkan(tahan);
  return { teks, alat: alat.filter(Boolean) };
}
