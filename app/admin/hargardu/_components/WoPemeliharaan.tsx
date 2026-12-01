"use client";

import { useState } from "react";
import { FileText, Loader2, PlusCircle, TriangleAlert } from "lucide-react";
import { canManageSettings, type CurrentUser } from "@/lib/roles";
import { CARD, FIELD } from "@/app/admin/_ui";
import { useWoHargardu } from "../_hooks/useWoHargardu";
import KartuWoUlp from "./KartuWoUlp";
import TabelWoHar from "./TabelWoHar";
import RencanaGardu from "@/app/admin/_components/RencanaGardu";
import { RENCANA_HARGARDU } from "../_lib/rencanaJenis";
import TabGaris from "@/app/admin/_kit/TabGaris";
import SusunWoBulanan from "@/app/admin/_components/SusunWoBulanan";
import type { AwalGardu } from "@/app/admin/_components/SusunWoGardu";

/**
 * Tab WO Pemeliharaan — langkah 7 `rencana-hargardu.md`, sepola WO Pengukuran.
 *
 *   atas   satu kartu per ULP: ringkasan realisasi / terbitkan / kriteria
 *   bawah  baris WO bulan terpilih beserta statusnya
 *
 * Realisasi dihitung saat regu MENGIRIM (keputusan user 24 Sep 2026); yang
 * belum disetujui tampil terpisah. HP HARGAR menampilkan WO ini sebagai daftar
 * "WO bulan ini" — tidak ada yang perlu dicentang.
 *
 * W3 (27 Okt 2026): dua tab — Daftar WO (bentuk di atas) · Susun WO (pilih
 * gardu sendiri, masuk ke WO bulan itu). Rencana Excel & terbit otomatis tetap.
 */

const BULAN = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

const bulanIni = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Makassar" }).slice(0, 7);

interface Props {
  user: CurrentUser;
  ulp: string;
  daftarUlp: string[];
  /** Pilihan dari kalender Dashboard (K4) — dipasang ulang lewat key bila berganti. */
  awal?: AwalGardu | null;
}

export default function WoPemeliharaan({ user, ulp, daftarUlp, awal }: Props) {
  const [periode, setPeriode] = useState(bulanIni());
  const [tampilan, setTampilanMentah] = useState<"daftar" | "susun">(awal ? "susun" : "daftar");
  // Pilihan kalender dipakai sekali: keluar dari Susun WO = Susun WO berikutnya kosong.
  const [awalSusun, setAwalSusun] = useState(awal ?? null);
  const setTampilan = (t: "daftar" | "susun") => { setTampilanMentah(t); if (t !== "susun") setAwalSusun(null); };
  const daftar = ulp === "SEMUA" ? daftarUlp.filter((u) => u !== "SEMUA") : [ulp];

  return (
    <div className="flex flex-col gap-4">
      <TabGaris
        tab={[
          { kunci: "daftar", label: "Daftar WO", ikon: <FileText size={14} /> },
          { kunci: "susun", label: "Susun WO", ikon: <PlusCircle size={14} /> },
        ]}
        aktif={tampilan}
        onPilih={setTampilan}
      />
      {tampilan === "susun" ? (
        <SusunWoBulanan user={user} jenis="hargardu" awal={awalSusun} onSelesai={(b) => { setPeriode(b); setTampilan("daftar"); }} />
      ) : (
      <>
      <RencanaGardu
        jenis={RENCANA_HARGARDU}
        keterangan="Selama riwayat belum ada, ULP menandai bulan pemeliharaan tiap gardu di templat Excel. WO bulan yang ada rencananya disusun dari sini; tanpa rencana, sistem menyusun dari riwayat."
        daftar={daftar}
        oleh={user.name ?? user.email ?? ""}
        bolehKelola={canManageSettings(user.role)}
      />

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="month"
          value={periode}
          onChange={(e) => e.target.value && setPeriode(e.target.value)}
          className={`${FIELD} w-[170px]`}
          aria-label="Bulan WO"
        />
        <p className="text-[11px] text-ink-muted">
          Satu WO per ULP per bulan. Bulan yang ada Rencana Pemeliharaan: gardu rencana + sisa WO bulan lalu, terbit
          otomatis tanggal 1 (atau manual, sesuai Kriteria). Tanpa rencana: gardu yang sudah masuk waktu pemeliharaan
          menurut riwayat, diterbitkan manual.
        </p>
      </div>

      {/* key: ganti bulan/ULP = pasang ulang, jadi angka bulan lama tidak
          sempat tampil di bawah judul bulan baru. */}
      <IsiWo key={`${periode}|${daftar.join()}`} user={user} daftar={daftar} periode={periode} />
      </>
      )}
    </div>
  );
}

function IsiWo({ user, daftar, periode }: { user: CurrentUser; daftar: string[]; periode: string }) {
  const [tahun, bulan] = periode.split("-").map(Number);
  const w = useWoHargardu(daftar, tahun, bulan);
  const label = `${BULAN[bulan - 1]} ${tahun}`;

  return (
    <>
      {w.galat ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          <TriangleAlert size={17} className="mt-0.5 shrink-0 text-amber-600" />
          <div className="text-sm">
            <p className="font-semibold text-amber-800">WO Pemeliharaan gagal dimuat</p>
            <p className="mt-0.5 text-amber-700">{w.galat}</p>
            <button onClick={w.muat} className="mt-2 font-semibold text-navy-600 hover:text-navy-500">Muat ulang</button>
          </div>
        </div>
      ) : w.loading ? (
        <div className={`${CARD} p-8 flex items-center justify-center gap-2 text-sm text-ink-soft`}>
          <Loader2 size={16} className="animate-spin" /> Menyusun WO Pemeliharaan…
        </div>
      ) : (
        <>
          <div className={`grid gap-3 ${daftar.length > 1 ? "md:grid-cols-2" : ""}`}>
            {daftar.map((u) => {
              const info = w.perUlp.get(u);
              const s = w.settingsUntuk(u);
              return (
                <KartuWoUlp
                  // Pasang ulang saat kriteria tersimpan berubah, supaya draf
                  // isian tidak tertinggal nilai lama.
                  key={`${u}-${JSON.stringify(s)}`}
                  ulp={u}
                  periode={label}
                  header={info?.header ?? null}
                  kandidat={info?.kandidat ?? []}
                  aktif={info?.aktif ?? 0}
                  rencana={info?.rencana ?? 0}
                  sisa={info?.sisa ?? 0}
                  rows={w.rows.filter((r) => r.ulp === u)}
                  settings={s}
                  bolehKelola={canManageSettings(user.role)}
                  memproses={w.memproses}
                  terbitkan={w.terbitkan}
                  batalkan={(woId, alasan) => w.batalkan(woId, alasan, user.name ?? user.email ?? "")}
                  simpanSetting={w.simpanSetting}
                />
              );
            })}
          </div>
          <TabelWoHar
            rows={w.barisTabel}
            bolehKelola={canManageSettings(user.role)}
            onKeluarkan={(id, alasan) => w.keluarkan(id, alasan, user.name ?? user.email ?? "")}
          />
        </>
      )}
    </>
  );
}
