import { unzipSync } from 'fflate';
import type { GitHubConfig } from '../types';
import { buildPublicUrls, encodePathSegments, uint8ArrayToBase64 } from './github';

const GITHUB_API = 'https://api.github.com';

export interface UnpackedZipEntry {
  id: string;
  rawPath: string;
  cleanPath: string;
  name: string;
  bytes: Uint8Array;
  size: number;
  selected: boolean;
}

export interface UnpackZipResult {
  entries: UnpackedZipEntry[];
  hasCommonRootFolder: string | null;
  ignoredJunkCount: number;
}

function isJunkPath(path: string): boolean {
  const parts = path.split('/');
  return parts.some(
    (p) =>
      p === '__MACOSX' ||
      p === '.DS_Store' ||
      p === 'Thumbs.db' ||
      p === 'desktop.ini' ||
      p.startsWith('._')
  );
}

export function isWorkflowPath(path: string): boolean {
  const normalized = path.replace(/^\/+/, '').replace(/\\/g, '/').toLowerCase();
  return normalized.startsWith('.github/workflows/');
}

function formatGitHubWriteError(rawMessage: string | undefined, status: number, includesWorkflows: boolean): string {
  const base = rawMessage || `HTTP ${status}`;
  if (
    status === 403 ||
    /resource not accessible by personal access token/i.test(base)
  ) {
    if (includesWorkflows) {
      return `${base}. Paket berisi file di ".github/workflows/" — aktifkan izin Workflows: Read and write (Fine-grained PAT) atau centang scope "workflow" (Classic PAT), atau hilangkan centang file workflow sebelum deploy.`;
    }
    return `${base}. Pastikan token memiliki izin Contents: Read and write (Fine-grained PAT) atau scope "repo" (Classic PAT) dan memiliki akses ke repositori tujuan.`;
  }
  return base;
}

export async function unpackZipFile(
  file: File,
  options: { ignoreJunk: boolean; stripRootFolder: boolean }
): Promise<UnpackZipResult> {
  const buffer = await file.arrayBuffer();
  const rawMap = unzipSync(new Uint8Array(buffer));

  const rawPaths = Object.keys(rawMap).filter((p) => {
    if (!p || p.endsWith('/')) return false; // skip directory placeholders
    return true;
  });

  let ignoredJunkCount = 0;
  const filteredPaths = rawPaths.filter((p) => {
    if (options.ignoreJunk && isJunkPath(p)) {
      ignoredJunkCount += 1;
      return false;
    }
    return true;
  });

  // Detect if all non-junk entries share a single top-level directory (e.g., "my-project/")
  let commonRoot: string | null = null;
  if (filteredPaths.length > 0) {
    const firstSegments = filteredPaths.map((p) => {
      const idx = p.indexOf('/');
      return idx > 0 ? p.slice(0, idx) : null;
    });
    if (firstSegments[0] && firstSegments.every((seg) => seg === firstSegments[0])) {
      commonRoot = firstSegments[0];
    }
  }

  const entries: UnpackedZipEntry[] = filteredPaths
    .map((rawPath, idx) => {
      let cleanPath = rawPath.replace(/^\/+/, '');
      if (options.stripRootFolder && commonRoot && cleanPath.startsWith(`${commonRoot}/`)) {
        cleanPath = cleanPath.slice(commonRoot.length + 1);
      }
      const bytes = rawMap[rawPath];
      const name = cleanPath.split('/').pop() || cleanPath;
      return {
        id: `${idx}-${rawPath}`,
        rawPath,
        cleanPath,
        name,
        bytes,
        size: bytes.byteLength,
        selected: true,
      };
    })
    .filter((e) => e.cleanPath.length > 0)
    .sort((a, b) => a.cleanPath.localeCompare(b.cleanPath));

  return {
    entries,
    hasCommonRootFolder: commonRoot,
    ignoredJunkCount,
  };
}

