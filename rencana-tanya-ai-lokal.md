# Rencana — Tanya AI memakai qwen lokal homelab

Disusun 10 Des 2026. Status: **DISETUJUI user 10 Des 2026** (T1 keduanya, T2 semua role, T3 riwayat disimpan). Dikerjakan mulai L0.

## 0. Arahan user (10 Des)

- Tanya AI dipakai lagi, tapi yang dulu **terasa kaku**.
- LLM harus bisa menjawab **semua fitur SMART**, **terutama Kinerja Yantek dan gangguan penyulang**.
- Pakai Ollama yang berjalan langsung di homelab (bukan Groq/Gemini).

## 1. Keadaan sekarang (dicek 10 Des)

| Hal | Keadaan |
|---|---|
| Ollama homelab | Layanan systemd di Ubuntu, `172.19.0.1:11434`, GPU **RTX 2060 12 GB**, ±54 token/detik |
| Model terpasang | Hanya `qwen2.5vl:7b` (model foto, **tidak bisa memanggil alat**) |
| Web | Masih menunjuk `host.docker.internal` (ditolak) dan model `qwen3:8b` (tidak ada) → **Tanya AI mati** |
| Konteks Ollama | Bawaan 4.096 token. Terlalu kecil: instruksi + daftar alat + hasil data sudah melewatinya, sisanya **terpotong diam-diam** |

### Kenapa dulu kaku (dari `app/api/chat/route.ts`)

1. Alat hanya 5: gangguan (sheet), peringkat penyulang, prediksi besok, beban gardu, buku standar.
2. Satu langkah saja: pilih alat sekali lalu menjawab; tidak bisa merangkai.
3. Tidak tahu siapa yang bertanya (nama, role, ULP).
4. Instruksi penuh "WAJIB/JANGAN" → gaya formal, cepat menolak.
5. Batas 25 pesan/orang/hari (peninggalan API berbayar).

## 2. Rancangan

### 2.1 Alur

```
Pertanyaan → qwen memilih alat → server menjalankan (data asli, RLS pengguna)
           → qwen boleh memanggil alat lagi (maks. 4 putaran) → jawaban (stream)
           → di bawah jawaban: "Sumber: Rekap Kinerja Nov 2026 · Gangguan (Sheet)"
```

- Angka **selalu** dari alat. qwen hanya memahami pertanyaan dan merangkai kalimat.
- Kueri berjalan dengan **sesi pengguna** (`createSupabaseServer`) → RLS & hak role berlaku sendiri.
- **ULP dipaksa di server**: selain UP3, argumen `ulp` dari model diabaikan dan diganti ULP pengguna.
  Model tidak bisa "dibujuk" membuka ULP lain.
- Instruksi memuat: tanggal hari ini, nama, role, ULP pengguna, dan daftar modul SMART singkat.
- Gaya: santai, ringkas, angka dulu baru penjelasan. Tanya balik hanya bila benar-benar ambigu
  (mis. UP3 tanpa ULP → jawab semua ULP, bukan bertanya).
- Pertanyaan umum kelistrikan boleh dijawab dari pengetahuan model, ditandai *"bukan dari data SMART"*.
- Batas harian dihapus bila memakai model lokal (tetap ada bila env menunjuk API berbayar).

### 2.2 Alat (semua hanya membaca)

**A. Kinerja Yantek** — memakai fungsi database yang sama dengan layar `/admin/kinerja-yantek`

| Alat | Sumber | Menjawab |
|---|---|---|
| `rekap_kinerja(ulp?, tahun?, bulan?)` | RPC `rekap_kinerja` + `kinerjaMeta.ts` | WO terbit, SLA, realisasi, belum disetujui, capaian WO/SLA per jenis pekerjaan. "Capaian inspeksi JTM bulan ini?", "pekerjaan apa yang paling tertinggal?" |
| `realisasi_harian(ulp?, tanggal?)` | RPC `realisasi_harian` | "Hari ini sudah dikerjakan apa saja?" |
| `tunggakan_wo(ulp?, tahun?, bulan?)` | RPC `rekap_wo_tunggakan` | "WO yang belum selesai?" |

**B. Performa petugas Yantek (APKT)** — `/admin/yantek`, pakai `lib/yantekStore.ts` + `_lib/yantek.ts` + `_lib/juara.ts`

| Alat | Menjawab |
|---|---|
| `performa_petugas_yantek(bulan?, posko/ulp?, nama?)` | Jumlah WO, rata-rata rating, response & recovery (median), P0, peringkat Papan Juara. "Siapa juara yantek Nov?", "kinerja Edwin bulan ini?" |
| `pelanggar_sla_yantek(bulan?, ulp?)` | Petugas/laporan yang melewati batas response/recovery |

**C. Gangguan penyulang**

| Alat | Sumber | Menjawab |
|---|---|---|
| `statistik_gangguan` (ada) | Sheet `gangguanPenyulang` | Jumlah, durasi, penyebab, fasilitas, indikator |
| `top_penyulang` (ada) | Sheet | Penyulang paling sering / paling lama padam |
| `gangguan_terkini(ulp?, hari?)` | `gangguan_realtime` (WA dispatcher) | "Ada gangguan hari ini?", kejadian terbaru + jam padam/nyala |
| `gangguan_pelanggan(ulp?, bulan?)` | `apkt_gangguan` | Laporan gangguan pelanggan APKT: jumlah, penyebab, durasi |
| `risiko_besok` (ada) | ML `daily_feeder_risk` | Prediksi H+1 |
| `temuan_penyulang(penyulang, ulp?)` | temuan JTM/JTR/gardu terbuka (LIGA) | "Kenapa penyulang X sering gangguan, temuan apa yang belum dikerjakan?" |

