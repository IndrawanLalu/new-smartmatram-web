# Rencana: Mode Otomatis Bookmark "Isi APKT dari Smart"

Disusun 1 Des 2026. **Dikerjakan 1 Des 2026** di branch `feat/apkt-otomatis` (belum di-commit). Diuji di Edge terhadap halaman APKT tiruan: 4 skenario lulus. Uji di APKT asli belum dilakukan.

Lanjutan dari antrean APKT (19 Nov, acb0011): saat ini bookmark mengisi dan mencocokkan isian, lalu
user yang menekan Simpan. Keputusan 19 Nov: Simpan tetap manual sampai penjaganya siap. Rencana
ini menambah **mode Otomatis** (bookmark yang menekan Simpan). **Mode Manual tetap ada.**

## Masalah di lapangan (dari user)

1. **Macet loading saat mencari nomor laporan.** Hanya beres dengan reload halaman.
2. **Warning "Tanggal selesai harus lebih besar dari tanggal …" setelah menekan Simpan**, padahal
   isian sudah benar sesuai koreksi. Beres dengan reload lalu menjalankan skrip lagi. Ini bug
   bawaan APKT: form menyimpan keadaan lama.
3. Kalau sebuah laporan sudah pernah dikoreksi, APKT menolak dengan pesan
   **"Data sudah dikoreksi lihat pada transaksi : Z44xxxx"**. APKT sendiri mencegah koreksi ganda.
4. Tampermonkey tidak bisa dipakai di PC kantor.

## Keputusan arsitektur: APKT dimuat di dalam iframe

Bookmark mati setiap kali halaman di-reload, padahal reload adalah satu-satunya obat untuk
masalah 1 dan 2. Solusinya:

- Bookmark berjalan di halaman luar dan memuat halaman koreksi APKT (`location.href`) di **iframe
  seukuran layar**. Iframe satu origin, jadi sesi login, localStorage, dan DOM-nya bisa diakses.
- Saat APKT macet, **hanya iframe yang di-reload**. Skrip di halaman luar tetap hidup dan
  melanjutkan sendiri.
- Kotak pantau (banner) berada di halaman luar, di atas iframe.
- **Sudah dites 1 Des 2026** di APKT asli: iframe tampil, judul "APKT Saidi Saifi", 26 tombol,
  kotak cari ditemukan, sesi login ikut.
- Semua pemilih elemen yang ada sekarang (`kotakCari`, `lamaVal`, `isianWaktu`, `pilih`,
  `#jumlahPelangganPadam`, modal Sukses) diubah supaya membaca `iframe.contentDocument`, bukan
  `document`.
- Setter value native dan event harus memakai `iframe.contentWindow`, yaitu
  `HTMLInputElement.prototype` dan konstruktor `Event`/`MouseEvent` milik iframe, supaya Vue di
  dalam iframe menerimanya.
- Pendengar Simpan fase capture (penahan Simpan pada mode Manual) dipasang ulang ke dokumen iframe
  **setiap kali iframe selesai dimuat**.
- **Cadangan bila iframe gagal dimuat** (misalnya APKT nanti memasang X-Frame-Options): kembali ke
  cara lama tanpa iframe. Saat macet, skrip berhenti dengan bunyi dan pesan "Tekan F5 lalu klik
  bookmark", lalu antrean langsung melanjutkan dari laporan yang sama.

## Mode

- Setelan baru `mode: "manual" | "otomatis"` di `koreksiSettings.ts` (Pengaturan Default Koreksi),
  ikut terbawa di JSON antrean (`antreanApkt`).
- **Manual:** perilaku sekarang (isi → cocokkan → user menekan Simpan → tunggu Sukses → lanjut),
  ditambah pemulihan iframe untuk macet saat mencari.
- **Otomatis:**
  - Konfirmasi sekali di awal: "N laporan akan disimpan otomatis. Mulai?"
  - Sebelum setiap Simpan: hitung mundur 3 detik dengan tombol **Tahan**, yang mengubah laporan
    itu menjadi manual.
  - Tombol **Jeda** dan **Ganti ke manual** selalu ada di banner.
  - Jeda 2–3 detik antar laporan supaya server APKT tidak dibebani.
  - Berhenti sendiri setelah **3 kegagalan berturut-turut** (tanda APKT atau sinyal bermasalah).