function buildHeaders(token: string): HeadersInit {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token.trim()}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
  };
}

export type ZipDeployMode = 'merge' | 'replace-folder' | 'replace-all';

export interface ZipDeployProgress {
  phase: 'preparing' | 'blobs' | 'tree' | 'commit' | 'ref';
  completed: number;
  total: number;
  message: string;
}

export interface ZipDeployResult {
  commitSha: string;
  commitUrl: string;
  branch: string;
  fileCount: number;
  deployedFiles: Array<{
    path: string;
    size: number;
    rawUrl: string;
    cdnUrl: string;
    blobUrl: string;
  }>;
}

function joinTargetPath(targetFolder: string, entryPath: string): string {
  const cleanFolder = targetFolder.trim().replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/');
  const cleanEntry = entryPath.trim().replace(/^\/+/, '').replace(/\/{2,}/g, '/');
  return cleanFolder ? `${cleanFolder}/${cleanEntry}` : cleanEntry;
}

export async function deployUnpackedZipToGitHub(params: {
  config: GitHubConfig;
  entries: UnpackedZipEntry[];
  targetFolder: string;
  commitMessage: string;
  mode: ZipDeployMode;
  onProgress?: (progress: ZipDeployProgress) => void;
}): Promise<ZipDeployResult> {
  const { config, targetFolder, commitMessage, mode, onProgress } = params;
  const selected = params.entries.filter((e) => e.selected);
  if (selected.length === 0) {
    throw new Error('Pilih minimal satu file dari arsip ZIP untuk di-deploy.');
  }

  const token = config.token.trim();
  const owner = config.owner.trim();
  const repo = config.repo.trim();
  const branch = config.branch.trim() || 'main';

  if (!token || !owner || !repo) {
    throw new Error(
      'Konfigurasi GitHub belum lengkap. Isi Token Akses, Pemilik, dan Repositori di Pengaturan Token.'
    );
  }

  const headers = buildHeaders(token);
  const baseRepoUrl = `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const includesWorkflows = selected.some((e) =>
    isWorkflowPath(joinTargetPath(targetFolder, e.cleanPath))
  );

  onProgress?.({
    phase: 'preparing',
    completed: 0,
    total: selected.length,
    message: `Memeriksa branch "${branch}"...`,
  });

  // 1. Resolve current branch head commit
  let refRes = await fetch(`${baseRepoUrl}/git/ref/heads/${encodeURIComponent(branch)}`, {
    headers,
  });

  let remainingEntries = selected;
  let parentCommitSha: string | null = null;
  let baseTreeSha: string | null = null;
  let isNewBranch = false;

  if (refRes.status === 409 || refRes.status === 404) {
    // Check if the repository itself is completely empty
    const commitsProbe = await fetch(`${baseRepoUrl}/commits?per_page=1`, { headers });
    const repoIsEmpty = commitsProbe.status === 409 || commitsProbe.status === 404;

    if (repoIsEmpty) {
      const first = selected[0];
      const firstTargetPath = joinTargetPath(targetFolder, first.cleanPath);
      const initRes = await fetch(
        `${baseRepoUrl}/contents/${encodePathSegments(firstTargetPath)}`,
        {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            message: commitMessage || `chore: deploy ${first.cleanPath} via GitDrop`,
            content: uint8ArrayToBase64(first.bytes),
            branch,
          }),
        }
      );

      if (!initRes.ok) {
        const errJson = (await initRes.json().catch(() => ({}))) as { message?: string };
        throw new Error(
          `Gagal menginisialisasi branch "${branch}": ${formatGitHubWriteError(
            errJson.message,
            initRes.status,
            isWorkflowPath(firstTargetPath)
          )}`
        );
      }

      if (selected.length === 1) {
        const initData = (await initRes.json()) as { commit?: { sha?: string; html_url?: string } };
        const sha = initData.commit?.sha || '';
        const urls = buildPublicUrls(owner, repo, branch, firstTargetPath);
        return {
          commitSha: sha,
          commitUrl:
            initData.commit?.html_url || `https://github.com/${owner}/${repo}/commit/${sha}`,
          branch,
          fileCount: 1,
          deployedFiles: [{ path: firstTargetPath, size: first.size, ...urls }],
        };
      }

      remainingEntries = selected.slice(1);
      refRes = await fetch(`${baseRepoUrl}/git/ref/heads/${encodeURIComponent(branch)}`, {
        headers,
      });
    } else {
      // Repository already has commits, target branch doesn't exist yet -> create clean orphan branch
      isNewBranch = true;
    }
  }

  if (!isNewBranch) {
    if (!refRes.ok) {
      const errJson = (await refRes.json().catch(() => ({}))) as { message?: string };
      throw new Error(errJson.message || `Gagal membaca ref branch (${refRes.status}).`);
    }

    const refJson = (await refRes.json()) as { object: { sha: string } };
    parentCommitSha = refJson.object.sha;

    // 2. Get parent commit tree SHA
    const commitRes = await fetch(`${baseRepoUrl}/git/commits/${parentCommitSha}`, { headers });
    if (!commitRes.ok) {
      throw new Error(`Gagal membaca commit terakhir (${commitRes.status}).`);
    }
    const commitJson = (await commitRes.json()) as { tree: { sha: string } };
    baseTreeSha = commitJson.tree.sha;
  }

  // 3. Create Git blobs in small concurrent batches
  const blobResults: Array<{ path: string; sha: string; size: number }> = [];
  const CONCURRENCY = 4;
  let completedCount = 0;

  for (let i = 0; i < remainingEntries.length; i += CONCURRENCY) {
    const batch = remainingEntries.slice(i, i + CONCURRENCY);
    const created = await Promise.all(
      batch.map(async (entry) => {
        const repoPath = joinTargetPath(targetFolder, entry.cleanPath);
        const blobRes = await fetch(`${baseRepoUrl}/git/blobs`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            content: uint8ArrayToBase64(entry.bytes),
            encoding: 'base64',
          }),
        });
        if (!blobRes.ok) {
          const errJson = (await blobRes.json().catch(() => ({}))) as { message?: string };
          throw new Error(
            `Gagal mengunggah blob "${repoPath}": ${formatGitHubWriteError(
              errJson.message,
              blobRes.status,
              isWorkflowPath(repoPath)
            )}`
          );
        }
        const blobJson = (await blobRes.json()) as { sha: string };
        completedCount += 1;
        onProgress?.({
          phase: 'blobs',
          completed: completedCount,
          total: remainingEntries.length,
          message: `Mengunggah file ${completedCount} dari ${remainingEntries.length}: ${repoPath}`,
        });
        return { path: repoPath, sha: blobJson.sha, size: entry.size };
      })
    );
    blobResults.push(...created);
  }

  // 4. Construct new Git tree
  onProgress?.({
    phase: 'tree',
    completed: remainingEntries.length,
    total: remainingEntries.length,
    message: 'Menyusun struktur pohon Git...',
  });

  type TreeNode = {
    path: string;
    mode: '100644' | '100755' | '040000' | '160000' | '120000';
    type: 'blob' | 'tree' | 'commit';
    sha: string;
  };

  let treePayload: { base_tree?: string; tree: TreeNode[] };
  const newBlobNodes: TreeNode[] = blobResults.map((b) => ({
    path: b.path,
    mode: '100644',
    type: 'blob',
    sha: b.sha,
  }));

  if (isNewBranch || !baseTreeSha || mode === 'replace-all') {
    treePayload = {
      tree: newBlobNodes,
    };
  } else if (mode === 'merge') {
    treePayload = {
      base_tree: baseTreeSha,
      tree: newBlobNodes,
    };
  } else {
    // replace-folder: preserve files outside targetFolder, replace files inside targetFolder
    const cleanFolder = targetFolder.trim().replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/');
    if (!cleanFolder) {
      treePayload = { tree: newBlobNodes };
    } else {
      const fullTreeRes = await fetch(`${baseRepoUrl}/git/trees/${baseTreeSha}?recursive=1`, {
        headers,
      });
      if (!fullTreeRes.ok) {
        throw new Error(`Gagal membaca struktur tree repositori (${fullTreeRes.status}).`);
      }
      const fullTreeJson = (await fullTreeRes.json()) as {
        tree: Array<{ path: string; mode: TreeNode['mode']; type: string; sha: string }>;
      };
      const prefix = `${cleanFolder}/`;
      const preserved: TreeNode[] = fullTreeJson.tree
        .filter((node) => node.type === 'blob' && !node.path.startsWith(prefix))
        .map((node) => ({
          path: node.path,
          mode: node.mode,
          type: 'blob',
          sha: node.sha,
        }));
      treePayload = {
        tree: [...preserved, ...newBlobNodes],
      };
    }
  }

  const createTreeRes = await fetch(`${baseRepoUrl}/git/trees`, {
    method: 'POST',
    headers,
    body: JSON.stringify(treePayload),
  });
  if (!createTreeRes.ok) {
    const errJson = (await createTreeRes.json().catch(() => ({}))) as { message?: string };
    throw new Error(
      `Gagal membuat Git tree: ${formatGitHubWriteError(
        errJson.message,
        createTreeRes.status,
        includesWorkflows
      )}`
    );
  }
  const createTreeJson = (await createTreeRes.json()) as { sha: string };

  // 5. Create atomic commit
  onProgress?.({
    phase: 'commit',
    completed: remainingEntries.length,
    total: remainingEntries.length,
    message: 'Membuat commit atomik...',
  });

  const createCommitRes = await fetch(`${baseRepoUrl}/git/commits`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      message:
        commitMessage.trim() || `chore: deploy ${selected.length} files via GitDrop`,
      tree: createTreeJson.sha,
      parents: parentCommitSha ? [parentCommitSha] : [],
    }),
  });
  if (!createCommitRes.ok) {
    const errJson = (await createCommitRes.json().catch(() => ({}))) as { message?: string };
    throw new Error(
      `Gagal membuat commit: ${formatGitHubWriteError(
        errJson.message,
        createCommitRes.status,
        includesWorkflows
      )}`
    );
  }
  const newCommitJson = (await createCommitRes.json()) as { sha: string; html_url?: string };

  // 6. Create or update branch ref
  onProgress?.({
    phase: 'ref',
    completed: remainingEntries.length,
    total: remainingEntries.length,
    message: `Memperbarui branch "${branch}"...`,
  });

  const updateRefRes = isNewBranch
    ? await fetch(`${baseRepoUrl}/git/refs`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          ref: `refs/heads/${branch}`,
          sha: newCommitJson.sha,
        }),
      })
    : await fetch(`${baseRepoUrl}/git/refs/heads/${encodeURIComponent(branch)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          sha: newCommitJson.sha,
          force: false,
        }),
      });
  if (!updateRefRes.ok) {
    const errJson = (await updateRefRes.json().catch(() => ({}))) as { message?: string };
    throw new Error(
      `Gagal memperbarui pointer branch "${branch}": ${formatGitHubWriteError(
        errJson.message,
        updateRefRes.status,
        includesWorkflows
      )}`
    );
  }

  const deployedFiles = selected.map((entry) => {
    const repoPath = joinTargetPath(targetFolder, entry.cleanPath);
    return {
      path: repoPath,
      size: entry.size,
      ...buildPublicUrls(owner, repo, branch, repoPath),
    };
  });

  return {
    commitSha: newCommitJson.sha,
    commitUrl:
      newCommitJson.html_url ||
      `https://github.com/${owner}/${repo}/commit/${newCommitJson.sha}`,
    branch,
    fileCount: deployedFiles.length,
    deployedFiles,
  };
}
