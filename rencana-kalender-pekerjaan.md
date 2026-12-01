# Rencana — Kalender Pekerjaan (WO langsung dari kalender + sumber segmen)

Disusun 1 Des 2026. **Belum dikerjakan — menunggu persetujuan user.**

## Permintaan user

1. Kalender di Dashboard Perabasan berguna untuk melihat penyulang mana yang perlu
   di-WO-kan bulan ini/bulan depan, tapi **belum bisa langsung me-WO-kan** dari kalender.
2. Nanti **semua pekerjaan punya kalender**: Inspeksi JTM, Inspeksi Gardu, dll.
3. Kalender harus tahu segmen itu **dari penitikan JTM, tempelan, atau impor**.
   Sekarang satu jalur bisa punya dua segmen (mis. penitikan + impor/tempelan), sehingga
   km penyulang terhitung dua kali. Contoh: penyulang AMPENAN, segmen A ada dari penitikan
   dan dari impor; yang dikerjakan yang impor → penyulang tampil "dirabas 50%".
   Ada saringan "dari penitikan" di atas → lebih bagus.

## Keadaan data (diperiksa 1 Des 2026, segmen aktif)

| ULP | Penitikan (`lapangan`) | Impor | Tempelan |
|---|---|---|---|
| AMPENAN | 92 seg · 246 km | 20 seg · 82 km (0 bertiang) | 38 seg · 143 km |
| CAKRANEGARA | 57 seg · 179 km | — | 163 seg · 157 km |
| GERUNG | 3 seg · 4,5 km | 229 seg · 295 km (121 bertiang) | — |
| TANJUNG | 9 seg · 3 km | 940 seg · 667 km (698 bertiang) | 183 seg · 130 km |

- **39 dari 69 penyulang punya segmen dari lebih dari satu sumber** (AMPENAN 17, TANJUNG 15,
  CAKRANEGARA 5, GERUNG 2).
- **Nama segmen tidak pernah sama persis** antar sumber, dan batasnya juga berbeda.
  Contoh penyulang AMPENAN: tempelan "GI AMPENAN – REC MALOMBA" 3,7 km = penitikan
  "GI AMPENAN – FCO PERMATA ANGGREK" 1,9 km + "FCO … – REC. MALOMBA" 1,27 km.
  Jadi satu segmen tempelan bisa sama dengan beberapa segmen penitikan. Mencocokkan
  otomatis lewat nama **tidak mungkin**, dan tempelan tidak punya koordinat, jadi
  mencocokkan lewat peta juga tidak mungkin.
- Segmen impor yang **bertiang** (TANJUNG 698, GERUNG 121) dititik langsung di dalam
  segmen impor itu sendiri. Segmen ini bukan dobel, karena justru sudah menjadi master
  jalurnya.
- Item WO perabasan per sumber: impor 510 · tempelan 390 · penitikan 72.
- Keputusan lama (21 Sep, `master-data-penyulang-segmen`): segmen tanpa titik
  ("GI X – UJUNG", km diketik) seharusnya **dipecah/diganti saat JTM menelusuri**. Bagian
  "diganti" ini belum pernah dibangun, dan itulah sumber dobelnya.

## Prinsip

1. **Kalender memilih, Susun WO yang menerbitkan.** Tidak ada jalan kedua untuk
   menerbitkan WO. Aturan regu, garansi, SLA, dan segmen dilewati tetap dijaga di
   `SusunWoSegmen` / `SusunWoGardu`.
2. **Km dari sumber yang berbeda tidak pernah dijumlah** dalam satu angka persen.
3. Dobel diselesaikan **di master** (segmen lama digantikan), bukan ditambal di tiap layar.

## Fase

### K1 — Kalender Perabasan: sumber + WO langsung

**Status 1 Des: DIKERJAKAN, belum di-commit, belum diuji di peramban.**
SQL `scripts/kalender-perabasan-sumber.sql` (BELUM dijalankan; urutan: SQL dulu
baru web, karena web memanggil `p_bulan_wo`). Uji PGlite: hasil sama persis dengan
fungsi lama (300 segmen, 1.500 item, 4 saringan ULP/tahun). Web: `lib/sumberSegmen.ts`,
`useKalenderPerabasan.ts`, `KalenderPerabasan.tsx` + `BarisKalender.tsx`,
`DashboardPerabasan.tsx` (onSusun), `page.tsx` (susunAwal), `SusunWoSegmen.tsx`
(prop `awal`, peringatan dua sumber, label sumber impor/tempelan).

