"use client";

import { useEffect, useState } from "react";
import { Copy, ImageIcon, Loader2, MessageCircle, Send, TriangleAlert } from "lucide-react";
import ModalShell from "@/app/admin/_components/ModalShell";
import { useToast } from "@/app/admin/_components/Toast";
import { BTN_GHOST, BTN_PRIMARY, EYEBROW, FIELD } from "@/app/admin/_ui";
import { supabaseBrowser } from "@/lib/supabase-browser";
import type { TugasPdkb } from "../_hooks/useTugasPdkb";

/**
 * Kirim tugas PDKB ke WA lewat jendela bagikan HP (keputusan user 7 Des 2026):
 * 2 foto digabung jadi SATU gambar (kiri temuan, kanan lokasi) + teks sebagai
 * keterangannya: teks disalin otomatis, yang dibagikan hanya foto, admin
 * menempel di kolom keterangan WA (WA memecah foto + teks yang dibagikan
 * bersama). Bahan disiapkan dulu
 * (scripts/pdkb-kirim-wa.sql → pdkb_info_wa) dan ditampilkan sebagai
 * pratinjau — jendela bagikan harus dibuka LANGSUNG dari ketukan, jadi foto
 * tidak boleh diunduh sesudah tombol ditekan.
 */

/** Isian pesan yang bisa diubah admin sebelum dikirim (nama segmen/section kadang tidak jelas). */
interface Ubahan {
  penyulang: string;
  underbuild: string;
  section: string;
}

interface InfoWa {
  tiang: string | null;
  segmen: string | null;
  section: string | null;
  underbuild: string[];
  foto: string[];
}

const tgl = (iso: string | null) => {
  if (!iso) return null;
  const d = new Date(new Date(iso).getTime() + 8 * 3600 * 1000);
  return `${String(d.getUTCDate()).padStart(2, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${d.getUTCFullYear()}`;
};

const titik = (k: string | null) => {
  const p = k?.split(",").map((s) => s.trim());
  return p && p.length === 2 && p.every((x) => x && !Number.isNaN(Number(x))) ? `https://maps.google.com/?q=${p[0]},${p[1]}` : null;
};

const awalUbahan = (t: TugasPdkb, i: InfoWa): Ubahan => ({
  penyulang: t.penyulang,
  underbuild: i.underbuild.join(", "),
  section: i.segmen && i.section && i.segmen !== i.section ? `${i.segmen} (${i.section})` : (i.section ?? i.segmen ?? ""),
});

function teksWaPdkb(t: TugasPdkb, i: InfoWa, u: Ubahan): string {
  const peta = titik(t.koordinat);
  const baris = [
    `*TUGAS PDKB — ${t.ulp}*`,
    "",
    `Penyulang : ${u.penyulang.trim() || "—"}`,
    u.underbuild.trim() ? `Underbuild: ${u.underbuild.trim()}` : null,
    `Section   : ${u.section.trim() || "—"}`,
    t.garduKode ? `Gardu     : ${t.garduKode}` : null,
    i.tiang ? `Tiang     : ${i.tiang}` : null,
    "",
    "Pekerjaan :",
    t.uraian,
    t.catatan ? `Catatan: ${t.catatan}` : null,
    "",
    "Lokasi:",
    peta ?? t.lokasi ?? "—",
    peta && t.lokasi ? t.lokasi : null,
    "",
    [t.prioritas && `Prioritas: ${t.prioritas}`, tgl(t.ditugaskan ?? t.tanggal) && `ditugaskan ${tgl(t.ditugaskan ?? t.tanggal)}`].filter(Boolean).join(" · ") || null,
  ];
  return baris.filter((b) => b !== null).join("\n").trim();
}

/** HP/tablet (layar sentuh) memakai jendela Bagikan; laptop memakai salin-tempel. */
const bisaSentuh = () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

async function muatFoto(url: string): Promise<ImageBitmap | null> {
  try {
    const r = await fetch(url);
    return r.ok ? await createImageBitmap(await r.blob()) : null;
  } catch {
    return null;  // foto Firebase lama / CORS — dilewati, teks tetap terkirim
  }
}

/** Papan klip hanya menerima PNG (Chrome) — gambar gabungan dikonversi dulu. */
async function kePng(f: File): Promise<Blob> {
  const b = await createImageBitmap(f);
  const c = document.createElement("canvas");
  c.width = b.width;
  c.height = b.height;
  c.getContext("2d")!.drawImage(b, 0, 0);
  b.close();
  return new Promise((ok, gagal) => c.toBlob((x) => (x ? ok(x) : gagal(new Error("Gagal menyalin gambar."))), "image/png"));
}

const TINGGI = 1080;
const LABEL = ["FOTO TEMUAN", "FOTO LOKASI"];

/**
 * Satu gambar untuk WA (keputusan user): dua foto → kiri temuan, kanan lokasi,
 * sama tinggi, berlabel; satu foto → foto itu saja. Teks ditempel admin sebagai keterangan.
 */
