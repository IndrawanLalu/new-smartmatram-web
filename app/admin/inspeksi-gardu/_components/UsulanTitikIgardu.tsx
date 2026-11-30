"use client";

import { useEffect, useState } from "react";
import { Loader2, MapPin } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import BuktiTitikGardu from "@/app/admin/_components/BuktiTitikGardu";
import PutusanUsulan from "@/app/admin/_components/PutusanUsulan";
import { useToast } from "@/app/admin/_components/Toast";

/**
 * Usulan titik gardu dari satu kunjungan Inspeksi Gardu (30 Nov 2026) — pola
 * Detail Pemeliharaan Gardu. Master SUDAH pindah saat HP mengirim; kunjungannya
 * tertahan (tidak dihitung realisasi) sampai usulan ini diputuskan di sini.
 */

interface Titik {
  id: string;
  lama: { lat: number; lng: number } | null;
  baru: { lat: number; lng: number };
  akurasi: number | null;
  selisih: number | null;
  foto: string[];
  catatan: string | null;
  diterapkanLangsung: boolean;
  pengusulNama: string | null;
}

interface Props {
  inspeksiId: string;
  garduKode: string;
  onPutuskan: (idUsulan: string, setuju: boolean, alasan: string) => Promise<void>;
}

const koordinat = (v: unknown) => {
  const o = v as { lat?: unknown; lng?: unknown } | null;
  return o && o.lat != null && o.lng != null ? { lat: Number(o.lat), lng: Number(o.lng) } : null;
};
const angka = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export default function UsulanTitikIgardu({ inspeksiId, garduKode, onPutuskan }: Props) {
  const toast = useToast();
  const [titik, setTitik] = useState<Titik[] | null>(null);

  useEffect(() => {
    let hidup = true;
    supabaseBrowser
      .from("master_usulan")
      .select("id,nilai_lama,nilai_baru,bukti_foto,bukti_akurasi,bukti_selisih,catatan,diterapkan_langsung,pengusul_nama")
      .eq("sumber_modul", "inspeksi_gardu").eq("sumber_id", inspeksiId)
      .eq("field", "koordinat").eq("status", "menunggu")
      .then(({ data, error }) => {
        if (!hidup) return;
        if (error) { toast.error(error.message); setTitik([]); return; }
        setTitik((data ?? []).flatMap((r) => {
          const baru = koordinat(r.nilai_baru);
          return baru ? [{
            id: r.id as string,
            lama: koordinat(r.nilai_lama),
            baru,
            akurasi: angka(r.bukti_akurasi),
            selisih: angka(r.bukti_selisih),
            foto: (r.bukti_foto as string[] | null) ?? [],
            catatan: (r.catatan as string | null) ?? null,
            diterapkanLangsung: !!r.diterapkan_langsung,
            pengusulNama: (r.pengusul_nama as string | null) ?? null,
          }] : [];
        }));
      });
    return () => { hidup = false; };
  }, [inspeksiId, toast]);

  if (titik === null) {
    return <p className="text-xs text-ink-muted"><Loader2 size={12} className="inline animate-spin" /> Memuat usulan titik…</p>;
  }

  const putus = async (u: Titik, setuju: boolean, alasan: string) => {
    try {
      await onPutuskan(u.id, setuju, alasan || "Titik gardu dari inspeksi gardu");
      setTitik((p) => (p ?? []).filter((x) => x.id !== u.id));
      toast.success(
        setuju
          ? u.diterapkanLangsung ? "Titik gardu disahkan." : "Titik master gardu dipindah."
          : u.diterapkanLangsung ? "Titik ditolak — master dikembalikan." : "Usulan titik ditolak — master tetap.",
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal memutuskan usulan titik.");
    }
  };

  return (
    <>
      {titik.map((u) => (
        <section key={u.id} className="rounded-xl border-2 border-amber-300 bg-amber-50/50 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink mb-1">
            <MapPin size={15} className="text-amber-700" /> Titik gardu {garduKode} berbeda dari master
          </p>
          <p className="text-xs text-ink-soft mb-3">
            Diusulkan {u.pengusulNama ?? "regu"} saat inspeksi. Kunjungan ini belum dihitung realisasi sampai titiknya diputuskan.
          </p>
          <BuktiTitikGardu
            lamaLat={u.lama?.lat ?? null}
            lamaLng={u.lama?.lng ?? null}
            baruLat={u.baru.lat}
            baruLng={u.baru.lng}
            akurasiM={u.akurasi}
            selisihM={u.selisih}
            catatan={u.catatan}
            foto={u.foto}
            keterangan={
              u.diterapkanLangsung ? (
                <>Titik master <b>sudah</b> memakai nilai baru. Menolak akan mengembalikannya ke nilai sebelumnya.</>
              ) : (
                <>Titik master <b>belum</b> berubah. Menyetujui akan memindahkannya ke titik inspeksi ini.</>
              )
            }
          />
          <PutusanUsulan
            labelTolak={u.diterapkanLangsung ? "Tolak & kembalikan titik" : "Tolak, titik master tetap"}
            onPutuskan={(setuju, alasan) => putus(u, setuju, alasan)}
          />
        </section>
      ))}
    </>
  );
}
