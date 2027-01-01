import type {
  DetailedGitHubRepo,
  GitHubBranchInfo,
  GitHubConfig,
  GitHubContentItem,
  GitHubOrgInfo,
  GitHubRepoInfo,
  GitHubUserInfo,
} from '../types';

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
  const cleanSegments = (raw: string) =>
    raw
      .replace(/[\u0000-\u001F\u007F]/g, '')
      .replace(/\\/g, '/')
      .split('/')
      .map((seg) => seg.trim())
      .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..')
      .map((seg) => seg.replace(/[#?%]/g, '_'));

  const baseParts = cleanSegments(basePath);
  const fileParts = cleanSegments(fileName);
  return [...baseParts, ...fileParts].join('/');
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
  const detailed = await fetchDetailedRepositories(token);
  return detailed.map((r) => ({
    full_name: r.full_name,
    owner: r.owner,
    name: r.name,
    default_branch: r.default_branch,
    private: r.private,
  }));
}

export async function fetchDetailedRepositories(
  token: string
): Promise<DetailedGitHubRepo[]> {
  if (!token.trim()) {
    throw new Error('Personal Access Token GitHub belum diisi.');
  }
  const res = await fetch(
    `${GITHUB_API}/user/repos?sort=updated&per_page=100&affiliation=owner,collaborator,organization_member`,
    { headers: buildHeaders(token) }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    if (res.status === 401) {
      throw new Error('Token GitHub tidak valid atau telah kedaluwarsa (401 Unauthorized).');
    }
    throw new Error(err.message || `Gagal memuat daftar repositori (${res.status}).`);
  }
  const data = (await res.json()) as Array<{
    id: number;
    name: string;
    full_name: string;
    owner: { login: string; avatar_url: string };
    private: boolean;
    description: string | null;
    homepage: string | null;
    html_url: string;
    default_branch: string;
    language: string | null;
    stargazers_count: number;
    forks_count: number;
    size: number;
    archived: boolean;
    has_pages: boolean;
    updated_at: string;
    pushed_at: string | null;
    permissions?: { push?: boolean; admin?: boolean };
  }>;
  return data.map((r) => ({
    id: r.id,
    name: r.name,
    full_name: r.full_name,
    owner: r.owner.login,
    owner_avatar: r.owner.avatar_url,
    private: r.private,
    description: r.description,
    homepage: r.homepage,
    html_url: r.html_url,
    default_branch: r.default_branch || 'main',
    language: r.language,
    stargazers_count: r.stargazers_count,
    forks_count: r.forks_count,
    size: r.size,
    archived: r.archived,
    has_pages: r.has_pages,
    updated_at: r.updated_at,
    pushed_at: r.pushed_at,
    permissions: r.permissions,
  }));
}

export async function fetchUserOrganizations(token: string): Promise<GitHubOrgInfo[]> {
  if (!token.trim()) return [];
  const res = await fetch(`${GITHUB_API}/user/orgs?per_page=50`, {
    headers: buildHeaders(token),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as Array<{ login: string; avatar_url: string }>;
  return data.map((o) => ({ login: o.login, avatar_url: o.avatar_url }));
}

export interface CreateRepoOptions {
  name: string;
  description?: string;
  homepage?: string;
  isPrivate: boolean;
  autoInit: boolean;
  gitignoreTemplate?: string;
  licenseTemplate?: string;
  ownerOrg?: string; // empty = personal account
}

export async function createGitHubRepository(
  token: string,
  options: CreateRepoOptions
): Promise<DetailedGitHubRepo> {
  const cleanToken = token.trim();
  const cleanName = options.name.trim();
  if (!cleanToken) throw new Error('Token GitHub wajib diisi.');
  if (!cleanName) throw new Error('Nama repositori wajib diisi.');

  const endpoint = options.ownerOrg?.trim()
    ? `${GITHUB_API}/orgs/${encodeURIComponent(options.ownerOrg.trim())}/repos`
    : `${GITHUB_API}/user/repos`;

  const body: Record<string, unknown> = {
    name: cleanName,
    private: options.isPrivate,
    auto_init: options.autoInit,
  };
  if (options.description?.trim()) body.description = options.description.trim();
  if (options.homepage?.trim()) body.homepage = options.homepage.trim();
  if (options.gitignoreTemplate?.trim()) body.gitignore_template = options.gitignoreTemplate.trim();
  if (options.licenseTemplate?.trim()) body.license_template = options.licenseTemplate.trim();

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      ...buildHeaders(cleanToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as {
      message?: string;
      errors?: Array<{ message?: string }>;
    };
    const detail = err.errors?.map((e) => e.message).filter(Boolean).join(', ');
    const msg = detail ? `${err.message}: ${detail}` : err.message || `HTTP ${res.status}`;
    if (res.status === 403 || /resource not accessible/i.test(msg)) {
      throw new Error(
        `Tidak diizinkan membuat repositori (${msg}). Gunakan Classic PAT dengan scope "repo", atau Fine-grained PAT dengan izin Administration: Read and write.`
      );
    }
    throw new Error(`Gagal membuat repositori: ${msg}`);
  }

  const r = (await res.json()) as {
    id: number;
    name: string;
    full_name: string;
    owner: { login: string; avatar_url: string };
    private: boolean;
    description: string | null;
    homepage: string | null;
    html_url: string;
    default_branch: string;
    language: string | null;
    stargazers_count: number;
    forks_count: number;
    size: number;
    archived: boolean;
    has_pages: boolean;
    updated_at: string;
    pushed_at: string | null;
    permissions?: { push?: boolean; admin?: boolean };
  };

  return {
    id: r.id,
    name: r.name,
    full_name: r.full_name,
    owner: r.owner.login,
    owner_avatar: r.owner.avatar_url,
    private: r.private,
    description: r.description,
    homepage: r.homepage,
    html_url: r.html_url,
    default_branch: r.default_branch || 'main',
    language: r.language,
    stargazers_count: r.stargazers_count,
    forks_count: r.forks_count,
    size: r.size,
    archived: r.archived,
    has_pages: r.has_pages,
    updated_at: r.updated_at,
    pushed_at: r.pushed_at,
    permissions: r.permissions,
  };
}

export async function updateGitHubRepository(
  token: string,
  owner: string,
  repo: string,
  patch: {
    description?: string;
    homepage?: string;
    private?: boolean;
    default_branch?: string;
    archived?: boolean;
  }
): Promise<DetailedGitHubRepo> {
  const res = await fetch(
    `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    {
      method: 'PATCH',
      headers: {
        ...buildHeaders(token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(patch),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    const msg = err.message || `HTTP ${res.status}`;
    if (res.status === 403 || /resource not accessible/i.test(msg)) {
      throw new Error(
        `Tidak diizinkan mengubah pengaturan repositori (${msg}). Perlu izin Administration: Read and write (Fine-grained) atau scope "repo" (Classic).`
      );
    }
    throw new Error(`Gagal memperbarui repositori: ${msg}`);
  }
  const r = (await res.json()) as {
    id: number;
    name: string;
    full_name: string;
    owner: { login: string; avatar_url: string };
    private: boolean;
    description: string | null;
    homepage: string | null;
    html_url: string;
    default_branch: string;
    language: string | null;
    stargazers_count: number;
    forks_count: number;
    size: number;
    archived: boolean;
    has_pages: boolean;
    updated_at: string;
    pushed_at: string | null;
    permissions?: { push?: boolean; admin?: boolean };
  };
  return {
    id: r.id,
    name: r.name,
    full_name: r.full_name,
    owner: r.owner.login,
    owner_avatar: r.owner.avatar_url,
    private: r.private,
    description: r.description,
    homepage: r.homepage,
    html_url: r.html_url,
    default_branch: r.default_branch || 'main',
    language: r.language,
    stargazers_count: r.stargazers_count,
    forks_count: r.forks_count,
    size: r.size,
    archived: r.archived,
    has_pages: r.has_pages,
    updated_at: r.updated_at,
    pushed_at: r.pushed_at,
    permissions: r.permissions,
  };
}

export async function deleteGitHubRepository(
  token: string,
  owner: string,
  repo: string
): Promise<void> {
  const res = await fetch(
    `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    {
      method: 'DELETE',
      headers: buildHeaders(token),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    const msg = err.message || `HTTP ${res.status}`;
    if (res.status === 403 || /resource not accessible/i.test(msg)) {
      throw new Error(
        `Tidak diizinkan menghapus repositori (${msg}). Aktifkan scope "delete_repo" pada Classic PAT atau izin Administration: Read and write.`
      );
    }
    throw new Error(`Gagal menghapus repositori: ${msg}`);
  }
}

export async function fetchRepoBranches(
  token: string,
  owner: string,
  repo: string
): Promise<GitHubBranchInfo[]> {
  const res = await fetch(
    `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches?per_page=100`,
    { headers: buildHeaders(token) }
  );
  if (!res.ok) {
    if (res.status === 404 || res.status === 409) return [];
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || `Gagal memuat daftar branch (${res.status}).`);
  }
  const data = (await res.json()) as Array<{
    name: string;
    protected: boolean;
    commit: { sha: string };
  }>;
  return data.map((b) => ({
    name: b.name,
    protected: Boolean(b.protected),
    sha: b.commit.sha,
  }));
}

export async function createRepoBranch(
  token: string,
  owner: string,
  repo: string,
  newBranchName: string,
  fromCommitSha: string
): Promise<void> {
  const cleanName = newBranchName.trim().replace(/^refs\/heads\//, '');
  if (!cleanName) throw new Error('Nama branch baru wajib diisi.');
  const res = await fetch(
    `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/refs`,
    {
      method: 'POST',
      headers: {
        ...buildHeaders(token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ref: `refs/heads/${cleanName}`,
        sha: fromCommitSha,
      }),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || `Gagal membuat branch "${cleanName}" (${res.status}).`);
  }
}

export async function deleteRepoBranch(
  token: string,
  owner: string,
  repo: string,
  branchName: string
): Promise<void> {
  const res = await fetch(
    `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/refs/heads/${encodeURIComponent(branchName)}`,
    {
      method: 'DELETE',
      headers: buildHeaders(token),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || `Gagal menghapus branch "${branchName}" (${res.status}).`);
  }
}

export async function fetchRepoContents(
  token: string,
  owner: string,
  repo: string,
  path: string,
  branch: string
): Promise<GitHubContentItem[]> {
  const cleanPath = path.trim().replace(/^\/+|\/+$/g, '');
  const encoded = cleanPath ? `/${encodePathSegments(cleanPath)}` : '';
  const query = branch.trim() ? `?ref=${encodeURIComponent(branch.trim())}` : '';
  const res = await fetch(
    `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents${encoded}${query}`,
    { headers: buildHeaders(token) }
  );
  if (res.status === 404) return [];
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || `Gagal membaca isi repositori (${res.status}).`);
  }
  const data = (await res.json()) as GitHubContentItem | GitHubContentItem[];
  const list = Array.isArray(data) ? data : [data];
  return list.sort((a, b) => {
    if (a.type === 'dir' && b.type !== 'dir') return -1;
    if (a.type !== 'dir' && b.type === 'dir') return 1;
    return a.name.localeCompare(b.name);
  });
}

export async function createOrUpdateTextFile(params: {
  token: string;
  owner: string;
  repo: string;
  branch: string;
  path: string;
  content: string;
  message: string;
  sha?: string;
}): Promise<{ sha: string; path: string }> {
  const cleanPath = params.path.trim().replace(/^\/+/, '');
  if (!cleanPath) throw new Error('Path file wajib diisi.');
  const bytes = new TextEncoder().encode(params.content);
  const body: Record<string, string> = {
    message: params.message.trim() || `chore: update ${cleanPath} via GitDrop`,
    content: uint8ArrayToBase64(bytes),
    branch: params.branch.trim() || 'main',
  };
  if (params.sha) {
    body.sha = params.sha;
  } else {
    const existingSha = await getExistingFileSha(
      params.token,
      params.owner,
      params.repo,
      params.branch.trim() || 'main',
      cleanPath
    );
    if (existingSha) body.sha = existingSha;
  }

  const res = await fetch(
    `${GITHUB_API}/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/contents/${encodePathSegments(cleanPath)}`,
    {
      method: 'PUT',
      headers: {
        ...buildHeaders(params.token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || `Gagal menyimpan file "${cleanPath}" (${res.status}).`);
  }
  const data = (await res.json()) as { content?: { sha?: string; path?: string } };
  return {
    sha: data.content?.sha || '',
    path: data.content?.path || cleanPath,
  };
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
