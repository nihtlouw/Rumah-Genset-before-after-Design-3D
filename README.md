# Rumah Genset Studio — Tata Letak 2D/3D & Dokumen PDF Teknis (Before / After)

Aplikasi web interaktif untuk menyusun dan membandingkan desain **Rumah Genset BEFORE (existing)**
dan **AFTER (rencana)** — lengkap dengan denah 2D yang bisa digeser, tampak & potongan, model 3D,
pemeriksaan koordinasi otomatis, serta **Studio PDF** untuk menerbitkan dokumen **tata letak genset**,
**tata letak APAR (K3)**, gambar arsitektur, dan lembar verifikasi lapangan berkop perusahaan.

> **Batas penggunaan:** seluruh gambar dan pemeriksaan otomatis adalah **dokumen konsep / koordinasi**,
> bukan *shop drawing* tersertifikasi atau persetujuan kepatuhan regulasi otomatis. Ukuran lapangan,
> manual pabrikan genset, perhitungan struktur, serta kajian K3/HSE wajib diverifikasi oleh pihak
> berwenang sebelum pelaksanaan.

## 🌐 Akses online (GitHub Pages)

**https://nihtlouw.github.io/Rumah-Genset-before-after-Design-3D/**

Cara kerjanya: GitHub Pages repo ini disajikan dari `index.html` di root (`main`), **dan** bisa juga
dari artifact GitHub Actions. Keduanya harus berisi `index.html`, karena itu `npm run build:pages`
menulis hasil build siap-saji (satu file, JS & CSS inline) ke **dua tempat**:

| Lokasi | Dipakai oleh |
| --- | --- |
| `index.html` (root repo) | mode “Deploy from a branch → main /” |
| `dist/index.html` | artifact job `deploy-pages` (mode “Source: GitHub Actions”) |

> Kalau salah satu tidak punya `index.html`, situs akan menampilkan **“404 — File not found”**
> (ini yang terjadi saat artifact hanya berisi `dev.html`).

- Setiap push ke `main`, workflow **“Deploy to GitHub Pages”** menjalankan `npm run build:pages`
  lalu meng-commit ulang `index.html` bila ada perubahan (commit `chore(pages): rebuild index.html`).
- Kalau `index.html` belum berubah setelah menunggu ±1 menit, buka **Actions → Deploy to GitHub Pages
  → Run workflow** untuk memicu manual, lalu refresh dengan `Ctrl+Shift+R`.
- (Opsional) Jika ingin memakai pipeline Actions penuh: **Settings → Pages → Source: GitHub Actions**.
  Workflow sudah menyiapkan job deploy untuk itu.

## ✨ Ruang kerja (4 alur berbasis tugas)

Navigasi utama menggunakan **4 ruang kerja**. Di atas kanvas hanya ada satu baris proyek ringkas:
judul + meta dokumen, satu strip fakta inline (ukuran, luas, jumlah genset/APAR, status cek desain),
satu status autosave inline, dan satu saklar **Before / After** global yang juga menentukan skenario PDF.
Setiap layar memiliki **satu CTA utama berwarna lime**: **Buat PDF** di header, atau **Unduh PDF** di Studio PDF.

