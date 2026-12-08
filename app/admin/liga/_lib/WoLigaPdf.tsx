// WO LIGA — lembar A3 seperti gambar survey (lib/gambarSurvey/LembarPdf.tsx).
// Hanya dimuat lewat import() dari woLiga.ts.
/* eslint-disable jsx-a11y/alt-text -- <Image> di sini milik react-pdf (PDF), bukan <img> HTML */

import { Circle, Image, Line, Link, Polygon, Text, View, type Styles } from "@react-pdf/renderer";
import { angka, Baris, BidangGambar, Contoh, ContohGaris, Lembar, S, SimbolGardu, SumberData, TabelMaterialPdf, tgl, wajik } from "@/lib/gambarSurvey/LembarPdf";
import type { LogoLembar } from "@/lib/gambarSurvey/latar";
import type { MaterialLiga } from "../_hooks/useLiga";
import { LABEL_JENIS, URUT_JENIS, type JenisLabelWo, type JenisLiga, type ObjekWo, type WoLiga } from "./woLiga";

const WARNA: Record<JenisLiga, string> = { GARDU: "#00897B", JTM: "#1E3A8A", JTR: "#7C3AED", ROW: "#15803D" };
const WARNA_LABEL: Record<JenisLabelWo, string> = { ...WARNA, KP: "#78716C" };
/** Latar jaringan penyulang — sengaja pucat supaya objek WO menonjol. */
const BURAM = { garis: "#8794A6", tiang: "#7B889B", gardu: "#6FAEA5", kp: "#D4975A" } as const;
/** Batas baris kolom kanan — sisanya dibaca di lampiran. */
const REKAP_MAKS = 22;
const BARIS_MAKS = 46;

const teksMaterial = (x: MaterialLiga) => `${x.nama} ${angka(x.jumlah)}${x.satuan ? ` ${x.satuan}` : ""}`;
const namaObjek = (o: ObjekWo) => `${LABEL_JENIS[o.jenis]} ${o.objek ?? "—"}`;

