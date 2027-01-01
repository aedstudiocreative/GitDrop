import { useCallback, useEffect, useRef, useState } from 'react';
import {
  applyWebUpdateAndReload,
  CURRENT_BUILD,
  fetchLatestBuildManifest,
  fetchLatestGitHubRelease,
  isNewerBuild,
  isNewerReleaseTag,
  loadUpdaterPrefs,
  saveUpdaterPrefs,
  type BuildMetadata,
  type LatestReleaseInfo,
  type UpdaterPreferences,
} from '../lib/updater';

const CHECK_INTERVAL_MS = 15 * 60 * 1000;

export function useAppUpdater(isOnline: boolean, githubToken?: string) {
  const [prefs, setPrefs] = useState<UpdaterPreferences>(() => loadUpdaterPrefs());
  const [checking, setChecking] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [latestBuild, setLatestBuild] = useState<BuildMetadata | null>(null);
  const [latestRelease, setLatestRelease] = useState<LatestReleaseInfo | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [releaseAvailable, setReleaseAvailable] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dismissedBuildId, setDismissedBuildId] = useState<string | null>(null);
  const [dismissedTag, setDismissedTag] = useState<string | null>(null);
  const checkingRef = useRef(false);

  const updatePrefs = useCallback((next: UpdaterPreferences) => {
    setPrefs(next);
    saveUpdaterPrefs(next);
  }, []);

  const checkNow = useCallback(
    async (silent = false) => {
      if (checkingRef.current || !isOnline) return;
      checkingRef.current = true;
      setChecking(true);
      if (!silent) setError(null);

      try {
        const errors: string[] = [];

        try {
          const remote = await fetchLatestBuildManifest();
          if (remote) {
            setLatestBuild(remote);
            setUpdateAvailable(isNewerBuild(remote, CURRENT_BUILD));
          }
        } catch (err) {
          if (!silent) {
            errors.push(
              err instanceof Error ? err.message : 'Gagal memeriksa build web terbaru.'
            );
          }
        }

        if (prefs.releaseRepo.trim()) {
          try {
            const release = await fetchLatestGitHubRelease(prefs.releaseRepo, githubToken);
            setLatestRelease(release);
            setReleaseAvailable(
              Boolean(release && isNewerReleaseTag(release.tagName, CURRENT_BUILD.version))
            );
          } catch (err) {
            if (!silent) {
              errors.push(
                err instanceof Error ? err.message : 'Gagal memeriksa rilis APK terbaru.'
              );
            }
          }
        } else {
          setLatestRelease(null);
          setReleaseAvailable(false);
        }

        setLastCheckedAt(Date.now());
        if (!silent && errors.length > 0) {
          setError(errors.join(' '));
        }
      } finally {
        checkingRef.current = false;
        setChecking(false);
      }
    },
    [isOnline, prefs.releaseRepo, githubToken]
  );

  // Automatic check on startup, online reconnect, tab return, and periodic interval
  useEffect(() => {
    if (!prefs.autoCheck || !isOnline) return;

    const initialTimer = window.setTimeout(() => {
      void checkNow(true);
    }, 3000);

    const intervalId = window.setInterval(() => {
      void checkNow(true);
    }, CHECK_INTERVAL_MS);

    const handleVisibility = () => {
      if (!document.hidden && navigator.onLine) {
        void checkNow(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [prefs.autoCheck, isOnline, checkNow]);

  // Listen for Service Worker updates automatically
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let active = true;
    const handleControllerChange = () => {
      if (!active) return;
      void checkNow(true);
    };
    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    return () => {
      active = false;
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
    };
  }, [checkNow]);

  const applyUpdate = useCallback(async () => {
    setUpdating(true);
    await applyWebUpdateAndReload();
  }, []);

  const showWebBanner =
    updateAvailable &&
    latestBuild !== null &&
    dismissedBuildId !== latestBuild.buildId;

  const showReleaseBanner =
    !showWebBanner &&
    releaseAvailable &&
    latestRelease !== null &&
    dismissedTag !== latestRelease.tagName;

  const dismissBanner = useCallback(() => {
    if (showWebBanner && latestBuild) {
      setDismissedBuildId(latestBuild.buildId);
    } else if (showReleaseBanner && latestRelease) {
      setDismissedTag(latestRelease.tagName);
    }
  }, [showWebBanner, showReleaseBanner, latestBuild, latestRelease]);

  return {
    currentBuild: CURRENT_BUILD,
    prefs,
    checking,
    updating,
    latestBuild,
    latestRelease,
    updateAvailable,
    releaseAvailable,
    lastCheckedAt,
    error,
    showWebBanner,
    showReleaseBanner,
    updatePrefs,
    checkNow,
    applyUpdate,
    dismissBanner,
  };
}
