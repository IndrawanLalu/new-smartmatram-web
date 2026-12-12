import { canSeeAllUnits } from "@/lib/roles";
import { alatMenurutNama, SKEMA_ALAT } from "./alat";
import { normUlp } from "./argumen";
import { baca, mulai, type PanggilanAlat } from "./llm";
import type { KonteksAlat } from "./jenis";

/**
 * Satu giliran tanya-jawab: model memilih alat → alat dijalankan → model boleh
 * memanggil alat lagi (maks. MAKS_PUTARAN) → jawaban. Teks jawaban dan
 * peristiwa (status alat) diteruskan lewat `kirim` begitu ada.
 *
 * Dipisah dari rute API supaya bisa diuji tanpa sesi browser.
 */

export const MAKS_PUTARAN = 4;

/** Peristiwa ke klien selain teks: status alat, atau "ulang" = buang teks yang sudah tampil. */
export interface Peristiwa { status?: string; ulang?: true }

/**
 * Model kecil kadang MENULIS panggilan alatnya sebagai teks biasa alih-alih
 * lewat jalur tool_calls (uji 10 Des 2026, qwen3:8b), dalam dua bentuk:
 *   `{"name": "cari_standar", "arguments": {...}}`
 *   `(cari_standar) "beda recloser dan LBS"` — lalu mengarang jawaban + sumber.
 * Hanya awal teks yang diperiksa, supaya jawaban yang sekadar menyebut nama alat
 * tidak ikut tertangkap. Argumen yang tak bisa dibaca → teks kutipan, atau
 * pertanyaan pengguna, untuk alat yang punya parameter `pertanyaan`.
 */
function alatDariTeks(teks: string, pertanyaan: string): PanggilanAlat | null {
  const t = teks.trim();
  const id = `teks_${Date.now()}`;
  if (t.startsWith("{") && /^\{\s*"name"\s*:/.test(t)) {
    try {
      const o = JSON.parse(t.slice(0, t.lastIndexOf("}") + 1)) as { name?: string; arguments?: unknown };
      if (o.name && alatMenurutNama.has(o.name)) return { id, nama: o.name, argumen: JSON.stringify(o.arguments ?? {}) };
    } catch { /* bukan JSON utuh */ }
    return null;
  }
  const m = /^[\s(`*[]*([a-z_]+)[)`*\]]*/.exec(t.slice(0, 60));
  const alat = m ? alatMenurutNama.get(m[1]) : undefined;
  if (!alat) return null;
  const sisa = t.slice(m![0].length);
  let argumen: Record<string, unknown> = {};
  const json = /\{[\s\S]*\}/.exec(sisa);
  if (json) try { argumen = JSON.parse(json[0]); } catch { /* abaikan */ }
  if ("pertanyaan" in alat.parameter.properties && !argumen.pertanyaan) {
    argumen.pertanyaan = /"([^"]{3,})"/.exec(sisa)?.[1] ?? pertanyaan;
  }
  return { id, nama: alat.nama, argumen: JSON.stringify(argumen) };
}

const SEBUT_BULAN = /\bbulan\b|\b(jan|feb|mar|apr|mei|jun|jul|agu|ags|sep|okt|nov|des)[a-z]*\b/i;

/**
 * Pagar periode yang tak bisa diserahkan ke model (uji 10 Des 2026, qwen3:14b):
 * "tahun ini" diisi bulan berjalan → 5 kejadian alih-alih 55; "hari ini atau
 * kemarin" diisi hari=1 → gangguan kemarin terlewat.
 */
function rapikanPeriode(argumen: Record<string, unknown>, pertanyaan: string) {
  if (argumen.bulan !== undefined && /\btahun\b/i.test(pertanyaan) && !SEBUT_BULAN.test(pertanyaan)) delete argumen.bulan;
  if (argumen.hari !== undefined && /\bkemarin\b/i.test(pertanyaan) && Number(argumen.hari) < 2) argumen.hari = 2;
}

/** Pertanyaan yang jelas meminta data SMART (angka, daftar, kondisi aset). */
const BUTUH_DATA = /gardu|overload|beban|kva|gangguan|penyulang|kinerja|realisasi|capaian|temuan|\bwo\b|sla|petugas|yantek|juara|rating|risiko|prediksi|berapa|daftar|jumlah|harjar|hargar|pdkb|perabasan|inspeksi|pengukuran/i;

/**
 * Teguran sekali bila model menjawab dengan angka TANPA memanggil alat. Uji
 * nyata 10 Des 2026 (qwen3:14b, percakapan panjang): "gardu overload sampai
 * hari ini" dijawab tabel karangan "G-0102 Gardu Ampenan 1" + tautan Maps kosong.
 */
const TEGURAN = "[Pesan sistem] Jawabanmu tadi tidak memakai alat, jadi angka/daftarnya tidak berasal dari SMART dan sudah dibuang. Panggil alat yang sesuai sekarang, lalu jawab HANYA dari hasil alat. Kalau tidak ada alat yang cocok, katakan bahwa data itu belum bisa dibaca SMART AI. Jangan pernah membuat data contoh.";

export interface CatatanAlat { nama: string; argumen: Record<string, unknown>; ms: number; galat?: string }

