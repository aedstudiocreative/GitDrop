import type { GitHubConfig } from '../types';
import {
  deployUnpackedZipToGitHub,
  type UnpackedZipEntry,
  type ZipDeployProgress,
} from './zipDeployer';

const GITHUB_API = 'https://api.github.com';

export type PagesSourcePath = '/' | '/docs';

export interface GitHubPagesInfo {
  enabled: boolean;
  htmlUrl: string;
  status: string | null;
  sourceBranch: string;
  sourcePath: PagesSourcePath;
  cname: string | null;
  httpsEnforced: boolean;
  latestBuildStatus?: 'queued' | 'building' | 'built' | 'errored' | null;
  latestBuildError?: string | null;
  latestBuildUpdatedAt?: string | null;
}

function buildHeaders(token: string): HeadersInit {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token.trim()}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
  };
}

export function deriveDefaultPagesUrl(owner: string, repo: string): string {
  const cleanOwner = owner.trim();
  const cleanRepo = repo.trim();
  if (cleanRepo.toLowerCase() === `${cleanOwner.toLowerCase()}.github.io`) {
    return `https://${cleanOwner.toLowerCase()}.github.io/`;
  }
  return `https://${cleanOwner.toLowerCase()}.github.io/${encodeURIComponent(cleanRepo)}/`;
}

export async function fetchGitHubPagesStatus(config: GitHubConfig): Promise<GitHubPagesInfo> {
  const token = config.token.trim();
  const owner = config.owner.trim();
  const repo = config.repo.trim();

  if (!token || !owner || !repo) {
    throw new Error('Konfigurasi Token & Repositori GitHub belum lengkap.');
  }

  const headers = buildHeaders(token);
  const baseUrl = `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  const res = await fetch(`${baseUrl}/pages`, { headers });

  if (res.status === 404) {
    return {
      enabled: false,
      htmlUrl: deriveDefaultPagesUrl(owner, repo),
      status: null,
      sourceBranch: 'gh-pages',
      sourcePath: '/',
      cname: null,
      httpsEnforced: true,
    };
  }

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || `Gagal memeriksa status GitHub Pages (${res.status}).`);
  }

  const data = (await res.json()) as {
    html_url?: string;
    status?: string | null;
    cname?: string | null;
    https_enforced?: boolean;
    source?: { branch?: string; path?: string };
  };

  let latestBuildStatus: GitHubPagesInfo['latestBuildStatus'] = null;
  let latestBuildError: string | null = null;
  let latestBuildUpdatedAt: string | null = null;

  try {
    const buildRes = await fetch(`${baseUrl}/pages/builds/latest`, { headers });
    if (buildRes.ok) {
      const buildData = (await buildRes.json()) as {
        status?: 'queued' | 'building' | 'built' | 'errored';
        error?: { message?: string | null };
        updated_at?: string;
      };
      latestBuildStatus = buildData.status ?? null;
      latestBuildError = buildData.error?.message ?? null;
      latestBuildUpdatedAt = buildData.updated_at ?? null;
    }
  } catch {
    // Non-fatal
  }

  return {
    enabled: true,
    htmlUrl: data.html_url || deriveDefaultPagesUrl(owner, repo),
    status: data.status ?? null,
    sourceBranch: data.source?.branch || 'gh-pages',
    sourcePath: data.source?.path === '/docs' ? '/docs' : '/',
    cname: data.cname ?? null,
    httpsEnforced: Boolean(data.https_enforced),
    latestBuildStatus,
    latestBuildError,
    latestBuildUpdatedAt,
  };
}

export async function configureGitHubPages(params: {
  config: GitHubConfig;
  branch: string;
  path: PagesSourcePath;
  cname?: string;
}): Promise<GitHubPagesInfo> {
  const { config, branch, path, cname } = params;
  const token = config.token.trim();
  const owner = config.owner.trim();
  const repo = config.repo.trim();

  if (!token || !owner || !repo) {
    throw new Error('Konfigurasi Token & Repositori GitHub belum lengkap.');
  }

  const headers = buildHeaders(token);
  const baseUrl = `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  const existing = await fetch(`${baseUrl}/pages`, { headers });

  if (existing.status === 404) {
    const createRes = await fetch(`${baseUrl}/pages`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        build_type: 'legacy',
        source: {
          branch,
          path,
        },
      }),
    });

    if (!createRes.ok) {
      const err = (await createRes.json().catch(() => ({}))) as { message?: string };
      const msg = err.message || '';
      if (createRes.status === 403 || /resource not accessible/i.test(msg)) {
        throw new Error(
          `Akses GitHub Pages ditolak (${msg || '403'}). Pastikan token memiliki izin Pages: Read and write (Fine-grained PAT) atau scope "repo" (Classic PAT).`
        );
      }
      throw new Error(
        msg ||
          `Gagal mengaktifkan GitHub Pages (${createRes.status}). Pastikan repositori bersifat Publik atau mendukung Pages.`
      );
    }

    if (cname?.trim()) {
      await fetch(`${baseUrl}/pages`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          cname: cname.trim(),
          source: { branch, path },
        }),
      }).catch(() => undefined);
    }
  } else if (existing.ok) {
    const updateBody: Record<string, unknown> = {
      source: {
        branch,
        path,
      },
    };
    if (cname !== undefined) {
      updateBody.cname = cname.trim() || null;
    }

    const updateRes = await fetch(`${baseUrl}/pages`, {
      method: 'PUT',
      headers,
      body: JSON.stringify(updateBody),
    });

    if (!updateRes.ok) {
      const err = (await updateRes.json().catch(() => ({}))) as { message?: string };
      const msg = err.message || '';
      if (updateRes.status === 403 || /resource not accessible/i.test(msg)) {
        throw new Error(
          `Gagal memperbarui GitHub Pages (${msg || '403'}). Pastikan token memiliki izin Pages: Read and write.`
        );
      }
      throw new Error(msg || `Gagal memperbarui sumber GitHub Pages (${updateRes.status}).`);
    }
  }

  return fetchGitHubPagesStatus(config);
}