function Peta({ wo }: { wo: WoLiga }) {
  return (
    <BidangGambar
      latar={wo.latar} label={wo.label} warnaLabel={(j) => WARNA_LABEL[j]} tebal={(j) => j !== "KP"}
      peringatan={wo.objek.some((o) => !o.titik) ? `${wo.objek.filter((o) => !o.titik).length} objek tanpa koordinat — tidak tergambar, lihat daftar.` : null}
    >
      {wo.jaringan.garis.map(([a, b], i) => <Line key={`g${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={BURAM.garis} strokeWidth={0.7} />)}
      {wo.jaringan.tiang.map((t, i) => <Circle key={`t${i}`} cx={t.x} cy={t.y} r={1.6} fill={BURAM.tiang} />)}
      {wo.jaringan.gardu.map((t, i) => <SimbolGardu key={`d${i}`} x={t.x} y={t.y} r={4} warna={BURAM.gardu} />)}
      {wo.jaringan.keypoint.map((t, i) => <Polygon key={`k${i}`} points={wajik(t.x, t.y, 3.5)} fill={BURAM.kp} stroke="#fff" strokeWidth={0.5} />)}
      {wo.objek.map((o) =>
        !o.titik ? null : o.jenis === "GARDU" ? (
          <SimbolGardu key={o.no} x={o.titik.x} y={o.titik.y} r={8} warna={WARNA.GARDU} />
        ) : (
          <Circle key={o.no} cx={o.titik.x} cy={o.titik.y} r={4.5} fill={WARNA[o.jenis]} stroke="#fff" strokeWidth={1} />
        ),
      )}
    </BidangGambar>
  );
}

function Daftar({ wo, sisa }: { wo: WoLiga; sisa: number }) {
  // Objek ditampilkan selama jumlah barisnya (judul + item) masih muat.
  const akhir = wo.objek.map((o) => 1 + o.item.length).map((_, i, a) => a.slice(0, i + 1).reduce((t, x) => t + x, 0));
  const tampil = wo.objek.filter((_, i) => akhir[i] <= sisa);
  return (
    <View style={S.blok}>
      <Text style={S.eyebrow}>DAFTAR PEKERJAAN</Text>
      {tampil.map((o) => (
        <View key={o.no} style={{ marginBottom: 2.5 }} wrap={false}>
          <Text style={{ fontFamily: "Helvetica-Bold", color: WARNA[o.jenis] }}>
            {o.no}. {namaObjek(o)}{o.penyulang ? <Text style={{ fontFamily: "Helvetica", color: "#4B5563" }}> · {o.penyulang}</Text> : null}
          </Text>
          {o.item.map((it, i) => (
            <Text key={i} style={{ marginLeft: 9 }}>– {it.uraian}</Text>
          ))}
        </View>
      ))}
      {tampil.length < wo.objek.length && (
        <Text style={[S.kecil, { marginTop: 2 }]}>+ {wo.objek.length - tampil.length} objek lagi — lihat lampiran.</Text>
      )}
    </View>
  );
}

const KOL = { no: 22, jenis: 38, objek: 105, penyulang: 72, lokasi: 150, foto: 318 } as const;
const sel = (w: number | null, extra: Styles[string] = {}) => [S.sel, w === null ? { flex: 1 } : { width: w }, extra];

function BarisLampiran({ o }: { o: ObjekWo }) {
  return (
    <View style={S.tr} wrap={false}>
      <Text style={sel(KOL.no, { textAlign: "center" })}>{o.no}</Text>
      <Text style={sel(KOL.jenis)}>{LABEL_JENIS[o.jenis]}</Text>
      <Text style={sel(KOL.objek, { fontFamily: "Helvetica-Bold" })}>{o.objek ?? "—"}</Text>
      <Text style={sel(KOL.penyulang)}>{o.penyulang ?? "—"}</Text>
      <View style={sel(null)}>
        {o.item.map((it, i) => (
          <View key={i} style={{ marginBottom: 2 }}>
            <Text>{i + 1}. {it.uraian}</Text>
            {it.material.length === 0 ? (
              <Text style={{ marginLeft: 9, color: "#4B5563" }}>Material: nihil</Text>
            ) : (
              <>
                <Text style={{ marginLeft: 9, color: "#4B5563" }}>Material:</Text>
                {it.material.map((m, j) => <Text key={j} style={{ marginLeft: 15, color: "#4B5563" }}>• {teksMaterial(m)}</Text>)}
              </>
            )}
          </View>
        ))}
      </View>
      <View style={sel(KOL.lokasi)}>
        {o.lokasi && <Text>{o.lokasi}</Text>}
        {o.lat !== null && o.lng !== null ? (
          <Link src={`https://www.google.com/maps?q=${o.lat},${o.lng}`} style={{ color: "#1D4ED8" }}>
            {o.lat.toFixed(6)}, {o.lng.toFixed(6)}
          </Link>
        ) : (
          <Text style={S.kecil}>Tanpa koordinat</Text>
        )}
        {o.tujuan && <Text style={[S.kecil, { marginTop: 2 }]}>Regu: {o.tujuan}</Text>}
      </View>
      <View style={sel(KOL.foto, { flexDirection: "row", gap: 4 })}>
        {o.foto.length ? o.foto.map((f, i) => <Image key={i} src={f} style={{ width: 100, height: 75, objectFit: "cover" }} />) : <Text style={S.kecil}>Tanpa foto</Text>}
      </View>
    </View>
  );
}

function Lampiran({ wo }: { wo: WoLiga }) {
  return (
    <View style={{ fontSize: 7.5 }}>
      <Text style={{ fontFamily: "Times-Bold", fontSize: 13, marginBottom: 6 }}>Lampiran — Rincian Pekerjaan, Material & Foto Temuan</Text>
      <View style={[S.tr, { borderTopWidth: 0.5 }]} fixed>
        {([["No", KOL.no], ["Jenis", KOL.jenis], ["Tiang / Gardu", KOL.objek], ["Penyulang", KOL.penyulang], ["Item pekerjaan & material", null], ["Lokasi", KOL.lokasi], ["Foto temuan", KOL.foto]] as const).map(([h, w]) => (
          <Text key={h} style={sel(w, S.th)}>{h}</Text>
        ))}
      </View>
      {URUT_JENIS.filter((j) => wo.objek.some((o) => o.jenis === j)).map((j) => (
        <View key={j}>
          <View style={[S.tr, { backgroundColor: "#F1F5F9" }]} wrap={false} minPresenceAhead={40}>
            <Text style={sel(null, { fontFamily: "Helvetica-Bold", color: WARNA[j] })}>
              {j === "GARDU" ? "GARDU" : j === "ROW" ? "ROW (POHON)" : j} · {wo.objek.filter((o) => o.jenis === j).length} objek
            </Text>
          </View>
          {wo.objek.filter((o) => o.jenis === j).map((o) => <BarisLampiran key={o.no} o={o} />)}
        </View>
      ))}
      {wo.rekap.length > REKAP_MAKS && (
        <View style={{ width: 420, marginTop: 10 }} wrap={false}>
          <TabelMaterialPdf material={wo.rekap} />
        </View>
      )}
    </View>
  );
}

interface Props {
  wo: WoLiga;
  logo: LogoLembar;
  oleh: string;
}

export default function WoLigaPdf({ wo, logo, oleh }: Props) {
  const nItem = wo.objek.reduce((t, o) => t + o.item.length, 0);
  const nRekap = Math.min(wo.rekap.length, REKAP_MAKS);
  const penyulang = wo.penyulang.join(", ") || "—";
  const sekarang = new Date().toISOString();
  return (
    <Lembar
      judul={`WO LIGA ${penyulang}`}
      gambar={<Peta wo={wo} />}
      kolom={
        <>
          <View style={S.blok}>
            <Text style={S.eyebrow}>WORK ORDER LIGA</Text>
            <Baris l="ULP asal" v={wo.ulp} />
            <Baris l="Penyulang" v={penyulang} />
            <Baris l="Regu pelaksana" v={wo.regu.join(", ") || "Belum ditugaskan"} />
            {wo.padam.length === 0 ? (
              <Baris l="Penyulang padam" v="—" />
            ) : wo.padam.map((x, i) => (
              <Baris key={x.penyulang} l={i === 0 ? "Penyulang padam" : ""} v={`${x.penyulang}${x.section.length ? ` — section ${x.section.join(", ")}` : ""}`} />
            ))}
            {wo.paket.length > 0 && <Baris l="Paket" v={wo.paket.join(", ")} />}
            <Baris l="Jumlah" v={`${wo.objek.length} objek · ${nItem} item`} />
          </View>
          <TabelMaterialPdf material={wo.rekap.slice(0, REKAP_MAKS)} />
          {wo.rekap.length > REKAP_MAKS && <Text style={[S.kecil, { paddingHorizontal: 7 }]}>Rekap lengkap ({wo.rekap.length} material) di lampiran.</Text>}
          <Daftar wo={wo} sisa={Math.max(6, BARIS_MAKS - nRekap - (wo.paket.length ? 7 : 6) - Math.max(1, wo.padam.length))} />
          <SumberData teks={`Dicetak ${oleh || "—"}, ${tgl(sekarang)}. Nomor di peta = nomor di daftar & lampiran. Rincian material per item di lampiran.`} />
        </>
      }
      blok={{
        skalaM: wo.skalaM,
        judul: wo.judul,
        logo,
        ulp: wo.ulp,
        pengesah: [
          { label: "Dibuat", nama: oleh || null, tanggal: sekarang },
          { label: "Diperiksa", nama: null },
          { label: "Disetujui", nama: null },
          { label: "Pelaksana", nama: wo.regu.join(", ") || null },
        ],
        keterangan: (
          <>
            <Contoh teks="Gardu"><SimbolGardu x={13} y={5.5} r={5} warna={WARNA.GARDU} /></Contoh>
            {(["JTM", "JTR", "ROW"] as const).map((j) => (
              <Contoh key={j} teks={j === "ROW" ? "ROW (pohon)" : `Tiang ${j}`}><Circle cx={13} cy={5} r={3.2} fill={WARNA[j]} stroke="#fff" strokeWidth={0.8} /></Contoh>
            ))}
            <Contoh teks="Jaringan JTM penyulang (latar)"><ContohGaris warna={BURAM.garis} tebal={0.8} /><Circle cx={13} cy={5} r={1.5} fill={BURAM.tiang} /></Contoh>
            <Contoh teks="Keypoint (REC / LBS / LBSM)"><Polygon points={wajik(13, 5, 3.5)} fill={BURAM.kp} /></Contoh>
            <Contoh teks="Gardu lain di penyulang (latar)"><SimbolGardu x={13} y={5.5} r={4.5} warna={BURAM.gardu} /></Contoh>
            <Contoh teks="Angka = nomor urut daftar pekerjaan"><Circle cx={13} cy={5} r={0.1} fill="#fff" /></Contoh>
          </>
        ),
      }}
      lampiran={<Lampiran wo={wo} />}
    />
  );
}