async function gabungFoto(foto: ImageBitmap[], nama: string): Promise<File> {
  const h = Math.min(TINGGI, ...foto.map((f) => f.height));
  const lebar = foto.map((f) => Math.round((f.width * h) / f.height));
  const jarak = foto.length > 1 ? 8 : 0;
  const c = document.createElement("canvas");
  c.width = lebar.reduce((a, b) => a + b, 0) + jarak;
  c.height = h;
  const x = c.getContext("2d")!;
  x.fillStyle = "#ffffff";
  x.fillRect(0, 0, c.width, c.height);
  let kiri = 0;
  foto.forEach((f, i) => {
    x.drawImage(f, kiri, 0, lebar[i], h);
    if (foto.length > 1) {
      const ukuran = Math.round(h * 0.035);
      x.font = `bold ${ukuran}px sans-serif`;
      const w = x.measureText(LABEL[i]).width + ukuran;
      x.fillStyle = "rgba(0,0,0,0.6)";
      x.fillRect(kiri + ukuran / 2, ukuran / 2, w, ukuran * 1.6);
      x.fillStyle = "#ffffff";
      x.fillText(LABEL[i], kiri + ukuran, ukuran * 1.75);
    }
    kiri += lebar[i] + jarak;
  });
  const blob = await new Promise<Blob>((ok, gagal) => c.toBlob((b) => (b ? ok(b) : gagal(new Error("Gagal membuat gambar."))), "image/jpeg", 0.85));
  return new File([blob], nama, { type: "image/jpeg" });
}