**D. Fitur lain** (bertahap, satu alat per modul, pakai ulang fungsi Tanya Jawab WA bila sudah ada)

`data_gardu` (ada) · `cari_gardu` · `tegangan_ujung` · `temuan` (JTM/JTR/gardu, per status) ·
`inspeksi_menunggu_persetujuan` · `capaian_wo_inspeksi` (JTM/JTR/gardu/perabasan) ·
`pemeliharaan` (gardu & jaringan) · `cari_standar` (ada, perlu model embedding).

### 2.3 Model

Diuji keduanya dengan daftar pertanyaan di §3, lalu pilih:

| Model | Ukuran | Catatan |
|---|---|---|
| `qwen3:8b` | ±5,2 GB | Bisa berdampingan dengan `qwen2.5vl:7b` di 12 GB |
| `qwen3:14b` | ±9,3 GB | Lebih cerdas merangkai alat; GPU hanya muat satu model besar |

Mode berpikir qwen3 dimatikan untuk putaran memilih alat (lebih cepat), dicoba hidup/mati untuk jawaban.

## 3. Uji

Daftar ±30 pertanyaan nyata (user menambah contoh), mis.:
- "capaian kinerja yantek ampenan bulan ini"
- "pekerjaan apa yang paling jauh dari SLA?"
- "siapa juara yantek november, kenapa?"
- "penyulang mana paling sering gangguan tahun ini dan temuan apa yang belum dikerjakan di sana?"
- "ada gangguan hari ini?"
- "gardu overload di penyulang golong"

Lulus bila: memilih alat yang benar, angka sama dengan layar SMART, tidak mengarang, waktu jawab < 15 detik.

## 4. Langkah di homelab (dijalankan user, sekali)

```bash
ollama pull qwen3:8b && ollama pull qwen3:14b && ollama pull nomic-embed-text
sudo systemctl edit ollama   # tambah di [Service]:
#   Environment=OLLAMA_CONTEXT_LENGTH=16384
#   Environment=OLLAMA_MAX_LOADED_MODELS=2
sudo systemctl restart ollama
```

Env web (`docker-compose.yml`): `CHAT_BASE_URL=http://172.19.0.1:11434/v1`,
`EMBED_BASE_URL=http://172.19.0.1:11434`, `CHAT_MODELS=<model terpilih>`, `CHAT_TIMEOUT_MS=60000`.
(`OLLAMA_HOST` = gateway jaringan compose `smart-mataram_default`; kalau jaringan itu dibuat ulang
dengan subnet lain, alamatnya ikut berubah.)

## 5. Tahapan

| Fase | Isi | Selesai bila |
|---|---|---|
| L0 | Langkah §4 + betulkan alamat + uji 2 model pada 5 alat lama | Tanya AI hidup lagi, model dipilih |
| L1 | Putaran alat maks. 4, kenal pengguna, ULP dipaksa server, gaya baru, "Sumber", hapus batas | Pertanyaan lama dijawab luwes |
| L2 | Alat A + B (Kinerja Yantek, performa petugas) | Uji §3 bagian yantek lulus |
| L3 | Alat C (gangguan) | Uji §3 bagian gangguan lulus |
| L4 | Alat D (fitur lain), bertahap | — |

## 6. Keputusan yang diminta

| # | Pertanyaan | Usulan |
|---|---|---|
| T1 | "Kinerja Yantek" = Rekap Kinerja pekerjaan (`/admin/kinerja-yantek`), performa petugas APKT (`/admin/yantek`), atau keduanya? | Keduanya (A + B) |
| T2 | Siapa boleh memakai Tanya AI? | Semua role web; data tetap dibatasi ULP masing-masing |
| T3 | Simpan riwayat pertanyaan + alat yang dipakai (untuk memperbaiki jawaban yang salah, seperti tab Riwayat Tanya Jawab WA)? | Ya, tabel `tanya_ai_riwayat`, hanya UP3 yang melihat |

## 7. Catatan pengerjaan (10 Des 2026)

- Model ditarik ke homelab: `qwen3:8b`, `nomic-embed-text`, `qwen3:14b`. Tanpa sudo, konteks 16k
  dibuat lewat model turunan `qwen3-smart:8b` (`~/Modelfile.qwen3-smart-8b`: `FROM qwen3:8b` +
  `PARAMETER num_ctx 16384`) — tidak perlu mengubah unit systemd.
- Mode berpikir qwen3 dimatikan lewat `CHAT_EXTRA={"reasoning_effort":"none"}` (diuji: 261 → 3 token
  untuk soal ringan; teks pikiran tidak bocor ke jawaban).
- Kode: `lib/tanyaAi/` (argumen, jenis, prompt, llm, jawab, alat/*), `app/api/chat/route.ts` tipis,
  `AskAi.tsx` + `TeksAi.tsx` (markdown ringan, status alat, baris "Sumber"), `scripts/tanya-ai-riwayat.sql`.
- Alat L2+L3 sekaligus: rekap_kinerja, realisasi_harian, performa_petugas_yantek, statistik_gangguan,
  top_penyulang, gangguan_terkini, gangguan_pelanggan, risiko_besok, temuan_terbuka, data_gardu, cari_standar.
  Semua diuji langsung ke database (14 kasus) sebelum diuji dengan model.
- Pilihan model (uji 12 soal nyata, 10 Des): **qwen3-smart:14b** (qwen3:14b + num_ctx 12288). 8B ~7/12 dan
  tidak stabil; 14B ~11/12. 14B tidak muat penuh di VRAM 12 GB, jadi konteks 12k (bukan 16k) supaya lebih
  sedikit yang tumpah ke CPU. Waktu jawab 13–43 dtk; tabel panjang ±85 dtk. 8B (16k) disimpan sebagai cadangan.
