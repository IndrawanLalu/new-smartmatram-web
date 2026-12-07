"use client";

import { memo, useState } from "react";
import { CircleMarker, Polyline, Popup, Tooltip } from "react-leaflet";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { useToast } from "@/app/admin/_components/Toast";
import { fotoKecil } from "@/lib/fotoKecil";
import JarakGardu, { meter } from "./JarakGardu";
import { nadaUjung, WARNA_NADA, type TitikUjungPeta } from "../_hooks/useUjungPeta";

/**
 * Lapisan tegangan ujung. Titik diwarnai menurut tegangan TERENDAH ketiga
 * fasanya — merah < 198 V (di bawah standar), kuning < 207 V, hijau selebihnya
 * — dengan garis putus-putus dari gardunya, supaya terlihat jurusan mana yang
 * diukur dan seberapa jauh.
 *
 * Lingkaran & garis di kanvas, plus label tetap kecil per titik ukur
 * (tegangan terendah, jurusan, tanggal, R/S/T). Klik = popup lengkap — termasuk foto mini alat
 * ukurnya (diperkecil server web kita, bukan Supabase).
 */
/** "2026-11-12" → "12-11-26". */
const tglPendek = (s: string) => s.slice(2, 10).split("-").reverse().join("-");

function IsiPopup({
  t,
  bolehSetujui,
  oleh,
  onDisetujui,
}: {
  t: TitikUjungPeta;
  bolehSetujui: boolean;
  oleh: string;
  onDisetujui: (id: string) => void;
}) {
  const toast = useToast();
  const [sibuk, setSibuk] = useState(false);

  const setujui = async () => {
    setSibuk(true);
    const { error } = await supabaseBrowser.rpc("setujui_tegangan_ujung", { p_id: t.id, p_nama: oleh });
    setSibuk(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    onDisetujui(t.id);
    toast.success(`Tegangan ujung ${t.gardu_kode} jurusan ${t.jurusan} disetujui.`);
  };

  return (
    <div className="text-xs min-w-[210px]">
      <p className="font-semibold text-sm">
        {t.gardu_kode} · jurusan {t.jurusan}
      </p>
      <p className="mt-1 tabular-nums">
        R-N <b>{t.v_rn}</b> · S-N <b>{t.v_sn}</b> · T-N <b>{t.v_tn}</b> V
      </p>
      <p className="text-gray-500 mt-0.5">
        {t.tgl_ukur} · {t.petugas_nama ?? "—"}
      </p>
      <p className="text-gray-500 mt-0.5">
        <JarakGardu t={t} />
      </p>
      <p className="text-gray-500 mt-0.5">
        {t.tiang_rekomendasi_kode
          ? `${meter(t.jarak_rekomendasi_m)} dari ujung terjauh (${t.tiang_rekomendasi_kode})`
          : "Tanpa rekomendasi tiang ujung"}
      </p>
      <p className="mt-1">
        Status: <b>{t.status_tampil}</b>
      </p>
      {t.foto_url && (
        <a href={t.foto_url} target="_blank" rel="noreferrer" className="block mt-2" title="Buka foto ukuran penuh">
          {/* eslint-disable-next-line @next/next/no-img-element -- foto Storage di popup Leaflet */}
          <img src={fotoKecil(t.foto_url, 240)} alt="Foto alat ukur" className="h-28 w-full object-cover rounded" />
        </a>
      )}
      <div className="mt-2 flex items-center gap-3">
        <a href={t.foto_url} target="_blank" rel="noreferrer" className="text-blue-600 font-semibold">
          Foto ukuran penuh
        </a>
        {bolehSetujui && t.status_tampil === "Menunggu verifikasi" && (
          <button
            onClick={() => void setujui()}
            disabled={sibuk}
            className="text-emerald-700 font-semibold disabled:opacity-40"
          >
            {sibuk ? "Menyetujui…" : "Setujui"}
          </button>
        )}
      </div>
    </div>
  );
}

function LapisanUjung({
  titik,
  bolehSetujui,
  oleh,
  onDisetujui,
  sorot,
}: {
  titik: TitikUjungPeta[];
  bolehSetujui: boolean;
  oleh: string;
  onDisetujui: (id: string) => void;
  /** Titik yang sedang diperiksa — diberi cincin putih. */
  sorot: string | null;
}) {
  const disorot = sorot ? titik.find((t) => t.id === sorot) : undefined;
  return (
    <>
      {titik.map((t) =>
        t.gardu_lat !== null && t.gardu_lng !== null ? (
          <Polyline
            key={`ug-${t.id}`}
            positions={[
              [t.gardu_lat, t.gardu_lng],
              [t.lat, t.lng],
            ]}
            pathOptions={{ color: WARNA_NADA[nadaUjung(t.v_min)], weight: 1.5, opacity: 0.7, dashArray: "4 5" }}
          />
        ) : null,
      )}
      {titik.map((t) => (
        <CircleMarker
          key={`u-${t.id}`}
          center={[t.lat, t.lng]}
          radius={7}
          pathOptions={{
            color: "#0b1220",
            weight: 2,
            fillColor: WARNA_NADA[nadaUjung(t.v_min)],
            fillOpacity: t.status_tampil === "Disetujui" ? 1 : 0.65,
          }}
        >
          {/* Label tetap: hasil ukur titik ini sendiri, bukan info gardu. */}
          <Tooltip
            permanent
            direction="top"
            offset={[0, -8]}
            className="!px-1.5 !py-1 !rounded !text-[10px] !leading-tight !shadow-md"
          >
            <p className="font-semibold tabular-nums">
              <b style={{ color: WARNA_NADA[nadaUjung(t.v_min)] }}>{t.v_min} V</b> · jur. {t.jurusan} · {tglPendek(t.tgl_ukur)}
            </p>
            <p className="text-gray-500 tabular-nums">R {t.v_rn} · S {t.v_sn} · T {t.v_tn}</p>
          </Tooltip>
          <Popup>
            <IsiPopup t={t} bolehSetujui={bolehSetujui} oleh={oleh} onDisetujui={onDisetujui} />
          </Popup>
        </CircleMarker>
      ))}
      {disorot && (
        <CircleMarker
          key={`us-${disorot.id}`}
          center={[disorot.lat, disorot.lng]}
          radius={14}
          interactive={false}
          pathOptions={{ color: "#ffffff", weight: 3, fillOpacity: 0, dashArray: "3 4" }}
        />
      )}
    </>
  );
}

export default memo(LapisanUjung);