| # | Ruang kerja | Isi |
| --- | --- | --- |
| 1 | **Tata Letak** (`#denah`) | Sub-mode **Denah Umum**, **Tata Letak Genset**, **Tata Letak APAR**, dan **Tampak & Potongan**. Genset, tiang, dan APAR dapat digeser (snap 5 cm). Denah di-fit ke tinggi viewport agar utuh satu layar; strip tipis di bawahnya menampilkan legenda + panduan `?`, atau nama elemen terpilih + maksimal 3 ukuran kunci. Panel samping sejajar kanvas berisi dua tab: **Ukuran** dan **Cek desain**. Perbandingan Before–After berdampingan tersedia lewat **Bandingkan** (`V`); tombol **Buat PDF** otomatis memfokuskan lembar sesuai sub-mode aktif. |
| 2 | **Model 3D** (`#model`) | Render studio gelap: atap spandek pelana, atap datar perluasan, rangka baja + gording, louver, genset lengkap (pondasi, panel, cerobong), dan **APAR 3D** yang mengikuti posisi, media, serta tinggi pasang dari data. Satu bar atas berisi judul + 8 POV + Reset/Putar/Layar penuh; bar bawah memuat toggle tampilan & panduan `?`. Label besar nonaktif secara default — klik elemen untuk melihat label dan ukuran detailnya, atau aktifkan toggle **Label**. |
| 3 | **Dokumen PDF** (`#dokumen`) | **Studio PDF**: kartu **Kop Dokumen** (pengesahan dapat dilipat), kartu **Format & Lembar** (skenario mengikuti saklar Before/After global, kertas A4/A3 landscape, skala ISO otomatis/tetap, hitam-putih, preset paket lembar), dan bar aksi tipis berisi status cek + **Unduh PDF** + ikon cetak. Pratinjau vektor dinavigasi hanya lewat **tab lembar**, dengan zoom 70–220% dan layar penuh. |
| 4 | **Data & Versi** (`#data`) | Tiga tab: **Perbandingan** (`#banding`: denah Before–After + tabel perubahan utama tanpa panel bersarang), **Kuantitas & Catatan** (`#data`: ringkasan ukuran, tabel kuantitas, editor **Catatan desain lembar R-01**, serta dasar survei & asumsi yang dapat dilipat), dan **Versi & Cadangan** (`#riwayat`: simpan/muat/perbarui/ganti nama/duplikat/hapus versi, ekspor/impor JSON, reset skenario aktif atau semua). |

Panel **Ukuran & Posisi** tampil di samping denah 2D maupun model 3D dalam **6 kelompok akordeon** (satu terbuka)
(**01 Bangunan & atap utama**, **02 Perluasan sisi kiri**, **03 Genset & ruang servis**, **04 APAR & K3**,
**05 Tiang struktur**, **06 Pintu & pagar**). Klik objek di denah/3D otomatis membuka bagian editor yang sesuai.

**Mode Presentasi** (`P`, tersedia di Tata Letak & Model 3D) menyembunyikan editor dan kontrol sekunder untuk
kebutuhan showcase ke klien: kanvas diperbesar, label 3D besar ditekan, sementara Before/After, fakta kunci,
Bandingkan, dan **Buat PDF** tetap dapat diakses. Preferensi disimpan di `rumah-genset.ui.presentasi.v1`.

Token tampilan distandarkan ke **3 warna permukaan** (`ink #070c0d`, `surface #0e1618`, `control #131e21`
dengan `surface-2 #0b1214` untuk area bertingkat) dan **2 radius** (`16px` kartu, `10px` kontrol).

Saat model 3D dibuka **layar penuh**, panel edit ukuran tetap tersedia sebagai **panel mengambang** di
sisi kanan kanvas dan bisa disembunyikan/dimunculkan lewat tombol **editor**, **edit ukuran**, atau **E**.

## 📄 Katalog lembar PDF teknis

Semua lembar PDF dan pratinjau layar memakai **satu mesin vektor bersama** (`src/lib/technical/`), sehingga
pratinjau SVG, unduhan jsPDF (vektor + teks dapat dicari), dan cetak browser selalu identik.

| Kode | Judul lembar | Isi utama |
| --- | --- | --- |
| **TL-01** | Tata Letak Genset & Ruang Servis | Denah terukur, zona servis genset, rantai dimensi eksterior/interior, jadwal genset (P×L×T, as X;Z, jarak bebas Ki/Ka/Bl/Dp termasuk tiang), catatan pondasi & jarak minimum, arah utara & bar skala. |
| **K3-01** | Tata Letak APAR & Akses Evakuasi | Titik APAR, jalur akses/evakuasi ke pintu, jadwal APAR (tag, media, kg, as X;Z, tinggi pegangan, jarak ke pintu), catatan K3/proteksi kebakaran, arah utara & bar skala. |
| **A-01** | Denah Umum Bangunan | Denah keseluruhan dengan dimensi bangunan, perluasan, pintu, dan kolom tanpa fokus jadwal khusus. |
| **A-02** | Tampak Depan & Belakang | Elevasi berskala dengan ketinggian dinding, tritisan (*eave*), puncak atap (*ridge*), bukaan pintu, dan cerobong. |
| **A-03** | Tampak Kiri, Kanan & Potongan A-A | Elevasi samping serta potongan melintang atap pelana + atap datar perluasan dan ruang bebas di atas genset. |
| **R-01** | Ringkasan Teknis & Verifikasi Lapangan (NTS) | Hasil pemeriksaan desain (`AK`, `BG`, `GS`, `AP`), tabel kuantitas before/after, asumsi konsep, dan **checklist verifikasi lapangan** dengan kolom paraf. |

