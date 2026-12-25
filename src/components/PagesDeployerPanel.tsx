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
  FolderOpen,
  Globe,
  Loader2,
  RefreshCw,
  Rocket,
  Search,
  Settings,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { formatBytes } from '../lib/compression';
import {
  configureGitHubPages,
  deployToGitHubPages,
  deriveDefaultPagesUrl,
  disableGitHubPages,
  fetchGitHubPagesStatus,
  type GitHubPagesInfo,
  type PagesSourcePath,
} from '../lib/pagesDeployer';
import {
  isWorkflowPath,
  unpackZipFile,
  type UnpackedZipEntry,
  type ZipDeployProgress,
} from '../lib/zipDeployer';
import type { GitHubConfig } from '../types';

interface PagesDeployerPanelProps {
  config: GitHubConfig;
  isOnline: boolean;
  onPreviewFile: (file: File) => void;
  onOpenSettings: () => void;
}

const JUNK_NAMES = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini', '__MACOSX']);

function isIgnoredEntry(path: string): boolean {
  return path
    .split('/')
    .some((seg) => JUNK_NAMES.has(seg) || seg.startsWith('._'));
}

async function readDroppedEntries(dataTransfer: DataTransfer): Promise<Array<{ path: string; file: File }>> {
  const items = Array.from(dataTransfer.items || []);
  const results: Array<{ path: string; file: File }> = [];

  type EntryLike = {
    isFile: boolean;
    isDirectory: boolean;
    name: string;
    fullPath: string;
    file?: (cb: (f: File) => void, err?: (e: unknown) => void) => void;
    createReader?: () => {
      readEntries: (cb: (entries: EntryLike[]) => void, err?: (e: unknown) => void) => void;
    };
  };

  async function walkEntry(entry: EntryLike, prefix = ''): Promise<void> {
    if (entry.isFile && entry.file) {
      const file = await new Promise<File>((resolve, reject) => {
        entry.file!(resolve, reject);
      });
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (!isIgnoredEntry(rel)) {
        results.push({ path: rel, file });
      }
      return;
    }

    if (entry.isDirectory && entry.createReader) {
      const reader = entry.createReader();
      const children: EntryLike[] = [];
      // readEntries may return batches
      while (true) {
        const batch = await new Promise<EntryLike[]>((resolve, reject) => {
          reader.readEntries(resolve, reject);
        });
        if (!batch.length) break;
        children.push(...batch);
      }
      const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
      for (const child of children) {
        await walkEntry(child, nextPrefix);
      }
    }
  }

  const webkitEntries = items
    .map((it) => (it as unknown as { webkitGetAsEntry?: () => EntryLike | null }).webkitGetAsEntry?.())
    .filter((e): e is EntryLike => Boolean(e));

  if (webkitEntries.length > 0) {
    for (const entry of webkitEntries) {
      await walkEntry(entry, '');
    }
    // Strip single common top-level directory if user dropped a single folder (e.g., dist/)
    if (results.length > 0) {
      const firstSegs = results.map((r) => {
        const idx = r.path.indexOf('/');
        return idx > 0 ? r.path.slice(0, idx) : null;
      });
      if (firstSegs[0] && firstSegs.every((s) => s === firstSegs[0])) {
        const prefixLen = firstSegs[0].length + 1;
        return results.map((r) => ({ ...r, path: r.path.slice(prefixLen) }));
      }
    }
    return results;
  }

  return Array.from(dataTransfer.files || []).map((file) => ({
    path: file.name,
    file,
  }));
}

