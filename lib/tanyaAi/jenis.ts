import type { SupabaseClient } from "@supabase/supabase-js";
import type { Role } from "@/lib/roles";

/** Yang bertanya — dibaca server dari sesi + `user_roles`, BUKAN dari model. */
export interface Penanya {
  id: string;
  nama: string;
  role: Role;
  /** null = UP3 (semua ULP). */
  unit: string | null;
}

export interface KonteksAlat {
  /** Klien dengan sesi pengguna — RLS berlaku. */
  sb: SupabaseClient;
  penanya: Penanya;
  /**
   * ULP yang boleh dipakai alat. Selain UP3 SELALU ULP penanya, apa pun yang
   * dikirim model — model tidak bisa dibujuk membuka ULP lain. UP3: ULP yang
   * diminta model, atau null (semua ULP).
   */
  ulp: (dariModel: unknown) => string | null;
  /** Pertanyaan terakhir pengguna — cadangan bila model lupa mengisi argumen (mis. nama). */
  pertanyaan: string;
  /** Tampilkan gambar ke pengguna langsung (bukan lewat teks model) — alat gambar_laporan. */
  kirimGambar: (g: GambarAi) => void;
}

/** Gambar yang ditampilkan di jendela Tanya AI (web & HP). */
export interface GambarAi {
  url: string;
  judul: string;
  /** Berkas yang dibuka saat gambar diketuk (mis. PDF SLD) — gambar jadi pratinjaunya. Tanpa ini: gambarnya sendiri. */
  berkas?: string;
}

/** Skema parameter gaya OpenAI (JSON Schema). */
export interface SkemaParameter {
  type: "object";
  properties: Record<string, unknown>;
  required?: string[];
}

export interface Alat {
  nama: string;
  /** Label sumber yang tampil di bawah jawaban, mis. "Rekap Kinerja". */
  sumber: string;
  deskripsi: string;
  parameter: SkemaParameter;
  jalankan: (args: Record<string, unknown>, k: KonteksAlat) => Promise<unknown>;
}

/** Parameter yang dipakai banyak alat — satu definisi supaya deskripsinya seragam. */
export const P = {
  ulp: { type: "string", description: "AMPENAN / CAKRANEGARA / GERUNG / TANJUNG. Kosongkan untuk ULP penanya (atau semua ULP bila penanya UP3)." },
  tahun: { type: ["integer", "string"], description: "Tahun, mis. 2026." },
  bulan: { type: ["integer", "string"], description: "Bulan 1–12 (Juli = 7)." },
  penyulang: { type: "string", description: "Nama penyulang yang disebut pengguna atau yang muncul di hasil alat sebelumnya. Kosongkan bila tidak ada." },
  limit: { type: ["integer", "string"], description: "Jumlah baris teratas (bawaan 10)." },
} as const;
