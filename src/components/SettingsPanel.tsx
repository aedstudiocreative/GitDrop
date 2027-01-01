import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  Eye,
  EyeOff,
  FolderGit2,
  KeyRound,
  Loader2,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatBytes } from '../lib/compression';
import { listUserRepositories, verifyGitHubConnection } from '../lib/github';
import { stripControlChars } from '../lib/security';
import { clearAllCachedPayloads, getCachedPayloadCount } from '../lib/storage';
import { SecuritySettingsSection } from './SecuritySettingsSection';
import { UpdateSettingsSection } from './UpdateSettingsSection';
import type {
  BuildMetadata,
  LatestReleaseInfo,
  UpdaterPreferences,
} from '../lib/updater';
import type { GitHubConfig, GitHubRepoInfo, GitHubUserInfo, SecuritySettings } from '../types';

export interface SettingsUpdaterProps {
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

interface SettingsPanelProps {
  config: GitHubConfig;
  security: SecuritySettings;
  updater: SettingsUpdaterProps;
  isOnline: boolean;
  onSaveConfig: (next: GitHubConfig) => void;
  onUpdateSecurity: (next: SecuritySettings) => void;
  onClearToken: () => void;
  onLockNow: () => void;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  config,
  security,
  updater,
  isOnline,
  onSaveConfig,
  onUpdateSecurity,
  onClearToken,
  onLockNow,
}) => {
  const [draft, setDraft] = useState<GitHubConfig>(config);
  const [showToken, setShowToken] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDraft(config);
  }, [config]);

  // Auto-hide revealed token after 15 seconds
  useEffect(() => {
    if (!showToken) return;
    const id = window.setTimeout(() => setShowToken(false), 15000);
    return () => window.clearTimeout(id);
  }, [showToken]);

  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifiedUser, setVerifiedUser] = useState<GitHubUserInfo | null>(null);
  const [verifiedRepo, setVerifiedRepo] = useState<GitHubRepoInfo | null>(null);
  const [branches, setBranches] = useState<string[]>([]);

  const [loadingRepos, setLoadingRepos] = useState(false);
  const [repos, setRepos] = useState<
    Array<{ full_name: string; owner: string; name: string; default_branch: string; private: boolean }>
  >([]);

  const [cachedCount, setCachedCount] = useState<number>(0);
  const [storageUsage, setStorageUsage] = useState<string>('—');
  const [cacheNotice, setCacheNotice] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);

  const refreshStorageStats = async () => {
    const count = await getCachedPayloadCount();
    setCachedCount(count);
    if (navigator.storage && typeof navigator.storage.estimate === 'function') {
      try {
        const est = await navigator.storage.estimate();
        if (typeof est.usage === 'number') {
          setStorageUsage(formatBytes(est.usage));
        }
      } catch {
        // Ignore
      }
    }
  };

  useEffect(() => {
    void refreshStorageStats();
  }, []);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveConfig({
      ...draft,
      token: draft.token.trim(),
      owner: draft.owner.trim(),
      repo: draft.repo.trim(),
      branch: draft.branch.trim() || 'main',
      basePath: draft.basePath.trim(),
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleVerify = async () => {
    if (!isOnline) {
      setVerifyError('Verifikasi memerlukan koneksi internet aktif.');
      return;
    }
    setVerifying(true);
    setVerifyError(null);
    setVerifiedUser(null);
    setVerifiedRepo(null);
    try {
      const res = await verifyGitHubConnection(draft.token, draft.owner, draft.repo);
      setVerifiedUser(res.user);
      if (res.repoInfo) setVerifiedRepo(res.repoInfo);
      if (res.branches && res.branches.length > 0) setBranches(res.branches);
      onSaveConfig({
        ...draft,
        token: draft.token.trim(),
        owner: draft.owner.trim(),
        repo: draft.repo.trim(),
        branch: draft.branch.trim() || res.repoInfo?.default_branch || 'main',
      });
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Gagal memverifikasi koneksi GitHub.');
    } finally {
      setVerifying(false);
    }
  };

  const handleFetchRepos = async () => {
    if (!isOnline || !draft.token.trim()) return;
    setLoadingRepos(true);
    setVerifyError(null);
    try {
      const list = await listUserRepositories(draft.token);
      setRepos(list);
      if (list.length === 0) {
        setVerifyError('Tidak ada repositori yang ditemukan untuk token ini.');
      }
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Gagal memuat daftar repositori.');
    } finally {
      setLoadingRepos(false);
    }
  };

  const handleClearCache = async () => {
    await clearAllCachedPayloads();
    await refreshStorageStats();
    setCacheNotice('Cache pratinjau lokal berhasil dibersihkan.');
    setTimeout(() => setCacheNotice(null), 2500);
  };

  const handleExportRepoPreset = () => {
    const safePreset = {
      owner: draft.owner,
      repo: draft.repo,
      branch: draft.branch,
      basePath: draft.basePath,
      commitTemplate: draft.commitTemplate,
      overwriteExisting: draft.overwriteExisting,
    };
    const blob = new Blob([JSON.stringify(safePreset, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'gitdrop-profil-repo.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleImportRepoPreset = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as Partial<GitHubConfig>;
      const next: GitHubConfig = {
        ...draft,
        owner:
          typeof parsed.owner === 'string'
            ? stripControlChars(parsed.owner, 100)
            : draft.owner,
        repo:
          typeof parsed.repo === 'string'
            ? stripControlChars(parsed.repo, 100)
            : draft.repo,
        branch:
          typeof parsed.branch === 'string'
            ? stripControlChars(parsed.branch, 120) || 'main'
            : draft.branch,
        basePath:
          typeof parsed.basePath === 'string'
            ? stripControlChars(parsed.basePath, 200)
            : draft.basePath,
        commitTemplate:
          typeof parsed.commitTemplate === 'string'
            ? stripControlChars(parsed.commitTemplate, 200)
            : draft.commitTemplate,
        overwriteExisting:
          typeof parsed.overwriteExisting === 'boolean'
            ? parsed.overwriteExisting
            : draft.overwriteExisting,
      };
      setDraft(next);
      onSaveConfig(next);
      setCacheNotice('Profil repositori berhasil dimuat.');
      setTimeout(() => setCacheNotice(null), 2500);
    } catch {
      setVerifyError('File preset JSON tidak valid.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Pengaturan Token &amp; Repositori
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Konfigurasikan Personal Access Token GitHub dan repositori tujuan untuk menghasilkan link unduhan publik.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]"
      >
        <div className="space-y-6">
          {/* Token Section */}
          <div>
            <div className="flex items-center justify-between gap-4">
              <label
                htmlFor="github-token"
                className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100"
              >
                <KeyRound className="h-4 w-4 text-slate-500" />
                GitHub Personal Access Token (PAT)
              </label>
              <button
                type="button"
                onClick={handleFetchRepos}
                disabled={!draft.token.trim() || !isOnline || loadingRepos}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-700 disabled:opacity-40 dark:text-blue-400 dark:hover:text-blue-300"
              >
                {loadingRepos ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Muat Daftar Repositori
              </button>
            </div>
            <div className="relative mt-2">
              <input
                id="github-token"
                type={showToken ? 'text' : 'password'}
                value={draft.token}
                onChange={(e) => setDraft({ ...draft, token: e.target.value })}
                placeholder="ghp_xxxxxxxxxxxxxxxxxxxx atau github_pat_..."
                autoComplete="off"
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-10 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => setShowToken((v) => !v)}
                aria-label={showToken ? 'Sembunyikan token' : 'Tampilkan token'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              <strong>Classic PAT:</strong> centang <code className="font-mono text-slate-700 dark:text-slate-300">repo</code> (+ <code className="font-mono text-slate-700 dark:text-slate-300">workflow</code> jika push <code className="font-mono">.github/workflows/</code>, + <code className="font-mono text-slate-700 dark:text-slate-300">delete_repo</code> untuk hapus repo).{' '}
              <strong>Fine-grained PAT:</strong> <code className="font-mono text-slate-700 dark:text-slate-300">Contents</code>, <code className="font-mono text-slate-700 dark:text-slate-300">Pages</code>, <code className="font-mono text-slate-700 dark:text-slate-300">Workflows</code>, dan <code className="font-mono text-slate-700 dark:text-slate-300">Administration</code> (Read &amp; Write sesuai fitur). Token hanya disimpan lokal di browser Anda.
            </p>
          </div>

          {repos.length > 0 && (
            <div>
              <label
                htmlFor="repo-picker"
                className="block text-sm font-medium text-slate-900 dark:text-slate-100"
              >
                Pilih Cepat dari Akun Anda
              </label>
              <select
                id="repo-picker"
                value={draft.owner && draft.repo ? `${draft.owner}/${draft.repo}` : ''}
                onChange={(e) => {
                  const selected = repos.find((r) => r.full_name === e.target.value);
                  if (selected) {
                    setDraft({
                      ...draft,
                      owner: selected.owner,
                      repo: selected.name,
                      branch: selected.default_branch || 'main',
                    });
                  }
                }}
                className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="">-- Pilih repositori --</option>
                {repos.map((r) => (
                  <option key={r.full_name} value={r.full_name}>
                    {r.full_name} ({r.private ? 'Privat' : 'Publik'})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Repo Details Grid */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label
                htmlFor="repo-owner"
                className="block text-sm font-medium text-slate-900 dark:text-slate-100"
              >
                Pemilik / Organisasi
              </label>
              <input
                id="repo-owner"
                type="text"
                value={draft.owner}
                onChange={(e) => setDraft({ ...draft, owner: e.target.value })}
                placeholder="username"
                className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="repo-name"
                className="flex items-center gap-1.5 text-sm font-medium text-slate-900 dark:text-slate-100"
              >
                <FolderGit2 className="h-4 w-4 text-slate-500" />
                Nama Repositori
              </label>
              <input
                id="repo-name"
                type="text"
                value={draft.repo}
                onChange={(e) => setDraft({ ...draft, repo: e.target.value })}
                placeholder="cdn-assets"
                className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="repo-branch"
                className="block text-sm font-medium text-slate-900 dark:text-slate-100"
              >
                Branch Tujuan
              </label>
              <input
                id="repo-branch"
                list="branch-suggestions"
                type="text"
                value={draft.branch}
                onChange={(e) => setDraft({ ...draft, branch: e.target.value })}
                placeholder="main"
                className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {branches.length > 0 && (
                <datalist id="branch-suggestions">
                  {branches.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
              )}
            </div>

            <div>
              <label
                htmlFor="base-path"
                className="block text-sm font-medium text-slate-900 dark:text-slate-100"
              >
                Folder Penyimpanan
              </label>
              <input
                id="base-path"
                type="text"
                value={draft.basePath}
                onChange={(e) => setDraft({ ...draft, basePath: e.target.value })}
                placeholder="uploads"
                className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label
                htmlFor="commit-template"
                className="block text-sm font-medium text-slate-900 dark:text-slate-100"
              >
                Template Pesan Commit
              </label>
              <input
                id="commit-template"
                type="text"
                value={draft.commitTemplate}
                onChange={(e) => setDraft({ ...draft, commitTemplate: e.target.value })}
                placeholder="chore: upload {filename} via GitDrop"
                className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="flex items-end pb-1">
              <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 px-4 py-2.5 text-sm text-slate-700 dark:border-slate-800 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={draft.overwriteExisting}
                  onChange={(e) => setDraft({ ...draft, overwriteExisting: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Timpa file jika nama sudah ada (jika tidak, buat suffix unik)</span>
              </label>
            </div>
          </div>

          {/* Verification Output */}
          {verifyError && (
            <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50/70 p-3.5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-400">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{verifyError}</span>
            </div>
          )}

          {verifiedUser && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 text-sm dark:border-emerald-900/50 dark:bg-emerald-950/20">
              <div className="flex items-center gap-2 font-medium text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  Terhubung sebagai <span className="font-mono">@{verifiedUser.login}</span>
                  {verifiedRepo ? ` · ${verifiedRepo.full_name}` : ''}
                </span>
              </div>
              {verifiedRepo && (
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                  <span>Visibilitas: {verifiedRepo.private ? 'Privat' : 'Publik'}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Izin Tulis: {verifiedRepo.permissions?.push ? 'Aktif' : 'Tidak tersedia'}
                  </span>
                </div>
              )}
              {verifiedRepo?.private && (
                <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
                  Catatan: Repositori ini bersifat privat. Link unduhan langsung memerlukan otentikasi GitHub agar dapat diakses publik. Gunakan repositori publik untuk CDN / tautan bebas akses.
                </p>
              )}
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5 dark:border-slate-800">
            <button
              type="button"
              onClick={handleVerify}
              disabled={verifying || !draft.token.trim()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {verifying ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              Verifikasi Koneksi
            </button>

            <div className="flex items-center gap-3">
              {savedNotice && (
                <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  Pengaturan tersimpan
                </span>
              )}
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
              >
                <Save className="h-4 w-4" />
                Simpan Pengaturan
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* Local Cache & Preset Management */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <Database className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Penyimpanan Lokal &amp; Profil Repositori
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                {cachedCount} pratinjau file tersimpan di IndexedDB · Estimasi penggunaan: {storageUsage}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={importRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => void handleImportRepoPreset(e)}
            />
            <button
              type="button"
              onClick={handleExportRepoPreset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" />
              Ekspor Profil Repo
            </button>
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Upload className="h-3.5 w-3.5" />
              Impor Profil Repo
            </button>
            <button
              type="button"
              onClick={() => void handleClearCache()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 whitespace-nowrap shrink-0 dark:border-red-900/40 dark:bg-slate-800 dark:text-red-400 dark:hover:bg-red-950/30"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Bersihkan Cache
            </button>
          </div>
        </div>

        {cacheNotice && (
          <p className="mt-3 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            {cacheNotice}
          </p>
        )}
      </div>

      {/* App Security & Copy-Paste Protection */}
      <SecuritySettingsSection
        security={security}
        onUpdateSecurity={onUpdateSecurity}
        onClearToken={onClearToken}
        onLockNow={onLockNow}
      />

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