**Sumber segmen**
- Saringan chip di atas: `Semua · Penitikan JTM n · Impor n · Tempelan n`.
  Chip hanya muncul kalau ULP itu punya segmen dari sumber tersebut.
- Mode **Semua**: penyulang yang bercampur sumber tampil **satu baris per sumber**
  ("AMPENAN · Penitikan", "AMPENAN · Tempelan"). Persen, km, dan usulan dihitung per
  baris itu. Dengan begitu tidak ada lagi angka 50% palsu.
- Penanda di penyulang yang bercampur sumber: `⚠ 2 sumber` dengan keterangan
  "Jalur yang sama mungkin tercatat dua kali — padankan di K2".
- Baris segmen menampilkan label sumber. Impor bertiang diberi tanda "dititik n tiang";
  km ketikan diberi tanda ✎ (sudah dipakai di Master Segmen).
- Data: RPC `perabasan_kalender` menambah `sumber` dan `jumlah_tiang` per segmen
  (diambil dari `segmen_panjang`, tanpa kueri tambahan).

**WO langsung**
- Kotak centang di baris penyulang (memilih semua segmen usulannya) dan di baris segmen.
- Bilah bawah: `n penyulang · n segmen · x km  [Susun WO <bulan>] [Tambah ke WO…]`.
- Tombol membuka Susun WO yang sudah ada dengan **pilihan + bulan WO terisi**. Komponen
  `SusunWoSegmen` ditambah prop `pilihAwal: string[]` dan `bulanAwal: string`.
- Pilihan "Usulan untuk: bulan ini / bulan depan". RPC menerima `p_bulan_wo`, karena
  garansi dan usulan dihitung terhadap bulan itu.
- Kolom bulan yang akan datang memberi tanda samar **jatuh tempo**
  (terakhir dirabas + siklus ULP).
- Peringatan di Susun WO: kalau pilihan mengandung dua sumber dari satu penyulang,
  tampil "AMPENAN: dipilih segmen Penitikan dan Tempelan — pastikan bukan jalur yang sama."

### K2 — Padankan segmen (menghapus dobel di master)

**Status 1 Des: DIKERJAKAN, belum di-commit.** K1 ter-commit bc54eaa.
SQL `scripts/padanan-segmen.sql` (BELUM dijalankan). Isinya: kolom
`segmen_warisan.padanan/oleh`, view `perabasan_item_milik`, tambalan definisi hidup
`_riwayat_pekerjaan` (regex, tepat sekali), `perabasan_kalender` + daftar `padanan`,
RPC `padankan_segmen` / `batalkan_padanan_segmen` (+ master_audit). Uji PGlite lulus:
realisasi identik sebelum/sesudah/batal, warisan rabas + garansi, 13 penolakan, idempoten.
Web: `PadankanModal.tsx`, tombol "Padankan" di baris kalender (dua sumber / sudah ada
padanan). Snapshot produksi sebelum K2 (rekap_kinerja 2026 ×5 ULP + realisasi_rentang)
disimpan di scratchpad sesi `snapshot-sebelum-K2.json` untuk dibandingkan setelah padanan pertama.
Data 1 Des: 424 calon segmen lama; tertahan 71 rabas berjalan, 2 JTM belum disetujui,
42 WO JTM terbuka. Catatan: warisan juga berlaku untuk Pecah/Gabung (15 baris) →
potongan pecah kini ikut mewarisi rabas di kalender.

**Syarat user (1 Des): realisasi inspeksi/perabasan bulan-bulan sebelumnya TIDAK BOLEH
berubah.** Sudah diperiksa di `_rekap_kinerja` (wo-pemerataan-tunggakan.sql):
- Perabasan: WO dan realisasi = `sum(wo_perabasan_item.panjang_km)`, yaitu km yang
  tersimpan di item, tanpa saringan status segmen.
- JTM T1/T2: `COALESCE(inspeksi_jtm_km.km, segmen_panjang.panjang_pakai_km)`. Km
  dibekukan saat disetujui. Join ke `segmen_panjang` tanpa saringan status.
