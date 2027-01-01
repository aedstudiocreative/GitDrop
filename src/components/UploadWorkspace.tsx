import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  Check,
  CloudUpload,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileArchive,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  WifiOff,
} from 'lucide-react';
import { formatBytes } from '../lib/compression';
import { scanFileForSecrets, type SecretFinding } from '../lib/security';
import { buildEmbedSnippets } from '../lib/snippets';
import type {
  CompressionFormat,
  GitHubConfig,
  StagedFile,
  UploadHistoryItem,
  UploadPreferences,
} from '../types';

interface UploadWorkspaceProps {
  config: GitHubConfig;
  prefs: UploadPreferences;
  isOnline: boolean;
  stagedFiles: StagedFile[];
  recentUploads: UploadHistoryItem[];
  passphrase: string;
  scanSecretsBeforeUpload?: boolean;
  onPassphraseChange: (val: string) => void;
  onUpdatePrefs: (next: UploadPreferences) => void;
  onAddFiles: (files: FileList | File[]) => void;
  onRemoveStaged: (id: string) => void;
  onClearStaged: () => void;
  onBundleStagedAsZip: () => Promise<void>;
  onUpdateStagedOptions: (
    id: string,
    patch: Partial<Pick<StagedFile, 'compressionFormat' | 'encrypt'>>
  ) => void;
  onUploadAll: () => Promise<void>;
  onUploadSingle: (id: string) => Promise<void>;
  onPreviewFile: (file: File) => void;
  onPreviewHistory: (item: UploadHistoryItem) => void;
  onOpenSettings: () => void;
}

