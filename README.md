# GitDrop — Pengunggah File, ZIP & Pages Deployer GitHub

**GitDrop** adalah aplikasi web progresif (PWA) sekaligus aplikasi Android (Capacitor) yang beroperasi **100% di sisi klien (zero-server)** untuk mengunggah file, mengekstrak & push arsip `.zip`, serta menerbitkan website statis ke **GitHub Pages** langsung dari browser tanpa backend perantara.

Dikembangkan oleh **Aed Studio Creative**.

---

## Fitur Utama

### 1. Unggah File Drag-and-Drop & Clipboard (`Ctrl+V`)
- Unggah banyak file sekaligus atau tempel gambar langsung dari clipboard.
- Otomatis menghasilkan tautan publik **Direct Raw GitHub**, **jsDelivr CDN**, cuplikan **Markdown**, **HTML**, perintah **cURL**, serta checksum integritas **SHA-256**.
- Fitur **Gabung Jadi 1 ZIP** untuk membundel beberapa file staged menjadi satu arsip sebelum dikirim.

### 2. Manajer Repositori, Branch & Editor File
- Buat repositori baru langsung dari browser (akun pribadi maupun organisasi) dengan pilihan visibilitas Publik/Privat, `README.md`, template `.gitignore`, dan lisensi.
- Edit deskripsi, homepage URL, visibilitas, status arsip, hingga hapus repositori permanen dengan konfirmasi nama lengkap.
- Kelola branch (buat branch baru dari commit mana saja, ganti branch aktif, hapus branch non-default).
- Penjelajah file repositori dengan fitur buat/edit file teks inline (`README.md`, `index.html`, dll.), salin link Raw/CDN, dan hapus file.

### 3. GitHub ZIP Deployer
- Ekstrak file `.zip` langsung di browser menggunakan `fflate` tanpa mengunggah arsip mentah ke server pihak ketiga.
- Pratinjau struktur folder, deteksi otomatis file `.github/workflows/`, dan filter file sebelum commit.
- Mendukung mode deploy **Gabung / Timpa**, **Sinkron Folder**, atau **Ganti Semua Branch** dalam satu commit Git atomik via GitHub Git Data API.

### 4. GitHub Pages Deployer
- Publikasikan website statis atau hasil build (`dist/`, `build/`, file `.zip`, maupun berkas HTML/CSS/JS) langsung ke **GitHub Pages**.
- Deteksi status GitHub Pages dan build terbaru secara langsung (`queued`, `building`, `built`, `errored`) serta tombol **Nonaktifkan Pages**.
- Konfigurasi fleksibel:
  - Target sumber **`gh-pages` (root `/`)** atau **branch utama (`/docs`)**, termasuk pembuatan otomatis orphan branch `gh-pages` bila belum ada.
  - Opsi otomatis menyertakan `.nojekyll` (agar file/folder berawalan `_` tidak diabaikan).
  - Opsi fallback **SPA `404.html`** (menyalin `index.html` ke `404.html` untuk routing aplikasi React/Vue/Vite).
  - Dukungan **Custom Domain (`CNAME`)** dan penegakan HTTPS.

### 5. Pemrosesan Lokal Aman (Kompresi, Optimasi Gambar & Enkripsi)
- **Optimasi Gambar**: Ubah ukuran maksimal dimensi, konversi ke **WebP**, dan hapus metadata **EXIF/GPS** secara lokal melalui HTML5 Canvas.
- **Kompresi Otomatis**: Kompres payload dengan **Gzip** atau **ZIP** (otomatis dilewati bila ukuran hasil lebih besar dari file asli).
- **Enkripsi Lokal AES-256-GCM**: Lindungi file sensitif sebelum diunggah dengan derivasi kunci **PBKDF2-SHA256** (250.000 iterasi) menggunakan Web Crypto API. Kata sandi tidak pernah disimpan di perangkat.