export async function disableGitHubPages(config: GitHubConfig): Promise<void> {
  const token = config.token.trim();
  const owner = config.owner.trim();
  const repo = config.repo.trim();

  if (!token || !owner || !repo) {
    throw new Error('Konfigurasi Token & Repositori GitHub belum lengkap.');
  }

  const res = await fetch(
    `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pages`,
    {
      method: 'DELETE',
      headers: buildHeaders(token),
    }
  );

  if (!res.ok && res.status !== 404) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || `Gagal menonaktifkan GitHub Pages (${res.status}).`);
  }
}

export async function deployToGitHubPages(params: {
  config: GitHubConfig;
  entries: UnpackedZipEntry[];
  pagesBranch: string;
  pagesPath: PagesSourcePath;
  commitMessage: string;
  addNoJekyll: boolean;
  addSpa404: boolean;
  customDomain: string;
  cleanSync: boolean;
  onProgress?: (progress: ZipDeployProgress) => void;
}): Promise<{
  commitSha: string;
  commitUrl: string;
  fileCount: number;
  pagesInfo: GitHubPagesInfo;
}> {
  const {
    config,
    entries,
    pagesBranch,
    pagesPath,
    commitMessage,
    addNoJekyll,
    addSpa404,
    customDomain,
    cleanSync,
    onProgress,
  } = params;

  const selected = entries.filter((e) => e.selected);
  if (selected.length === 0) {
    throw new Error('Tambahkan minimal satu file situs statis untuk di-deploy.');
  }

  const finalEntries: UnpackedZipEntry[] = [...selected];
  const existingPaths = new Set(finalEntries.map((e) => e.cleanPath.toLowerCase()));

  if (addNoJekyll && !existingPaths.has('.nojekyll')) {
    finalEntries.push({
      id: '__nojekyll__',
      rawPath: '.nojekyll',
      cleanPath: '.nojekyll',
      name: '.nojekyll',
      bytes: new Uint8Array(0),
      size: 0,
      selected: true,
    });
  }

  if (addSpa404 && !existingPaths.has('404.html')) {
    const indexEntry = finalEntries.find((e) => e.cleanPath.toLowerCase() === 'index.html');
    if (indexEntry) {
      finalEntries.push({
        id: '__spa404__',
        rawPath: '404.html',
        cleanPath: '404.html',
        name: '404.html',
        bytes: indexEntry.bytes,
        size: indexEntry.bytes.byteLength,
        selected: true,
      });
    }
  }

  const trimmedDomain = customDomain.trim();
  if (trimmedDomain && !existingPaths.has('cname')) {
    const domainBytes = new TextEncoder().encode(`${trimmedDomain}\n`);
    finalEntries.push({
      id: '__cname__',
      rawPath: 'CNAME',
      cleanPath: 'CNAME',
      name: 'CNAME',
      bytes: domainBytes,
      size: domainBytes.byteLength,
      selected: true,
    });
  }

  const targetFolder = pagesPath === '/docs' ? 'docs' : '';
  const deployMode = cleanSync
    ? pagesPath === '/docs'
      ? 'replace-folder'
      : 'replace-all'
    : 'merge';

  // Ensure branch exists or deploy atomically
  const branchConfig: GitHubConfig = {
    ...config,
    branch: pagesBranch,
  };

  const deployResult = await deployUnpackedZipToGitHub({
    config: branchConfig,
    entries: finalEntries,
    targetFolder,
    commitMessage:
      commitMessage.trim() || `chore: deploy static site (${finalEntries.length} files) to GitHub Pages`,
    mode: deployMode,
    onProgress,
  });

  // Enable or update GitHub Pages source to point at the deployed branch/path
  const pagesInfo = await configureGitHubPages({
    config,
    branch: pagesBranch,
    path: pagesPath,
    cname: trimmedDomain || undefined,
  });

  return {
    commitSha: deployResult.commitSha,
    commitUrl: deployResult.commitUrl,
    fileCount: deployResult.fileCount,
    pagesInfo,
  };
}