Detail kop & skala:
- Kop perusahaan memuat logo inisial otomatis, nama perusahaan, proyek, lokasi, nomor dokumen, revisi,
  tanggal, kolom **Disusun / Diperiksa / Disetujui**, serta stempel status (`Draf Konsep`, `Review Internal`,
  `Disetujui Lapangan`, atau `Perlu Perbaikan` bila masih ada error).
- Skala mengikuti seri **ISO 5455** (`1:20, 1:25, 1:50, 1:75, 1:100, 1:150, 1:200, 1:250`). Mode **Otomatis (pas kertas)**
  memilih skala terbesar yang muat — contoh default: **A4** denah `1:75` & tampak `1:100`; **A3** denah `1:50` & tampak `1:75`.
  Bila skala tetap yang dipilih tidak muat, aplikasi menurunkannya ke skala standar terdekat dan menampilkan pemberitahuan.
- Nama file otomatis: `<NOMOR_DOKUMEN>_TATA-LETAK_<BEFORE|AFTER>_REV-<REV>.pdf`.
- Status **Disetujui Lapangan** dikunci bila masih ada error pemeriksaan desain.

## 🔍 Pemeriksaan koordinasi otomatis

Mesin aturan bersama (`src/lib/checks.ts`) menandai **error** (merah) dan **perhatian** (kuning) untuk:
- **Akses (`AK`)**: posisi pintu dalam dinding, ruang kepala di bawah atap, dan zona bebas 60 cm di depan pintu.
- **Bangunan (`BG`)**: tinggi atap datar perluasan terhadap dinding utama dan batas posisi tiang.
- **Genset (`GS`)**: benturan dengan tiang/keluar tapak, ruang bebas atap (`<0` error, `<15 cm` perhatian),
  jarak servis 4 sisi terhadap dinding/tiang/unit lain (target dapat diatur, default 100 cm; `<50 cm` error).
- **APAR (`AP`)**: minimal 1 titik, posisi dalam tapak, label unik, bebas dari genset/pondasi (`<50 cm` error),
  tiang (`<18 cm`), bukaan pintu (`<45 cm`), tinggi pegangan `90–125 cm`, dan jarak ke pintu `≤600 cm`.

### 💾 Menyimpan perubahan ukuran

- **Autosave draf** — setiap perubahan angka (termasuk drag tiang/genset di denah) langsung
  disimpan ke `localStorage` setelah ±350 ms, jadi tetap ada setelah reload.
- **Versi bernama** — **Data & Versi → Versi & Cadangan → Simpan** atau `Ctrl`/`Cmd + S` menyimpan snapshot
  `BEFORE + AFTER`; versi aktif dapat diperbarui lewat tombol **Perbarui isi versi aktif**.
- Versi aktif tetap diingat setelah reload, dan bisa dimuat, diganti nama, diduplikat, diunduh, atau dihapus
  di tab **Versi & Cadangan** — satu-satunya pusat versi, ekspor/impor JSON, dan reset desain.
- **Ekspor / impor JSON** mencakup desain, daftar versi, versi aktif, dan `projectMeta` (kop perusahaan).
  Format lama `{ before, after }` tetap dapat diimpor.
- Kunci penyimpanan `localStorage`: `rumah-genset.draft.v3`, `rumah-genset.versions.v3`,
  `rumah-genset.activeVersion.v3`, `rumah-genset.project.v1`, `rumah-genset.pdf.v1`.