### 6. Pratinjau File & Dekripsi In-App
- Pratinjau gambar (dengan zoom & latar checkerboard), teks/kode/JSON, PDF, audio, video, serta isi arsip langsung di aplikasi.
- Mendukung dekripsi file `.enc` secara lokal dengan memasukkan kata sandi yang sesuai.

### 7. Mode Offline, Antrean IndexedDB & PWA
- Sakelar **Mode Offline** di bilah atas memungkinkan Anda tetap memproses dan menjadwalkan unggahan ke antrean lokal (**IndexedDB**).
- Sinkronisasi otomatis berjalan saat koneksi internet kembali aktif.
- Dapat diinstal sebagai **PWA** dengan dukungan Service Worker dan tema **Terang / Gelap**.

### 8. Terminal / CLI (GitDrop Command Console)
- Console perintah cepat berbasis **GitHub REST API** dan utilitas lokal browser (`help`, `status`, `whoami`, `repos`, `use`, `repo-create`, `branches`, `ls`, `cat`, `touch`, `rm`, `raw`, `cdn`, `pages`, `history`, `queue`, `sync`, `hash`, `base64`, `theme`, `offline`).
- Mendukung riwayat panah atas/bawah, *Tab autocomplete*, serta tombol perintah cepat yang nyaman di desktop maupun mobile/APK. *(Bukan shell OS — tidak menjalankan `npm install`, `node`, atau `python`.)*

### 9. Dukungan Build Android APK (Capacitor)
- Siap dikompilasi menjadi aplikasi Android (`.apk`) melalui **GitHub Actions** (`.github/workflows/build-apk.yml`).
- Dilengkapi ikon adaptif & splash screen berbasis `public/icon.svg` serta dialog konfirmasi keluar saat tombol Back Android ditekan.

---

## Kebutuhan Izin Token GitHub (PAT)

Agar seluruh fitur berjalan lancar, pastikan **GitHub Personal Access Token** Anda memiliki izin berikut:

- **Classic Personal Access Token**:
  - `repo` (akses penuh baca/tulis file, branch, buat repositori, dan GitHub Pages)
  - `workflow` *(opsional — diperlukan jika men-deploy file di `.github/workflows/`)*
  - `delete_repo` *(opsional — diperlukan jika ingin menghapus repositori dari menu Repositori)*
- **Fine-grained Personal Access Token**:
  - **Repository permissions**:
    - `Contents`: **Read and write**
    - `Pages`: **Read and write** *(diperlukan untuk menu Pages Deployer)*
    - `Workflows`: **Read and write** *(opsional — jika push file `.github/workflows/`)*
    - `Administration`: **Read and write** *(opsional — untuk membuat, mengedit, atau menghapus repositori)*
    - `Metadata`: **Read-only**

> **Catatan**: Untuk tautan `raw.githubusercontent.com` dan `cdn.jsdelivr.net` yang dapat diakses publik tanpa autentikasi, gunakan repositori berstatus **Public**.

---

## Cara Penggunaan Singkat

1. **Pengaturan Token**: Masukkan Personal Access Token, nama Pemilik (`owner`), Repositori (`repo`), Branch, dan Folder tujuan, lalu tekan **Verifikasi Koneksi**.
2. **Unggah File**: Seret file atau tempel gambar (`Ctrl+V`), atur kompresi/optimasi gambar/enkripsi AES-256 bila diperlukan, lalu klik **Unggah**.
3. **ZIP Deployer**: Pilih file `.zip`, tinjau daftar file yang diekstrak, pilih mode sinkronisasi branch, lalu klik **Push ke GitHub**.
4. **Pages Deployer**: Pilih/jatuhkan arsip `.zip`, folder hasil build (`dist`/`build`), atau file HTML/CSS/JS; atur branch (`gh-pages` atau `/docs`), `.nojekyll`, `404.html`, dan `CNAME`; lalu klik **Deploy ke GitHub Pages** dan pantau status build hingga URL aktif.
5. **Riwayat & Antrean Offline**: Kelola tautan publik dari tab **Riwayat Unggahan** atau jadwalkan unggahan saat offline melalui tab **Antrean Offline**.

