import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileCode,
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  Lock,
  Music,
  Unlock,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { decompressPayload, formatBytes } from '../lib/compression';
import { decryptDataAes256, isGitDropEncrypted } from '../lib/crypto';
import { fetchGitHubFileBytes } from '../lib/github';
import { getCachedFilePayload } from '../lib/storage';
import type { CompressionFormat, GitHubConfig, QueuedUploadItem, UploadHistoryItem } from '../types';

export type PreviewTarget =
  | { kind: 'file'; file: File }
  | { kind: 'history'; item: UploadHistoryItem }
  | { kind: 'queued'; item: QueuedUploadItem };

interface FilePreviewModalProps {
  target: PreviewTarget | null;
  config: GitHubConfig;
  isOnline: boolean;
  onClose: () => void;
}

function guessMimeFromName(name: string, fallback = 'application/octet-stream'): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.json')) return 'application/json';
  if (lower.endsWith('.md')) return 'text/markdown';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'text/html';
  if (
    lower.endsWith('.txt') ||
    lower.endsWith('.ts') ||
    lower.endsWith('.tsx') ||
    lower.endsWith('.js') ||
    lower.endsWith('.jsx') ||
    lower.endsWith('.css') ||
    lower.endsWith('.xml') ||
    lower.endsWith('.yaml') ||
    lower.endsWith('.yml') ||
    lower.endsWith('.log') ||
    lower.endsWith('.py') ||
    lower.endsWith('.go') ||
    lower.endsWith('.rs') ||
    lower.endsWith('.sh') ||
    lower.endsWith('.env')
  ) {
    return 'text/plain';
  }
  return fallback;
}