export const UploadWorkspace: React.FC<UploadWorkspaceProps> = ({
  config,
  prefs,
  isOnline,
  stagedFiles,
  recentUploads,
  passphrase,
  scanSecretsBeforeUpload = true,
  onPassphraseChange,
  onUpdatePrefs,
  onAddFiles,
  onRemoveStaged,
  onClearStaged,
  onBundleStagedAsZip,
  onUpdateStagedOptions,
  onUploadAll,
  onUploadSingle,
  onPreviewFile,
  onPreviewHistory,
  onOpenSettings,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [isProcessingAll, setIsProcessingAll] = useState(false);
  const [isBundling, setIsBundling] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [secretFindings, setSecretFindings] = useState<Record<string, SecretFinding[]>>({});

  // Auto-hide passphrase after 15 seconds if shown
  useEffect(() => {
    if (!showPassphrase) return;
    const id = window.setTimeout(() => setShowPassphrase(false), 15000);
    return () => window.clearTimeout(id);
  }, [showPassphrase]);

  // Scan staged files for accidental API tokens, private keys, or .env files
  useEffect(() => {
    if (!scanSecretsBeforeUpload || stagedFiles.length === 0) {
      setSecretFindings({});
      return;
    }
    let cancelled = false;
    const runScan = async () => {
      const next: Record<string, SecretFinding[]> = {};
      for (const item of stagedFiles) {
        if (item.encrypt) continue;
        const found = await scanFileForSecrets(item.file);
        if (found.length > 0) {
          next[item.id] = found;
        }
      }
      if (!cancelled) setSecretFindings(next);
    };
    void runScan();
    return () => {
      cancelled = true;
    };
  }, [stagedFiles, scanSecretsBeforeUpload]);

  const isConfigComplete = Boolean(
    config.token.trim() && config.owner.trim() && config.repo.trim()
  );

  // Support Ctrl+V / Cmd+V file & screenshot paste
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const files = e.clipboardData?.files;
      if (files && files.length > 0) {
        onAddFiles(files);
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [onAddFiles]);

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        onAddFiles(e.dataTransfer.files);
      }
    },
    [onAddFiles]
  );

  const generateRandomPassphrase = () => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';
    const random = new Uint8Array(18);
    window.crypto.getRandomValues(random);
    const pwd = Array.from(random)
      .map((n) => alphabet[n % alphabet.length])
      .join('');
    onPassphraseChange(pwd);
    setShowPassphrase(true);
  };

  const handleBatchAction = async () => {
    setIsProcessingAll(true);
    try {
      await onUploadAll();
    } finally {
      setIsProcessingAll(false);
    }
  };

  const handleBundleClick = async () => {
    setIsBundling(true);
    try {
      await onBundleStagedAsZip();
    } finally {
      setIsBundling(false);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const anyNeedsPassphrase =
    prefs.encryptionEnabled || stagedFiles.some((f) => f.encrypt);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Unggah File ke GitHub
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Seret dan lepas file untuk mengoptimasi gambar, mengompresi, mengenkripsi AES-256 secara lokal, dan langsung memperoleh link unduhan publik.
          </p>
        </div>

        <div className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
          {isConfigComplete
            ? `${config.owner}/${config.repo} (${config.branch || 'main'})`
            : 'Repositori belum dikonfigurasi'}
        </div>
      </div>

      {/* Config Alert */}
      {!isConfigComplete && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50/70 px-5 py-4 dark:border-amber-900/50 dark:bg-amber-950/20">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <div className="text-sm">
              <p className="font-medium text-amber-900 dark:text-amber-200">
                Token &amp; Repositori GitHub belum diatur
              </p>
              <p className="mt-0.5 text-xs text-amber-700 dark:text-amber-400">
                Atur Token Akses GitHub terlebih dahulu untuk mengunggah langsung, atau simpan file ke antrean offline terlebih dahulu.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-100 whitespace-nowrap shrink-0 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-slate-800"
          >
            <Settings className="h-3.5 w-3.5" />
            Atur Token Sekarang
          </button>
        </div>
      )}

      {/* Drag & Drop Primary Focal Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        className={`group cursor-pointer rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors ${
          isDragging
            ? 'border-blue-500 bg-blue-50/60 dark:border-blue-400 dark:bg-blue-950/25'
            : 'border-slate-300 bg-white hover:border-slate-400 hover:bg-slate-50/70 dark:border-slate-700 dark:bg-[#111827] dark:hover:border-slate-600 dark:hover:bg-slate-900/60'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onAddFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-blue-600 transition-transform group-hover:scale-105 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400">
          <CloudUpload className="h-6 w-6" />
        </div>
        <p className="mt-4 text-base font-medium text-slate-900 dark:text-slate-100">
          Seret &amp; lepas file ke sini, atau klik untuk memilih
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Mendukung banyak file sekaligus · Tempel gambar via Ctrl+V · Jatuhkan file <code className="font-mono">.enc</code> untuk dekripsi &amp; pratinjau
        </p>
      </div>

      {/* Processing Pipeline Options (Image Optimizer + Compression + AES-256 Encryption) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Image Optimization Card */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ImageIcon className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Optimasi Gambar
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Konversi WebP, ubah dimensi, dan hapus metadata EXIF/GPS secara lokal.
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={prefs.imageOptimizeEnabled}
              onClick={() =>
                onUpdatePrefs({
                  ...prefs,
                  imageOptimizeEnabled: !prefs.imageOptimizeEnabled,
                })
              }
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                prefs.imageOptimizeEnabled ? 'bg-blue-600' : 'bg-slate-200 dark:bg-slate-700'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  prefs.imageOptimizeEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {prefs.imageOptimizeEnabled && (
            <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2 text-xs">
                <label htmlFor="img-dim" className="text-slate-600 dark:text-slate-400">
                  Maks. Dimensi
                </label>
                <select
                  id="img-dim"
                  value={prefs.imageMaxDimension}
                  onChange={(e) =>
                    onUpdatePrefs({ ...prefs, imageMaxDimension: Number(e.target.value) })
                  }
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <option value={0}>Asli</option>
                  <option value={1920}>1920px (HD)</option>
                  <option value={1280}>1280px (Web)</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-600 tabular-nums dark:text-slate-400">
                  Kualitas ({Math.round(prefs.imageQuality * 100)}%)
                </span>
                <input
                  type="range"
                  min={60}
                  max={95}
                  step={5}
                  value={Math.round(prefs.imageQuality * 100)}
                  onChange={(e) =>
                    onUpdatePrefs({ ...prefs, imageQuality: Number(e.target.value) / 100 })
                  }
                  className="w-28 accent-blue-600"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <input
                  type="checkbox"
                  checked={prefs.imageConvertWebp}
                  onChange={(e) =>
                    onUpdatePrefs({ ...prefs, imageConvertWebp: e.target.checked })
                  }
                  className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Konversi otomatis ke WebP</span>
              </label>
            </div>
          )}
        </div>

        {/* Compression Card */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Archive className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Kompresi File Otomatis
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Perkecil ukuran file secara lokal sebelum diunggah ke repositori.
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={prefs.compressionEnabled}
              onClick={() =>
                onUpdatePrefs({
                  ...prefs,
                  compressionEnabled: !prefs.compressionEnabled,
                })
              }
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                prefs.compressionEnabled ? 'bg-blue-600' : 'bg-slate-200 dark:bg-slate-700'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  prefs.compressionEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {prefs.compressionEnabled && (
            <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-900">
                {(['gzip', 'zip'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => onUpdatePrefs({ ...prefs, compressionFormat: fmt })}
                    className={`flex-1 rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      prefs.compressionFormat === fmt
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {fmt === 'gzip' ? 'Gzip (.gz)' : 'ZIP (.zip)'}
                  </button>
                ))}
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <input
                  type="checkbox"
                  checked={prefs.skipIfLarger}
                  onChange={(e) =>
                    onUpdatePrefs({ ...prefs, skipIfLarger: e.target.checked })
                  }
                  className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Lewati jika tidak menyusut</span>
              </label>
            </div>
          )}
        </div>

        {/* AES-256 Local Encryption Card */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Enkripsi Lokal AES-256
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Enkripsi AES-256-GCM + PBKDF2-SHA256 sebelum dikirim ke GitHub.
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={prefs.encryptionEnabled}
              onClick={() =>
                onUpdatePrefs({
                  ...prefs,
                  encryptionEnabled: !prefs.encryptionEnabled,
                })
              }
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                prefs.encryptionEnabled ? 'bg-blue-600' : 'bg-slate-200 dark:bg-slate-700'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  prefs.encryptionEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {anyNeedsPassphrase && (
            <div className="mt-4 space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="aes-passphrase"
                  className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Sandi Enkripsi
                </label>
                <button
                  type="button"
                  onClick={generateRandomPassphrase}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
                >
                  <RefreshCw className="h-3 w-3" />
                  Acak
                </button>
              </div>
              <div className="relative">
                <input
                  id="aes-passphrase"
                  type={showPassphrase ? 'text' : 'password'}
                  value={passphrase}
                  onChange={(e) => onPassphraseChange(e.target.value)}
                  placeholder="Minimal 4 karakter..."
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pr-9 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => setShowPassphrase((v) => !v)}
                  aria-label={showPassphrase ? 'Sembunyikan sandi' : 'Lihat sandi'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  {showPassphrase ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Staged Files Queue */}
      {stagedFiles.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <div className="text-sm font-medium text-slate-900 tabular-nums dark:text-slate-100">
              {stagedFiles.length} file siap diproses
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {stagedFiles.length >= 2 && (
                <button
                  type="button"
                  onClick={() => void handleBundleClick()}
                  disabled={isBundling || isProcessingAll}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  {isBundling ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileArchive className="h-3.5 w-3.5" />
                  )}
                  Gabung Jadi 1 ZIP
                </button>
              )}

              <button
                type="button"
                onClick={onClearStaged}
                disabled={isProcessingAll}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Bersihkan
              </button>
              <button
                type="button"
                onClick={() => void handleBatchAction()}
                disabled={isProcessingAll}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isProcessingAll ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Memproses...
                  </>
                ) : isOnline ? (
                  <>
                    <Upload className="h-3.5 w-3.5" />
                    Unggah Semua ({stagedFiles.length})
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3.5 w-3.5" />
                    Simpan ke Antrean Offline ({stagedFiles.length})
                  </>
                )}
              </button>
            </div>
          </div>

          {Object.keys(secretFindings).length > 0 && (
            <div className="flex flex-col gap-3 border-b border-amber-200 bg-amber-50/80 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-amber-900/50 dark:bg-amber-950/30">
              <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <div>
                  <p className="font-semibold">
                    Terdeteksi {Object.keys(secretFindings).length} file berpotensi berisi token / kunci sensitif
                  </p>
                  <p className="mt-0.5 text-amber-800 dark:text-amber-300">
                    {Object.entries(secretFindings)
                      .map(([, list]) => `${list[0].fileName} (${list.map((x) => x.label).join(', ')})`)
                      .join(' · ')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  for (const id of Object.keys(secretFindings)) {
                    onUpdateStagedOptions(id, { encrypt: true });
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 whitespace-nowrap shrink-0 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-amber-950/50"
              >
                <Lock className="h-3.5 w-3.5" />
                Enkripsi File Sensitif
              </button>
            </div>
          )}

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {stagedFiles.map((item) => {
              const isEncFile = item.originalName.toLowerCase().endsWith('.enc');
              return (
                <div
                  key={item.id}
                  className="flex flex-col gap-3 px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                      <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {item.originalName}
                      </span>
                      {item.status === 'processing' || item.status === 'uploading' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          {item.status === 'processing' ? 'Memproses...' : 'Mengunggah...'}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      <span>{formatBytes(item.size)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.mimeType || 'application/octet-stream'}</span>
                      {item.errorMessage && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-red-600 dark:text-red-400">{item.errorMessage}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      aria-label="Format kompresi"
                      value={item.compressionFormat}
                      onChange={(e) =>
                        onUpdateStagedOptions(item.id, {
                          compressionFormat: e.target.value as CompressionFormat,
                        })
                      }
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <option value="none">Tanpa Kompresi</option>
                      <option value="gzip">Gzip (.gz)</option>
                      <option value="zip">ZIP (.zip)</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => onUpdateStagedOptions(item.id, { encrypt: !item.encrypt })}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        item.encrypt
                          ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      <Lock className="h-3 w-3" />
                      {item.encrypt ? 'AES-256 Aktif' : 'Enkripsi'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onPreviewFile(item.file)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {isEncFile ? 'Dekripsi & Pratinjau' : 'Pratinjau'}
                    </button>

                    <button
                      type="button"
                      onClick={() => void onUploadSingle(item.id)}
                      disabled={item.status === 'processing' || item.status === 'uploading'}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 dark:bg-blue-600 dark:hover:bg-blue-700"
                    >
                      {isOnline ? 'Unggah' : 'Antrekan'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onRemoveStaged(item.id)}
                      aria-label="Hapus dari daftar"
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:bg-slate-50 hover:text-red-600 dark:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Latest Public Links Created in Session */}
      {recentUploads.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
          <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Link Unduhan Publik Terbaru
            </h2>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {recentUploads.slice(0, 5).map((item) => {
              const snippets = buildEmbedSnippets(item);
              return (
                <div key={item.id} className="space-y-3 px-5 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {item.uploadedName}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        <span>
                          {formatBytes(item.originalSize)} → {formatBytes(item.finalSize)}
                        </span>
                        {item.imageOptimized && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>WebP/EXIF Clean</span>
                          </>
                        )}
                        {item.compressed && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{item.compressionFormat.toUpperCase()}</span>
                          </>
                        )}
                        {item.encrypted && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-blue-600 dark:text-blue-400">
                              AES-256-GCM
                            </span>
                          </>
                        )}
                        {item.sha256 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <button
                              type="button"
                              onClick={() => void handleCopy(`sha-${item.id}`, item.sha256!)}
                              title="Salin hash integritas SHA-256 penuh"
                              className="inline-flex items-center gap-1 font-mono hover:text-slate-800 dark:hover:text-slate-200"
                            >
                              <ShieldCheck className="h-3 w-3" />
                              {copiedKey === `sha-${item.id}`
                                ? 'SHA-256 Tersalin'
                                : `SHA-256: ${item.sha256.slice(0, 10)}…`}
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopy(`md-${item.id}`, snippets.markdown)}
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {copiedKey === `md-${item.id}` ? 'Markdown Tersalin' : 'Markdown'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopy(`html-${item.id}`, snippets.html)}
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {copiedKey === `html-${item.id}` ? 'HTML Tersalin' : 'HTML'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopy(`curl-${item.id}`, snippets.curl)}
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {copiedKey === `curl-${item.id}` ? 'cURL Tersalin' : 'cURL'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onPreviewHistory(item)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Pratinjau
                      </button>
                      <a
                        href={item.blobUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        GitHub
                      </a>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
                      <div className="min-w-0 flex-1">
                        <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Direct Raw Download
                        </span>
                        <span className="block truncate font-mono text-xs text-slate-800 dark:text-slate-200">
                          {item.rawUrl}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopy(`raw-${item.id}`, item.rawUrl)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        {copiedKey === `raw-${item.id}` ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            Tersalin
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Salin
                          </>
                        )}
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
                      <div className="min-w-0 flex-1">
                        <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          jsDelivr CDN Publik
                        </span>
                        <span className="block truncate font-mono text-xs text-slate-800 dark:text-slate-200">
                          {item.cdnUrl}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopy(`cdn-${item.id}`, item.cdnUrl)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        {copiedKey === `cdn-${item.id}` ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            Tersalin
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Salin
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
