"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarClock, Download, LayoutDashboard, ListChecks, Loader2, SlidersHorizontal, TriangleAlert, Wrench } from "lucide-react";
import { useCurrentUser } from "@/app/admin/_context/UserContext";
import { CHIP, CHIP_ON } from "@/app/admin/_ui";
import { bolehPutuskan } from "@/lib/roles";
import { useHargarduApproval, STATUS_HARGARDU, BATAS_CARI, type PemeliharaanMenunggu } from "./_hooks/useHargarduApproval";
import TabelHargardu from "./_components/TabelHargardu";
import DetailPemeliharaanModal from "./_components/DetailPemeliharaanModal";
import DashboardHargardu from "./_components/DashboardHargardu";
import PerluPerbaikan from "./_components/PerluPerbaikan";
import PengaturanItem from "./_components/PengaturanItem";
import WoPemeliharaan from "./_components/WoPemeliharaan";
import SetujuiBanyak, { ubahSet } from "@/app/admin/_components/SetujuiBanyak";
import IsiKepala from "@/app/admin/_kit/IsiKepala";
import TabPil from "@/app/admin/_kit/TabPil";
import IsiTopbar from "@/app/admin/_kit/IsiTopbar";
import { KotakCari } from "@/app/admin/_kit/Field";
import { PilihPeriode, PilihTahun, PilihUlp } from "@/app/admin/_kit/Saringan";
import ChipSaring from "@/app/admin/_kit/ChipSaring";
import { nadaStatus } from "@/lib/statusUi";
import CatatanInfo from "@/app/admin/_kit/CatatanInfo";
import type { PilihanKalender } from "@/app/admin/_components/kalender/KalenderPekerjaan";
import type { AwalGardu } from "@/app/admin/_components/SusunWoGardu";

/**
 * Pemeliharaan Gardu — pola Kinerja Pelayanan Teknik (teknisaplikasi.md
 * butir 7): Daftar → Dashboard → Perlu Perbaikan → WO Pemeliharaan → Pengaturan. Persetujuan
 * bukan tab lagi, melainkan chip status di daftar; keputusannya di modal.
 */

/** Bisa disetujui sekaligus: menunggu persetujuan, tanpa koreksi master menunggu. */
const bisaSetujuiSekaligus = (d: PemeliharaanMenunggu) => d.status === "Selesai" && d.usulan_menunggu === 0;

const TABS = [
  { key: "daftar", label: "Daftar Pemeliharaan", icon: ListChecks, hanyaUp3: false },
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard, hanyaUp3: false },
  { key: "perbaikan", label: "Perlu Perbaikan", icon: Wrench, hanyaUp3: false },
  { key: "wo", label: "WO Pemeliharaan", icon: CalendarClock, hanyaUp3: false },
  // Daftar isian berlaku untuk SEMUA ULP, jadi penanya cuma satu. ULP mengisi,
  // tidak bisa mengarang — kalau tiap unit menyusun kosakatanya sendiri, angka
  // se-UP3 tidak bisa dijumlahkan lagi.
  { key: "pengaturan", label: "Pengaturan", icon: SlidersHorizontal, hanyaUp3: true },
] as const;

type TabKey = (typeof TABS)[number]["key"];