export default function KirimWaPdkbModal({ t, onTutup }: { t: TugasPdkb; onTutup: () => void }) {
  const toast = useToast();
  const [info, setInfo] = useState<InfoWa | null>(null);
  const [u, setU] = useState<Ubahan>({ penyulang: "", underbuild: "", section: "" });
  const [file, setFile] = useState<File | null>(null);
  const [pratinjau, setPratinjau] = useState<string | null>(null);
  const [galat, setGalat] = useState<string | null>(null);

  useEffect(() => {
    let hidup = true;
    void (async () => {
      const { data, error } = await supabaseBrowser.rpc("pdkb_info_wa", { p_id: t.id, p_tabel: t.tabel });
      if (!hidup) return;
      if (error) {
        setGalat(/pdkb_info_wa/.test(error.message) ? "Jalankan scripts/pdkb-kirim-wa.sql di Supabase dulu." : error.message);
        return;
      }
      const i = data as InfoWa;
      const foto = (await Promise.all(i.foto.map(muatFoto))).filter((f): f is ImageBitmap => !!f);
      const satu = foto.length ? await gabungFoto(foto, `tugas-pdkb-${t.id.slice(0, 8)}.jpg`) : null;
      foto.forEach((f) => f.close());
      if (!hidup) return;
      setFile(satu);
      if (satu) setPratinjau(URL.createObjectURL(satu));
      setU(awalUbahan(t, i));
      setInfo(i);
    })();
    return () => { hidup = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dimuat sekali per tugas
  }, [t.id, t.tabel]);

  const teks = info ? teksWaPdkb(t, info, u) : "";
  useEffect(() => () => { if (pratinjau) URL.revokeObjectURL(pratinjau); }, [pratinjau]);
  const bisaFoto = !!file && typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [file] });

  const bagikan = async () => {
    try {
      if (bisaFoto && file) {
        // WA memecah foto + teks jadi dua pesan (bawaan WA). Teks disalin dulu,
        // yang dibagikan hanya foto → admin menempel di kolom keterangan WA.
        const tersalin = await navigator.clipboard.writeText(teks).then(() => true, () => false);
        await navigator.share({ files: [file] });
        if (!tersalin) toast.error("Teks gagal disalin otomatis — tekan Salin teks lalu tempel di keterangan.");
      }
      else if (typeof navigator !== "undefined" && navigator.share) await navigator.share({ text: teks });
      else window.open(`https://wa.me/?text=${encodeURIComponent(teks)}`, "_blank");
      onTutup();
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast.error((e as Error).message || "Gagal membuka jendela bagikan.");
    }
  };
  // WA Desktop/Web: gambar yang DITEMPEL di chat membuka pratinjau + kolom
  // keterangan (lewat Bagikan Windows langsung terkirim tanpa keterangan).
  const bisaSalinGambar = !!file && typeof ClipboardItem !== "undefined" && !bisaSentuh();
  const salinGambar = async () => {
    if (!file) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": kePng(file) })]);
      toast.success("Gambar disalin — tempel (Ctrl+V) di chat WA, lalu Salin teks → tempel di keterangan.");
    } catch (e) {
      toast.error((e as Error).message || "Gambar gagal disalin.");
    }
  };
  // Bot SMART → grup WA PDKB ULP tugas: gambar + keterangan SATU pesan.
  const [kirimBot, setKirimBot] = useState(false);
  const keGrup = async () => {
    setKirimBot(true);
    try {
      let gambar: string | null = null;
      if (file) {
        const jalur = `pdkb/wa/${t.id}/${Date.now()}.jpg`;
        const { error } = await supabaseBrowser.storage.from("inspections").upload(jalur, file, { contentType: "image/jpeg" });
        if (error) throw new Error(`Gambar gagal diunggah: ${error.message}`);
        gambar = supabaseBrowser.storage.from("inspections").getPublicUrl(jalur).data.publicUrl;
      }
      const r = await fetch("/api/pdkb-kirim-wa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ulp: t.ulp, teks, gambar }),
      });
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(d.error ?? `Gagal (${r.status}).`);
      toast.success(`Terkirim ke grup WA PDKB ${t.ulp}.`);
      onTutup();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setKirimBot(false);
    }
  };

  const salin = async () => {
    await navigator.clipboard.writeText(teks);
    toast.success("Teks disalin.");
  };

  return (
    <ModalShell
      title="Kirim tugas ke WA"
      subtitle={`${t.penyulang || t.garduKode || ""} · ${t.uraian}`}
      maxWidth="max-w-xl"
      onClose={onTutup}
      footer={
        <>
          <button onClick={onTutup} className={BTN_GHOST}>Tutup</button>
          {bisaSalinGambar && (
            <button onClick={() => void salinGambar()} className={BTN_GHOST}><ImageIcon size={14} /> 1. Salin gambar</button>
          )}
          <button onClick={() => void salin()} className={BTN_GHOST} disabled={!info}><Copy size={14} /> {bisaSalinGambar ? "2. Salin teks" : "Salin teks"}</button>
          {!bisaSalinGambar && (
            <button onClick={() => void bagikan()} className={BTN_GHOST} disabled={!info}><MessageCircle size={14} /> Bagikan ke WA</button>
          )}
          <button onClick={() => void keGrup()} className={BTN_PRIMARY} disabled={!info || kirimBot}>
            {kirimBot ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Kirim ke grup PDKB {t.ulp}
          </button>
        </>
      }
    >
      {galat ? (
        <p className="text-sm text-red-700">{galat}</p>
      ) : !info ? (
        <p className="flex items-center gap-2 text-sm text-ink-soft"><Loader2 size={15} className="animate-spin" /> Menyiapkan foto dan teks…</p>
      ) : (
        <>
          <div>
            <p className={EYEBROW}>Foto{info.foto.length > 1 ? " (temuan · lokasi, digabung)" : ""}</p>
            <div className="mt-1">
              {pratinjau ? (
                // eslint-disable-next-line @next/next/no-img-element -- gambar gabungan lokal (blob)
                <img src={pratinjau} alt="Foto tugas" className="max-h-48 rounded-xl border border-line" />
              ) : (
                <p className="text-xs text-ink-muted">{info.foto.length ? "Foto tidak bisa dimuat — hanya teks." : "Tugas ini tidak punya foto — hanya teks."}</p>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {([["penyulang", "Penyulang"], ["underbuild", "Underbuild"], ["section", "Section"]] as const).map(([k, label]) => (
              <label key={k} className="flex flex-col gap-1">
                <span className={EYEBROW}>{label}</span>
                <input value={u[k]} onChange={(e) => setU((x) => ({ ...x, [k]: e.target.value }))} className={FIELD}
                  placeholder={k === "underbuild" ? "Tidak ada" : "—"} />
              </label>
            ))}
          </div>
          <p className="text-[11px] text-ink-muted -mt-1">Terisi dari sistem — ubah bila nama segmen/section kurang jelas.</p>
          <pre className="whitespace-pre-wrap rounded-xl border border-line bg-surface p-3 text-xs text-ink font-mono">{teks}</pre>
          {bisaSalinGambar && (
            <p className="text-xs text-navy-700 rounded-xl border border-navy-100 bg-navy-50 px-3 py-2">
              WA di laptop: <b>1. Salin gambar</b> → di chat WA tekan <b>Ctrl+V</b> (muncul pratinjau) → kembali ke sini <b>2. Salin teks</b> →
              klik kolom keterangan di WA, <b>Ctrl+V</b>, kirim — foto dan teks jadi satu pesan.
            </p>
          )}
          {bisaFoto && !bisaSalinGambar && (
            <p className="text-xs text-navy-700 rounded-xl border border-navy-100 bg-navy-50 px-3 py-2">
              Teks otomatis tersalin saat Bagikan ditekan. Di WA, tekan lama kolom <b>Tambahkan keterangan</b> → <b>Tempel</b>, lalu kirim —
              foto dan teks jadi satu pesan.
            </p>
          )}
          {!bisaFoto && !bisaSalinGambar && file && (
            <p className="flex items-start gap-2 text-xs text-amber-800 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
              <TriangleAlert size={14} className="mt-0.5 shrink-0" />
              Perangkat ini tidak bisa membagikan foto — hanya teks yang terkirim. Buka halaman ini dari HP untuk mengirim foto + keterangan sekaligus.
            </p>
          )}
        </>
      )}
    </ModalShell>
  );
}