## Penjaga

**Penjaga yang sudah ada tetap berlaku di kedua mode:**
- cek ke Smart sebelum mengisi;
- Tgl. Lapor dan Nama Pelapor harus sama;
- RPT/RCT asli dibaca dari Data Saat Ini;
- isian dibaca ulang sebelum Simpan;
- sukses hanya dari modal "Sukses / Berhasil melakukan permohonan".

**Penjaga baru:**

| Kejadian | Tindakan |
|---|---|
| Mencari laporan > 30 detik tanpa hasil | Reload iframe, cari lagi. Maksimal 3×. Setelah itu "perlu manual: APKT macet saat mencari", lanjut ke laporan berikutnya |
| Pilihan Alasan tidak kunjung dimuat (45 detik) | Reload iframe, isi ulang. Maksimal 2× |
| Warning "Tanggal … harus lebih besar …" setelah Simpan | Reload iframe → cari → isi ulang → Simpan. Maksimal 2×. Setelah itu "perlu manual: warning tanggal". Catat diagnosa |
| Tidak ada jawaban 60 detik setelah Simpan | Reload iframe dan ulangi laporan itu. Aman karena APKT menolak koreksi ganda (baris berikut) |
| "Data sudah dikoreksi lihat pada transaksi : Z…" | Dianggap **sudah tersimpan**: tandai ke Smart, catat nomor Z, lanjut. Kalimat ini dicek **sebelum** daftar kata galat, karena mengandung kata "sudah" |
| Modal atau galat lain yang tidak dikenal | Berhenti (seperti sekarang), tidak menebak |

- Sebelum Simpan ditekan, catatan `smartApktProses = {no, waktu}` ditulis ke localStorage. Kalau
  seluruh halaman tertutup atau di-F5 (mode cadangan), skrip tahu laporan mana yang statusnya
  belum pasti, lalu mengulangnya. Pesan "sudah dikoreksi" menjadi penentunya.
- **Isi dua putaran:** semua waktu diisi, ada jeda dan *blur* per kolom, lalu diisi ulang dengan
  nilai yang sama. Tujuannya supaya validasi APKT dijalankan ulang dengan nilai akhir. Ini bisa
  mengurangi warning tanggal tanpa perlu reload.
- **Diagnosa warning tanggal:** catat 6 nilai isian, nilai di Data Saat Ini, dan teks warningnya ke
  log sesi (bisa disalin dari banner). Gunanya untuk menemukan penyebab pastinya nanti.

## Ringkasan akhir

Tiga daftar: **Tersimpan** (dengan nomor Z), **Dilewati (aturan)**, dan **Perlu manual (dengan
alasan)**. Daftar "Perlu manual" punya tombol "Ulangi dalam mode manual".

## Berkas yang berubah

- `app/admin/detail-gangguan/_components/apktBookmarklet.ts`: arsitektur iframe, mode, penjaga
  baru. Bookmark adalah salinan beku, jadi **user wajib memasang ulang bookmark-nya**.
- `app/admin/detail-gangguan/_components/koreksiSettings.ts`: setelan `mode`.
- Panel Pengaturan Default Koreksi: pilihan mode beserta penjelasannya.
- `PasangBookmarkApkt.tsx`: petunjuk cara pakai diperbarui.
- `/api/apkt/koreksi/masuk` (opsional): ikut menyimpan nomor Z permohonan.

## Uji

- Uji penjaga tanpa APKT: perluas `uji-penjaga.mjs` (scratchpad 19 Nov) dengan skenario macet
  mencari, warning tanggal, "sudah dikoreksi", dan tidak ada jawaban setelah Simpan.
- Uji di APKT asli:
  1. **Mode manual** dulu dengan 2–3 laporan.
  2. **Mode otomatis** dengan antrean kecil (≤5).
  3. Baru antrean penuh.
