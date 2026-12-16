import type { GitHubConfig, GitHubRepoInfo, GitHubUserInfo } from '../types';

const GITHUB_API = 'https://api.github.com';

function buildHeaders(token: string): HeadersInit {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token.trim()}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return btoa(binary);
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const cleaned = base64.replace(/\s/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function sanitizeRepoPath(basePath: string, fileName: string): string {
  const cleanBase = basePath
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .replace(/\/{2,}/g, '/');
  const safeFile = fileName
    .trim()
    .replace(/^\/+/, '')
    .replace(/[#?%]/g, '_');
  return cleanBase ? `${cleanBase}/${safeFile}` : safeFile;
}

export function encodePathSegments(repoPath: string): string {
  return repoPath
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

export function buildPublicUrls(owner: string, repo: string, branch: string, repoPath: string) {
  const encodedPath = encodePathSegments(repoPath);
  const encodedBranch = encodeURIComponent(branch);
  return {
    rawUrl: `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodedBranch}/${encodedPath}`,
    cdnUrl: `https://cdn.jsdelivr.net/gh/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}@${encodedBranch}/${encodedPath}`,
    blobUrl: `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/blob/${encodedBranch}/${encodedPath}`,
  };
}

export async function verifyGitHubConnection(
  token: string,
  owner?: string,
  repo?: string
): Promise<{
  user: GitHubUserInfo;
  repoInfo?: GitHubRepoInfo;
  branches?: string[];
}> {
  if (!token.trim()) {
    throw new Error('Personal Access Token GitHub wajib diisi.');
  }

  const userRes = await fetch(`${GITHUB_API}/user`, {
    headers: buildHeaders(token),
  });

  if (!userRes.ok) {
    if (userRes.status === 401) {
      throw new Error('Token GitHub tidak valid atau telah kedaluwarsa (401 Unauthorized).');
    }
    throw new Error(`Gagal memverifikasi token GitHub (${userRes.status}).`);
  }

  const user = (await userRes.json()) as GitHubUserInfo;

  if (!owner?.trim() || !repo?.trim()) {
    return { user };
  }

  const repoRes = await fetch(
    `${GITHUB_API}/repos/${encodeURIComponent(owner.trim())}/${encodeURIComponent(repo.trim())}`,
    { headers: buildHeaders(token) }
  );

  if (!repoRes.ok) {
    if (repoRes.status === 404) {
      throw new Error(
        `Repositori ${owner}/${repo} tidak ditemukan atau token tidak memiliki akses.`
      );
    }
    throw new Error(`Gagal memeriksa repositori (${repoRes.status}).`);
  }

  const repoInfo = (await repoRes.json()) as GitHubRepoInfo;

  let branches: string[] = [];
  try {
    const branchRes = await fetch(
      `${GITHUB_API}/repos/${encodeURIComponent(owner.trim())}/${encodeURIComponent(repo.trim())}/branches?per_page=30`,
      { headers: buildHeaders(token) }
    );
    if (branchRes.ok) {
      const data = (await branchRes.json()) as Array<{ name: string }>;
      branches = data.map((b) => b.name);
    }
  } catch {
    // Non-fatal
  }

  return { user, repoInfo, branches };
}

export async function listUserRepositories(
  token: string
): Promise<Array<{ full_name: string; owner: string; name: string; default_branch: string; private: boolean }>> {
  if (!token.trim()) return [];
  const res = await fetch(`${GITHUB_API}/user/repos?sort=updated&per_page=30&affiliation=owner,collaborator`, {
    headers: buildHeaders(token),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as Array<{
    full_name: string;
    owner: { login: string };
    name: string;
    default_branch: string;
    private: boolean;
  }>;
  return data.map((r) => ({
    full_name: r.full_name,
    owner: r.owner.login,
    name: r.name,
    default_branch: r.default_branch,
    private: r.private,
  }));
}

async function getExistingFileSha(
  token: string,
  owner: string,
  repo: string,
  branch: string,
  repoPath: string
): Promise<string | null> {
  const encodedPath = encodePathSegments(repoPath);
  const res = await fetch(
    `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`,
    { headers: buildHeaders(token) }
  );
  if (res.status === 404) return null;
  if (!res.ok) return null;
  const data = (await res.json()) as { sha?: string };
  return data.sha ?? null;
}

function appendUniqueSuffix(fileName: string): string {
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
  const dotIdx = fileName.indexOf('.');
  if (dotIdx <= 0) return `${fileName}-${stamp}`;
  return `${fileName.slice(0, dotIdx)}-${stamp}${fileName.slice(dotIdx)}`;
}

export interface GitHubUploadResult {
  repoPath: string;
  uploadedName: string;
  sha: string;
  rawUrl: string;
  cdnUrl: string;
  blobUrl: string;
}

export async function uploadPayloadToGitHub(params: {
  config: GitHubConfig;
  targetName: string;
  payload: Uint8Array;
  commitMessage?: string;
}): Promise<GitHubUploadResult> {
  const { config, payload } = params;
  const token = config.token.trim();
  const owner = config.owner.trim();
  const repo = config.repo.trim();
  const branch = config.branch.trim() || 'main';

  if (!token || !owner || !repo) {
    throw new Error(
      'Konfigurasi GitHub belum lengkap. Isi Token Akses, Pemilik, dan Nama Repositori di Pengaturan Token.'
    );
  }

  let finalName = params.targetName;
  let repoPath = sanitizeRepoPath(config.basePath, finalName);
  let existingSha = await getExistingFileSha(token, owner, repo, branch, repoPath);

  if (existingSha && !config.overwriteExisting) {
    finalName = appendUniqueSuffix(finalName);
    repoPath = sanitizeRepoPath(config.basePath, finalName);
    existingSha = await getExistingFileSha(token, owner, repo, branch, repoPath);
  }

  const encodedPath = encodePathSegments(repoPath);
  const message = (
    params.commitMessage ||
    config.commitTemplate ||
    'chore: upload {filename} via GitDrop'
  ).replace(/\{filename\}/g, finalName);

  const body: Record<string, string> = {
    message,
    content: uint8ArrayToBase64(payload),
    branch,
  };
  if (existingSha && config.overwriteExisting) {
    body.sha = existingSha;
  }

  const res = await fetch(
    `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`,
    {
      method: 'PUT',
      headers: {
        ...buildHeaders(token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }
  );

  if (!res.ok) {
    let errDetail = `HTTP ${res.status}`;
    try {
      const errJson = (await res.json()) as { message?: string };
      if (errJson.message) errDetail = errJson.message;
    } catch {
      // Ignore parse error
    }
    throw new Error(`Gagal mengunggah ke GitHub: ${errDetail}`);
  }

  const data = (await res.json()) as { content?: { sha?: string; path?: string } };
  const finalRepoPath = data.content?.path || repoPath;
  const urls = buildPublicUrls(owner, repo, branch, finalRepoPath);

  return {
    repoPath: finalRepoPath,
    uploadedName: finalName,
    sha: data.content?.sha || '',
    ...urls,
  };
}

export async function deleteFileFromGitHub(params: {
  token: string;
  owner: string;
  repo: string;
  branch: string;
  repoPath: string;
  sha?: string;
}): Promise<void> {
  const { token, owner, repo, branch, repoPath } = params;
  const sha =
    params.sha || (await getExistingFileSha(token, owner, repo, branch, repoPath));
  if (!sha) {
    throw new Error('SHA file tidak ditemukan di repositori.');
  }
  const encodedPath = encodePathSegments(repoPath);
  const res = await fetch(
    `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`,
    {
      method: 'DELETE',
      headers: {
        ...buildHeaders(token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: `chore: delete ${repoPath} via GitDrop`,
        sha,
        branch,
      }),
    }
  );
  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(errJson.message || `Gagal menghapus file dari GitHub (${res.status}).`);
  }
}

export async function fetchGitHubFileBytes(params: {
  rawUrl: string;
  token?: string;
  owner: string;
  repo: string;
  branch: string;
  repoPath: string;
}): Promise<Uint8Array> {
  // Try GitHub Contents API first if token exists (works for both public & private repos and avoids raw cache lag)
  if (params.token?.trim()) {
    const encodedPath = encodePathSegments(params.repoPath);
    const apiRes = await fetch(
      `${GITHUB_API}/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/contents/${encodedPath}?ref=${encodeURIComponent(params.branch)}`,
      { headers: buildHeaders(params.token) }
    );
    if (apiRes.ok) {
      const json = (await apiRes.json()) as { content?: string; download_url?: string };
      if (json.content) {
        return base64ToUint8Array(json.content);
      }
      if (json.download_url) {
        const dlRes = await fetch(json.download_url);
        if (dlRes.ok) {
          return new Uint8Array(await dlRes.arrayBuffer());
        }
      }
    }
  }

  const res = await fetch(params.rawUrl);
  if (!res.ok) {
    throw new Error(`Gagal mengambil file dari GitHub (${res.status}).`);
  }
  return new Uint8Array(await res.arrayBuffer());
}