### ⌨️ Pintasan

`1` Tata Letak · `2` Model 3D · `3` Dokumen PDF · `4` Data & Versi · `B` before · `A` after ·
`V` bandingkan denah · `P` Mode Presentasi / Mode Edit · `Ctrl`/`Cmd + S` simpan/perbarui versi ·
`E` tampilkan/sembunyikan editor saat 3D layar penuh · `Esc` tutup popover panduan.

## 🔑 Poin desain penting (AFTER)

- Pagar digeser, strip 150 cm masuk ke bangunan → lebar total **720 × 710 cm**.
- **Atap perluasan sisi kiri DATAR** (±265 cm), menempel ke dinding utama di bawah tritisan atap pelana (±275 cm).
- Genset baru 200 × 500 × 220 cm di atas pondasi 30 cm; genset existing 120 × 450 × 180 cm tetap.

## 🛠️ Menjalankan lokal

```bash
npm install
npm run dev            # http://localhost:5173/dev.html  (entry sumber)
npm run build          # hasil single-file: dist/dev.html
npm run build:pages    # build + regenerate index.html di root (yang dipakai GitHub Pages)
npm run preview
```

> Catatan struktur: file entry Vite adalah **`dev.html`**, sedangkan **`index.html` di root adalah
> hasil build** — jangan diedit manual, karena akan ditimpa setiap `npm run build:pages`.

### Build untuk domain sendiri

Secara default `base` diset ke `/Rumah-Genset-before-after-Design-3D/`. Aset di-inline, tapi untuk
root domain bisa dengan:

```bash
VITE_BASE=/ npm run build:pages
```

## 🚀 Deployment

Workflow: [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml)

| Job | Fungsi |
| --- | --- |
| `publish-html` | build + commit `index.html` ke `main` (dipakai mode “deploy from branch”) |
| `build` / `deploy` | `build:pages` → artifact `dist/` (berisi `index.html`) → deploy via Actions |

Karena `vite-plugin-singlefile` dipakai, hasil build berupa satu file HTML sehingga tidak ada
masalah path aset di subfolder GitHub Pages.

### Deploy ke Vercel

Konfigurasi [`vercel.json`](vercel.json) di root sudah menyiapkan pengaturan berikut agar `/` langsung
menyajikan `dist/index.html` (bukan `dist/dev.html`):

| Pengaturan | Nilai |
| --- | --- |
| Framework Preset | `Vite` |
| Install Command | `npm ci` |
| Build Command | `npm run build:pages` |
| Output Directory | `dist` |

Import repositori di [Vercel → Add New → Project](https://vercel.com/new/import?s=https://github.com/nihtlouw/Rumah-Genset-before-after-Design-3D),
lalu klik **Deploy** (pengaturan di atas otomatis dibaca dari `vercel.json`). Setiap push ke `main`
akan menghasilkan deployment produksi baru, dan setiap branch/PR mendapat URL preview otomatis.

### Mengunduh / mencetak PDF perusahaan

1. Pilih skenario **Before / After** di baris proyek, lalu buka **Dokumen PDF** lewat tombol **Buat PDF** di header
   (dari sub-mode Denah/Genset/APAR/Tampak otomatis memfokuskan lembar terkait) atau tekan `3`.
2. Isi kop perusahaan, nomor dokumen, revisi, serta nama penyusun/pemeriksa/penyetuju di **Pengesahan (opsional)**.
3. Pilih ukuran kertas (**A4 / A3** landscape), skala (disarankan **Otomatis (ISO)**),
   dan lembar yang dibutuhkan — misalnya preset **Paket K3** (`TL-01` + `K3-01` + `R-01`) atau **Semua** (6 lembar).
4. Periksa pratinjau vektor per halaman, lalu klik **Unduh PDF** (file `.pdf` vektor dari `jspdf`)
   atau ikon **cetak** (memakai lembar SVG yang sama persis; pada dialog browser matikan header/footer bawaan).
