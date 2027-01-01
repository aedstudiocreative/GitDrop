import { Capacitor } from '@capacitor/core';
import { isSafeHttpUrl, stripControlChars } from './security';

export interface BuildMetadata {
  version: string;
  buildId: string;
  commitSha: string;
  builtAt: string;
  releaseRepo?: string;
}

export interface UpdaterPreferences {
  autoCheck: boolean;
  releaseRepo: string; // optional "owner/repo" for checking latest GitHub Release / APK
}

export interface LatestReleaseInfo {
  tagName: string;
  name: string;
  publishedAt: string;
  htmlUrl: string;
  apkUrl: string | null;
  apkName: string | null;
}

const UPDATER_PREFS_KEY = 'gitdrop_updater_v1';

export const CURRENT_BUILD: BuildMetadata =
  typeof __GITDROP_BUILD__ !== 'undefined'
    ? __GITDROP_BUILD__
    : {
        version: '1.0.0',
        buildId: 'dev-local',
        commitSha: 'local',
        builtAt: new Date().toISOString(),
        releaseRepo: '',
      };

export function loadUpdaterPrefs(): UpdaterPreferences {
  const defaultRepo = CURRENT_BUILD.releaseRepo || '';
  try {
    const raw = localStorage.getItem(UPDATER_PREFS_KEY);
    if (!raw) return { autoCheck: true, releaseRepo: defaultRepo };
    const parsed = JSON.parse(raw) as Partial<UpdaterPreferences>;
    const savedRepo =
      typeof parsed.releaseRepo === 'string'
        ? stripControlChars(parsed.releaseRepo, 140)
        : '';
    return {
      autoCheck: typeof parsed.autoCheck === 'boolean' ? parsed.autoCheck : true,
      releaseRepo: savedRepo || defaultRepo,
    };
  } catch {
    return { autoCheck: true, releaseRepo: defaultRepo };
  }
}

export function saveUpdaterPrefs(prefs: UpdaterPreferences): void {
  localStorage.setItem(UPDATER_PREFS_KEY, JSON.stringify(prefs));
}

function isValidBuildMetadata(value: unknown): value is BuildMetadata {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.version === 'string' &&
    typeof obj.buildId === 'string' &&
    obj.buildId.length > 0 &&
    typeof obj.commitSha === 'string' &&
    typeof obj.builtAt === 'string'
  );
}

export async function fetchLatestBuildManifest(): Promise<BuildMetadata | null> {
  // On native Capacitor APK, local origin serves the bundled version.json; skip remote check unless web
  if (Capacitor.isNativePlatform()) {
    return null;
  }
  const baseUrl = import.meta.env.BASE_URL || './';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const manifestUrl = `${normalizedBase}version.json?t=${Date.now()}`;

  const res = await fetch(manifestUrl, {
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`Gagal memuat manifest versi (${res.status}).`);
  }
  const data: unknown = await res.json();
  if (!isValidBuildMetadata(data)) {
    throw new Error('Format version.json tidak valid.');
  }
  return data;
}

export function isNewerBuild(remote: BuildMetadata, current: BuildMetadata): boolean {
  if (remote.buildId === current.buildId) return false;
  if (remote.commitSha !== 'local' && current.commitSha !== 'local') {
    if (remote.commitSha !== current.commitSha) return true;
  }
  const remoteTime = Date.parse(remote.builtAt);
  const currentTime = Date.parse(current.builtAt);
  if (!Number.isNaN(remoteTime) && !Number.isNaN(currentTime)) {
    return remoteTime > currentTime + 1000;
  }
  return remote.buildId !== current.buildId;
}

function parseRepoSlug(slug: string): { owner: string; repo: string } | null {
  const clean = slug.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
  const parts = clean.split('/').filter(Boolean);
  if (parts.length !== 2) return null;
  const owner = parts[0].trim();
  const repo = parts[1].replace(/\.git$/i, '').trim();
  if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) return null;
  return { owner, repo };
}

export async function fetchLatestGitHubRelease(
  repoSlug: string,
  token?: string
): Promise<LatestReleaseInfo | null> {
  const parsed = parseRepoSlug(repoSlug);
  if (!parsed) return null;

  const headers: HeadersInit = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token?.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }

  const res = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(
      parsed.repo
    )}/releases/latest`,
    { headers, cache: 'no-store' }
  );

  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error(`Gagal memeriksa rilis GitHub (${res.status}).`);
  }

  const data = (await res.json()) as {
    tag_name?: string;
    name?: string;
    published_at?: string;
    html_url?: string;
    assets?: Array<{ name?: string; browser_download_url?: string }>;
  };

  if (!data.tag_name || !isSafeHttpUrl(data.html_url)) {
    return null;
  }

  const apkAssets = Array.isArray(data.assets)
    ? data.assets.filter(
        (a) =>
          typeof a.name === 'string' &&
          a.name.toLowerCase().endsWith('.apk') &&
          isSafeHttpUrl(a.browser_download_url)
      )
    : [];
  const apkAsset =
    apkAssets.find((a) => !a.name!.toLowerCase().includes('debug')) || apkAssets[0];

  return {
    tagName: data.tag_name,
    name: data.name || data.tag_name,
    publishedAt: data.published_at || '',
    htmlUrl: data.html_url!,
    apkUrl: apkAsset?.browser_download_url || null,
    apkName: apkAsset?.name || null,
  };
}

function normalizeVersionParts(raw: string): number[] | null {
  const cleaned = raw.trim().replace(/^v/i, '').split('-')[0];
  if (!/^\d+(\.\d+)*$/.test(cleaned)) return null;
  return cleaned.split('.').map((n) => parseInt(n, 10));
}

export function isNewerReleaseTag(remoteTag: string, currentVersion: string): boolean {
  const r = normalizeVersionParts(remoteTag);
  const c = normalizeVersionParts(currentVersion);
  if (!r || !c) {
    return remoteTag.trim().replace(/^v/i, '') !== currentVersion.trim().replace(/^v/i, '');
  }
  const len = Math.max(r.length, c.length);
  for (let i = 0; i < len; i++) {
    const rv = r[i] ?? 0;
    const cv = c[i] ?? 0;
    if (rv > cv) return true;
    if (rv < cv) return false;
  }
  return false;
}

export function formatBuildDate(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(ts));
}

export async function applyWebUpdateAndReload(): Promise<void> {
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations.map(async (reg) => {
          try {
            await reg.update();
            if (reg.waiting) {
              reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            }
          } catch {
            // Non-fatal
          }
        })
      );
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    // Proceed to reload even if cache cleanup fails
  }
  const url = new URL(window.location.href);
  url.searchParams.set('v', String(Date.now()));
  window.location.replace(url.toString());
}
