import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  formatBuildDate,
  type BuildMetadata,
  type LatestReleaseInfo,
  type UpdaterPreferences,
} from '../lib/updater';

interface UpdateSettingsSectionProps {
  currentBuild: BuildMetadata;
  prefs: UpdaterPreferences;
  checking: boolean;
  updating: boolean;
  isOnline: boolean;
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

export const UpdateSettingsSection: React.FC<UpdateSettingsSectionProps> = ({
  currentBuild,
  prefs,
  checking,
  updating,
  isOnline,
  latestBuild,
  latestRelease,
  updateAvailable,
  releaseAvailable,
  lastCheckedAt,
  error,
  onUpdatePrefs,
  onCheckNow,
  onApplyUpdate,
}) => {
  const [repoInput, setRepoInput] = useState(prefs.releaseRepo);

  useEffect(() => {
    setRepoInput(prefs.releaseRepo);
  }, [prefs.releaseRepo]);

  const handleSaveRepo = () => {
    onUpdatePrefs({ ...prefs, releaseRepo: repoInput.trim() });
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div className="flex items-start gap-3">
          <ArrowUpCircle className="mt-0.5 h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" />
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Pembaruan Versi Otomatis
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Membandingkan langsung dengan manifest build terbaru (<code className="font-mono">version.json</code>) dan opsional rilis GitHub/APK.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void onCheckNow()}
          disabled={checking || !isOnline}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          {checking ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          {checking ? 'Memeriksa...' : 'Periksa Update'}
        </button>
      </div>

      {/* Current Build Info Grid */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Versi Saat Ini
          </p>
          <p className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
            v{currentBuild.version}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            ID Build / Commit
          </p>
          <p className="mt-1 truncate font-mono text-xs font-medium text-slate-900 tabular-nums dark:text-slate-100" title={currentBuild.buildId}>
            {currentBuild.commitSha} · {currentBuild.buildId}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Waktu Build
          </p>
          <p className="mt-1 text-xs font-medium text-slate-900 tabular-nums dark:text-slate-100">
            {formatBuildDate(currentBuild.builtAt)}
          </p>
        </div>
      </div>

      {/* Check Status */}
      <div className="mt-4 space-y-3">
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50/70 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-400">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {updateAvailable && latestBuild && (
          <div className="flex flex-col gap-3 rounded-lg border border-blue-200 bg-blue-50/80 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-blue-900/50 dark:bg-blue-950/30">
            <div className="text-xs text-blue-900 dark:text-blue-200">
              <p className="font-semibold">
                Build baru tersedia: v{latestBuild.version} ({latestBuild.commitSha})
              </p>
              <p className="mt-0.5 text-blue-800 tabular-nums dark:text-blue-300">
                Dibuat pada {formatBuildDate(latestBuild.builtAt)} · ID: {latestBuild.buildId}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onApplyUpdate()}
              disabled={updating}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {updating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {updating ? 'Memperbarui...' : 'Perbarui Sekarang'}
            </button>
          </div>
        )}

        {releaseAvailable && latestRelease && (
          <div className="flex flex-col gap-3 rounded-lg border border-emerald-200 bg-emerald-50/80 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-emerald-900/50 dark:bg-emerald-950/30">
            <div className="text-xs text-emerald-900 dark:text-emerald-200">
              <p className="font-semibold">
                Rilis APK terbaru tersedia: {latestRelease.tagName}
              </p>
              <p className="mt-0.5 text-emerald-800 dark:text-emerald-300">
                {latestRelease.name}
                {latestRelease.publishedAt
                  ? ` · ${formatBuildDate(latestRelease.publishedAt)}`
                  : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {latestRelease.apkUrl && (
                <a
                  href={latestRelease.apkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  Unduh APK
                </a>
              )}
              <a
                href={latestRelease.htmlUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50 whitespace-nowrap shrink-0 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Lihat Rilis
              </a>
            </div>
          </div>
        )}

        {!updateAvailable && !releaseAvailable && lastCheckedAt && !error && (
          <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span className="tabular-nums">
              Sudah menggunakan build terbaru · Terakhir dicek{' '}
              {formatBuildDate(new Date(lastCheckedAt).toISOString())}
            </span>
          </div>
        )}
      </div>

      {/* Preferences */}
      <div className="mt-5 space-y-4 border-t border-slate-200 pt-5 dark:border-slate-800">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Periksa Update Otomatis
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Mengecek build terbaru saat aplikasi dibuka, saat kembali online, dan setiap 15 menit.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.autoCheck}
            aria-label="Periksa Update Otomatis"
            onClick={() => onUpdatePrefs({ ...prefs, autoCheck: !prefs.autoCheck })}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
              prefs.autoCheck ? 'bg-blue-600' : 'bg-slate-200 dark:bg-slate-700'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                prefs.autoCheck ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div>
          <label
            htmlFor="updater-release-repo"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Repo Rilis GitHub (Opsional — untuk Update APK Android)
          </label>
          <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
            <input
              id="updater-release-repo"
              type="text"
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
              placeholder="contoh: username/gitdrop"
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={handleSaveRepo}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Simpan Repo Rilis
            </button>
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {currentBuild.releaseRepo ? (
              <>
                Terdeteksi otomatis dari build: <code className="font-mono text-slate-700 dark:text-slate-300">{currentBuild.releaseRepo}</code>.{' '}
              </>
            ) : null}
            Setiap push ke GitHub atau rilis tag baru otomatis menerbitkan APK dan memperbarui <code className="font-mono">version.json</code>.
          </p>
        </div>
      </div>
    </div>
  );
};
