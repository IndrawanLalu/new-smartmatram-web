"use client";

import { useMemo, useState } from "react";
import { Loader2, Send } from "lucide-react";
import ModalShell from "@/app/admin/_components/ModalShell";
import { useToast } from "@/app/admin/_components/Toast";
import { useRoles } from "@/app/admin/_hooks/useRoles";
import PilihRegu, { PERAN_PER_REGU } from "@/app/admin/_components/PilihRegu";
import { BTN_GHOST, BTN_PRIMARY, EYEBROW, FIELD } from "@/app/admin/_ui";
import { UNITS } from "@/lib/roles";
import type { HasilLiga, TujuanLiga } from "../_hooks/useLiga";

/**
 * Tugaskan banyak temuan LIGA ke satu ULP + peran (+ regu). Juga untuk pindah
 * regu. Tugas yang sudah dipegang regu lain DITARIK (keputusan user 7 Des).
 */

interface Props {
  n: number;
  onTutup: () => void;
  tugaskan: (t: TujuanLiga) => Promise<HasilLiga>;
}

export default function TugaskanLigaModal({ n, onTutup, tugaskan }: Props) {
  const toast = useToast();
  const { roles } = useRoles();
  const peranList = useMemo(() => roles.filter((r) => r.is_eksekutor), [roles]);
  const [ulp, setUlp] = useState("");
  const [peran, setPeran] = useState("");
  const [regu, setRegu] = useState("");
  const [catatan, setCatatan] = useState("");
  const [sibuk, setSibuk] = useState(false);
  const wajibRegu = PERAN_PER_REGU.includes(peran);
  const siap = !!ulp && !!peran && (!wajibRegu || !!regu);
  const tujuan = [peran, regu, ulp].filter(Boolean).join(" · ");

  const kirim = async () => {
    setSibuk(true);
    try {
      const h = await tugaskan({ ulp, peran, regu: regu || null, catatan: catatan.trim() });
      if (h.berhasil) toast.success(`${h.berhasil} temuan ditugaskan ke ${tujuan}.`);
      if (h.gagal.length) toast.error(`${h.gagal.length} gagal — ${h.gagal[0]}${h.gagal.length > 1 ? " …" : ""}`);
      onTutup();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal menugaskan.");
    } finally {
      setSibuk(false);
    }
  };

  return (
    <ModalShell
      title="Tugaskan ke regu LIGA"
      subtitle={`${n} temuan terpilih`}
      maxWidth="max-w-xl"
      onClose={sibuk ? () => {} : onTutup}
      footer={
        <>
          <button onClick={onTutup} className={BTN_GHOST} disabled={sibuk}>Batal</button>
          <button onClick={() => void kirim()} className={BTN_PRIMARY} disabled={!siap || sibuk}>
            {sibuk ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            Tugaskan{siap ? ` ke ${tujuan}` : ""}
          </button>
        </>
      }
    >
      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <label className={EYEBROW}>ULP regu</label>
          <select value={ulp} onChange={(e) => { setUlp(e.target.value); setRegu(""); }} className={`${FIELD} mt-1 block w-full`}>
            <option value="">Pilih ULP…</option>
            {UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
          </select>
        </div>
        <div>
          <label className={EYEBROW}>Peran</label>
          <select value={peran} onChange={(e) => { setPeran(e.target.value); setRegu(""); }} className={`${FIELD} mt-1 block w-full`}>
            <option value="">Pilih peran…</option>
            {peranList.map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
          </select>
        </div>
      </div>

      {ulp && peran && (
        <div>
          <PilihRegu peran={peran} ulp={ulp} nilai={regu} onPilih={setRegu} />
          {!wajibRegu && (
            <p className="mt-1 text-[11px] text-ink-muted">
              Sebaiknya dikosongkan — tugas diterima semua akun {peran || "peran ini"} ULP {ulp || "itu"}. Bila dipilih, hanya akun yang
              login dengan nama itu (boleh bersama personil lain) yang bisa mengerjakan.
            </p>
          )}
        </div>
      )}

      <div>
        <label className={EYEBROW}>Catatan (opsional)</label>
        <input value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder="mis. ikut padam Sabtu 08.00–14.00" className={`${FIELD} mt-1 block w-full`} />
      </div>

      <p className="text-xs text-ink-soft rounded-xl border border-line bg-surface px-3 py-2">
        Temuan yang belum punya tugas dibuatkan tugasnya. Tugas yang sudah dipegang regu lain <b>ditarik</b> ke regu ini,
        dan temuan gardu di WO HARGAR <b>dilepas</b> dari WO-nya. Begitu regu ini menyelesaikannya, temuan di ULP asal ikut Selesai.
      </p>
    </ModalShell>
  );
}