export const PagesDeployerPanel: React.FC<PagesDeployerPanelProps> = ({
  config,
  isOnline,
  onPreviewFile,
  onOpenSettings,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [pagesInfo, setPagesInfo] = useState<GitHubPagesInfo | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [sourceLabel, setSourceLabel] = useState<string | null>(null);
  const [entries, setEntries] = useState<UnpackedZipEntry[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const [pagesBranch, setPagesBranch] = useState('gh-pages');
  const [pagesPath, setPagesPath] = useState<PagesSourcePath>('/');
  const [addNoJekyll, setAddNoJekyll] = useState(true);
  const [addSpa404, setAddSpa404] = useState(true);
  const [cleanSync, setCleanSync] = useState(true);
  const [customDomain, setCustomDomain] = useState('');
  const [commitMessage, setCommitMessage] = useState('');

  const [loadingFiles, setLoadingFiles] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [progress, setProgress] = useState<ZipDeployProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deploySuccess, setDeploySuccess] = useState<{
    commitSha: string;
    commitUrl: string;
    fileCount: number;
    pagesInfo: GitHubPagesInfo;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmDisablePages, setConfirmDisablePages] = useState(false);
  const [disablingPages, setDisablingPages] = useState(false);

  const isConfigComplete = Boolean(
    config.token.trim() && config.owner.trim() && config.repo.trim()
  );

  const loadPagesStatus = useCallback(async () => {
    if (!isOnline || !isConfigComplete) return;
    setLoadingStatus(true);
    setStatusError(null);
    try {
      const info = await fetchGitHubPagesStatus(config);
      setPagesInfo(info);
      if (info.enabled) {
        setPagesBranch(info.sourceBranch);
        setPagesPath(info.sourcePath);
        setCustomDomain(info.cname || '');
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Gagal memuat status GitHub Pages.');
    } finally {
      setLoadingStatus(false);
    }
  }, [config, isConfigComplete, isOnline]);

  useEffect(() => {
    setPagesInfo(null);
    setStatusError(null);
    setDeploySuccess(null);
    setCustomDomain('');
    if (isOnline && isConfigComplete) {
      void loadPagesStatus();
    }
  }, [config.owner, config.repo, isOnline, isConfigComplete, loadPagesStatus]);

  const loadFromFiles = async (filePairs: Array<{ path: string; file: File }>, label: string) => {
    setLoadingFiles(true);
    setError(null);
    setDeploySuccess(null);

    try {
      if (
        filePairs.length === 1 &&
        (filePairs[0].file.name.toLowerCase().endsWith('.zip') ||
          filePairs[0].file.type === 'application/zip')
      ) {
        const res = await unpackZipFile(filePairs[0].file, {
          ignoreJunk: true,
          stripRootFolder: true,
        });
        setEntries(res.entries);
        setSourceLabel(filePairs[0].file.name);
        setCommitMessage(`chore: deploy ${filePairs[0].file.name} to GitHub Pages`);
      } else {
        const built: UnpackedZipEntry[] = [];
        for (let i = 0; i < filePairs.length; i += 1) {
          const { path, file } = filePairs[i];
          if (isIgnoredEntry(path)) continue;
          const bytes = new Uint8Array(await file.arrayBuffer());
          built.push({
            id: `${i}-${path}`,
            rawPath: path,
            cleanPath: path.replace(/^\/+/, ''),
            name: file.name,
            bytes,
            size: bytes.byteLength,
            selected: true,
          });
        }
        built.sort((a, b) => a.cleanPath.localeCompare(b.cleanPath));
        setEntries(built);
        setSourceLabel(label);
        setCommitMessage(`chore: deploy ${built.length} static files to GitHub Pages`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membaca file situs statis.');
    } finally {
      setLoadingFiles(false);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const pairs = await readDroppedEntries(e.dataTransfer);
    if (pairs.length > 0) {
      const label =
        pairs.length === 1 ? pairs[0].file.name : `${pairs.length} file situs statis`;
      await loadFromFiles(pairs, label);
    }
  };

  const handleFolderSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const rawPairs = files.map((file) => ({
      path: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
      file,
    }));

    const firstSegs = rawPairs.map((r) => {
      const idx = r.path.indexOf('/');
      return idx > 0 ? r.path.slice(0, idx) : null;
    });

    const pairs =
      firstSegs[0] && firstSegs.every((s) => s === firstSegs[0])
        ? rawPairs.map((r) => ({ ...r, path: r.path.slice(firstSegs[0]!.length + 1) }))
        : rawPairs;

    await loadFromFiles(pairs, `Folder (${pairs.length} file)`);
  };

  const handleRegularFilesSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    const pairs = files.map((file) => ({ path: file.name, file }));
    await loadFromFiles(
      pairs,
      files.length === 1 ? files[0].name : `${files.length} file terpilih`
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

  const hasIndexHtml = useMemo(
    () => selectedEntries.some((e) => e.cleanPath.toLowerCase() === 'index.html'),
    [selectedEntries]
  );

  const selectedWorkflowEntries = useMemo(
    () => selectedEntries.filter((e) => isWorkflowPath(e.cleanPath)),
    [selectedEntries]
  );

  const handleDisablePages = async () => {
    setDisablingPages(true);
    setStatusError(null);
    try {
      await disableGitHubPages(config);
      setConfirmDisablePages(false);
      await loadPagesStatus();
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Gagal menonaktifkan GitHub Pages.');
    } finally {
      setDisablingPages(false);
    }
  };

  const handleDeploy = async () => {
    if (!isOnline || !isConfigComplete || selectedEntries.length === 0) return;
    setDeploying(true);
    setError(null);
    setDeploySuccess(null);
    setProgress({
      phase: 'preparing',
      completed: 0,
      total: selectedEntries.length,
      message: 'Menyiapkan deployment GitHub Pages...',
    });

    try {
      const result = await deployToGitHubPages({
        config,
        entries,
        pagesBranch: pagesBranch.trim() || 'gh-pages',
        pagesPath,
        commitMessage,
        addNoJekyll,
        addSpa404,
        customDomain,
        cleanSync,
        onProgress: setProgress,
      });
      setDeploySuccess(result);
      setPagesInfo(result.pagesInfo);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal melakukan deploy ke GitHub Pages.');
    } finally {
      setDeploying(false);
    }
  };

  const handleEnablePagesOnly = async () => {
    if (!isOnline || !isConfigComplete) return;
    setLoadingStatus(true);
    setStatusError(null);
    try {
      const info = await configureGitHubPages({
        config,
        branch: pagesBranch.trim() || 'gh-pages',
        path: pagesPath,
        cname: customDomain || undefined,
      });
      setPagesInfo(info);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Gagal mengaktifkan GitHub Pages.');
    } finally {
      setLoadingStatus(false);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handlePreviewEntry = (entry: UnpackedZipEntry) => {
    const copy = new Uint8Array(entry.bytes.byteLength);
    copy.set(entry.bytes);
    onPreviewFile(new File([copy.buffer], entry.name));
  };

  const livePagesUrl =
    pagesInfo?.htmlUrl ||
    (isConfigComplete ? deriveDefaultPagesUrl(config.owner, config.repo) : '');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            GitHub Pages Deployer
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Publikasikan situs statis (HTML/CSS/JS, hasil build Vite/React, folder, atau arsip ZIP) langsung ke GitHub Pages dari browser.
          </p>
        </div>

        <div className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
          {isConfigComplete
            ? `${config.owner}/${config.repo}`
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
                Atur Token Akses (dengan izin Contents &amp; Pages Read/Write) dan repositori tujuan di Pengaturan Token.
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
              Pages Deployer memerlukan koneksi internet aktif untuk mempublikasikan situs ke GitHub Pages.
            </p>
          </div>
        </div>
      )}

      {/* Live GitHub Pages Status Card */}
      {isConfigComplete && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <Globe className="mt-0.5 h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <span>Status GitHub Pages</span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span
                    className={`text-xs font-medium ${
                      pagesInfo?.enabled
                        ? pagesInfo.latestBuildStatus === 'errored'
                          ? 'text-red-600 dark:text-red-400'
                          : pagesInfo.latestBuildStatus === 'building' ||
                            pagesInfo.latestBuildStatus === 'queued'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {loadingStatus
                      ? 'Memeriksa...'
                      : pagesInfo?.enabled
                      ? pagesInfo.latestBuildStatus === 'building' ||
                        pagesInfo.latestBuildStatus === 'queued'
                        ? 'Sedang Build...'
                        : pagesInfo.latestBuildStatus === 'errored'
                        ? 'Build Error'
                        : 'Aktif'
                      : 'Belum Diaktifkan'}
                  </span>
                </div>

                {pagesInfo?.enabled ? (
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono text-slate-700 dark:text-slate-300">
                      {pagesInfo.htmlUrl}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Sumber: <code className="font-mono">{pagesInfo.sourceBranch}</code> ({pagesInfo.sourcePath})
                    </span>
                    {pagesInfo.cname && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Domain: {pagesInfo.cname}</span>
                      </>
                    )}
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Alamat target: <span className="font-mono">{livePagesUrl}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {pagesInfo?.enabled && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleCopy('pages-live', pagesInfo.htmlUrl)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    {copiedKey === 'pages-live' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedKey === 'pages-live' ? 'Tersalin' : 'Salin URL'}
                  </button>
                  <a
                    href={pagesInfo.htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Buka Situs
                  </a>
                  <button
                    type="button"
                    onClick={() => setConfirmDisablePages(true)}
                    disabled={!isOnline}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/30"
                  >
                    Nonaktifkan
                  </button>
                </>
              )}

              {!pagesInfo?.enabled && !loadingStatus && (
                <button
                  type="button"
                  onClick={() => void handleEnablePagesOnly()}
                  disabled={!isOnline}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Aktifkan Pages
                </button>
              )}

              <button
                type="button"
                onClick={() => void loadPagesStatus()}
                disabled={loadingStatus || !isOnline}
                aria-label="Muat ulang status Pages"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
                Perbarui
              </button>
            </div>
          </div>

          {statusError && (
            <p className="mt-3 text-xs text-red-600 dark:text-red-400">{statusError}</p>
          )}
          {pagesInfo?.latestBuildError && (
            <p className="mt-3 text-xs text-red-600 dark:text-red-400">
              Build error: {pagesInfo.latestBuildError}
            </p>
          )}
        </div>
      )}

      {/* Dropzone for ZIP, Static Files, or Folder */}
      {entries.length === 0 ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => void handleDrop(e)}
          className={`rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors ${
            isDragging
              ? 'border-blue-500 bg-blue-50/60 dark:border-blue-400 dark:bg-blue-950/25'
              : 'border-slate-300 bg-white dark:border-slate-700 dark:bg-[#111827]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => void handleRegularFilesSelect(e)}
          />
          <input
            ref={folderInputRef}
            type="file"
            className="hidden"
            {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
            onChange={(e) => void handleFolderSelect(e)}
          />

          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400">
            {loadingFiles ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <Globe className="h-6 w-6" />
            )}
          </div>

          <p className="mt-4 text-base font-medium text-slate-900 dark:text-slate-100">
            {loadingFiles
              ? 'Membaca berkas situs statis...'
              : 'Seret & lepas folder dist/, file .zip, atau file HTML/CSS/JS ke sini'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Mendukung arsip <code className="font-mono">.zip</code> hasil build, folder penuh, atau beberapa file statis sekaligus.
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Pilih Folder Build (dist/)
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <FileArchive className="h-3.5 w-3.5" />
              Pilih File .zip / HTML
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Pages Deploy Configuration */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {sourceLabel}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  {selectedEntries.length} file siap di-deploy ({formatBytes(totalSelectedBytes)})
                </p>
              </div>

              <button
                type="button"
                disabled={deploying}
                onClick={() => {
                  setEntries([]);
                  setSourceLabel(null);
                  setDeploySuccess(null);
                  setError(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Ganti Sumber Situs
              </button>
            </div>

            {!hasIndexHtml && (
              <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  File <code className="font-mono font-semibold">index.html</code> tidak ditemukan di root paket. GitHub Pages memerlukan <code className="font-mono">index.html</code> sebagai halaman utama.
                </span>
              </div>
            )}

            {selectedWorkflowEntries.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-200">
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    Terdeteksi <strong className="tabular-nums">{selectedWorkflowEntries.length}</strong> file di{' '}
                    <code className="font-mono">.github/workflows/</code> yang memerlukan izin <code className="font-mono">workflow</code>.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setEntries((prev) =>
                      prev.map((e) => (isWorkflowPath(e.cleanPath) ? { ...e, selected: false } : e))
                    )
                  }
                  className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100 whitespace-nowrap shrink-0 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200"
                >
                  Lepas centang workflow
                </button>
              </div>
            )}

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label
                  htmlFor="pages-branch"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Branch GitHub Pages
                </label>
                <input
                  id="pages-branch"
                  type="text"
                  value={pagesBranch}
                  onChange={(e) => setPagesBranch(e.target.value)}
                  placeholder="gh-pages"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="pages-path"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Folder Sumber Pages
                </label>
                <select
                  id="pages-path"
                  value={pagesPath}
                  onChange={(e) => setPagesPath(e.target.value as PagesSourcePath)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="/">/ (Root Branch)</option>
                  <option value="/docs">/docs (Subfolder docs)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="pages-cname"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Custom Domain / CNAME (opsional)
                </label>
                <input
                  id="pages-cname"
                  type="text"
                  value={customDomain}
                  onChange={(e) => setCustomDomain(e.target.value)}
                  placeholder="web.domainanda.com"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label
                  htmlFor="pages-commit"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Pesan Commit
                </label>
                <input
                  id="pages-commit"
                  type="text"
                  value={commitMessage}
                  onChange={(e) => setCommitMessage(e.target.value)}
                  placeholder="chore: deploy static site to GitHub Pages"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="flex flex-wrap items-end gap-4 pb-1.5">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={addNoJekyll}
                    onChange={(e) => setAddNoJekyll(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Tambahkan .nojekyll</span>
                </label>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={addSpa404}
                    onChange={(e) => setAddSpa404(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Fallback SPA (404.html)</span>
                </label>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={cleanSync}
                    onChange={(e) => setCleanSync(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Sinkron Bersih</span>
                </label>
              </div>
            </div>
          </div>

          {/* File Inspector */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <span className="text-xs font-medium text-slate-800 tabular-nums dark:text-slate-200">
                {selectedEntries.length} / {entries.length} berkas terpilih
              </span>

              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari file..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800/80">
              {filteredEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-3 px-5 py-2.5 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                >
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      checked={entry.selected}
                      onChange={() =>
                        setEntries((prev) =>
                          prev.map((x) =>
                            x.id === entry.id ? { ...x, selected: !x.selected } : x
                          )
                        )
                      }
                      className="h-3.5 w-3.5 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate font-mono text-slate-800 dark:text-slate-200">
                      {pagesPath === '/docs' ? `docs/${entry.cleanPath}` : entry.cleanPath}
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
              ))}
            </div>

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
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Target publikasi:{' '}
                    <span className="font-mono text-slate-700 dark:text-slate-300">
                      {customDomain.trim() ? `https://${customDomain.trim()}/` : livePagesUrl}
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
                    Mempublikasikan...
                  </>
                ) : (
                  <>
                    <Rocket className="h-4 w-4" />
                    Deploy ke GitHub Pages
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50/70 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-400">
          {error}
        </div>
      )}

      {deploySuccess && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 dark:border-emerald-900/60 dark:bg-emerald-950/20">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3 text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div>
                <p className="text-sm font-semibold">
                  Situs Statis Berhasil Dikirim ke GitHub Pages ({deploySuccess.fileCount} file)
                </p>
                <p className="mt-1 text-xs opacity-90">
                  GitHub sedang memproses publikasi situs Anda. Biasanya situs aktif dalam 15–60 detik di:{' '}
                  <span className="font-mono font-medium">{deploySuccess.pagesInfo.htmlUrl}</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadPagesStatus()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
                Cek Status Build
              </button>
              <a
                href={deploySuccess.pagesInfo.htmlUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Buka Situs
              </a>
              <a
                href={deploySuccess.commitUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
              >
                Commit {deploySuccess.commitSha.slice(0, 7)}
              </a>
            </div>
          </div>
        </div>
      )}
      {confirmDisablePages && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#111827]">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Nonaktifkan GitHub Pages?
            </h2>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
              Situs publik untuk <code className="font-mono">{config.owner}/{config.repo}</code> akan berhenti dipublikasikan. File di branch tidak akan dihapus.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDisablePages(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={disablingPages}
                onClick={() => void handleDisablePages()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {disablingPages && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Ya, Nonaktifkan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