- Jadi K2 **hanya boleh** mengubah `segmen.status` menjadi `nonaktif` + menambah baris
  `segmen_warisan`. **Tidak boleh menyentuh** `segmen_tiang`, `panjang_manual_km`,
  `wo_perabasan_item`, `wo_inspeksi_item`, `inspeksi_jtm`, `inspeksi_jtm_km`.
- Ada satu celah: inspeksi JTM berstatus **Selesai yang belum disetujui** memakai km
  segmen hidup. Karena itu, padanan **ditolak** selama segmen lama masih punya
  inspeksi/rabas yang belum disetujui/diverifikasi.
- Uji wajib (PGlite): Rekap Kinerja semua bulan + Realisasi Harian + Realisasi Bulanan
  (lampiran tagihan) sebelum vs sesudah padanan harus **sama persis**.

**Memakai yang sudah ada:** `segmen_warisan` (jtm-pecah-riwayat.sql, dipakai
Pecah/Gabung). Isinya: segmen pengganti mewarisi riwayat yang dibuat sebelum
`sejak`, sedangkan realisasi tetap di segmen tempat pekerjaan dikerjakan. Padanan =
baris `segmen_warisan(segmen_id = penitikan, asal_id = lama)`. Tidak perlu tabel baru,
cukup penanda "digantikan" agar bisa dibatalkan.

- Penyulang yang bercampur sumber → tombol **Padankan** di kalender (dan di Master Segmen).
- Layar: kiri segmen impor/tempelan tanpa titik, kanan segmen penitikan penyulang yang
  sama. Untuk tiap segmen lama, centang segmen penitikan yang menggantikannya.
- Simpan → segmen lama berstatus **digantikan** (tidak aktif). Akibatnya:
  - tidak ditawarkan lagi di Susun WO (perabasan maupun JTM);
  - tidak dihitung dalam km penyulang;
  - riwayatnya **diwariskan** ke segmen pengganti: bulan dirabas, terakhir dirabas, dan
    masa garansi (`_riwayat_pekerjaan` membaca tabel padanan).
- Ditolak bila segmen lama masih dipegang WO aktif. Alasan ditampilkan, mis.
  "masih di WO Perabasan Desember — selesaikan/keluarkan dulu".
- Bisa dibatalkan (**Batalkan padanan** → segmen lama aktif lagi).
- Penitikan yang baru menutup sebagian jalur → segmen lama **jangan** dipadankan dulu.
  Tunggu rintisannya selesai.
- SQL: RPC `padankan_segmen` / `batalkan_padanan_segmen` (menulis `segmen_warisan`
  + status), lalu `_riwayat_pekerjaan('perabasan')` dan kalender membaca warisan
  (pola `inspeksi_jtm_milik`). Uji di PGlite dulu.
- Rekap kinerja/realisasi km **tidak berubah**: realisasi dihitung dari item WO yang
  dikerjakan, bukan dari km penyulang.

### K3 — Kalender JTM Tier 1 / Tier 2 dan JTR

