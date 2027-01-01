import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import {
  ArrowUpCircle,
  BookOpen,
  Clock,
  CloudUpload,
  Download,
  ExternalLink,
  FileArchive,
  FolderGit2,
  Globe,
  History,
  Info,
  Lock,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sun,
  Terminal,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { FilePreviewModal, type PreviewTarget } from './components/FilePreviewModal';
import { HistoryPanel } from './components/HistoryPanel';
import { AboutPanel, GuidePanel, PrivacyPanel } from './components/InfoPanels';
import { LockScreen } from './components/LockScreen';
import { OfflineQueuePanel } from './components/OfflineQueuePanel';
import { PagesDeployerPanel } from './components/PagesDeployerPanel';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RepositoriesPanel } from './components/RepositoriesPanel';
import { SettingsPanel } from './components/SettingsPanel';
import { TerminalPanel } from './components/TerminalPanel';
import { UploadWorkspace } from './components/UploadWorkspace';
import { ZipDeployerPanel } from './components/ZipDeployerPanel';
import { deleteFileFromGitHub } from './lib/github';
import {
  buildQueuedItem,
  bundleFilesAsZipFile,
  executeDirectUpload,
  processFileForUpload,
  syncQueuedItemToGitHub,
} from './lib/pipeline';
import {
  clearStoredToken,
  deleteQueuedUpload,
  getAllQueuedUploads,
  loadConfig,
  loadHistory,
  loadManualOffline,
  loadTheme,
  loadUploadPrefs,
  putQueuedUpload,
  removeCachedFilePayload,
  saveConfig,
  saveHistory,
  saveManualOffline,
  saveTheme,
  saveUploadPrefs,
} from './lib/storage';
import { loadSecuritySettings, saveSecuritySettings } from './lib/security';
import { formatBuildDate } from './lib/updater';
import { useAppUpdater } from './hooks/useAppUpdater';
import { useSecurityGuard } from './hooks/useSecurityGuard';
import type {
  GitHubConfig,
  QueuedUploadItem,
  SecuritySettings,
  StagedFile,
  ThemeMode,
  UploadHistoryItem,
  UploadPreferences,
  WorkspaceTab,
} from './types';

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('upload');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);

  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [security, setSecurity] = useState<SecuritySettings>(() => loadSecuritySettings());
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    const s = loadSecuritySettings();
    return s.pinEnabled && Boolean(s.pinHash && s.pinSalt);
  });
  const [config, setConfig] = useState<GitHubConfig>(() => {
    const s = loadSecuritySettings();
    return loadConfig(s.sessionOnlyToken);
  });
  const [prefs, setPrefs] = useState<UploadPreferences>(() => loadUploadPrefs());
  const [history, setHistory] = useState<UploadHistoryItem[]>(() => loadHistory());
  const [queue, setQueue] = useState<QueuedUploadItem[]>([]);

  const handleLockApp = useCallback(() => {
    if (security.pinEnabled && security.pinHash && security.pinSalt) {
      setIsLocked(true);
    }
  }, [security.pinEnabled, security.pinHash, security.pinSalt]);

  const {
    notice: securityNotice,
    clearNotice: clearSecurityNotice,
    windowBlurred,
  } = useSecurityGuard(security, isLocked, handleLockApp);

  const [browserOnline, setBrowserOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [manualOffline, setManualOffline] = useState<boolean>(() => loadManualOffline());
  const isOnline = browserOnline && !manualOffline;

  const updater = useAppUpdater(isOnline, config.token);

  const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);
  const [passphrase, setPassphrase] = useState('');
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);

  const [isSyncing, setIsSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [showExitDialog, setShowExitDialog] = useState(false);
  const syncingRef = useRef(false);

  const backStateRef = useRef({
    previewOpen: false,
    mobileMenuOpen: false,
    showExitDialog: false,
    activeTab: 'upload' as WorkspaceTab,
  });

  useEffect(() => {
    backStateRef.current = {
      previewOpen: previewTarget !== null,
      mobileMenuOpen,
      showExitDialog,
      activeTab,
    };
  }, [previewTarget, mobileMenuOpen, showExitDialog, activeTab]);

  // Handle Android hardware Back button in Capacitor APK
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const listenerPromise = CapacitorApp.addListener('backButton', () => {
      const state = backStateRef.current;
      if (state.previewOpen) {
        setPreviewTarget(null);
        return;
      }
      if (state.mobileMenuOpen) {
        setMobileMenuOpen(false);
        return;
      }
      if (state.showExitDialog) {
        setShowExitDialog(false);
        return;
      }
      if (state.activeTab !== 'upload') {
        setActiveTab('upload');
        return;
      }
      setShowExitDialog(true);
    });

    return () => {
      void listenerPromise.then((handle) => handle.remove());
    };
  }, []);

  // Apply dark class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  // Listen to browser online/offline connectivity
  useEffect(() => {
    const handleOnline = () => setBrowserOnline(true);
    const handleOffline = () => setBrowserOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Load IndexedDB offline queue on mount
  useEffect(() => {
    let mounted = true;
    void getAllQueuedUploads().then((items) => {
      if (mounted) setQueue(items);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const persistHistory = useCallback((updater: (prev: UploadHistoryItem[]) => UploadHistoryItem[]) => {
    setHistory((prev) => {
      const next = updater(prev);
      saveHistory(next);
      return next;
    });
  }, []);

  const handleSaveConfig = useCallback(
    (next: GitHubConfig) => {
      setConfig(next);
      saveConfig(next, security.sessionOnlyToken);
    },
    [security.sessionOnlyToken]
  );

  const handleUpdateSecurity = useCallback(
    (next: SecuritySettings) => {
      const storageModeChanged = next.sessionOnlyToken !== security.sessionOnlyToken;
      setSecurity(next);
      saveSecuritySettings(next);
      if (storageModeChanged) {
        saveConfig(config, next.sessionOnlyToken);
      }
      if (!next.pinEnabled) {
        setIsLocked(false);
      }
    },
    [config, security.sessionOnlyToken]
  );

  const handleClearToken = useCallback(() => {
    clearStoredToken();
    setConfig((prev) => ({ ...prev, token: '' }));
    setSyncNotice('Token GitHub telah dihapus dari penyimpanan perangkat ini.');
  }, []);

  const handleForgotPinReset = useCallback(() => {
    clearStoredToken();
    setConfig((prev) => ({ ...prev, token: '' }));
    const resetSec: SecuritySettings = {
      ...security,
      pinEnabled: false,
      pinHash: '',
      pinSalt: '',
    };
    setSecurity(resetSec);
    saveSecuritySettings(resetSec);
    setIsLocked(false);
    setSyncNotice('PIN dinonaktifkan dan token lama telah dihapus demi keamanan.');
  }, [security]);

  const handleUpdatePrefs = useCallback((next: UploadPreferences) => {
    setPrefs(next);
    saveUploadPrefs(next);
  }, []);

  const toggleManualOffline = useCallback(() => {
    setManualOffline((prev) => {
      const next = !prev;
      saveManualOffline(next);
      return next;
    });
  }, []);

  const handleAddFiles = useCallback(
    (files: FileList | File[]) => {
      const incoming = Array.from(files).map<StagedFile>((file) => ({
        id: createId(),
        file,
        originalName: file.name,
        size: file.size,
        mimeType: file.type || 'application/octet-stream',
        compressionFormat: prefs.compressionEnabled ? prefs.compressionFormat : 'none',
        encrypt: prefs.encryptionEnabled,
        status: 'ready',
      }));
      setStagedFiles((prev) => [...prev, ...incoming]);
    },
    [prefs.compressionEnabled, prefs.compressionFormat, prefs.encryptionEnabled]
  );

  const handleRemoveStaged = useCallback((id: string) => {
    setStagedFiles((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleUpdateStagedOptions = useCallback(
    (id: string, patch: Partial<Pick<StagedFile, 'compressionFormat' | 'encrypt'>>) => {
      setStagedFiles((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...patch, errorMessage: undefined } : item))
      );
    },
    []
  );

  const processAndDispatchSingle = useCallback(
    async (staged: StagedFile) => {
      setStagedFiles((prev) =>
        prev.map((f) =>
          f.id === staged.id ? { ...f, status: 'processing', errorMessage: undefined } : f
        )
      );

      try {
        const processed = await processFileForUpload({
          file: staged.file,
          compressionFormat: staged.compressionFormat,
          skipIfLarger: prefs.skipIfLarger,
          encrypt: staged.encrypt,
          passphrase,
          imageOptimize: {
            enabled: prefs.imageOptimizeEnabled,
            maxDimension: prefs.imageMaxDimension,
            quality: prefs.imageQuality,
            convertToWebp: prefs.imageConvertWebp,
          },
        });

        if (isOnline) {
          setStagedFiles((prev) =>
            prev.map((f) => (f.id === staged.id ? { ...f, status: 'uploading' } : f))
          );

          const uploaded = await executeDirectUpload({
            id: staged.id,
            file: staged.file,
            processed,
            config,
          });

          persistHistory((prev) => [uploaded, ...prev]);
          setStagedFiles((prev) => prev.filter((f) => f.id !== staged.id));
        } else {
          const queued = buildQueuedItem({
            id: staged.id,
            file: staged.file,
            processed,
            config,
          });
          await putQueuedUpload(queued);
          setQueue((prev) => [...prev, queued]);
          setStagedFiles((prev) => prev.filter((f) => f.id !== staged.id));
          setSyncNotice(
            `"${staged.originalName}" disimpan ke antrean offline dan akan otomatis diunggah saat terhubung.`
          );
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Gagal memproses file.';
        setStagedFiles((prev) =>
          prev.map((f) =>
            f.id === staged.id ? { ...f, status: 'error', errorMessage: message } : f
          )
        );
      }
    },
    [
      config,
      isOnline,
      passphrase,
      persistHistory,
      prefs.skipIfLarger,
      prefs.imageOptimizeEnabled,
      prefs.imageMaxDimension,
      prefs.imageQuality,
      prefs.imageConvertWebp,
    ]
  );

  const handleUploadSingle = useCallback(
    async (id: string) => {
      const target = stagedFiles.find((f) => f.id === id);
      if (!target) return;
      await processAndDispatchSingle(target);
    },
    [processAndDispatchSingle, stagedFiles]
  );

  const handleUploadAll = useCallback(async () => {
    const snapshot = [...stagedFiles];
    for (const item of snapshot) {
      await processAndDispatchSingle(item);
    }
  }, [processAndDispatchSingle, stagedFiles]);

  const handleBundleStagedAsZip = useCallback(async () => {
    if (stagedFiles.length < 2) return;
    const bundledFile = await bundleFilesAsZipFile(stagedFiles.map((s) => s.file));
    setStagedFiles([
      {
        id: createId(),
        file: bundledFile,
        originalName: bundledFile.name,
        size: bundledFile.size,
        mimeType: 'application/zip',
        compressionFormat: 'none',
        encrypt: prefs.encryptionEnabled,
        status: 'ready',
      },
    ]);
  }, [prefs.encryptionEnabled, stagedFiles]);

  const syncAllQueued = useCallback(async () => {
    if (syncingRef.current || !isOnline) return;
    const currentQueue = await getAllQueuedUploads();
    if (currentQueue.length === 0) return;

    if (!config.token.trim() || !config.owner.trim() || !config.repo.trim()) {
      setSyncNotice(
        'Sinkronisasi otomatis tertunda: lengkapi Token & Repositori GitHub di Pengaturan.'
      );
      return;
    }

    syncingRef.current = true;
    setIsSyncing(true);
    let syncedCount = 0;

    try {
      for (const item of currentQueue) {
        if (!navigator.onLine || manualOffline) break;

        const syncingItem: QueuedUploadItem = {
          ...item,
          status: 'syncing',
          errorMessage: undefined,
        };
        setQueue((prev) => prev.map((q) => (q.id === item.id ? syncingItem : q)));

        try {
          const uploaded = await syncQueuedItemToGitHub(item, config);
          await deleteQueuedUpload(item.id);
          setQueue((prev) => prev.filter((q) => q.id !== item.id));
          persistHistory((prev) => [uploaded, ...prev]);
          syncedCount += 1;
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : 'Gagal mengunggah ke GitHub.';
          const failedItem: QueuedUploadItem = {
            ...item,
            status: 'failed',
            errorMessage: errMsg,
          };
          await putQueuedUpload(failedItem);
          setQueue((prev) => prev.map((q) => (q.id === item.id ? failedItem : q)));
        }
      }

      if (syncedCount > 0) {
        setSyncNotice(`${syncedCount} file dari antrean offline berhasil disinkronkan ke GitHub.`);
      }
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
    }
  }, [config, isOnline, manualOffline, persistHistory]);

  // Automatic synchronization whenever connectivity returns
  useEffect(() => {
    if (isOnline && queue.length > 0 && !syncingRef.current) {
      void syncAllQueued();
    }
  }, [isOnline, queue.length, syncAllQueued]);

  const handleRemoveQueued = useCallback(async (id: string) => {
    await deleteQueuedUpload(id);
    setQueue((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleDeleteLocalHistory = useCallback(
    (id: string) => {
      persistHistory((prev) => prev.filter((item) => item.id !== id));
      void removeCachedFilePayload(id);
    },
    [persistHistory]
  );

  const handleDeleteRemoteAndLocal = useCallback(
    async (item: UploadHistoryItem) => {
      await deleteFileFromGitHub({
        token: config.token,
        owner: item.owner,
        repo: item.repo,
        branch: item.branch,
        repoPath: item.repoPath,
        sha: item.sha,
      });
      persistHistory((prev) => prev.filter((h) => h.id !== item.id));
      void removeCachedFilePayload(item.id);
    },
    [config.token, persistHistory]
  );

  const navItems: Array<{
    id: WorkspaceTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = useMemo(
    () => [
      { id: 'upload', label: 'Unggah File', icon: CloudUpload },
      { id: 'repos', label: 'Repositori', icon: FolderGit2 },
      { id: 'zip-deploy', label: 'ZIP Deployer', icon: FileArchive },
      { id: 'pages-deploy', label: 'Pages Deployer', icon: Globe },
      { id: 'history', label: 'Riwayat Unggahan', icon: History, count: history.length },
      { id: 'queue', label: 'Antrean Offline', icon: Clock, count: queue.length },
      { id: 'terminal', label: 'Terminal / CLI', icon: Terminal },
      { id: 'settings', label: 'Pengaturan Token', icon: Settings },
    ],
    [history.length, queue.length]
  );

  const infoItems: Array<{
    id: WorkspaceTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = useMemo(
    () => [
      { id: 'about', label: 'Tentang Aplikasi', icon: Info },
      { id: 'privacy', label: 'Kebijakan & Privasi', icon: ShieldCheck },
      { id: 'guide', label: 'Cara Penggunaan', icon: BookOpen },
    ],
    []
  );

  const activeTitle =
    navItems.find((n) => n.id === activeTab)?.label ||
    infoItems.find((i) => i.id === activeTab)?.label ||
    'Unggah File';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B0F17] dark:text-slate-100">
      <div className="flex min-h-screen">
        {/* Desktop Sidebar */}
        {desktopSidebarOpen && (
          <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex h-16 items-center border-b border-slate-200 px-6 dark:border-slate-800">
              <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-100">
                GitDrop
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-6">
              <nav className="space-y-1" aria-label="Menu utama">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {typeof item.count === 'number' && item.count > 0 && (
                        <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          {item.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                <p className="px-3 pb-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                  Informasi &amp; Panduan
                </p>
                <nav className="space-y-1" aria-label="Informasi aplikasi">
                  {infoItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveTab(item.id)}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                          isActive
                            ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>
            </div>

            <div className="space-y-3 border-t border-slate-200 p-4 dark:border-slate-800">
              <PWAInstallButton />
              <p className="text-center text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                Copyright &copy; {new Date().getFullYear()} | Aed Studio Creative
              </p>
            </div>
          </aside>
        )}

        {/* Mobile 3-Line Menu Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div
              className="fixed inset-0 bg-slate-950/50"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative z-50 flex w-72 flex-col bg-white dark:bg-[#111827]">
              <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5 dark:border-slate-800">
                <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  GitDrop
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Tutup menu"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-6">
                <nav className="space-y-1">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                          isActive
                            ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                            : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4" />
                          <span>{item.label}</span>
                        </span>
                        {typeof item.count === 'number' && item.count > 0 && (
                          <span className="text-xs tabular-nums">{item.count}</span>
                        )}
                      </button>
                    );
                  })}
                </nav>

                <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                  <p className="px-3 pb-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                    Informasi &amp; Panduan
                  </p>
                  <nav className="space-y-1">
                    {infoItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setActiveTab(item.id);
                            setMobileMenuOpen(false);
                          }}
                          className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                            isActive
                              ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </nav>
                </div>
              </div>

              <div className="space-y-3 border-t border-slate-200 p-4 dark:border-slate-800">
                <PWAInstallButton />
                <p className="text-center text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  Copyright &copy; {new Date().getFullYear()} | Aed Studio Creative
                </p>
              </div>
            </aside>
          </div>
        )}

        {/* Main Viewport */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Bar */}
          <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs lg:px-8 dark:border-slate-800 dark:bg-[#111827]/95">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Buka menu navigasi"
                className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Menu className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setDesktopSidebarOpen((v) => !v)}
                aria-label="Buka atau tutup menu navigasi"
                className="hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:inline-flex dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="flex items-center gap-2 text-sm text-slate-500 truncate dark:text-slate-400">
                <span className="hidden sm:inline">Workspace</span>
                <span className="hidden sm:inline" aria-hidden="true">/</span>
                <span className="font-medium text-slate-900 truncate dark:text-slate-100">
                  {activeTitle}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              {/* Mode Offline Toggle (Top-Right Main Page) */}
              <button
                type="button"
                onClick={toggleManualOffline}
                title={
                  isOnline
                    ? 'Status terhubung — klik untuk mengaktifkan Mode Offline'
                    : manualOffline
                    ? 'Mode Offline manual aktif — klik untuk kembali Online'
                    : 'Perangkat sedang offline'
                }
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  !isOnline
                    ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/60'
                    : 'border-slate-200 bg-white text-emerald-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-emerald-400 dark:hover:bg-slate-700'
                }`}
              >
                {isOnline ? (
                  <>
                    <Wifi className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Online</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">
                      {manualOffline ? 'Mode Offline' : 'Offline'}
                    </span>
                  </>
                )}
              </button>

              {/* Theme Toggle (Top-Right Main Page) */}
              <button
                type="button"
                onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                aria-label={theme === 'dark' ? 'Ganti ke tema terang' : 'Ganti ke tema gelap'}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Terang</span>
                  </>
                ) : (
                  <>
                    <Moon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Gelap</span>
                  </>
                )}
              </button>

              {security.pinEnabled && (
                <button
                  type="button"
                  onClick={handleLockApp}
                  title="Kunci aplikasi sekarang"
                  aria-label="Kunci aplikasi sekarang"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Kunci</span>
                </button>
              )}

              {queue.length > 0 && isOnline && (
                <button
                  type="button"
                  onClick={() => void syncAllQueued()}
                  disabled={isSyncing}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  {isSyncing ? 'Menyinkronkan...' : `Sinkronkan (${queue.length})`}
                </button>
              )}
            </div>
          </header>

          {/* Content Container */}
          <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
            {updater.showWebBanner && updater.latestBuild && (
              <div className="mb-6 flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50/90 px-4 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-blue-900/60 dark:bg-blue-950/40">
                <div className="flex items-start gap-2.5 text-xs text-blue-900 dark:text-blue-200">
                  <ArrowUpCircle className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  <div>
                    <p className="font-semibold">
                      Versi baru GitDrop tersedia (v{updater.latestBuild.version} · {updater.latestBuild.commitSha})
                    </p>
                    <p className="mt-0.5 text-blue-800 tabular-nums dark:text-blue-300">
                      Build {formatBuildDate(updater.latestBuild.builtAt)} siap diterapkan langsung.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={updater.dismissBanner}
                    className="rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-100 whitespace-nowrap shrink-0 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-300"
                  >
                    Nanti
                  </button>
                  <button
                    type="button"
                    onClick={() => void updater.applyUpdate()}
                    disabled={updater.updating}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {updater.updating ? 'Memperbarui...' : 'Perbarui Sekarang'}
                  </button>
                </div>
              </div>
            )}

            {updater.showReleaseBanner && updater.latestRelease && (
              <div className="mb-6 flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-emerald-900/60 dark:bg-emerald-950/40">
                <div className="flex items-start gap-2.5 text-xs text-emerald-900 dark:text-emerald-200">
                  <ArrowUpCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <div>
                    <p className="font-semibold">
                      Rilis terbaru {updater.latestRelease.tagName} tersedia
                    </p>
                    <p className="mt-0.5 text-emerald-800 dark:text-emerald-300">
                      {updater.latestRelease.name}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={updater.dismissBanner}
                    className="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 whitespace-nowrap shrink-0 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
                  >
                    Tutup
                  </button>
                  <a
                    href={updater.latestRelease.apkUrl || updater.latestRelease.htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap shrink-0"
                  >
                    {updater.latestRelease.apkUrl ? (
                      <>
                        <Download className="h-3.5 w-3.5" />
                        Unduh APK
                      </>
                    ) : (
                      <>
                        <ExternalLink className="h-3.5 w-3.5" />
                        Lihat Rilis
                      </>
                    )}
                  </a>
                </div>
              </div>
            )}

            {syncNotice && (
              <div className="mb-6 flex items-center justify-between gap-4 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs font-medium text-blue-800 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-300">
                <span>{syncNotice}</span>
                <button
                  type="button"
                  onClick={() => setSyncNotice(null)}
                  className="text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-200"
                >
                  Tutup
                </button>
              </div>
            )}

            {activeTab === 'upload' && (
              <UploadWorkspace
                config={config}
                prefs={prefs}
                isOnline={isOnline}
                stagedFiles={stagedFiles}
                recentUploads={history}
                passphrase={passphrase}
                scanSecretsBeforeUpload={security.scanSecretsBeforeUpload}
                onPassphraseChange={setPassphrase}
                onUpdatePrefs={handleUpdatePrefs}
                onAddFiles={handleAddFiles}
                onRemoveStaged={handleRemoveStaged}
                onClearStaged={() => setStagedFiles([])}
                onBundleStagedAsZip={handleBundleStagedAsZip}
                onUpdateStagedOptions={handleUpdateStagedOptions}
                onUploadAll={handleUploadAll}
                onUploadSingle={handleUploadSingle}
                onPreviewFile={(file) => setPreviewTarget({ kind: 'file', file })}
                onPreviewHistory={(item) => setPreviewTarget({ kind: 'history', item })}
                onOpenSettings={() => setActiveTab('settings')}
              />
            )}

            {activeTab === 'repos' && (
              <RepositoriesPanel
                config={config}
                isOnline={isOnline}
                onSelectConfig={(patch) => handleSaveConfig({ ...config, ...patch })}
                onNavigateTab={(tab) => setActiveTab(tab)}
              />
            )}

            {activeTab === 'zip-deploy' && (
              <ZipDeployerPanel
                config={config}
                isOnline={isOnline}
                onPreviewFile={(file) => setPreviewTarget({ kind: 'file', file })}
                onOpenSettings={() => setActiveTab('settings')}
              />
            )}

            {activeTab === 'pages-deploy' && (
              <PagesDeployerPanel
                config={config}
                isOnline={isOnline}
                onPreviewFile={(file) => setPreviewTarget({ kind: 'file', file })}
                onOpenSettings={() => setActiveTab('settings')}
              />
            )}

            {activeTab === 'history' && (
              <HistoryPanel
                history={history}
                onPreview={(item) => setPreviewTarget({ kind: 'history', item })}
                onDeleteLocal={handleDeleteLocalHistory}
                onDeleteRemoteAndLocal={handleDeleteRemoteAndLocal}
                onGoToUpload={() => setActiveTab('upload')}
                isOnline={isOnline}
                hasToken={Boolean(config.token.trim())}
              />
            )}

            {activeTab === 'queue' && (
              <OfflineQueuePanel
                queue={queue}
                isOnline={isOnline}
                isSyncing={isSyncing}
                onSyncAll={() => void syncAllQueued()}
                onPreview={(item) => setPreviewTarget({ kind: 'queued', item })}
                onRemoveItem={(id) => void handleRemoveQueued(id)}
              />
            )}

            {activeTab === 'terminal' && (
              <TerminalPanel
                config={config}
                isOnline={isOnline}
                theme={theme}
                manualOffline={manualOffline}
                history={history}
                queue={queue}
                onUpdateConfig={(patch) => handleSaveConfig({ ...config, ...patch })}
                onSetTheme={(mode) => setTheme(mode)}
                onSetManualOffline={(offline) => {
                  setManualOffline(offline);
                  saveManualOffline(offline);
                }}
                onSyncQueue={syncAllQueued}
                onNavigateTab={(tab) => setActiveTab(tab)}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsPanel
                config={config}
                security={security}
                isOnline={isOnline}
                onSaveConfig={handleSaveConfig}
                onUpdateSecurity={handleUpdateSecurity}
                onClearToken={handleClearToken}
                onLockNow={handleLockApp}
              />
            )}

            {activeTab === 'about' && (
              <AboutPanel
                isOnline={isOnline}
                updater={{
                  currentBuild: updater.currentBuild,
                  prefs: updater.prefs,
                  checking: updater.checking,
                  updating: updater.updating,
                  latestBuild: updater.latestBuild,
                  latestRelease: updater.latestRelease,
                  updateAvailable: updater.updateAvailable,
                  releaseAvailable: updater.releaseAvailable,
                  lastCheckedAt: updater.lastCheckedAt,
                  error: updater.error,
                  onUpdatePrefs: updater.updatePrefs,
                  onCheckNow: () => updater.checkNow(false),
                  onApplyUpdate: updater.applyUpdate,
                }}
                onGoToUpload={() => setActiveTab('upload')}
                onGoToSettings={() => setActiveTab('settings')}
              />
            )}

            {activeTab === 'privacy' && <PrivacyPanel />}

            {activeTab === 'guide' && (
              <GuidePanel
                onGoToUpload={() => setActiveTab('upload')}
                onGoToSettings={() => setActiveTab('settings')}
              />
            )}
          </main>

          <footer className="border-t border-slate-200 px-4 py-4 text-center text-xs text-slate-500 tabular-nums lg:px-8 dark:border-slate-800 dark:text-slate-400">
            Copyright &copy; {new Date().getFullYear()} | Aed Studio Creative
          </footer>
        </div>
      </div>

      {/* In-App File Previewer & AES-256 Decryptor Modal */}
      <FilePreviewModal
        target={previewTarget}
        config={config}
        isOnline={isOnline}
        onClose={() => setPreviewTarget(null)}
      />

      {/* Android Back Exit Confirmation Dialog */}
      {showExitDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="exit-dialog-title"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center gap-3 text-slate-900 dark:text-slate-100">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <LogOut className="h-4 w-4" />
              </div>
              <h2 id="exit-dialog-title" className="text-base font-semibold">
                Keluar dari Aplikasi?
              </h2>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Apakah Anda yakin ingin keluar dari GitDrop? File di antrean offline dan pengaturan Anda tetap tersimpan aman di perangkat.
            </p>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowExitDialog(false)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowExitDialog(false);
                  if (Capacitor.isNativePlatform()) {
                    void CapacitorApp.exitApp();
                  }
                }}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-red-700"
              >
                Ya, Keluar
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Security Notice Toast */}
      {securityNotice && !isLocked && (
        <div className="fixed bottom-4 right-4 z-[90] flex max-w-sm items-center gap-3 rounded-xl border border-slate-700 bg-slate-900/95 px-4 py-2.5 text-xs font-medium text-slate-100 shadow-lg backdrop-blur-xs">
          <ShieldCheck className="h-4 w-4 shrink-0 text-blue-400" />
          <span className="leading-snug">{securityNotice}</span>
          <button
            type="button"
            onClick={clearSecurityNotice}
            aria-label="Tutup pemberitahuan"
            className="text-slate-400 hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Privacy Blur Shield when Window Loses Focus */}
      {windowBlurred && !isLocked && (
        <div className="fixed inset-0 z-[95] flex flex-col items-center justify-center bg-slate-950/75 p-6 text-center backdrop-blur-xl">
          <Lock className="h-8 w-8 text-blue-400" />
          <p className="mt-3 font-display text-base font-semibold text-slate-100">
            Layar Dilindungi
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Kembali ke jendela GitDrop untuk melanjutkan.
          </p>
        </div>
      )}

      {/* Local PIN Lock Screen Overlay */}
      {isLocked && security.pinEnabled && (
        <LockScreen
          pinHash={security.pinHash}
          pinSalt={security.pinSalt}
          onUnlock={() => setIsLocked(false)}
          onForgotResetToken={handleForgotPinReset}
        />
      )}
    </div>
  );
}
