import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  FileArchive,
  FileText,
  FolderGit2,
  Loader2,
  Rocket,
  Search,
  Settings,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { formatBytes } from '../lib/compression';
import {
  deployUnpackedZipToGitHub,
  isWorkflowPath,
  unpackZipFile,
  type UnpackedZipEntry,
  type ZipDeployMode,
  type ZipDeployProgress,
  type ZipDeployResult,
} from '../lib/zipDeployer';
import type { GitHubConfig } from '../types';

interface ZipDeployerPanelProps {
  config: GitHubConfig;
  isOnline: boolean;
  onPreviewFile: (file: File) => void;
  onOpenSettings: () => void;
}

export const ZipDeployerPanel: React.FC<ZipDeployerPanelProps> = ({
  config,
  isOnline,
  onPreviewFile,
  onOpenSettings,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [zipFile, setZipFile] = useState<File | null>(null);
  const [entries, setEntries] = useState<UnpackedZipEntry[]>([]);
  const [commonRootFolder, setCommonRootFolder] = useState<string | null>(null);
  const [ignoredJunkCount, setIgnoredJunkCount] = useState(0);

  const [stripRootFolder, setStripRootFolder] = useState(true);
  const [ignoreJunk, setIgnoreJunk] = useState(true);
  const [targetFolder, setTargetFolder] = useState('');
  const [branchOverride, setBranchOverride] = useState(config.branch || 'main');
  const [commitMessage, setCommitMessage] = useState('');
  const [deployMode, setDeployMode] = useState<ZipDeployMode>('merge');
  const [searchQuery, setSearchQuery] = useState('');

  const [unpacking, setUnpacking] = useState(false);
  const [unpackError, setUnpackError] = useState<string | null>(null);

  const [deploying, setDeploying] = useState(false);
  const [progress, setProgress] = useState<ZipDeployProgress | null>(null);
  const [deployError, setDeployError] = useState<string | null>(null);
  const [deployResult, setDeployResult] = useState<ZipDeployResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const isConfigComplete = Boolean(
    config.token.trim() && config.owner.trim() && config.repo.trim()
  );

  // Sync branch override whenever the active repository or branch changes
  useEffect(() => {
    setBranchOverride(config.branch || 'main');
  }, [config.owner, config.repo, config.branch]);

  const loadZipFile = useCallback(
    async (file: File, nextIgnoreJunk: boolean, nextStripRoot: boolean) => {
      if (!file.name.toLowerCase().endsWith('.zip') && file.type !== 'application/zip') {
        setUnpackError('Pilih file arsip berformat .zip yang valid.');
        return;
      }

      setUnpacking(true);
      setUnpackError(null);
      setDeployError(null);
      setDeployResult(null);

      try {
        const res = await unpackZipFile(file, {
          ignoreJunk: nextIgnoreJunk,
          stripRootFolder: nextStripRoot,
        });
        setZipFile(file);
        setEntries(res.entries);
        setCommonRootFolder(res.hasCommonRootFolder);
        setIgnoredJunkCount(res.ignoredJunkCount);
        setCommitMessage((prev) =>
          prev ? prev : `chore: deploy ${file.name} via GitDrop ZIP Deployer`
        );
      } catch (err) {
        setUnpackError(
          err instanceof Error ? err.message : 'Gagal mengekstrak arsip ZIP di browser.'
        );
        setEntries([]);
      } finally {
        setUnpacking(false);
      }
    },
    []
  );

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);
      const dropped = e.dataTransfer.files?.[0];
      if (dropped) {
        void loadZipFile(dropped, ignoreJunk, stripRootFolder);
      }
    },
    [ignoreJunk, loadZipFile, stripRootFolder]
  );

  const handleToggleOption = async (nextIgnoreJunk: boolean, nextStripRoot: boolean) => {
    setIgnoreJunk(nextIgnoreJunk);
    setStripRootFolder(nextStripRoot);
    if (zipFile) {
      await loadZipFile(zipFile, nextIgnoreJunk, nextStripRoot);
    }
  };

  const toggleEntrySelected = (id: string) => {
    setEntries((prev) =>
      prev.map((e) => (e.id === id ? { ...e, selected: !e.selected } : e))
    );
  };

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) => e.cleanPath.toLowerCase().includes(q));
  }, [entries, searchQuery]);

  const selectedEntries = useMemo(() => entries.filter((e) => e.selected), [entries]);
  const totalSelectedBytes = useMemo(
    () => selectedEntries.reduce((sum, e) => sum + e.size, 0),
    [selectedEntries]
  );

  const selectedWorkflowEntries = useMemo(() => {
    const prefix = targetFolder.trim().replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/');
    return selectedEntries.filter((e) =>
      isWorkflowPath(prefix ? `${prefix}/${e.cleanPath}` : e.cleanPath)
    );
  }, [selectedEntries, targetFolder]);

  const handleUncheckWorkflows = () => {
    const prefix = targetFolder.trim().replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/');
    setEntries((prev) =>
      prev.map((e) =>
        isWorkflowPath(prefix ? `${prefix}/${e.cleanPath}` : e.cleanPath)
          ? { ...e, selected: false }
          : e
      )
    );
  };

  const allFilteredSelected =
    filteredEntries.length > 0 && filteredEntries.every((e) => e.selected);

  const handleToggleAllFiltered = () => {
    const targetIds = new Set(filteredEntries.map((e) => e.id));
    const nextVal = !allFilteredSelected;
    setEntries((prev) =>
      prev.map((e) => (targetIds.has(e.id) ? { ...e, selected: nextVal } : e))
    );
  };

  const handlePreviewEntry = (entry: UnpackedZipEntry) => {
    const copy = new Uint8Array(entry.bytes.byteLength);
    copy.set(entry.bytes);
    const virtualFile = new File([copy.buffer], entry.name);
    onPreviewFile(virtualFile);
  };

  const handleDeploy = async () => {
    if (!isOnline || !isConfigComplete || selectedEntries.length === 0) return;
    setDeploying(true);
    setDeployError(null);
    setDeployResult(null);
    setProgress({
      phase: 'preparing',
      completed: 0,
      total: selectedEntries.length,
      message: 'Menyiapkan proses deploy...',
    });

    try {
      const effectiveConfig: GitHubConfig = {
        ...config,
        branch: branchOverride.trim() || config.branch || 'main',
      };
      const result = await deployUnpackedZipToGitHub({
        config: effectiveConfig,
        entries,
        targetFolder,
        commitMessage,
        mode: deployMode,
        onProgress: setProgress,
      });
      setDeployResult(result);
    } catch (err) {
      setDeployError(err instanceof Error ? err.message : 'Gagal melakukan deploy ZIP ke GitHub.');
    } finally {
      setDeploying(false);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const resetZip = () => {
    setZipFile(null);
    setEntries([]);
    setCommonRootFolder(null);
    setIgnoredJunkCount(0);
    setUnpackError(null);
    setDeployError(null);
    setDeployResult(null);
    setProgress(null);
    setCommitMessage('');
  };

  const cleanTargetPrefix = targetFolder
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .replace(/\/{2,}/g, '/');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            GitHub ZIP Deployer
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Unpack and push a ZIP file directly to your repository, right from the browser — dalam satu commit atomik.
          </p>
        </div>

        <div className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
          {isConfigComplete
            ? `${config.owner}/${config.repo} (${branchOverride || config.branch || 'main'})`
            : 'Repositori belum dikonfigurasi'}
        </div>
      </div>

      {!isConfigComplete && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50/70 px-5 py-4 dark:border-amber-900/50 dark:bg-amber-950/20">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <div className="text-sm">
              <p className="font-medium text-amber-900 dark:text-amber-200">
                Token &amp; Repositori GitHub belum diatur
              </p>
              <p className="mt-0.5 text-xs text-amber-700 dark:text-amber-400">
                Masukkan Personal Access Token dan repositori tujuan sebelum melakukan deploy ZIP.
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

      {!isOnline && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-300">
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">Koneksi Internet Diperlukan</p>
            <p className="mt-0.5 text-xs opacity-90">
              Anda tetap dapat mengekstrak dan mempratinjau isi arsip ZIP secara lokal, namun proses push ke GitHub memerlukan mode online.
            </p>
          </div>
        </div>
      )}

      {/* Dropzone for ZIP File */}
      {!zipFile ? (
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
            accept=".zip,application/zip"
            className="hidden"
            onChange={(e) => {
              const selected = e.target.files?.[0];
              if (selected) {
                void loadZipFile(selected, ignoreJunk, stripRootFolder);
                e.target.value = '';
              }
            }}
          />
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-blue-600 transition-transform group-hover:scale-105 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400">
            {unpacking ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <FileArchive className="h-6 w-6" />
            )}
          </div>
          <p className="mt-4 text-base font-medium text-slate-900 dark:text-slate-100">
            {unpacking
              ? 'Mengekstrak arsip ZIP...'
              : 'Seret & lepas file .zip ke sini, atau klik untuk memilih'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Seluruh struktur folder diekstrak di browser lalu di-push ke repositori GitHub dalam satu commit.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Selected Archive Summary + Options */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div className="flex items-center gap-3 min-w-0">
                <FileArchive className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {zipFile.name}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    Ukuran ZIP {formatBytes(zipFile.size)} · {entries.length} file diekstrak ({formatBytes(totalSelectedBytes)} terpilih)
                    {ignoredJunkCount > 0 ? ` · ${ignoredJunkCount} file sistem diabaikan` : ''}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={resetZip}
                disabled={deploying}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Ganti File ZIP
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label
                  htmlFor="zip-target-folder"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Folder Tujuan di Repo (opsional)
                </label>
                <input
                  id="zip-target-folder"
                  type="text"
                  value={targetFolder}
                  onChange={(e) => setTargetFolder(e.target.value)}
                  placeholder="Kosongkan untuk root (/)"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="zip-branch"
                  className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  <FolderGit2 className="h-3.5 w-3.5" />
                  Branch Tujuan
                </label>
                <input
                  id="zip-branch"
                  type="text"
                  value={branchOverride}
                  onChange={(e) => setBranchOverride(e.target.value)}
                  placeholder="main"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="zip-commit-msg"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Pesan Commit
                </label>
                <input
                  id="zip-commit-msg"
                  type="text"
                  value={commitMessage}
                  onChange={(e) => setCommitMessage(e.target.value)}
                  placeholder="chore: deploy ZIP via GitDrop"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={stripRootFolder}
                    disabled={!commonRootFolder || deploying}
                    onChange={(e) => void handleToggleOption(ignoreJunk, e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 disabled:opacity-40"
                  />
                  <span>
                    Lepas folder akar tunggal
                    {commonRootFolder ? ` (${commonRootFolder}/)` : ''}
                  </span>
                </label>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={ignoreJunk}
                    disabled={deploying}
                    onChange={(e) => void handleToggleOption(e.target.checked, stripRootFolder)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Abaikan __MACOSX &amp; .DS_Store</span>
                </label>
              </div>

              <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-900">
                {(
                  [
                    { id: 'merge', label: 'Gabung / Timpa' },
                    { id: 'replace-folder', label: 'Sinkron Folder' },
                    { id: 'replace-all', label: 'Ganti Semua Branch' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={deploying}
                    onClick={() => setDeployMode(m.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      deployMode === m.id
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              {deployMode === 'merge' &&
                'Mode Gabung: Menambahkan atau menimpa file yang ada di repositori tanpa menghapus file lain.'}
              {deployMode === 'replace-folder' &&
                (cleanTargetPrefix
                  ? `Mode Sinkron Folder: Menghapus file lama di "${cleanTargetPrefix}/" dan menggantinya persis dengan isi ZIP.`
                  : 'Mode Sinkron Folder: Karena Folder Tujuan kosong, seluruh isi root branch akan disinkronkan persis dengan isi ZIP.')}
              {deployMode === 'replace-all' &&
                'Mode Ganti Semua Branch: Mengganti seluruh isi pohon file pada branch tujuan agar sama persis dengan isi ZIP.'}
            </p>

            {selectedWorkflowEntries.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-200">
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    Terdeteksi <strong className="tabular-nums">{selectedWorkflowEntries.length}</strong> file di{' '}
                    <code className="font-mono">.github/workflows/</code>. GitHub memerlukan izin{' '}
                    <code className="font-mono">Workflows: Read &amp; Write</code> (atau scope <code className="font-mono">workflow</code>) agar commit tidak ditolak.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleUncheckWorkflows}
                  className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100 whitespace-nowrap shrink-0 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-slate-800"
                >
                  Lepas centang workflow
                </button>
              </div>
            )}
          </div>

          {/* Unpacked File Tree Inspector */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={handleToggleAllFiltered}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span className="tabular-nums">
                    {selectedEntries.length} / {entries.length} file dipilih
                  </span>
                </label>
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter path file..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800/80">
              {filteredEntries.map((entry) => {
                const displayRepoPath = cleanTargetPrefix
                  ? `${cleanTargetPrefix}/${entry.cleanPath}`
                  : entry.cleanPath;

                return (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-3 px-5 py-2.5 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                      <input
                        type="checkbox"
                        checked={entry.selected}
                        onChange={() => toggleEntrySelected(entry.id)}
                        className="h-3.5 w-3.5 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="truncate font-mono text-slate-800 dark:text-slate-200">
                        {displayRepoPath}
                      </span>
                    </label>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-slate-500 tabular-nums dark:text-slate-400">
                        {formatBytes(entry.size)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handlePreviewEntry(entry)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <Eye className="h-3 w-3" />
                        Pratinjau
                      </button>
                    </div>
                  </div>
                );
              })}
              {filteredEntries.length === 0 && (
                <div className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Tidak ada file di dalam arsip yang cocok dengan filter Anda.
                </div>
              )}
            </div>

            {/* Deploy Action Footer */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 bg-slate-50/70 px-5 py-4 dark:border-slate-800 dark:bg-slate-900/40">
              <div className="min-w-0 flex-1">
                {progress && deploying ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-700 tabular-nums dark:text-slate-300">
                      <span className="truncate">{progress.message}</span>
                      <span>
                        {progress.total > 0
                          ? `${Math.round((progress.completed / progress.total) * 100)}%`
                          : ''}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className="h-full bg-blue-600 transition-all duration-200"
                        style={{
                          width: `${
                            progress.total > 0
                              ? Math.min(100, Math.round((progress.completed / progress.total) * 100))
                              : 10
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    Siap mengirim {selectedEntries.length} file ke{' '}
                    <span className="font-mono text-slate-700 dark:text-slate-300">
                      {config.owner || 'owner'}/{config.repo || 'repo'}
                    </span>
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => void handleDeploy()}
                disabled={
                  deploying || !isOnline || !isConfigComplete || selectedEntries.length === 0
                }
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {deploying ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Mengunggah &amp; Commit...
                  </>
                ) : (
                  <>
                    <Rocket className="h-4 w-4" />
                    Push ke GitHub ({selectedEntries.length} File)
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {unpackError && (
        <div className="rounded-lg border border-red-200 bg-red-50/70 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-400">
          {unpackError}
        </div>
      )}

      {deployError && (
        <div className="rounded-lg border border-red-200 bg-red-50/70 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-400">
          {deployError}
        </div>
      )}

      {/* Deploy Success Result */}
      {deployResult && (
        <div className="overflow-hidden rounded-xl border border-emerald-200 bg-white dark:border-emerald-900/60 dark:bg-[#111827]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-200 bg-emerald-50/70 px-5 py-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
            <div className="flex items-center gap-2.5 text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              <div>
                <p className="text-sm font-semibold">
                  Deploy ZIP Berhasil ({deployResult.fileCount} file)
                </p>
                <p className="text-xs opacity-90 tabular-nums">
                  Branch <span className="font-mono">{deployResult.branch}</span> · Commit{' '}
                  <span className="font-mono">{deployResult.commitSha.slice(0, 7)}</span>
                </p>
              </div>
            </div>

            <a
              href={deployResult.commitUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50 whitespace-nowrap shrink-0 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300 dark:hover:bg-slate-800"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Lihat Commit di GitHub
            </a>
          </div>

          <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
            {deployResult.deployedFiles.map((f) => (
              <div
                key={f.path}
                className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <span className="block truncate font-mono text-slate-800 dark:text-slate-200">
                    {f.path}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-slate-500 tabular-nums dark:text-slate-400">
                    {formatBytes(f.size)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy(`zipraw-${f.path}`, f.rawUrl)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    {copiedKey === `zipraw-${f.path}` ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    Raw
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy(`zipcdn-${f.path}`, f.cdnUrl)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    {copiedKey === `zipcdn-${f.path}` ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    CDN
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
