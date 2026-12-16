import React from 'react';
import {
  AlertCircle,
  Clock,
  Eye,
  Loader2,
  RefreshCw,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { formatBytes } from '../lib/compression';
import type { QueuedUploadItem } from '../types';

interface OfflineQueuePanelProps {
  queue: QueuedUploadItem[];
  isOnline: boolean;
  isSyncing: boolean;
  onSyncAll: () => void;
  onPreview: (item: QueuedUploadItem) => void;
  onRemoveItem: (id: string) => void;
}

export const OfflineQueuePanel: React.FC<OfflineQueuePanelProps> = ({
  queue,
  isOnline,
  isSyncing,
  onSyncAll,
  onPreview,
  onRemoveItem,
}) => {
  const formatTime = (ts: number) =>
    new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Antrean Offline &amp; Sinkronisasi
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            File yang ditambahkan saat offline disimpan secara lokal di IndexedDB dan akan disinkronkan otomatis saat internet kembali terhubung.
          </p>
        </div>

        <button
          type="button"
          onClick={onSyncAll}
          disabled={!isOnline || isSyncing || queue.length === 0}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {isSyncing ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
          {isSyncing ? 'Menyinkronkan...' : 'Sinkronkan Sekarang'}
        </button>
      </div>

      {!isOnline && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-300">
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">Mode Offline Aktif</p>
            <p className="mt-0.5 text-xs opacity-90">
              Anda tetap dapat menambahkan, mengompresi, mengenkripsi AES-256, dan mempratinjau file. Sinkronisasi ke GitHub akan berjalan otomatis begitu koneksi pulih.
            </p>
          </div>
        </div>
      )}

      {queue.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-[#111827]">
          <Clock className="h-10 w-10 text-slate-400" />
          <h2 className="mt-3 text-base font-medium text-slate-900 dark:text-slate-100">
            Antrean offline kosong
          </h2>
          <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
            Semua file telah tersinkronisasi, atau belum ada file yang dijadwalkan saat offline.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {queue.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.originalName}
                    </span>
                    {item.status === 'syncing' && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Mengunggah...
                      </span>
                    )}
                    {item.status === 'failed' && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-red-600 dark:text-red-400">
                        <AlertCircle className="h-3 w-3" />
                        Gagal sinkron
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    <span className="font-mono">
                      {item.owner && item.repo
                        ? `${item.owner}/${item.repo}/${item.basePath ? `${item.basePath}/` : ''}${item.targetName}`
                        : item.targetName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatBytes(item.finalSize)}</span>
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
                    <span aria-hidden="true">·</span>
                    <span>Ditambahkan {formatTime(item.createdAt)}</span>
                  </div>

                  {item.errorMessage && (
                    <p className="text-xs text-red-600 dark:text-red-400">{item.errorMessage}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onPreview(item)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Pratinjau
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveItem(item.id)}
                    aria-label="Hapus dari antrean"
                    className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:border-red-900/50 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
