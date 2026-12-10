import { toStr } from "../argumen";
import type { Alat } from "../jenis";

/**
 * Pencarian dokumen pembelajaran (RAG) — dipindah dari app/api/chat/route.ts.
 * Embedding pertanyaan HARUS sama dengan yang dipakai saat ingest
 * (`ml-engine/src/ingest_dokumen.py`) dan dimensi tabel `dokumen_chunks`.
 * Bawaan Ollama nomic-embed-text @768.
 */
const EMBED_PROVIDER = process.env.EMBED_PROVIDER ?? "ollama";
const EMBED_BASE = process.env.EMBED_BASE_URL ?? "http://127.0.0.1:11434";
const EMBED_MODEL = process.env.EMBED_MODEL ?? "nomic-embed-text";
const EMBED_DIM = Number(process.env.EMBED_DIM ?? 768);

async function embed(text: string): Promise<number[] | null> {
  try {
    if (EMBED_PROVIDER === "ollama") {
      const r = await fetch(`${EMBED_BASE}/api/embed`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: EMBED_MODEL, input: `search_query: ${text}` }),
      });
      if (!r.ok) return null;
      return ((await r.json()) as { embeddings?: number[][] }).embeddings?.[0] ?? null;
    }
    const key = process.env.GEMINI_API_KEY ?? "";
    if (!key) return null;
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${EMBED_MODEL}:embedContent?key=${key}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: `models/${EMBED_MODEL}`, content: { parts: [{ text }] }, taskType: "RETRIEVAL_QUERY", outputDimensionality: EMBED_DIM }),
    });
    if (!r.ok) return null;
    return ((await r.json()) as { embedding?: { values?: number[] } }).embedding?.values ?? null;
  } catch {
    return null;
  }
}

export const cariStandar: Alat = {
  nama: "cari_standar",
  sumber: "Dokumen Standar",
  deskripsi:
    "Cari isi DOKUMEN PEMBELAJARAN PLN (buku standar konstruksi, SPLN, materi teknik): standar, konstruksi, spesifikasi, jarak aman, teori kelistrikan, isi/topik buku. Mengembalikan kutipan + buku + halaman untuk dikutip.",
  parameter: {
    type: "object",
    properties: { pertanyaan: { type: "string", description: "Pertanyaan / istilah / topik yang dicari." } },
    required: ["pertanyaan"],
  },
  async jalankan(args, k) {
    const q = toStr(args.pertanyaan);
    if (!q) return { error: "pertanyaan kosong" };
    const vec = await embed(q);
    if (!vec) return { error: "Pencarian dokumen tidak tersedia (embedding gagal)." };
    const { data, error } = await k.sb.rpc("match_dokumen", { query_embedding: vec, match_count: 8, filter_buku: null });
    if (error) throw new Error(error.message);
    const hits = (data ?? []) as { buku: string; halaman: number; konten: string; similarity: number }[];
    if (!hits.length) return { info: "Tidak ditemukan bagian dokumen yang relevan." };
    return {
      catatan: "Jawab dari kutipan ini saja, uraikan lengkap, sebutkan buku + halaman. Bila kutipan tidak menjawab, katakan tidak ditemukan.",
      kutipan: hits.map((h) => ({ buku: h.buku, halaman: h.halaman, isi: h.konten, skor: Math.round(h.similarity * 100) / 100 })),
    };
  },
};