export default function HargarduPage() {
  const user = useCurrentUser();
  const [tab, setTabMentah] = useState<TabKey>("daftar");
  /** Kalender Dashboard → Susun WO (K4); kunci = pasang ulang tab WO. */
  const [susunAwal, setSusunAwal] = useState<(AwalGardu & { kunci: string }) | null>(null);
  const setTab = (k: TabKey) => { setTabMentah(k); setSusunAwal(null); };
  const keSusun = (v: PilihanKalender) => {
    setTabMentah("wo");
    setSusunAwal({ ulp: v.ulp, kode: v.segmen.map((id) => id.slice(id.indexOf("|") + 1)), bulan: v.bulan, kunci: `kal-${Date.now()}` });
  };
  const [idDetail, setIdDetail] = useState<string | null>(null);
  const [mengunduh, setMengunduh] = useState(false);
  const o = useHargarduApproval(user);
  const [pilih, setPilih] = useState<Set<string>>(new Set());
  // Setujui sekaligus: hanya UP3/admin (wajib_boleh_ulp), di saringan Menunggu persetujuan.
  const bolehPutus = bolehPutuskan(user.role);
  const modePilih = bolehPutus && o.status === "Menunggu persetujuan" && !o.loading && !o.galat;
  const dipilih = modePilih ? o.baris.filter((d) => pilih.has(d.id) && bisaSetujuiSekaligus(d)) : [];
  const lewatDetail = o.baris.filter((d) => d.status === "Selesai" && d.usulan_menunggu > 0).length;
  const ubahPilih = (ids: string[], aktif: boolean) => setPilih((p) => ubahSet(p, ids, aktif));

  // Tautan dari riwayat Master Gardu: ?gardu=KODE&detail=ID → cari gardu itu
  // (seluruh riwayat) lalu buka rinciannya begitu barisnya termuat.
  const { setCari } = o;
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const g = q.get("gardu"), d = q.get("detail");
    if (g) setCari(g);
    if (d) setIdDetail(d);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sekali saat halaman dibuka
  }, []);

  const up3 = user.role === "UP3";
  const tabs = useMemo(() => TABS.filter((t) => !t.hanyaUp3 || up3), [up3]);
  const detail = idDetail ? (o.semua.find((d) => d.id === idDetail) ?? null) : null;
  const mencari = o.cari.trim().length > 0;

  const unduh = async () => {
    setMengunduh(true);
    try {
      const { unduhExcelHargardu } = await import("./_lib/unduhExcel");
      const periode = mencari ? "pencarian" : o.bulan === 0 ? `${o.tahun}` : `${o.tahun}-${String(o.bulan).padStart(2, "0")}`;
      await unduhExcelHargardu(o.baris, `Pemeliharaan_Gardu_${o.ulp === "SEMUA" ? "SemuaULP" : o.ulp}_${periode}.xlsx`);
    } finally {
      setMengunduh(false);
    }
  };

  return (
    <div className="text-ink flex flex-col gap-4">
      <IsiKepala>
        <TabPil tab={tabs.map((t) => ({ kunci: t.key, label: t.label, ikon: t.icon, angka: t.key === "daftar" && !o.loading ? o.hitung["Menunggu persetujuan"] : 0, angkaTunggu: true }))} aktif={tab} onPilih={setTab} />
      </IsiKepala>

      {tab === "perbaikan" && <PerluPerbaikan user={user} />}
      {tab === "pengaturan" && up3 && <PengaturanItem user={user} />}
      {tab === "wo" && (
        <>
          <IsiTopbar>
            <PilihUlp nilai={o.ulp} onUbah={o.setUlp} daftar={o.daftarUlp} />
          </IsiTopbar>
          <WoPemeliharaan key={susunAwal?.kunci ?? "wo"} user={user} ulp={o.ulp} daftarUlp={o.daftarUlp} awal={susunAwal} />
        </>
      )}

      {(tab === "daftar" || tab === "dashboard") && (
        <>
          {/* Pencarian gardu menelusuri seluruh riwayat — periode dimatikan
              selama ada kata cari supaya tidak dikira ikut membatasi. */}
          <IsiTopbar>
            <PilihUlp nilai={o.ulp} onUbah={o.setUlp} daftar={o.daftarUlp} />
            {tab === "daftar" ? (
              <PilihPeriode tahun={o.tahun} bulan={o.bulan} daftarTahun={o.daftarTahun} onTahun={o.setTahun} onBulan={o.setBulan} disabled={mencari} />
            ) : (
              <PilihTahun tahun={o.tahun} daftarTahun={o.daftarTahun} onTahun={o.setTahun} />
            )}
            {tab === "daftar" && (
              <KotakCari nilai={o.cari} onUbah={o.setCari} placeholder="Cari kode / nama gardu — seluruh riwayat" lebar="w-[260px]" />
            )}
          </IsiTopbar>

          {tab === "dashboard" ? (
            // key: ganti ULP/tahun = pasang ulang, jadi "memuat" tidak menampilkan angka lama.
            <DashboardHargardu key={`${o.ulp}-${o.tahun}`} user={user} ulp={o.ulp} tahun={o.tahun} onSusun={keSusun} />
          ) : (
          <>

          <div className="flex flex-wrap items-center gap-2 -mt-1">
            <ChipSaring
              item={[
                { kunci: "SEMUA" as const, label: "Semua" },
                ...STATUS_HARGARDU.map((s) => ({ kunci: s, label: s, angka: o.loading ? null : o.hitung[s], nada: nadaStatus(s) })),
              ]}
              aktif={o.status}
              onPilih={o.setStatus}
            />
            {/* Usulan koreksi master (titik gardu / nama plat) yang menunggu —
                termasuk pekerjaan lama yang sudah disetujui. */}
            {!o.loading && o.jumlahUsulan > 0 && (
              <button
                onClick={() => o.setStatus("USULAN")}
                className={`${CHIP} ${o.status === "USULAN" ? CHIP_ON : "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"}`}
              >
                Usulan master menunggu <span className="opacity-70">{o.jumlahUsulan}</span>
              </button>
            )}
            <button
              onClick={() => void unduh()}
              disabled={o.loading || !!o.galat || o.baris.length === 0 || mengunduh}
              title="Mengunduh baris yang sedang tampil di tabel"
              className="ml-auto inline-flex items-center gap-2 h-9 px-4 rounded-xl bg-brand-600 text-white text-[13px] font-semibold shadow-sm hover:bg-brand-700 transition-colors disabled:opacity-40"
            >
              {mengunduh ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
              Download XLSX
            </button>
          </div>
          <CatatanInfo>
            {mencari
              ? o.terpotong
                ? `Menampilkan ${BATAS_CARI} pemeliharaan terbaru yang cocok — ketik kode gardu lebih lengkap untuk mempersempit.`
                : "Pencarian gardu menelusuri seluruh riwayat, tidak dibatasi periode."
              : "Pemeliharaan yang masih berjalan selalu tampil. Periode menyaring yang sudah disetujui atau dibatalkan."}
          </CatatanInfo>

          {o.galat && !o.loading ? (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
              <TriangleAlert size={17} className="mt-0.5 shrink-0 text-amber-600" />
              <div className="text-sm">
                <p className="font-semibold text-amber-800">Daftar gagal dimuat</p>
                <p className="mt-0.5 text-amber-700">{o.galat} — kosongnya tabel bukan berarti tidak ada pekerjaan.</p>
                <button onClick={o.muat} className="mt-2 font-semibold text-navy-600 hover:text-navy-500">Muat ulang</button>
              </div>
            </div>
          ) : (
            <>
              {modePilih && o.baris.length > 0 && (
                <SetujuiBanyak
                  jumlah={dipilih.length}
                  satuan="pemeliharaan"
                  keterangan="Master gardu-nya dinyatakan terkonfirmasi lapangan, sama dengan menekan Setujui satu per satu. Menolak tetap lewat detail karena wajib beralasan."
                  catatan={lewatDetail > 0 ? `${lewatDetail} punya koreksi master — setujui lewat detail.` : null}
                  onBatalPilih={() => setPilih(new Set())}
                  onSetujui={() => o.setujuiBanyak(dipilih.map((d) => d.id))}
                />
              )}
              <TabelHargardu
                baris={o.baris}
                loading={o.loading}
                onDetail={(d) => setIdDetail(d.id)}
                pilihan={modePilih ? { aktif: pilih, bisa: bisaSetujuiSekaligus, ubah: ubahPilih } : undefined}
              />
            </>
          )}
          </>
          )}
        </>
      )}

      {detail && (
        <DetailPemeliharaanModal
          key={detail.id}
          d={detail}
          memproses={o.memproses}
          bolehPutus={bolehPutus}
          onTutup={() => setIdDetail(null)}
          putuskan={o.putuskan}
          batalkan={o.batalkan}
          putuskanUsulan={o.putuskanUsulan}
        />
      )}
    </div>
  );
}