export interface HasilJawab {
  jawaban: string;
  alat: CatatanAlat[];
  model: string;
  galat: string | null;
  /** Label sumber data yang berhasil dibaca, tanpa duplikat. */
  sumber: string[];
}

export async function jawab(
  messages: unknown[],
  urutanModel: string[],
  konteks: KonteksAlat,
  kirim: (teks: string) => void,
  kirimPeristiwa: (p: Peristiwa) => void,
  batal?: AbortSignal,
): Promise<HasilJawab> {
  const catatan: CatatanAlat[] = [];
  let sudahDitegur = false;
  let jawaban = "";
  let model = urutanModel[0];
  let galat: string | null = null;

  try {
    for (let putaran = 0; putaran <= MAKS_PUTARAN; putaran++) {
      // Putaran terakhir tanpa alat: model harus menjawab dengan data yang sudah ada.
      const m = await mulai([model, ...urutanModel.filter((x) => x !== model)], messages, putaran < MAKS_PUTARAN ? SKEMA_ALAT : null, batal);
      if ("galat" in m) throw new Error(`Asisten tidak bisa dihubungi (${m.galat}).`);
      model = m.model;
      const hasil = await baca(m.res, (t) => { jawaban += t; kirim(t); });
      if (!hasil.alat.length) {
        const bocor = putaran < MAKS_PUTARAN ? alatDariTeks(hasil.teks, konteks.pertanyaan) : null;
        if (!bocor) {
          const mengarang = !catatan.length && /\d/.test(hasil.teks)
            && (BUTUH_DATA.test(konteks.pertanyaan) || /\|.*\d/.test(hasil.teks));
          if (!mengarang || sudahDitegur || putaran >= MAKS_PUTARAN) break;
          sudahDitegur = true;
          jawaban = "";
          kirimPeristiwa({ ulang: true, status: "Memeriksa ulang ke data SMART…" });
          messages.push({ role: "user", content: TEGURAN });
          continue;
        }
        // Teks panggilan alat sudah terlanjur tampil: minta klien membuangnya.
        jawaban = "";
        kirimPeristiwa({ ulang: true });
        hasil.alat.push(bocor);
        hasil.teks = "";
      }

      messages.push({
        role: "assistant",
        content: hasil.teks,
        tool_calls: hasil.alat.map((a) => ({ id: a.id, type: "function", function: { name: a.nama, arguments: a.argumen || "{}" } })),
      });
      if (hasil.teks) { jawaban += "\n\n"; kirim("\n\n"); }

      // Alat dalam satu putaran dijalankan bersamaan.
      const keluaran = await Promise.all(hasil.alat.map(async (a) => {
        const alat = alatMenurutNama.get(a.nama);
        let argumen: Record<string, unknown> = {};
        try { argumen = JSON.parse(a.argumen || "{}"); } catch { /* argumen rusak = kosong */ }
        rapikanPeriode(argumen, konteks.pertanyaan);
        const c: CatatanAlat = { nama: a.nama, argumen, ms: 0 };
        catatan.push(c);
        if (!alat) {
          c.galat = "alat tidak dikenal";
          return { id: a.id, isi: { error: `Alat ${a.nama} tidak ada. Pakai salah satu alat yang tersedia.` } };
        }
        kirimPeristiwa({ status: `Membaca ${alat.sumber}…` });
        const t0 = Date.now();
        try {
          const isi = await alat.jalankan(argumen, konteks);
          // Non-UP3 meminta ULP lain: server sudah menggantinya dengan ULP sendiri,
          // tapi model 8B tetap menyajikannya sebagai ULP yang diminta (uji 10 Des
          // 2026). Peringatan ditaruh di depan hasil supaya terbaca lebih dulu.
          const diminta = normUlp(argumen.ulp);
          const p = konteks.penanya;
          if (!canSeeAllUnits(p.role) && diminta && diminta !== p.unit) {
            return {
              id: a.id,
              isi: {
                PERINGATAN: `Penanya hanya berhak melihat ULP ${p.unit}. Data di bawah ini milik ULP ${p.unit}, BUKAN ${diminta}. Katakan dengan jelas bahwa data ${diminta} tidak bisa ditampilkan untuk akunnya, lalu (bila berguna) tampilkan data ${p.unit} dengan label ${p.unit}.`,
                ...(isi as object),
              },
            };
          }
          return { id: a.id, isi };
        } catch (e) {
          c.galat = (e as Error).message;
          console.error(`[tanya-ai] alat ${a.nama}:`, c.galat);
          return { id: a.id, isi: { error: `Data gagal dibaca: ${c.galat}` } };
        } finally {
          c.ms = Date.now() - t0;
        }
      }));
      for (const { id, isi } of keluaran) messages.push({ role: "tool", tool_call_id: id, content: JSON.stringify(isi) });
    }
    if (!jawaban.trim()) throw new Error("Asisten tidak mengirim jawaban.");
  } catch (e) {
    galat = batal?.aborted ? "dihentikan pengguna" : (e as Error).message;
  }

  const sumber = [...new Set(
    catatan.filter((c) => !c.galat).map((c) => alatMenurutNama.get(c.nama)?.sumber).filter((s): s is string => Boolean(s)),
  )];
  return { jawaban, alat: catatan, model, galat, sumber };
}