function isTextMime(mime: string, name: string): boolean {
  if (mime.startsWith('text/') || mime === 'application/json' || mime === 'application/xml') {
    return true;
  }
  const guessed = guessMimeFromName(name);
  return guessed.startsWith('text/') || guessed === 'application/json';
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({
  target,
  config,
  isOnline,
  onClose,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rawBytes, setRawBytes] = useState<Uint8Array | null>(null);
  const [displayBytes, setDisplayBytes] = useState<Uint8Array | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [displayMime, setDisplayMime] = useState('application/octet-stream');
  const [needsPassphrase, setNeedsPassphrase] = useState(false);
  const [passphrase, setPassphrase] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [decrypting, setDecrypting] = useState(false);
  const [decryptError, setDecryptError] = useState<string | null>(null);
  const [decryptedDone, setDecryptedDone] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [prettyJson, setPrettyJson] = useState(true);

  useEffect(() => {
    if (!target) return;

    let cancelled = false;
    setLoading(true);
    setError(null);
    setRawBytes(null);
    setDisplayBytes(null);
    setNeedsPassphrase(false);
    setPassphrase('');
    setDecryptError(null);
    setDecryptedDone(false);
    setZoomed(false);

    async function loadBytes() {
      try {
        let bytes: Uint8Array;
        let name: string;
        let mime: string;
        let compressionFormat: CompressionFormat = 'none';
        let compressed = false;

        if (target!.kind === 'file') {
          bytes = new Uint8Array(await target!.file.arrayBuffer());
          name = target!.file.name;
          mime = target!.file.type || guessMimeFromName(name);
          if (name.toLowerCase().endsWith('.gz')) {
            compressed = true;
            compressionFormat = 'gzip';
          } else if (name.toLowerCase().endsWith('.zip')) {
            compressed = true;
            compressionFormat = 'zip';
          }
        } else if (target!.kind === 'queued') {
          bytes = new Uint8Array(target!.item.payload);
          name = target!.item.originalName;
          mime = target!.item.mimeType || guessMimeFromName(name);
          compressed = target!.item.compressed;
          compressionFormat = target!.item.compressionFormat;
        } else {
          const hist = target!.item;
          name = hist.originalName;
          mime = hist.mimeType || guessMimeFromName(name);
          compressed = hist.compressed;
          compressionFormat = hist.compressionFormat;

          const cached = await getCachedFilePayload(hist.id);
          if (cached) {
            bytes = new Uint8Array(cached);
          } else {
            if (!isOnline) {
              throw new Error(
                'File tidak ada di cache lokal dan perangkat sedang dalam mode offline.'
              );
            }
            bytes = await fetchGitHubFileBytes({
              rawUrl: hist.rawUrl,
              token: config.token,
              owner: hist.owner,
              repo: hist.repo,
              branch: hist.branch,
              repoPath: hist.repoPath,
            });
          }
        }

        if (cancelled) return;
        setRawBytes(bytes);

        if (isGitDropEncrypted(bytes)) {
          setDisplayName(name);
          setDisplayMime(mime);
          setNeedsPassphrase(true);
          setLoading(false);
          return;
        }

        if (compressed && compressionFormat !== 'none') {
          const decompressed = decompressPayload(bytes, compressionFormat, name);
          const resolvedName = decompressed.extractedName || name;
          setDisplayBytes(decompressed.data);
          setDisplayName(resolvedName);
          setDisplayMime(guessMimeFromName(resolvedName, mime));
        } else {
          setDisplayBytes(bytes);
          setDisplayName(name);
          setDisplayMime(mime);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Gagal memuat pratinjau file.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadBytes();
    return () => {
      cancelled = true;
    };
  }, [target, config.token, isOnline]);

  const handleDecrypt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawBytes || !passphrase) return;
    setDecrypting(true);
    setDecryptError(null);
    try {
      const { data, meta } = await decryptDataAes256(rawBytes, passphrase);
      let finalBytes = data;
      let finalName = meta.name;

      if (meta.compressionFormat && meta.compressionFormat !== 'none') {
        const decompressed = decompressPayload(data, meta.compressionFormat, meta.name);
        finalBytes = decompressed.data;
        finalName = decompressed.extractedName || meta.name;
      }

      setDisplayBytes(finalBytes);
      setDisplayName(finalName);
      setDisplayMime(meta.mimeType || guessMimeFromName(finalName));
      setNeedsPassphrase(false);
      setDecryptedDone(true);
    } catch (err) {
      setDecryptError(err instanceof Error ? err.message : 'Gagal mendekripsi file.');
    } finally {
      setDecrypting(false);
    }
  };

  const blobUrl = useMemo(() => {
    if (!displayBytes) return null;
    const blob = new Blob([displayBytes.slice().buffer], { type: displayMime });
    return URL.createObjectURL(blob);
  }, [displayBytes, displayMime]);

  useEffect(() => {
    return () => {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [blobUrl]);

  const textPreview = useMemo(() => {
    if (!displayBytes || !isTextMime(displayMime, displayName)) return null;
    // Limit text rendering to 512 KB for smooth browser performance
    const truncated = displayBytes.byteLength > 512 * 1024;
    const slice = truncated ? displayBytes.subarray(0, 512 * 1024) : displayBytes;
    let decoded = new TextDecoder('utf-8', { fatal: false }).decode(slice);
    if (
      prettyJson &&
      (displayMime === 'application/json' || displayName.toLowerCase().endsWith('.json'))
    ) {
      try {
        decoded = JSON.stringify(JSON.parse(decoded), null, 2);
      } catch {
        // Keep raw text if invalid JSON
      }
    }
    return { text: decoded, truncated };
  }, [displayBytes, displayMime, displayName, prettyJson]);

  const handleDownloadDecrypted = () => {
    if (!blobUrl) return;
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = displayName || 'file';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleCopyText = async () => {
    if (!textPreview) return;
    await navigator.clipboard.writeText(textPreview.text);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 1800);
  };

  if (!target) return null;

  const isImage = displayMime.startsWith('image/');
  const isPdf = displayMime === 'application/pdf' || displayName.toLowerCase().endsWith('.pdf');
  const isAudio = displayMime.startsWith('audio/');
  const isVideo = displayMime.startsWith('video/');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Pratinjau File"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#111827]">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              {isImage ? (
                <ImageIcon className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
              ) : isAudio ? (
                <Music className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
              ) : isVideo ? (
                <Film className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
              ) : textPreview ? (
                <FileCode className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
              ) : (
                <FileText className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
              )}
              <h2 className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">
                {displayName || 'Memuat pratinjau...'}
              </h2>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              <span>{displayBytes ? formatBytes(displayBytes.byteLength) : '—'}</span>
              <span aria-hidden="true">·</span>
              <span>{displayMime}</span>
              {decryptedDone && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                    <Unlock className="h-3 w-3" />
                    Terenkripsi AES-256 (Terbuka)
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {displayBytes && blobUrl && (
              <button
                type="button"
                onClick={handleDownloadDecrypted}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5" />
                Unduh File
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau"
              className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto p-5">
          {loading && (
            <div className="flex min-h-[280px] flex-col items-center justify-center gap-3 text-sm text-slate-500 dark:text-slate-400">
              <Loader2 className="h-6 w-6 animate-spin text-blue-600 dark:text-blue-400" />
              <span>Memuat isi file...</span>
            </div>
          )}

          {!loading && error && (
            <div className="flex min-h-[240px] flex-col items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50/70 p-6 text-center dark:border-red-900/50 dark:bg-red-950/20">
              <p className="text-sm font-medium text-red-700 dark:text-red-400">{error}</p>
            </div>
          )}

          {!loading && !error && needsPassphrase && (
            <div className="mx-auto my-8 max-w-md rounded-xl border border-slate-200 bg-slate-50 p-6 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="flex items-center gap-2.5 text-slate-900 dark:text-slate-100">
                <Lock className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <h3 className="text-base font-semibold">File Terenkripsi AES-256-GCM</h3>
              </div>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                Masukkan kata sandi enkripsi lokal untuk membuka dan menampilkan pratinjau file secara aman di browser Anda.
              </p>

              <form onSubmit={handleDecrypt} className="mt-4 space-y-3">
                <div className="relative">
                  <input
                    type={showPassphrase ? 'text' : 'password'}
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder="Kata sandi dekripsi..."
                    autoFocus
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-10 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassphrase((v) => !v)}
                    aria-label={showPassphrase ? 'Sembunyikan sandi' : 'Lihat sandi'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showPassphrase ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                {decryptError && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400">
                    {decryptError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={decrypting || !passphrase}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {decrypting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Mendekripsi...
                    </>
                  ) : (
                    <>
                      <Unlock className="h-4 w-4" />
                      Dekripsi &amp; Pratinjau
                    </>
                  )}
                </button>
              </form>
            </div>
          )}

          {!loading && !error && !needsPassphrase && displayBytes && blobUrl && (
            <>
              {isImage && (
                <div className="space-y-3">
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setZoomed((z) => !z)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      {zoomed ? <ZoomOut className="h-3.5 w-3.5" /> : <ZoomIn className="h-3.5 w-3.5" />}
                      {zoomed ? 'Sesuaikan Layar' : 'Ukuran Penuh'}
                    </button>
                  </div>
                  <div className="preview-checkerboard flex max-h-[60vh] items-center justify-center overflow-auto rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                    <img
                      src={blobUrl}
                      alt={displayName}
                      referrerPolicy="no-referrer"
                      className={
                        zoomed
                          ? 'max-w-none'
                          : 'max-h-[54vh] max-w-full rounded object-contain'
                      }
                    />
                  </div>
                </div>
              )}

              {textPreview && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      {textPreview.text.split('\n').length} baris
                      {textPreview.truncated ? ' (ditampilkan 512 KB pertama)' : ''}
                    </span>
                    <div className="flex items-center gap-2">
                      {(displayMime === 'application/json' ||
                        displayName.toLowerCase().endsWith('.json')) && (
                        <button
                          type="button"
                          onClick={() => setPrettyJson((v) => !v)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          {prettyJson ? 'Teks Mentah' : 'Rapikan JSON'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleCopyText}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        {copiedText ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            Disalin
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Salin Isi
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  <pre className="max-h-[58vh] overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                    <code>{textPreview.text}</code>
                  </pre>
                </div>
              )}

              {isPdf && (
                <iframe
                  src={blobUrl}
                  title={displayName}
                  referrerPolicy="no-referrer"
                  className="h-[62vh] w-full rounded-lg border border-slate-200 dark:border-slate-800"
                />
              )}

              {isAudio && (
                <div className="flex min-h-[180px] flex-col items-center justify-center gap-4 rounded-lg border border-slate-200 bg-slate-50 p-8 dark:border-slate-800 dark:bg-slate-950">
                  <Music className="h-10 w-10 text-blue-600 dark:text-blue-400" />
                  <audio controls src={blobUrl} className="w-full max-w-md" />
                </div>
              )}

              {isVideo && (
                <div className="overflow-hidden rounded-lg border border-slate-200 bg-black dark:border-slate-800">
                  <video controls src={blobUrl} className="max-h-[60vh] w-full" />
                </div>
              )}

              {!isImage && !textPreview && !isPdf && !isAudio && !isVideo && (
                <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-8 text-center dark:border-slate-800 dark:bg-slate-950">
                  <FileText className="h-10 w-10 text-slate-400" />
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      Pratinjau langsung tidak tersedia untuk format biner ini
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Gunakan tombol Unduh File di kanan atas untuk membuka file di perangkat Anda.
                    </p>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
