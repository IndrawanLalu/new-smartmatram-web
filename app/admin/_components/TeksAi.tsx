import type { ReactNode } from "react";

/**
 * Markdown ringan untuk jawaban Tanya AI: judul, poin, nomor, tabel, **tebal**,
 * `kode`, tautan. Model menjawab dengan markdown; ditampilkan mentah, tanda
 * bintang dan garis tabelnya membuat jawaban terasa kaku dan sulit dibaca.
 * Dirender jadi elemen React (tanpa innerHTML), jadi isi jawaban tidak bisa
 * menyisipkan HTML.
 */

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s)]+)/g;

function inline(teks: string): ReactNode[] {
  return teks.split(INLINE).map((b, i) => {
    if (b.startsWith("**") && b.endsWith("**") && b.length > 4) return <strong key={i}>{b.slice(2, -2)}</strong>;
    if (b.startsWith("`") && b.endsWith("`") && b.length > 2) return <code key={i} className="rounded bg-navy-50 px-1 text-[12px]">{b.slice(1, -1)}</code>;
    const tautan = b.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
    const url = tautan?.[2] ?? (/^https?:\/\//.test(b) ? b : null);
    if (url) return <a key={i} href={url} target="_blank" rel="noreferrer" className="text-navy-600 underline">{tautan?.[1] ?? "buka tautan"}</a>;
    return b;
  });
}

const selTabel = (baris: string) => baris.trim().replace(/^\||\|$/g, "").split("|").map((s) => s.trim());

export default function TeksAi({ teks }: { teks: string }) {
  const baris = teks.split("\n");
  const blok: ReactNode[] = [];
  for (let i = 0; i < baris.length; i++) {
    const b = baris[i];
    const t = b.trim();
    if (!t) { blok.push(<div key={i} className="h-1.5" />); continue; }

    // Tabel: baris "|a|b|" diikuti "|---|---|".
    if (t.startsWith("|") && /^\|?\s*:?-{2,}/.test(baris[i + 1]?.trim() ?? "")) {
      const kepala = selTabel(t);
      const isi: string[][] = [];
      i += 2;
      while (i < baris.length && baris[i].trim().startsWith("|")) isi.push(selTabel(baris[i++]));
      i--;
      blok.push(
        <div key={i} className="my-1 overflow-x-auto">
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr>{kepala.map((k, j) => <th key={j} className="border-b border-line bg-navy-50 px-2 py-1 text-left font-semibold text-navy-600">{inline(k)}</th>)}</tr>
            </thead>
            <tbody>
              {isi.map((r, x) => (
                <tr key={x}>{r.map((s, j) => <td key={j} className="border-b border-line px-2 py-1 align-top">{inline(s)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    const judul = t.match(/^#{1,4}\s+(.*)$/);
    if (judul) { blok.push(<p key={i} className="mt-1 font-semibold text-ink">{inline(judul[1])}</p>); continue; }
    const poin = b.match(/^(\s*)[-*•]\s+(.*)$/);
    if (poin) {
      blok.push(
        <div key={i} className="flex gap-1.5" style={{ paddingLeft: `${Math.min(poin[1].length, 6) * 6}px` }}>
          <span className="text-ink-muted">•</span><span className="min-w-0">{inline(poin[2])}</span>
        </div>,
      );
      continue;
    }
    const nomor = t.match(/^(\d+)[.)]\s+(.*)$/);
    if (nomor) {
      blok.push(<div key={i} className="flex gap-1.5"><span className="text-ink-muted">{nomor[1]}.</span><span className="min-w-0">{inline(nomor[2])}</span></div>);
      continue;
    }
    blok.push(<p key={i}>{inline(t)}</p>);
  }
  return <div className="space-y-0.5">{blok}</div>;
}
