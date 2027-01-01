import React, { useState } from 'react';
import {
  CheckCircle2,
  EyeOff,
  KeyRound,
  Lock,
  Shield,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { hashPin, verifyPin } from '../lib/security';
import type { SecuritySettings } from '../types';

interface SecuritySettingsSectionProps {
  security: SecuritySettings;
  onUpdateSecurity: (next: SecuritySettings) => void;
  onClearToken: () => void;
  onLockNow: () => void;
}

interface ToggleRowProps {
  title: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ title, description, checked, onToggle }) => (
  <div className="flex items-start justify-between gap-4 py-3.5">
    <div className="min-w-0">
      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{title}</p>
      <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        {description}
      </p>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={title}
      onClick={onToggle}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
        checked ? 'bg-blue-600' : 'bg-slate-200 dark:bg-slate-700'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  </div>
);

export const SecuritySettingsSection: React.FC<SecuritySettingsSectionProps> = ({
  security,
  onUpdateSecurity,
  onClearToken,
  onLockNow,
}) => {
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinNotice, setPinNotice] = useState<string | null>(null);
  const [confirmClearToken, setConfirmClearToken] = useState(false);

  const toggleField = (
    key: keyof Pick<
      SecuritySettings,
      | 'blockCopyCut'
      | 'blockPasteText'
      | 'blockContextMenu'
      | 'blockDragAssets'
      | 'blockInspectShortcuts'
      | 'blockPrint'
      | 'blurOnWindowLeave'
      | 'scanSecretsBeforeUpload'
      | 'sessionOnlyToken'
    >
  ) => {
    onUpdateSecurity({ ...security, [key]: !security[key] });
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    setPinNotice(null);

    if (!/^\d{4,8}$/.test(newPin)) {
      setPinError('PIN baru harus terdiri dari 4 sampai 8 digit angka.');
      return;
    }
    if (newPin !== confirmPin) {
      setPinError('Konfirmasi PIN tidak sama.');
      return;
    }

    setPinBusy(true);
    try {
      if (security.pinEnabled) {
        const ok = await verifyPin(currentPin, security.pinHash, security.pinSalt);
        if (!ok) {
          setPinError('PIN saat ini salah.');
          return;
        }
      }
      const { hash, salt } = await hashPin(newPin);
      onUpdateSecurity({
        ...security,
        pinEnabled: true,
        pinHash: hash,
        pinSalt: salt,
      });
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setPinNotice('PIN keamanan berhasil diaktifkan.');
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Gagal menyimpan PIN.');
    } finally {
      setPinBusy(false);
    }
  };

  const handleDisablePin = async () => {
    setPinError(null);
    setPinNotice(null);
    if (!currentPin.trim()) {
      setPinError('Masukkan PIN saat ini untuk menonaktifkan kunci.');
      return;
    }
    setPinBusy(true);
    try {
      const ok = await verifyPin(currentPin, security.pinHash, security.pinSalt);
      if (!ok) {
        setPinError('PIN saat ini salah.');
        return;
      }
      onUpdateSecurity({
        ...security,
        pinEnabled: false,
        pinHash: '',
        pinSalt: '',
      });
      setCurrentPin('');
      setPinNotice('Kunci PIN berhasil dinonaktifkan.');
    } finally {
      setPinBusy(false);
    }
  };

  const activeCount = [
    security.blockCopyCut,
    security.blockPasteText,
    security.blockContextMenu,
    security.blockDragAssets,
    security.blockInspectShortcuts,
    security.blockPrint,
    security.blurOnWindowLeave,
    security.scanSecretsBeforeUpload,
    security.sessionOnlyToken,
    security.pinEnabled,
  ].filter(Boolean).length;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div className="flex items-start gap-3">
          <Shield className="mt-0.5 h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" />
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Perlindungan Aplikasi
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {activeCount} dari 10 lapisan perlindungan aktif di perangkat ini
            </p>
          </div>
        </div>
        {security.pinEnabled && (
          <button
            type="button"
            onClick={onLockNow}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Lock className="h-3.5 w-3.5" />
            Kunci Sekarang
          </button>
        )}
      </div>

      {/* Protection Toggles */}
      <div className="divide-y divide-slate-200 dark:divide-slate-800">
        <ToggleRow
          title="Blokir Salin, Potong &amp; Seleksi Teks"
          description="Mencegah seleksi teks dan pintasan Ctrl+C / Ctrl+X pada antarmuka. Kolom input dan tombol salin resmi tetap berfungsi."
          checked={security.blockCopyCut}
          onToggle={() => toggleField('blockCopyCut')}
        />
        <ToggleRow
          title="Batasi Tempel (Paste) Teks di Luar Kolom Input"
          description="Memblokir penempelan teks sembarangan di luar kolom input. Tempel gambar atau file (Ctrl+V) di halaman Unggah tetap diizinkan."
          checked={security.blockPasteText}
          onToggle={() => toggleField('blockPasteText')}
        />
        <ToggleRow
          title="Blokir Klik Kanan (Menu Konteks)"
          description="Menonaktifkan menu klik kanan di area antarmuka selain kolom teks."
          checked={security.blockContextMenu}
          onToggle={() => toggleField('blockContextMenu')}
        />
        <ToggleRow
          title="Blokir Seret (Drag) Gambar &amp; Tautan"
          description="Mencegah gambar dan tautan diseret keluar dari jendela aplikasi."
          checked={security.blockDragAssets}
          onToggle={() => toggleField('blockDragAssets')}
        />
        <ToggleRow
          title="Blokir Pintasan Inspeksi &amp; Simpan Halaman"
          description="Memblokir F12, Ctrl+Shift+I/J/C, Ctrl+U (lihat sumber), dan Ctrl+S (simpan halaman)."
          checked={security.blockInspectShortcuts}
          onToggle={() => toggleField('blockInspectShortcuts')}
        />
        <ToggleRow
          title="Lindungi dari Cetak / Simpan PDF"
          description="Memblokir Ctrl+P dan menyembunyikan isi aplikasi saat mode cetak dibuka."
          checked={security.blockPrint}
          onToggle={() => toggleField('blockPrint')}
        />
        <ToggleRow
          title="Kaburkan Layar Saat Pindah Tab / Jendela"
          description="Menampilkan lapisan privasi blur otomatis ketika tab atau aplikasi tidak sedang aktif."
          checked={security.blurOnWindowLeave}
          onToggle={() => toggleField('blurOnWindowLeave')}
        />
        <ToggleRow
          title="Pemindai Rahasia Sebelum Unggah"
          description="Memperingatkan jika file yang akan diunggah menyerupai .env, private key, atau berisi token API (mencegah kebocoran ke GitHub)."
          checked={security.scanSecretsBeforeUpload}
          onToggle={() => toggleField('scanSecretsBeforeUpload')}
        />
        <ToggleRow
          title="Simpan Token Hanya Selama Sesi Ini"
          description="Menyimpan token GitHub di memori sesi (sessionStorage) agar otomatis terhapus saat tab atau browser ditutup."
          checked={security.sessionOnlyToken}
          onToggle={() => toggleField('sessionOnlyToken')}
        />
      </div>

      {/* PIN Lock Configuration */}
      <div className="mt-5 border-t border-slate-200 pt-5 dark:border-slate-800">
        <div className="flex items-start gap-2.5">
          <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Kunci PIN Lokal &amp; Auto-Lock
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              PIN dienkripsi menggunakan PBKDF2-SHA256 dengan salt acak dan tidak pernah disimpan sebagai teks biasa.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSavePin(e)} className="mt-4 space-y-3">
          {security.pinEnabled && (
            <div className="max-w-xs">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                PIN Saat Ini
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                autoComplete="off"
                spellCheck={false}
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                placeholder="••••"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {security.pinEnabled ? 'PIN Baru (4–8 digit)' : 'Atur PIN (4–8 digit)'}
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                autoComplete="off"
                spellCheck={false}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                placeholder="1234"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Konfirmasi PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                autoComplete="off"
                spellCheck={false}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                placeholder="1234"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Kunci Otomatis
              </label>
              <select
                value={security.autoLockMinutes}
                onChange={(e) =>
                  onUpdateSecurity({
                    ...security,
                    autoLockMinutes: Number(e.target.value),
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value={1}>Setelah 1 menit idle</option>
                <option value={5}>Setelah 5 menit idle</option>
                <option value={15}>Setelah 15 menit idle</option>
                <option value={30}>Setelah 30 menit idle</option>
                <option value={0}>Manual saja</option>
              </select>
            </div>
          </div>

          {pinError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50/70 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-400">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{pinError}</span>
            </div>
          )}

          {pinNotice && (
            <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>{pinNotice}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={pinBusy || !newPin}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Lock className="h-3.5 w-3.5" />
              {security.pinEnabled ? 'Perbarui PIN' : 'Aktifkan Kunci PIN'}
            </button>

            {security.pinEnabled && (
              <button
                type="button"
                disabled={pinBusy}
                onClick={() => void handleDisablePin()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <EyeOff className="h-3.5 w-3.5" />
                Nonaktifkan PIN
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Emergency Token Wipe */}
      <div className="mt-5 border-t border-slate-200 pt-5 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Hapus Token Tersimpan
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Segera bersihkan Personal Access Token dari localStorage dan sessionStorage perangkat ini.
            </p>
          </div>
          {!confirmClearToken ? (
            <button
              type="button"
              onClick={() => setConfirmClearToken(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 whitespace-nowrap shrink-0 dark:border-red-900/40 dark:bg-slate-800 dark:text-red-400 dark:hover:bg-red-950/30"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Hapus Token
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearToken(false)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmClearToken(false);
                  onClearToken();
                }}
                className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
              >
                Ya, Hapus Sekarang
              </button>
            </div>
          )}
        </div>
      </div>

      <p className="mt-5 border-t border-slate-200 pt-4 text-[11px] leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
        Catatan jujur: perlindungan browser (anti salin, klik kanan, dan pintasan inspeksi) mencegah penyalinan tidak sengaja serta penyalahgunaan umum oleh pengguna biasa, sementara keamanan inti tetap dijaga oleh enkripsi AES-256-GCM, hash PIN PBKDF2-SHA256, pemindai rahasia, dan izin token GitHub minimal.
      </p>
    </div>
  );
};