**Status 1 Des: DIKERJAKAN, belum di-commit.** G ter-commit 3ff507f.
SQL `scripts/kalender-pekerjaan.sql` (BELUM dijalankan): `siklus_pekerjaan` (perabasan_siklus
dipindah → view bernama sama), `siklus_bawaan` (SEMENTARA perabasan 2 · jtm 6 · jtm2 6 · jtr 12 —
user belum menetapkan, diatur MANUAL per ULP di kalender 1–24 bln, permintaan user "pastikan bisa
diatur manual"), `simpan_siklus_pekerjaan` (+ pembungkus simpan_perabasan_siklus), tambalan
`_riwayat_pekerjaan` jtm/jtm2 ikut `inspeksi_jtm_milik`, RPC `kalender_pekerjaan`. Uji PGlite lulus.
Web: kalender dipindah ke `app/admin/_components/kalender/` (KalenderPekerjaan, BarisKalender,
PadankanModal) + `app/admin/_hooks/useKalenderPekerjaan.ts`; Dashboard JTM (chip Tier 1/Tier 2) &
Dashboard JTR → tab WO, `WoInspeksi` prop `awal` (tier + pilihan + bulan).
Tier 2: kalender memuat semua segmen JTM (mode "Tier 2 + titik" boleh segmen belum dititik);
penguncian per mode tetap di Susun WO.

- RPC umum `kalender_pekerjaan(p_kunci, p_ulp, p_tahun, p_bulan_wo)` memakai
  `_riwayat_pekerjaan` (sudah seragam untuk perabasan/jtm/jtm2/jtr/hargardu/pengukuran).
  `perabasan_kalender` menjadi pembungkusnya.
- `perabasan_siklus` diperluas menjadi `siklus_pekerjaan(kunci, ulp, bulan)`. Data
  perabasan dipindah, dan nilai bawaan perabasan 2 bulan dipertahankan.
- Komponen `KalenderPekerjaan` (hasil generalisasi `KalenderPerabasan`) dipasang di
  tab Dashboard tiap modul.
- JTM: tempelan memang bukan segmen inspeksi JTM (sudah dikecualikan di server), jadi
  sumbernya Penitikan + Impor.
- JTR: objeknya gardu, dikelompokkan per penyulang. Tidak ada urusan sumber segmen.

### K4 — Inspeksi Gardu, Pemeliharaan Gardu (+ Pengukuran)

- Komponen yang sama dengan objek gardu → `SusunWoGardu` ditambah `pilihAwal` + `bulanAwal`.

**Status 1 Des: DIKERJAKAN, belum di-commit.** K3 ter-commit e7bfa7c.
SQL `scripts/kalender-gardu.sql` (BELUM dijalankan; uji PGlite lulus — riwayat 6 jenis lama identik,
idempoten, 4 penolakan): kunci `igardu1`/`igardu2` (sama dengan Rekap Kinerja & sla_kinerja) di
`siklus_pekerjaan`, bawaan **Tier 1 = 4, Tier 2 = 6 bulan (keputusan user 1 Des)**; `hargardu` TANPA angka
kedua — siklus = 12 ÷ `wo_hargardu_settings.frekuensi_per_tahun`, ubah di kalender = ubah Kriteria
(pilihan 1/2/3/4/6/12); tambalan `_riwayat_pekerjaan` cabang igardu (sisip sebelum ELSE); `kalender_pekerjaan`
terbaru di file ini (objek Inspeksi Gardu = gardu tanpa nonaktif & gardu khusus; Pemeliharaan = semua gardu).
Web: kalender gardu dihitung jumlah gardu (tanpa km) + tanda tiang G3 (`_components/TandaTiang.tsx`);
Inspeksi Gardu → WO Inspeksi → tampilan **Kalender** (chip Tier 1/Tier 2) → Susun WO tier itu;
Pemeliharaan Gardu → Dashboard → kalender → WO Pemeliharaan · Susun WO (`SusunWoGardu` prop `awal`).
Letak kalender Inspeksi Gardu & siklus Pemeliharaan = rekomendasi (user tidak menjawab, 1 Des).
- Pengukuran: **tidak perlu kalender** (keputusan user 1 Des — sudah ada Rencana
  Pengukuran bawaan).

### G — Penyulang di gardu (pertanyaan user 1 Des)

Pertanyaan user: "WO Inspeksi Gardu/HAR Gardu penyulang GUNUNG SARI gardunya banyak
sekali, padahal di penitikan JTM tidak sebanyak itu. Penyulangnya masih bawaan impor
Excel?" → **Ya.** `gardu.feeder` diisi dari kolom `NAMA PENYULANG` ekspor AMG
(`garduMaster.ts`), dan **setiap impor ulang menimpanya**.

Data 1 Des:
- Master: 96 gardu GUNUNG SARI. Penitikan JTM: 31 gardu di tiang GUNUNG SARI, dan
  **61 gardu "GUNUNG SARI" ternyata berdiri di tiang MVTIC SHERATON**. Penyulang itu
  punya 0 gardu di master (penyulang baru hasil pemecahan, AMG belum ikut). 5 gardu
  belum ditemukan di tiang mana pun.
- Seluruh ULP: **500 gardu** penyulang master ≠ penyulang tiangnya (CAKRANEGARA 271,
  AMPENAN 170, TANJUNG 57, GERUNG 2). Terbesar: GUNUNG SARI→MVTIC SHERATON 61,
  PAGUTAN→TERONG TAWAH 57, CEMARA→TOHPATI 51, NARMADA→SURANADI 48,
  OL. GILI TRAWANGAN BARU→TRAWANGAN 42, NARMADA→LINGSAR 41.
- Alat yang sudah ada: /peta → Gardu → **Gardu janggal** → "Samakan" (10 Okt).
  Alat ini hanya `UPDATE gardu.feeder` + audit, tidak menyentuh riwayat. Waktu itu
  bedanya baru 72; sekarang 500 karena penitikan bertambah.

Usulan:
- **G1 — Penitikan menang saat impor AMG.** Impor ulang tidak boleh menimpa `feeder`
  gardu yang sudah berdiri di tiang JTM. Sepola dengan aturan panjang segmen ("titik
  lapangan menang"). Pratinjau impor menyebut "n gardu penyulangnya tetap mengikuti
  penitikan".
- **G2 — Samakan massal** lewat alat Gardu janggal yang ada (per kelompok, mis. 61
  sekaligus), oleh admin ULP. Tanpa G1, hasilnya hilang di impor berikutnya.
- **G3 — Di Susun WO gardu dan kalender gardu (K4):** gardu yang penyulangnya beda
  dengan penitikan diberi tanda "di tiang MVTIC SHERATON". Gardu yang belum
  ditemukan di tiang diberi tanda "belum dititik".
- Realisasi WO gardu dihitung per gardu/ULP, bukan per penyulang → tidak berubah.

**Status 1 Des: G1–G3 DIKERJAKAN, belum di-commit.** K2 ter-commit 392a3b7.
SQL `scripts/gardu-penyulang-tiang.sql` (view `gardu_penyulang_tiang`, BELUM dijalankan;
saringan tiang = gardu_janggal_peta). Helper `lib/garduTiang.ts`.
G1 `ImportMasterGarduModal`: feeder berkas ∉ penyulang tiang → gardu lama tidak ditimpa,
gardu baru pakai penyulang utama tiang; jumlahnya disebut di pratinjau.
G2 `useGarduJanggal`: paginasi fetchAllRows (599 baris 1 Des) + galat ke toast; Samakan
tetap dijalankan admin per kelompok.
G3 `SusunWoGardu`: tanda "di tiang X" / "belum dititik" (Inspeksi Gardu, Pemeliharaan, Pengukuran).

## Keputusan user (1 Des)

- "Oke ikut usulan" → butir 1–3 di bawah mengikuti usulan: dipecah per sumber; impor
  bertiang tetap "Impor" + tanda dititik; Padankan/digantikan disetujui dengan syarat
  realisasi bulan lalu tidak berubah.
- Pengukuran tidak perlu kalender. Rencana bulan ke depan **DITUNDA**.
- Masih terbuka: siklus bawaan JTM T1/T2, JTR, Inspeksi Gardu, Pemeliharaan Gardu
  (baru diperlukan di K3/K4); G1–G3.

## Pertanyaan untuk user (sudah dijawab, arsip)

1. Mode **Semua**: penyulang bercampur sumber dipecah menjadi beberapa baris per sumber
   (usulan), atau cukup saringan sumber saja dengan bawaan "Penitikan JTM"?
2. Segmen **impor yang sudah dititik** di dalamnya (TANJUNG 698, GERUNG 121): tetap
   dilabeli "Impor" dengan tanda "dititik", atau digolongkan "Penitikan JTM"?
3. **Padankan segmen (K2)** — setuju segmen lama menjadi "digantikan" dan riwayat rabasnya
   diwariskan ke segmen penitikan? Istilah "Padankan" / "digantikan" cocok?
4. (Dari usulan sebelumnya, masih terbuka) siklus bawaan JTM T1/T2, JTR, Inspeksi Gardu,
   Pemeliharaan Gardu; Pengukuran perlu kalender atau tidak; rencana per bulan ke depan
   perlu sekarang atau nanti.

## Urutan

K1 → K2 → K3 → K4. K1 tanpa SQL besar (RPC kalender ditambah kolom + `p_bulan_wo`).
K2 butuh SQL dijalankan manual di Supabase, lalu web. HP tidak terdampak kecuali
segmen "digantikan" hilang dari daftar pilihan, dan itu terjadi otomatis lewat server.
