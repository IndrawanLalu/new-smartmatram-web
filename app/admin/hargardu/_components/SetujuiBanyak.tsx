"use client";

import { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import ConfirmDialog from "@/app/admin/_components/ConfirmDialog";
import { useToast } from "@/app/admin/_components/Toast";
import { BTN_PRIMARY } from "@/app/admin/_ui";
import type { HasilSetujuiBanyak } from "../_hooks/useHargarduApproval";

/**
 * Baris aksi "Setujui sekaligus" di atas daftar Pemeliharaan Gardu (saringan
 * Menunggu persetujuan). Hanya menyetujui: menolak tetap lewat detail karena
 * wajib beralasan. Yang punya koreksi master menunggu tidak bisa dicentang
 * (dan dilewati server bila tetap terkirim).
 */

interface Props {
  jumlah: number;
  /** Menunggu persetujuan tapi punya koreksi master — harus lewat detail. */
  lewatDetail: number;
  onBatalPilih: () => void;
  onSetujui: () => Promise<HasilSetujuiBanyak>;
}

export default function SetujuiBanyak({ jumlah, lewatDetail, onBatalPilih, onSetujui }: Props) {
  const toast = useToast();
  const [tanya, setTanya] = useState(false);
  const [sibuk, setSibuk] = useState(false);

  const jalankan = async () => {
    setTanya(false);
    setSibuk(true);
    try {
      const h = await onSetujui();
      if (h.disetujui > 0) toast.success(`${h.disetujui} pemeliharaan disetujui.`);
      if (h.dilewati.length > 0) {
        toast.error(`${h.dilewati.length} dilewati — ${h.dilewati.map((d) => `${d.gardu}: ${d.sebab}`).join(" · ")}`);
      }
      onBatalPilih();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal menyetujui.");
    } finally {
      setSibuk(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-navy-200 bg-navy-50/60 px-4 py-2.5 text-sm">
        {jumlah > 0 ? (
          <>
            <span className="text-ink"><b className="tabular-nums">{jumlah}</b> pemeliharaan dipilih</span>
            <button onClick={onBatalPilih} disabled={sibuk} className="text-xs text-ink-soft hover:text-ink">Batal pilih</button>
          </>
        ) : (
          <span className="text-ink-soft">Centang pemeliharaan untuk disetujui sekaligus.</span>
        )}
        {lewatDetail > 0 && (
          <span className="text-xs text-ink-muted">{lewatDetail} punya koreksi master — setujui lewat detail.</span>
        )}
        <button onClick={() => setTanya(true)} disabled={jumlah === 0 || sibuk} className={`${BTN_PRIMARY} ml-auto`}>
          {sibuk ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} Setujui ({jumlah})
        </button>
      </div>

      {tanya && (
        <ConfirmDialog
          title={`Setujui ${jumlah} pemeliharaan?`}
          message="Master gardu-nya dinyatakan terkonfirmasi lapangan, sama dengan menekan Setujui satu per satu. Menolak tetap lewat detail karena wajib beralasan."
          confirmLabel="Setujui"
          onConfirm={() => void jalankan()}
          onClose={() => setTanya(false)}
        />
      )}
    </>
  );
}