---

## Pengembangan Lokal

### Prasyarat
- **Node.js** `>= 22` (disarankan **Node.js 24** bila membangun proyek Capacitor Android)
- **npm** atau **bun**

### Instalasi & Menjalankan Dev Server

```bash
npm install --legacy-peer-deps
npm run dev
```

Aplikasi akan berjalan di `http://localhost:3000`.

### Perintah Tersedia

| Perintah | Keterangan |
| :--- | :--- |
| `npm run dev` | Menjalankan server pengembangan Vite pada port `3000` |
| `npm run build` | Membangun bundle produksi ke direktori `dist/` |
| `npm run preview` | Mempratinjau hasil build produksi secara lokal |
| `npm run lint` | Menjalankan pengecekan tipe TypeScript (`tsc --noEmit`) |

---

## Deploy ke Vercel

Proyek ini sudah dilengkapi berkas `vercel.json` untuk SPA routing, header Service Worker (`sw.js`), dan `manifest.webmanifest`.

1. Hubungkan repositori ke [Vercel](https://vercel.com), atau jalankan `vercel` melalui CLI.
2. Pengaturan build otomatis terdeteksi:
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. Tidak ada environment variable wajib yang harus diisi karena aplikasi berjalan murni di sisi klien.

---

## Deploy ke GitHub Pages (Otomatis via Actions)

Proyek ini sudah dilengkapi konfigurasi subpath relatif (`vite.config.ts`, `manifest.webmanifest`, `sw.js`, `public/.nojekyll`), serta workflow otomatis `.github/workflows/deploy-pages.yml` yang otomatis membuat fallback SPA `404.html`.

1. Buka repositori Anda di GitHub → masuk ke **Settings → Pages**.
2. Pada bagian **Build and deployment → Source**, pilih **GitHub Actions**.
3. Setiap kali ada *push* ke branch `main`/`master` (atau dijalankan manual lewat tab **Actions → Deploy to GitHub Pages → Run workflow**), GitDrop akan otomatis dibangun dan dipublikasikan ke alamat GitHub Pages Anda.

> **Catatan**: Pada akun GitHub Free, GitHub Pages hanya tersedia untuk repositori berstatus **Public**.

---

## Build Android APK Otomatis (GitHub Actions)

Workflow `.github/workflows/build-apk.yml` akan otomatis membangun **Debug APK** (dan **Signed Release APK** bila secrets dikonfigurasi) setiap kali ada push ke branch `main`/`master`, tag `v*`, atau dijalankan manual lewat tab **Actions**.

### Konfigurasi Signed Release APK (Opsional)
Tambahkan secrets berikut di **Repository Settings → Secrets and variables → Actions** pada GitHub Anda (jangan pernah menulis password langsung di dalam kode atau YAML):

- `ANDROID_KEYSTORE_BASE64`: Isi berkas `.keystore` yang di-encode Base64 *(opsional jika ingin memakai keystore khusus yang sudah ada; jika dikosongkan namun password diisi, workflow akan membuat keystore sementara sesuai konfigurasi)*.
- `ANDROID_KEYSTORE_PASSWORD`: Kata sandi keystore.
- `ANDROID_KEY_ALIAS`: Alias key pada keystore.
- `ANDROID_KEY_PASSWORD`: Kata sandi key alias.

Hasil APK dapat diunduh pada bagian **Artifacts** di halaman workflow run GitHub Actions, atau otomatis dilampirkan ke **GitHub Releases** saat mendorong tag versi (misalnya `v1.0.0`).

---

## Privasi & Keamanan

- **Zero-Server**: Tidak ada backend yang menerima atau menyimpan file maupun token Anda.
- **Penyimpanan Lokal**: Token dan riwayat disimpan di `localStorage`; cache pratinjau dan antrean offline disimpan di `IndexedDB` perangkat Anda.
- **Koneksi Langsung**: Permintaan hanya dikirim langsung dari browser ke `https://api.github.com`.

---

Copyright © 2026 | **Aed Studio Creative**
