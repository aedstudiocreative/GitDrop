import React from 'react';
import { BookOpen, Info, Lock, ShieldCheck, Upload } from 'lucide-react';
import {
  CURRENT_BUILD,
  formatBuildDate,
  type BuildMetadata,
  type LatestReleaseInfo,
  type UpdaterPreferences,
} from '../lib/updater';
import { UpdateSettingsSection } from './UpdateSettingsSection';

interface InfoActionProps {
  onGoToUpload: () => void;
  onGoToSettings: () => void;
}

export interface AboutUpdaterProps {
  currentBuild: BuildMetadata;
  prefs: UpdaterPreferences;
  checking: boolean;
  updating: boolean;
  latestBuild: BuildMetadata | null;
  latestRelease: LatestReleaseInfo | null;
  updateAvailable: boolean;
  releaseAvailable: boolean;
  lastCheckedAt: number | null;
  error: string | null;
  onUpdatePrefs: (next: UpdaterPreferences) => void;
  onCheckNow: () => Promise<void>;
  onApplyUpdate: () => Promise<void>;
}

interface AboutPanelProps extends InfoActionProps {
  isOnline: boolean;
  updater: AboutUpdaterProps;
}

export const AboutPanel: React.FC<AboutPanelProps> = ({ onGoToUpload, isOnline, updater }) => {
  const features = [
    {
      title: 'Unggah Drag-and-Drop & Link Publik Instan',
      desc: 'Unggah banyak file sekaligus atau tempel langsung dari clipboard untuk mendapatkan tautan Raw GitHub, jsDelivr CDN, Markdown, HTML, dan perintah cURL.',
    },
    {
      title: 'Manajer Repositori, Branch & Editor File',
      desc: 'Buat repositori baru (akun pribadi atau organisasi), ubah deskripsi dan visibilitas, kelola branch, jelajahi folder, serta buat atau edit file teks seperti README.md dan index.html langsung dari aplikasi.',
    },
    {
      title: 'Terminal / CLI Berbasis GitHub API',
      desc: 'Jalankan perintah cepat seperti whoami, repos, use, repo-create, branches, ls, cat, touch, rm, pages status, history, queue, sync, hash SHA-256, dan base64 langsung dari console browser lengkap dengan riwayat panah atas/bawah dan Tab autocomplete.',
    },
    {
      title: 'GitHub ZIP Deployer',
      desc: 'Ekstrak arsip .zip langsung di browser dan kirim seluruh struktur folder ke repositori GitHub dalam satu commit atomik.',
    },
    {
      title: 'GitHub Pages Deployer',
      desc: 'Publikasikan website statis atau hasil build (HTML/CSS/JS, folder dist/build, maupun arsip .zip) langsung ke GitHub Pages dari browser lengkap dengan branch gh-pages atau /docs, .nojekyll, fallback SPA 404.html, custom domain CNAME, dan pemantauan status build.',
    },
    {
      title: 'Enkripsi Lokal AES-256-GCM & Hash SHA-256',
      desc: 'Amankan file sensitif di browser dengan derivasi kunci PBKDF2-SHA256 sebelum dikirim ke repositori, lengkap dengan verifikasi integritas SHA-256.',
    },
    {
      title: 'Kompresi Otomatis & Optimasi Gambar',
      desc: 'Perkecil ukuran payload dengan Gzip/ZIP serta konversi gambar ke WebP, ubah dimensi, dan hapus metadata EXIF/GPS secara lokal.',
    },
    {
      title: 'Pratinjau Langsung & Mode Offline Otomatis',
      desc: 'Pratinjau gambar, kode, PDF, audio, video, hingga dekripsi file .enc langsung di aplikasi, serta antrean IndexedDB yang tersinkronisasi otomatis saat kembali online.',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Tentang Aplikasi
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Mengenal GitDrop dan arsitektur pemrosesan sisi kliennya.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-start gap-3">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" />
          <div className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              GitDrop — Pengunggah File, ZIP &amp; Pages Deployer GitHub
            </h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              GitDrop adalah utilitas web ringan yang dirancang oleh Aed Studio Creative untuk mempermudah pengembang, desainer, dan penulis teknis mengunggah aset maupun mempublikasikan situs statis ke repositori dan GitHub Pages secara aman tanpa server perantara.
            </p>
          </div>
        </div>

        <div className="mt-6 divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {features.map((item) => (
            <div key={item.title} className="py-4 first:pt-4 last:pb-0">
              <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {item.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {item.desc}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5 dark:border-slate-800">
          <button
            type="button"
            onClick={onGoToUpload}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700"
          >
            <Upload className="h-3.5 w-3.5" />
            Mulai Unggah File
          </button>
          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            v{CURRENT_BUILD.version} · {CURRENT_BUILD.commitSha} · {formatBuildDate(CURRENT_BUILD.builtAt)}
          </span>
        </div>
      </div>

      {/* Automatic Latest Build & APK Release Updater */}
      <UpdateSettingsSection
        currentBuild={updater.currentBuild}
        prefs={updater.prefs}
        checking={updater.checking}
        updating={updater.updating}
        isOnline={isOnline}
        latestBuild={updater.latestBuild}
        latestRelease={updater.latestRelease}
        updateAvailable={updater.updateAvailable}
        releaseAvailable={updater.releaseAvailable}
        lastCheckedAt={updater.lastCheckedAt}
        error={updater.error}
        onUpdatePrefs={updater.onUpdatePrefs}
        onCheckNow={updater.onCheckNow}
        onApplyUpdate={updater.onApplyUpdate}
      />
    </div>
  );
};

export const PrivacyPanel: React.FC = () => {
  const policies = [
    {
      title: '1. Pemrosesan 100% Lokal di Browser',
      body: 'Seluruh proses kompresi (Gzip/ZIP), optimasi gambar, penghapusan metadata EXIF, penghitungan hash SHA-256, dan enkripsi/dekripsi AES-256-GCM berjalan sepenuhnya di perangkat Anda menggunakan Web Crypto API dan HTML5 Canvas. File mentah Anda tidak pernah dikirim ke server pihak ketiga selain repositori GitHub tujuan Anda.',
    },
    {
      title: '2. Penyimpanan Token Akses & Riwayat',
      body: 'GitHub Personal Access Token (PAT), konfigurasi repositori, preferensi tema, dan riwayat unggahan hanya disimpan di localStorage browser Anda. Payload file untuk antrean offline dan cache pratinjau disimpan di IndexedDB lokal perangkat Anda.',
    },
    {
      title: '3. Koneksi Langsung ke API GitHub',
      body: 'Aplikasi berkomunikasi langsung dari browser ke endpoint resmi GitHub (api.github.com) menggunakan token yang Anda masukkan sendiri. Tidak ada backend perantara yang mencatat, membaca, atau meneruskan kredensial Anda.',
    },
    {
      title: '4. Keamanan Sandi Enkripsi AES-256',
      body: 'Kata sandi yang Anda gunakan untuk enkripsi AES-256-GCM tidak pernah disimpan ke localStorage maupun IndexedDB. Pastikan Anda mencatat kata sandi tersebut karena file .enc tidak dapat didekripsi tanpa kata sandi yang tepat.',
    },
    {
      title: '5. Kendali Penuh atas Data Lokal',
      body: 'Anda dapat menghapus riwayat unggahan, membatalkan antrean offline, menghapus file dari repositori GitHub, serta membersihkan seluruh cache pratinjau lokal kapan saja melalui menu Pengaturan Token.',
    },
    {
      title: '6. Perlindungan Aktif Aplikasi (Salin-Tempel, PIN & Pemindai Rahasia)',
      body: 'GitDrop dilengkapi proteksi anti salin/potong/seleksi teks di luar kolom input, pembatasan klik kanan dan seret aset, blokir pintasan inspeksi/cetak, kabur layar otomatis saat pindah tab, kunci PIN lokal berbasis hash PBKDF2-SHA256, mode token khusus sesi, sensor token otomatis di Terminal, serta pemindai file sensitif (.env, private key, token API) sebelum unggah. Semua opsi dapat disesuaikan di Pengaturan Token.',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Kebijakan &amp; Privasi
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Bagaimana data, token akses, dan file Anda ditangani di dalam GitDrop.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-start gap-3 pb-5 border-b border-slate-200 dark:border-slate-800">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Prinsip Zero-Server &amp; Privasi Lokal
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Kredensial dan berkas Anda tetap berada di bawah kendali penuh perangkat dan akun GitHub Anda.
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {policies.map((item) => (
            <div key={item.title} className="py-4 last:pb-0">
              <h3 className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
                <Lock className="h-3.5 w-3.5 text-slate-400" />
                {item.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {item.body}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const GuidePanel: React.FC<InfoActionProps> = ({ onGoToUpload, onGoToSettings }) => {
  const steps = [
    {
      num: '01.',
      title: 'Siapkan Token Akses & Repositori GitHub',
      desc: 'Buka menu Pengaturan Token, masukkan GitHub Personal Access Token (Classic PAT: repo, tambah workflow untuk file .github/workflows/ & delete_repo untuk hapus repo; atau Fine-grained PAT: Contents, Pages, Workflows, dan Administration sesuai kebutuhan). Gunakan tombol Verifikasi Koneksi untuk memastikan akses tulis aktif.',
    },
    {
      num: '02.',
      title: 'Buat & Kelola Repositori di Menu Repositori',
      desc: 'Buka menu Repositori untuk membuat repositori baru (Publik atau Privat, lengkap dengan README, .gitignore, dan lisensi), mengedit deskripsi/visibilitas, membuat atau menghapus branch, serta menjelajahi dan mengedit file teks secara langsung.',
    },
    {
      num: '03.',
      title: 'Unggah File dengan Drag-and-Drop atau Tempel',
      desc: 'Masuk ke menu Unggah File, seret file ke area unggah atau tempel gambar dengan Ctrl+V. Atur opsi Optimasi Gambar (WebP/EXIF clean), Kompresi Otomatis (Gzip/ZIP), serta Enkripsi Lokal AES-256 jika diperlukan. Untuk banyak file sekaligus, Anda juga dapat menekan Gabung Jadi 1 ZIP.',
    },
    {
      num: '04.',
      title: 'Deploy Paket Proyek via GitHub ZIP Deployer',
      desc: 'Buka menu ZIP Deployer untuk mengunggah file .zip berisi banyak file dan folder. Pilih mode deploy (Gabung / Timpa, Sinkron Folder, atau Ganti Semua Branch), periksa daftar file (termasuk opsi melepas centang .github/workflows/), lalu tekan Push ke GitHub.',
    },
    {
      num: '05.',
      title: 'Publikasikan Website via GitHub Pages Deployer',
      desc: 'Buka menu Pages Deployer untuk menerbitkan situs statis langsung ke GitHub Pages. Pilih atau jatuhkan file .zip, folder hasil build (seperti dist atau build), maupun file HTML/CSS/JS statis. Atur target branch (gh-pages pada root / atau branch utama pada /docs), aktifkan opsi .nojekyll, fallback SPA 404.html, dan custom domain CNAME bila diperlukan, lalu klik Deploy ke GitHub Pages.',
    },
    {
      num: '06.',
      title: 'Salin Link Publik, Pratinjau & Mode Offline',
      desc: 'Salin Direct Raw URL, jsDelivr CDN, Markdown, HTML, cURL, atau hash SHA-256, dan klik Pratinjau untuk melihat/mendekripsi file .enc. Aktifkan sakelar Mode Offline di pojok kanan atas untuk menjadwalkan unggahan ke IndexedDB yang otomatis tersinkronisasi saat kembali online.',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Cara Penggunaan
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Panduan lengkap dari konfigurasi token, deploy ZIP &amp; Pages, hingga sinkronisasi offline.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center gap-2.5 pb-4 border-b border-slate-200 dark:border-slate-800">
          <BookOpen className="h-5 w-5 text-blue-600 dark:text-blue-400" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Alur Kerja 6 Langkah
          </h2>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {steps.map((step) => (
            <div key={step.num} className="flex gap-4 py-4 last:pb-0">
              <span className="font-mono text-sm font-semibold text-blue-600 tabular-nums shrink-0 dark:text-blue-400">
                {step.num}
              </span>
              <div>
                <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {step.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {step.desc}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-slate-200 pt-5 dark:border-slate-800">
          <button
            type="button"
            onClick={onGoToSettings}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Buka Pengaturan Token
          </button>
          <button
            type="button"
            onClick={onGoToUpload}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
          >
            Buka Halaman Unggah
          </button>
        </div>
      </div>
    </div>
  );
};
