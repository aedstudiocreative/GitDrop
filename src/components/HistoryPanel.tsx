import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderOpen,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatBytes } from '../lib/compression';
import { buildEmbedSnippets } from '../lib/snippets';
import type { UploadHistoryItem } from '../types';

interface HistoryPanelProps {
  history: UploadHistoryItem[];
  onPreview: (item: UploadHistoryItem) => void;
  onDeleteLocal: (id: string) => void;
  onDeleteRemoteAndLocal: (item: UploadHistoryItem) => Promise<void>;
  onGoToUpload: () => void;
  isOnline: boolean;
  hasToken: boolean;
}

type HistoryFilter = 'all' | 'encrypted' | 'compressed';

export const HistoryPanel: React.FC<HistoryPanelProps> = ({
  history,
  onPreview,
  onDeleteLocal,
  onDeleteRemoteAndLocal,
  onGoToUpload,
  isOnline,
  hasToken,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history.filter((item) => {
      if (filter === 'encrypted' && !item.encrypted) return false;
      if (filter === 'compressed' && !item.compressed) return false;
      if (!q) return true;
      return (
        item.originalName.toLowerCase().includes(q) ||
        item.uploadedName.toLowerCase().includes(q) ||
        item.repoPath.toLowerCase().includes(q) ||
        `${item.owner}/${item.repo}`.toLowerCase().includes(q) ||
        (item.sha256 && item.sha256.toLowerCase().includes(q))
      );
    });
  }, [history, search, filter]);

  const copyLink = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleExportHistoryJson = () => {
    const blob = new Blob([JSON.stringify(history, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gitdrop-riwayat-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleRemoteDelete = async (item: UploadHistoryItem) => {
    setDeletingId(item.id);
    setActionError(null);
    try {
      await onDeleteRemoteAndLocal(item);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menghapus file dari GitHub.');
    } finally {
      setDeletingId(null);
    }
  };

  const formatDate = (ts: number) =>
    new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Riwayat Unggahan
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Akses cepat link unduhan publik, salin snippet Markdown/cURL, verifikasi SHA-256, dan pratinjau isi file.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {history.length} total unggahan
          </span>
          {history.length > 0 && (
            <button
              type="button"
              onClick={handleExportHistoryJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" />
              Ekspor JSON
            </button>
          )}
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-[240px] flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama file, path, atau SHA-256..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-100"
          />
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
          {(
            [
              { id: 'all', label: 'Semua' },
              { id: 'encrypted', label: 'AES-256' },
              { id: 'compressed', label: 'Terkompresi' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {actionError && (
        <div className="rounded-lg border border-red-200 bg-red-50/70 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-400">
          {actionError}
        </div>
      )}

      {history.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-[#111827]">
          <FolderOpen className="h-10 w-10 text-slate-400" />
          <h2 className="mt-3 text-base font-medium text-slate-900 dark:text-slate-100">
            Belum ada riwayat unggahan
          </h2>
          <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
            File yang berhasil Anda unggah ke GitHub akan tercatat di sini beserta tautan unduhan publiknya.
          </p>
          <button
            type="button"
            onClick={onGoToUpload}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700"
          >
            <Upload className="h-4 w-4" />
            Unggah File Pertama
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-400">
          Tidak ada unggahan yang cocok dengan kata kunci atau filter Anda.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.map((item) => {
              const savedPct =
                item.compressed && item.originalSize > 0
                  ? Math.round(((item.originalSize - item.finalSize) / item.originalSize) * 100)
                  : 0;
              const snippets = buildEmbedSnippets(item);

              return (
                <div
                  key={item.id}
                  className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-slate-50/80 lg:flex-row lg:items-center lg:justify-between dark:hover:bg-slate-800/30"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                      <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {item.originalName}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      <span className="font-mono text-slate-600 dark:text-slate-300">
                        {item.owner}/{item.repo}/{item.repoPath}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {formatBytes(item.finalSize)}
                        {item.compressed && savedPct > 0 ? ` (hemat ${savedPct}%)` : ''}
                      </span>
                      {item.imageOptimized && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>WebP</span>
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
                            AES-256
                          </span>
                        </>
                      )}
                      {item.sha256 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => void copyLink(`sha-${item.id}`, item.sha256!)}
                            title="Salin hash SHA-256"
                            className="inline-flex items-center gap-1 font-mono hover:text-slate-800 dark:hover:text-slate-200"
                          >
                            <ShieldCheck className="h-3 w-3" />
                            {copiedId === `sha-${item.id}`
                              ? 'SHA-256 Tersalin'
                              : item.sha256.slice(0, 8)}
                          </button>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{formatDate(item.uploadedAt)}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => copyLink(`raw-${item.id}`, item.rawUrl)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      {copiedId === `raw-${item.id}` ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedId === `raw-${item.id}` ? 'Tersalin' : 'Raw URL'}
                    </button>

                    <button
                      type="button"
                      onClick={() => copyLink(`cdn-${item.id}`, item.cdnUrl)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      {copiedId === `cdn-${item.id}` ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedId === `cdn-${item.id}` ? 'Tersalin' : 'CDN'}
                    </button>

                    <button
                      type="button"
                      onClick={() => copyLink(`md-${item.id}`, snippets.markdown)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      {copiedId === `md-${item.id}` ? 'Tersalin' : 'MD'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onPreview(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Pratinjau
                    </button>

                    <a
                      href={item.blobUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Buka di GitHub"
                      className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-1.5 text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>

                    <button
                      type="button"
                      onClick={() => onDeleteLocal(item.id)}
                      title="Hapus dari riwayat lokal"
                      aria-label="Hapus dari riwayat lokal"
                      className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-1.5 text-slate-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:border-red-900/50 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>

                    {isOnline && hasToken && (
                      <button
                        type="button"
                        disabled={deletingId === item.id}
                        onClick={() => void handleRemoteDelete(item)}
                        title="Hapus dari GitHub & riwayat"
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-red-900/40 dark:text-red-400 dark:hover:bg-red-950/30"
                      >
                        {deletingId === item.id ? 'Menghapus...' : 'Hapus Repo'}
                      </button>
                    )}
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
