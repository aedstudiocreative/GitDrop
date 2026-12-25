import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FilePlus2,
  FileText,
  Folder,
  FolderGit2,
  FolderPlus,
  GitBranch,
  Globe,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { formatBytes } from '../lib/compression';
import {
  buildPublicUrls,
  createGitHubRepository,
  createOrUpdateTextFile,
  createRepoBranch,
  deleteFileFromGitHub,
  deleteGitHubRepository,
  deleteRepoBranch,
  fetchDetailedRepositories,
  fetchGitHubFileBytes,
  fetchRepoBranches,
  fetchRepoContents,
  fetchUserOrganizations,
  updateGitHubRepository,
} from '../lib/github';
import type {
  DetailedGitHubRepo,
  GitHubBranchInfo,
  GitHubConfig,
  GitHubContentItem,
  GitHubOrgInfo,
  WorkspaceTab,
} from '../types';

interface RepositoriesPanelProps {
  config: GitHubConfig;
  isOnline: boolean;
  onSelectConfig: (patch: Partial<GitHubConfig>) => void;
  onNavigateTab: (tab: WorkspaceTab) => void;
}

type RepoSubTab = 'list' | 'create' | 'branches' | 'files';
type RepoVisibilityFilter = 'all' | 'public' | 'private' | 'pages' | 'archived';

const GITIGNORE_OPTIONS = ['', 'Node', 'Python', 'Java', 'Android', 'Go', 'Rust', 'Unity'];
const LICENSE_OPTIONS = [
  { value: '', label: 'Tanpa lisensi' },
  { value: 'mit', label: 'MIT License' },
  { value: 'apache-2.0', label: 'Apache License 2.0' },
  { value: 'gpl-3.0', label: 'GNU GPL v3' },
  { value: 'bsd-3-clause', label: 'BSD 3-Clause' },
  { value: 'unlicense', label: 'The Unlicense' },
];

function sanitizeRepoName(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9._-]/g, '');
}

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export const RepositoriesPanel: React.FC<RepositoriesPanelProps> = ({
  config,
  isOnline,
  onSelectConfig,
  onNavigateTab,
}) => {
  const [subTab, setSubTab] = useState<RepoSubTab>('list');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Repositories list state
  const [repos, setRepos] = useState<DetailedGitHubRepo[]>([]);
  const [orgs, setOrgs] = useState<GitHubOrgInfo[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [reposError, setReposError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<RepoVisibilityFilter>('all');

  // Edit repo modal state
  const [editingRepo, setEditingRepo] = useState<DetailedGitHubRepo | null>(null);
  const [editDesc, setEditDesc] = useState('');
  const [editHomepage, setEditHomepage] = useState('');
  const [editPrivate, setEditPrivate] = useState(false);
  const [editArchived, setEditArchived] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Delete repo confirmation state
  const [deletingRepoTarget, setDeletingRepoTarget] = useState<DetailedGitHubRepo | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingRepo, setDeletingRepo] = useState(false);
  const [deleteRepoError, setDeleteRepoError] = useState<string | null>(null);

  // Create repo form state
  const [newOwnerOrg, setNewOwnerOrg] = useState('');
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newHomepage, setNewHomepage] = useState('');
  const [newPrivate, setNewPrivate] = useState(false);
  const [newAutoInit, setNewAutoInit] = useState(true);
  const [newGitignore, setNewGitignore] = useState('');
  const [newLicense, setNewLicense] = useState('');
  const [setAsActiveAfterCreate, setSetAsActiveAfterCreate] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdRepo, setCreatedRepo] = useState<DetailedGitHubRepo | null>(null);

  // Branch manager state
  const [branches, setBranches] = useState<GitHubBranchInfo[]>([]);
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [branchError, setBranchError] = useState<string | null>(null);
  const [newBranchName, setNewBranchName] = useState('');
  const [sourceBranchSha, setSourceBranchSha] = useState('');
  const [creatingBranch, setCreatingBranch] = useState(false);
  const [branchToDelete, setBranchToDelete] = useState<GitHubBranchInfo | null>(null);
  const [deletingBranch, setDeletingBranch] = useState(false);

  // File explorer & editor state
  const [currentPath, setCurrentPath] = useState('');
  const [contents, setContents] = useState<GitHubContentItem[]>([]);
  const [loadingContents, setLoadingContents] = useState(false);
  const [contentsError, setContentsError] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorPath, setEditorPath] = useState('');
  const [editorContent, setEditorContent] = useState('');
  const [editorMessage, setEditorMessage] = useState('');
  const [editorSha, setEditorSha] = useState<string | undefined>(undefined);
  const [loadingEditorFile, setLoadingEditorFile] = useState(false);
  const [savingEditorFile, setSavingEditorFile] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [fileToDelete, setFileToDelete] = useState<GitHubContentItem | null>(null);
  const [deletingFile, setDeletingFile] = useState(false);

  const hasToken = Boolean(config.token.trim());
  const hasActiveRepo = Boolean(hasToken && config.owner.trim() && config.repo.trim());

  const showTempNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const handleCopy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const loadReposAndOrgs = useCallback(async () => {
    if (!hasToken || !isOnline) return;
    setLoadingRepos(true);
    setReposError(null);
    try {
      const [repoList, orgList] = await Promise.all([
        fetchDetailedRepositories(config.token),
        fetchUserOrganizations(config.token),
      ]);
      setRepos(repoList);
      setOrgs(orgList);
    } catch (err) {
      setReposError(err instanceof Error ? err.message : 'Gagal memuat daftar repositori.');
    } finally {
      setLoadingRepos(false);
    }
  }, [config.token, hasToken, isOnline]);

  useEffect(() => {
    if (hasToken && isOnline) {
      void loadReposAndOrgs();
    }
  }, [hasToken, isOnline, loadReposAndOrgs]);

  const loadBranches = useCallback(async () => {
    if (!hasActiveRepo || !isOnline) return;
    setLoadingBranches(true);
    setBranchError(null);
    try {
      const list = await fetchRepoBranches(config.token, config.owner, config.repo);
      setBranches(list);
      if (list.length > 0) {
        const preferred = list.find((b) => b.name === config.branch) || list[0];
        setSourceBranchSha(preferred.sha);
      } else {
        setSourceBranchSha('');
      }
    } catch (err) {
      setBranchError(err instanceof Error ? err.message : 'Gagal memuat daftar branch.');
    } finally {
      setLoadingBranches(false);
    }
  }, [config.branch, config.owner, config.repo, config.token, hasActiveRepo, isOnline]);

  const loadContents = useCallback(
    async (pathToLoad: string) => {
      if (!hasActiveRepo || !isOnline) return;
      setLoadingContents(true);
      setContentsError(null);
      try {
        const list = await fetchRepoContents(
          config.token,
          config.owner,
          config.repo,
          pathToLoad,
          config.branch || 'main'
        );
        setContents(list);
        setCurrentPath(pathToLoad);
      } catch (err) {
        setContentsError(err instanceof Error ? err.message : 'Gagal membaca isi folder.');
      } finally {
        setLoadingContents(false);
      }
    },
    [config.branch, config.owner, config.repo, config.token, hasActiveRepo, isOnline]
  );

  useEffect(() => {
    if (subTab === 'branches' && hasActiveRepo && isOnline) {
      void loadBranches();
    }
  }, [subTab, hasActiveRepo, isOnline, loadBranches]);

  useEffect(() => {
    if (subTab === 'files' && hasActiveRepo && isOnline) {
      void loadContents('');
    }
  }, [subTab, hasActiveRepo, isOnline, config.owner, config.repo, config.branch, loadContents]);

  const filteredRepos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return repos.filter((r) => {
      if (filter === 'public' && r.private) return false;
      if (filter === 'private' && !r.private) return false;
      if (filter === 'pages' && !r.has_pages) return false;
      if (filter === 'archived' && !r.archived) return false;
      if (!q) return true;
      return (
        r.full_name.toLowerCase().includes(q) ||
        (r.description && r.description.toLowerCase().includes(q)) ||
        (r.language && r.language.toLowerCase().includes(q))
      );
    });
  }, [filter, repos, searchQuery]);

  const handleUseRepo = (r: DetailedGitHubRepo) => {
    onSelectConfig({
      owner: r.owner,
      repo: r.name,
      branch: r.default_branch || 'main',
    });
    showTempNotice(`Repositori aktif diubah ke ${r.full_name} (${r.default_branch}).`);
  };

  const openEditModal = (r: DetailedGitHubRepo) => {
    setEditingRepo(r);
    setEditDesc(r.description || '');
    setEditHomepage(r.homepage || '');
    setEditPrivate(r.private);
    setEditArchived(r.archived);
    setEditError(null);
  };

  const handleSaveRepoEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRepo) return;
    setSavingEdit(true);
    setEditError(null);
    try {
      const updated = await updateGitHubRepository(
        config.token,
        editingRepo.owner,
        editingRepo.name,
        {
          description: editDesc.trim(),
          homepage: editHomepage.trim(),
          private: editPrivate,
          archived: editArchived,
        }
      );
      setRepos((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setEditingRepo(null);
      showTempNotice(`Pengaturan ${updated.full_name} berhasil diperbarui.`);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Gagal memperbarui repositori.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDeleteRepo = async () => {
    if (!deletingRepoTarget) return;
    if (deleteConfirmText.trim() !== deletingRepoTarget.full_name) return;
    setDeletingRepo(true);
    setDeleteRepoError(null);
    try {
      await deleteGitHubRepository(
        config.token,
        deletingRepoTarget.owner,
        deletingRepoTarget.name
      );
      setRepos((prev) => prev.filter((item) => item.id !== deletingRepoTarget.id));
      if (
        config.owner.toLowerCase() === deletingRepoTarget.owner.toLowerCase() &&
        config.repo.toLowerCase() === deletingRepoTarget.name.toLowerCase()
      ) {
        onSelectConfig({ owner: '', repo: '', branch: 'main' });
      }
      showTempNotice(`Repositori ${deletingRepoTarget.full_name} berhasil dihapus.`);
      setDeletingRepoTarget(null);
      setDeleteConfirmText('');
    } catch (err) {
      setDeleteRepoError(err instanceof Error ? err.message : 'Gagal menghapus repositori.');
    } finally {
      setDeletingRepo(false);
    }
  };

  const handleCreateRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizeRepoName(newName);
    if (!cleaned) {
      setCreateError('Masukkan nama repositori yang valid.');
      return;
    }
    setCreating(true);
    setCreateError(null);
    setCreatedRepo(null);
    try {
      const created = await createGitHubRepository(config.token, {
        name: cleaned,
        description: newDesc,
        homepage: newHomepage,
        isPrivate: newPrivate,
        autoInit: newAutoInit,
        gitignoreTemplate: newGitignore || undefined,
        licenseTemplate: newLicense || undefined,
        ownerOrg: newOwnerOrg || undefined,
      });
      setCreatedRepo(created);
      setRepos((prev) => [created, ...prev]);
      setNewName('');
      setNewDesc('');
      setNewHomepage('');
      setNewGitignore('');
      setNewLicense('');
      if (setAsActiveAfterCreate) {
        onSelectConfig({
          owner: created.owner,
          repo: created.name,
          branch: created.default_branch || 'main',
        });
      }
      showTempNotice(`Repositori ${created.full_name} berhasil dibuat.`);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Gagal membuat repositori baru.');
    } finally {
      setCreating(false);
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBranchName.trim() || !sourceBranchSha) return;
    setCreatingBranch(true);
    setBranchError(null);
    try {
      await createRepoBranch(
        config.token,
        config.owner,
        config.repo,
        newBranchName.trim(),
        sourceBranchSha
      );
      showTempNotice(`Branch "${newBranchName.trim()}" berhasil dibuat.`);
      setNewBranchName('');
      await loadBranches();
    } catch (err) {
      setBranchError(err instanceof Error ? err.message : 'Gagal membuat branch.');
    } finally {
      setCreatingBranch(false);
    }
  };

  const handleConfirmDeleteBranch = async () => {
    if (!branchToDelete) return;
    setDeletingBranch(true);
    setBranchError(null);
    try {
      await deleteRepoBranch(config.token, config.owner, config.repo, branchToDelete.name);
      showTempNotice(`Branch "${branchToDelete.name}" berhasil dihapus.`);
      setBranchToDelete(null);
      await loadBranches();
    } catch (err) {
      setBranchError(err instanceof Error ? err.message : 'Gagal menghapus branch.');
    } finally {
      setDeletingBranch(false);
    }
  };

  const openNewFileEditor = (presetName = '') => {
    const path = currentPath
      ? presetName
        ? `${currentPath}/${presetName}`
        : `${currentPath}/`
      : presetName;
    setEditorPath(path);
    setEditorContent(
      presetName === 'README.md'
        ? `# ${config.repo}\n\nDeskripsi proyek Anda.\n`
        : presetName === 'index.html'
        ? `<!doctype html>\n<html lang="id">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>${config.repo}</title>\n  </head>\n  <body>\n    <h1>Halo dari ${config.repo}</h1>\n  </body>\n</html>\n`
        : ''
    );
    setEditorMessage(`chore: create ${presetName || 'file'} via GitDrop`);
    setEditorSha(undefined);
    setEditorError(null);
    setEditorOpen(true);
  };

  const openEditFileEditor = async (item: GitHubContentItem) => {
    setEditorOpen(true);
    setEditorPath(item.path);
    setEditorSha(item.sha);
    setEditorMessage(`chore: update ${item.name} via GitDrop`);
    setEditorError(null);
    setLoadingEditorFile(true);
    try {
      const urls = buildPublicUrls(config.owner, config.repo, config.branch || 'main', item.path);
      const bytes = await fetchGitHubFileBytes({
        rawUrl: urls.rawUrl,
        token: config.token,
        owner: config.owner,
        repo: config.repo,
        branch: config.branch || 'main',
        repoPath: item.path,
      });
      setEditorContent(new TextDecoder().decode(bytes));
    } catch (err) {
      setEditorError(err instanceof Error ? err.message : 'Gagal memuat isi file.');
      setEditorContent('');
    } finally {
      setLoadingEditorFile(false);
    }
  };

  const handleSaveEditorFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editorPath.trim()) {
      setEditorError('Path file wajib diisi.');
      return;
    }
    setSavingEditorFile(true);
    setEditorError(null);
    try {
      await createOrUpdateTextFile({
        token: config.token,
        owner: config.owner,
        repo: config.repo,
        branch: config.branch || 'main',
        path: editorPath.trim(),
        content: editorContent,
        message: editorMessage.trim() || `chore: update ${editorPath.trim()} via GitDrop`,
        sha: editorSha,
      });
      showTempNotice(`File "${editorPath.trim()}" berhasil disimpan ke ${config.repo}.`);
      setEditorOpen(false);
      await loadContents(currentPath);
    } catch (err) {
      setEditorError(err instanceof Error ? err.message : 'Gagal menyimpan file.');
    } finally {
      setSavingEditorFile(false);
    }
  };

  const handleConfirmDeleteFile = async () => {
    if (!fileToDelete) return;
    setDeletingFile(true);
    setContentsError(null);
    try {
      await deleteFileFromGitHub({
        token: config.token,
        owner: config.owner,
        repo: config.repo,
        branch: config.branch || 'main',
        repoPath: fileToDelete.path,
        sha: fileToDelete.sha,
      });
      showTempNotice(`File "${fileToDelete.name}" berhasil dihapus.`);
      setFileToDelete(null);
      await loadContents(currentPath);
    } catch (err) {
      setContentsError(err instanceof Error ? err.message : 'Gagal menghapus file.');
    } finally {
      setDeletingFile(false);
    }
  };

  const breadcrumbs = currentPath ? currentPath.split('/').filter(Boolean) : [];
  const activeRepoMeta = repos.find(
    (r) =>
      r.owner.toLowerCase() === config.owner.toLowerCase() &&
      r.name.toLowerCase() === config.repo.toLowerCase()
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Manajer Repositori GitHub
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Buat repositori baru, ubah visibilitas atau deskripsi, kelola branch, serta jelajahi dan edit file langsung dari browser.
          </p>
        </div>

        <div className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
          {hasActiveRepo
            ? `Aktif: ${config.owner}/${config.repo} (${config.branch || 'main'})`
            : 'Belum ada repositori aktif'}
        </div>
      </div>

      {!hasToken && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50/70 px-5 py-4 dark:border-amber-900/50 dark:bg-amber-950/20">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <div className="text-sm">
              <p className="font-medium text-amber-900 dark:text-amber-200">
                Token GitHub belum diatur
              </p>
              <p className="mt-0.5 text-xs text-amber-700 dark:text-amber-400">
                Masukkan Personal Access Token di Pengaturan Token (scope <code className="font-mono">repo</code> atau <code className="font-mono">Administration: Read &amp; Write</code>) untuk membuat &amp; mengelola repositori.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('settings')}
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
              Fitur manajemen repositori, branch, dan editor file memerlukan koneksi internet aktif.
            </p>
          </div>
        </div>
      )}

      {notice && (
        <div className="flex items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/20 dark:text-emerald-300">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-700 hover:text-emerald-900 dark:text-emerald-400"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Segmented Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
          {(
            [
              { id: 'list', label: 'Daftar Repositori', icon: FolderGit2 },
              { id: 'create', label: 'Buat Repositori', icon: FolderPlus },
              { id: 'branches', label: 'Kelola Branch', icon: GitBranch },
              { id: 'files', label: 'File & Editor', icon: FileText },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  subTab === t.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {subTab === 'list' && hasToken && (
          <button
            type="button"
            onClick={() => void loadReposAndOrgs()}
            disabled={loadingRepos || !isOnline}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingRepos ? 'animate-spin' : ''}`} />
            Muat Ulang
          </button>
        )}
      </div>

      {/* TAB 1: REPOSITORY LIST */}
      {subTab === 'list' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[220px] flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama repositori, deskripsi, bahasa..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-100"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-900">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'public', label: 'Publik' },
                  { id: 'private', label: 'Privat' },
                  { id: 'pages', label: 'Pages' },
                  { id: 'archived', label: 'Arsip' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    filter === f.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {reposError && (
            <div className="rounded-lg border border-red-200 bg-red-50/70 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-400">
              {reposError}
            </div>
          )}

          {loadingRepos && repos.length === 0 ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-6 py-14 text-sm text-slate-500 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              Memuat daftar repositori dari GitHub...
            </div>
          ) : !hasToken ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-400">
              Hubungkan Token GitHub Anda terlebih dahulu untuk menampilkan dan mengelola repositori.
            </div>
          ) : filteredRepos.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-[#111827]">
              <FolderGit2 className="h-9 w-9 text-slate-400" />
              <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
                {repos.length === 0
                  ? 'Belum ada repositori yang ditemukan'
                  : 'Tidak ada repositori yang cocok dengan filter'}
              </p>
              <button
                type="button"
                onClick={() => setSubTab('create')}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Buat Repositori Pertama
              </button>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredRepos.map((repo) => {
                  const isActive =
                    config.owner.toLowerCase() === repo.owner.toLowerCase() &&
                    config.repo.toLowerCase() === repo.name.toLowerCase();

                  return (
                    <div
                      key={repo.id}
                      className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-slate-50/70 lg:flex-row lg:items-center lg:justify-between dark:hover:bg-slate-800/30"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {repo.full_name}
                          </span>
                          {isActive && (
                            <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
                              · Aktif di GitDrop
                            </span>
                          )}
                          {repo.archived && (
                            <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                              · Diarsipkan
                            </span>
                          )}
                        </div>

                        {repo.description && (
                          <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-1">
                            {repo.description}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          <span className="inline-flex items-center gap-1">
                            {repo.private ? (
                              <>
                                <Lock className="h-3 w-3" /> Privat
                              </>
                            ) : (
                              <>
                                <Globe className="h-3 w-3" /> Publik
                              </>
                            )}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{repo.default_branch}</span>
                          {repo.language && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{repo.language}</span>
                            </>
                          )}
                          {repo.has_pages && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-600 dark:text-emerald-400">Pages</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{formatBytes(repo.size * 1024)}</span>
                          <span aria-hidden="true">·</span>
                          <span>Diperbarui {formatShortDate(repo.updated_at)}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleUseRepo(repo)}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            isActive
                              ? 'bg-blue-600 text-white hover:bg-blue-700'
                              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {isActive ? <Check className="h-3.5 w-3.5" /> : null}
                          {isActive ? 'Sedang Aktif' : 'Gunakan'}
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditModal(repo)}
                          title="Edit pengaturan repositori"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>

                        <a
                          href={repo.html_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Buka ${repo.full_name} di GitHub`}
                          className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>

                        <button
                          type="button"
                          onClick={() => {
                            setDeletingRepoTarget(repo);
                            setDeleteConfirmText('');
                            setDeleteRepoError(null);
                          }}
                          aria-label={`Hapus repositori ${repo.full_name}`}
                          className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:border-red-900/50 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CREATE REPOSITORY */}
      {subTab === 'create' && (
        <div className="space-y-5">
          <form
            onSubmit={handleCreateRepo}
            className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Buat Repositori GitHub Baru
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Repositori baru akan langsung dibuat melalui GitHub API menggunakan token Anda. Membutuhkan scope <code className="font-mono">repo</code> (Classic PAT) atau izin <code className="font-mono">Administration: Read &amp; Write</code> (Fine-grained PAT).
            </p>

            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
              {orgs.length > 0 && (
                <div>
                  <label
                    htmlFor="new-repo-owner"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Pemilik Repositori
                  </label>
                  <select
                    id="new-repo-owner"
                    value={newOwnerOrg}
                    onChange={(e) => setNewOwnerOrg(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="">Akun Pribadi</option>
                    {orgs.map((org) => (
                      <option key={org.login} value={org.login}>
                        Organisasi: {org.login}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className={orgs.length > 0 ? '' : 'md:col-span-2'}>
                <label
                  htmlFor="new-repo-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Nama Repositori *
                </label>
                <input
                  id="new-repo-name"
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="misal: aset-web-ku atau portofolio-saya"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                {newName.trim() && sanitizeRepoName(newName) !== newName.trim() && (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Nama akan disimpan sebagai:{' '}
                    <span className="font-mono text-slate-700 dark:text-slate-200">
                      {sanitizeRepoName(newName)}
                    </span>
                  </p>
                )}
              </div>

              <div className="md:col-span-2">
                <label
                  htmlFor="new-repo-desc"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Deskripsi (opsional)
                </label>
                <input
                  id="new-repo-desc"
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Deskripsi singkat fungsi repositori ini"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="new-repo-homepage"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  URL Website / Homepage (opsional)
                </label>
                <input
                  id="new-repo-homepage"
                  type="url"
                  value={newHomepage}
                  onChange={(e) => setNewHomepage(e.target.value)}
                  placeholder="https://domainanda.com"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Visibilitas Repositori
                </span>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewPrivate(false)}
                    className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors ${
                      !newPrivate
                        ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400'
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5" />
                    Publik
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewPrivate(true)}
                    className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors ${
                      newPrivate
                        ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400'
                    }`}
                  >
                    <Lock className="h-3.5 w-3.5" />
                    Privat
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="new-repo-gitignore"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Template .gitignore (opsional)
                </label>
                <select
                  id="new-repo-gitignore"
                  value={newGitignore}
                  onChange={(e) => setNewGitignore(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="">Tanpa .gitignore</option>
                  {GITIGNORE_OPTIONS.filter(Boolean).map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="new-repo-license"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Template Lisensi (opsional)
                </label>
                <select
                  id="new-repo-license"
                  value={newLicense}
                  onChange={(e) => setNewLicense(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {LICENSE_OPTIONS.map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-6">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={newAutoInit}
                  onChange={(e) => setNewAutoInit(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Inisialisasi dengan file README.md otomatis</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={setAsActiveAfterCreate}
                  onChange={(e) => setSetAsActiveAfterCreate(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Langsung jadikan repositori aktif di GitDrop</span>
              </label>
            </div>

            {createError && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50/70 px-4 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-400">
                {createError}
              </div>
            )}

            <div className="mt-6 flex items-center justify-end border-t border-slate-200 pt-5 dark:border-slate-800">
              <button
                type="submit"
                disabled={creating || !hasToken || !isOnline || !newName.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {creating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Membuat Repositori...
                  </>
                ) : (
                  <>
                    <FolderPlus className="h-4 w-4" />
                    Buat Repositori
                  </>
                )}
              </button>
            </div>
          </form>

          {createdRepo && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 dark:border-emerald-900/60 dark:bg-emerald-950/20">
              <div className="flex items-start gap-3 text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <p className="text-sm font-semibold">
                    Repositori {createdRepo.full_name} Siap Digunakan
                  </p>
                  <p className="mt-0.5 text-xs opacity-90">
                    Branch default: <span className="font-mono">{createdRepo.default_branch}</span> ·{' '}
                    {createdRepo.private ? 'Privat' : 'Publik'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigateTab('upload')}
                  className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap shrink-0"
                >
                  Unggah File
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('pages-deploy')}
                  className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50 whitespace-nowrap shrink-0 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
                >
                  Pages Deployer
                </button>
                <a
                  href={createdRepo.html_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50 whitespace-nowrap shrink-0 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Buka GitHub
                </a>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: BRANCH MANAGER */}
      {subTab === 'branches' && (
        <div className="space-y-5">
          {!hasActiveRepo ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-400">
              Pilih atau buat repositori aktif terlebih dahulu untuk mengelola branch.
            </div>
          ) : (
            <>
              <form
                onSubmit={handleCreateBranch}
                className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Buat Branch Baru di <span className="font-mono">{config.owner}/{config.repo}</span>
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadBranches()}
                    disabled={loadingBranches || !isOnline}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loadingBranches ? 'animate-spin' : ''}`} />
                    Segarkan
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                  <input
                    type="text"
                    value={newBranchName}
                    onChange={(e) => setNewBranchName(e.target.value)}
                    placeholder="Nama branch baru (misal: gh-pages, dev)"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />

                  <select
                    value={sourceBranchSha}
                    onChange={(e) => setSourceBranchSha(e.target.value)}
                    disabled={branches.length === 0}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {branches.length === 0 ? (
                      <option value="">Repositori belum memiliki branch</option>
                    ) : (
                      branches.map((b) => (
                        <option key={b.name} value={b.sha}>
                          Dari: {b.name} ({b.sha.slice(0, 7)})
                        </option>
                      ))
                    )}
                  </select>

                  <button
                    type="submit"
                    disabled={
                      creatingBranch || !isOnline || !newBranchName.trim() || !sourceBranchSha
                    }
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {creatingBranch ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    Buat Branch
                  </button>
                </div>

                {branchError && (
                  <p className="mt-3 text-xs text-red-600 dark:text-red-400">{branchError}</p>
                )}
              </form>

              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
                {loadingBranches && branches.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 px-6 py-10 text-xs text-slate-500 dark:text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Memuat branch...
                  </div>
                ) : branches.length === 0 ? (
                  <div className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                    Repositori ini masih kosong (belum memiliki commit maupun branch). Unggah file pertama untuk membuat branch awal.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {branches.map((b) => {
                      const isCurrent = config.branch === b.name;
                      const isDefault = activeRepoMeta?.default_branch === b.name;
                      return (
                        <div
                          key={b.name}
                          className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <GitBranch className="h-4 w-4 text-slate-400" />
                            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {b.name}
                            </span>
                            <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
                              {b.sha.slice(0, 7)}
                            </span>
                            {isDefault && (
                              <span className="text-slate-500 dark:text-slate-400">· Default</span>
                            )}
                            {b.protected && (
                              <span className="text-amber-600 dark:text-amber-400">
                                · Protected
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                onSelectConfig({ branch: b.name });
                                showTempNotice(`Branch aktif diubah ke "${b.name}".`);
                              }}
                              className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                                isCurrent
                                  ? 'bg-blue-600 text-white'
                                  : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
                              }`}
                            >
                              {isCurrent ? 'Branch Aktif' : 'Gunakan Branch'}
                            </button>
                            {!isDefault && !b.protected && (
                              <button
                                type="button"
                                onClick={() => setBranchToDelete(b)}
                                aria-label={`Hapus branch ${b.name}`}
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:border-red-900/50 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 4: FILE EXPLORER & QUICK EDITOR */}
      {subTab === 'files' && (
        <div className="space-y-4">
          {!hasActiveRepo ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-400">
              Pilih atau buat repositori aktif terlebih dahulu untuk menjelajahi dan mengedit file.
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-slate-600 dark:text-slate-400">
                  <button
                    type="button"
                    onClick={() => void loadContents('')}
                    className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
                  >
                    {config.repo}
                  </button>
                  {breadcrumbs.map((seg, idx) => {
                    const target = breadcrumbs.slice(0, idx + 1).join('/');
                    return (
                      <React.Fragment key={target}>
                        <span>/</span>
                        <button
                          type="button"
                          onClick={() => void loadContents(target)}
                          className="hover:text-slate-900 hover:underline dark:hover:text-slate-100"
                        >
                          {seg}
                        </button>
                      </React.Fragment>
                    );
                  })}
                  <span className="ml-2 text-slate-400">({config.branch || 'main'})</span>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openNewFileEditor('')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
                  >
                    <FilePlus2 className="h-3.5 w-3.5" />
                    Buat File
                  </button>
                  <button
                    type="button"
                    onClick={() => openNewFileEditor('README.md')}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    + README.md
                  </button>
                  <button
                    type="button"
                    onClick={() => openNewFileEditor('index.html')}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    + index.html
                  </button>
                  <button
                    type="button"
                    onClick={() => void loadContents(currentPath)}
                    disabled={loadingContents || !isOnline}
                    aria-label="Segarkan folder"
                    className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loadingContents ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {contentsError && (
                <div className="border-b border-red-200 bg-red-50/70 px-5 py-3 text-xs text-red-700 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-400">
                  {contentsError}
                </div>
              )}

              {loadingContents ? (
                <div className="flex items-center justify-center gap-2 px-6 py-12 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Memuat isi folder...
                </div>
              ) : contents.length === 0 ? (
                <div className="px-6 py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  Folder ini kosong. Klik <span className="font-medium">Buat File</span> atau unggah file lewat menu Unggah File / ZIP Deployer.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {currentPath && (
                    <button
                      type="button"
                      onClick={() => {
                        const parent = breadcrumbs.slice(0, -1).join('/');
                        void loadContents(parent);
                      }}
                      className="flex w-full items-center gap-2.5 px-5 py-2.5 text-left font-mono text-xs text-slate-600 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-800/30"
                    >
                      <Folder className="h-4 w-4 text-blue-500" />
                      ..
                    </button>
                  )}

                  {contents.map((item) => {
                    const urls = buildPublicUrls(
                      config.owner,
                      config.repo,
                      config.branch || 'main',
                      item.path
                    );

                    return (
                      <div
                        key={item.sha + item.path}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          {item.type === 'dir' ? (
                            <button
                              type="button"
                              onClick={() => void loadContents(item.path)}
                              className="flex min-w-0 items-center gap-2.5 font-mono font-medium text-blue-600 hover:underline dark:text-blue-400"
                            >
                              <Folder className="h-4 w-4 shrink-0" />
                              <span className="truncate">{item.name}</span>
                            </button>
                          ) : (
                            <span className="flex min-w-0 items-center gap-2.5 font-mono text-slate-800 dark:text-slate-200">
                              <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                              <span className="truncate">{item.name}</span>
                            </span>
                          )}
                        </div>

                        {item.type === 'file' && (
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <span className="text-slate-500 tabular-nums dark:text-slate-400">
                              {formatBytes(item.size)}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopy(`raw-${item.path}`, urls.rawUrl)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              {copiedKey === `raw-${item.path}` ? (
                                <Check className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              Raw
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCopy(`cdn-${item.path}`, urls.cdnUrl)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              {copiedKey === `cdn-${item.path}` ? (
                                <Check className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              CDN
                            </button>
                            {item.size <= 512 * 1024 && (
                              <button
                                type="button"
                                onClick={() => void openEditFileEditor(item)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                <Pencil className="h-3 w-3" />
                                Edit
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setFileToDelete(item)}
                              aria-label={`Hapus ${item.name}`}
                              className="inline-flex items-center justify-center rounded-md border border-slate-200 p-1 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:border-red-900/50 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* EDIT REPO MODAL */}
      {editingRepo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveRepoEdit}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#111827]"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                Edit {editingRepo.full_name}
              </h2>
              <button
                type="button"
                onClick={() => setEditingRepo(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Deskripsi
                </label>
                <input
                  type="text"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Homepage URL
                </label>
                <input
                  type="url"
                  value={editHomepage}
                  onChange={(e) => setEditHomepage(e.target.value)}
                  placeholder="https://"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={editPrivate}
                  onChange={(e) => setEditPrivate(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span>Jadikan repositori Privat</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={editArchived}
                  onChange={(e) => setEditArchived(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-amber-600"
                />
                <span className="inline-flex items-center gap-1">
                  <Archive className="h-3.5 w-3.5 text-amber-500" />
                  Arsipkan repositori (read-only)
                </span>
              </label>

              {editError && (
                <p className="text-xs text-red-600 dark:text-red-400">{editError}</p>
              )}
            </div>

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingRepo(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {savingEdit ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                Simpan Perubahan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* DELETE REPO CONFIRMATION MODAL */}
      {deletingRepoTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#111827]">
            <h2 className="text-base font-semibold text-red-600 dark:text-red-400">
              Hapus Repositori Permanen?
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Tindakan ini tidak dapat dibatalkan. Ketik{' '}
              <code className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {deletingRepoTarget.full_name}
              </code>{' '}
              untuk mengonfirmasi penghapusan.
            </p>
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder={deletingRepoTarget.full_name}
              className="mt-3 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-red-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            {deleteRepoError && (
              <p className="mt-2 text-xs text-red-600 dark:text-red-400">{deleteRepoError}</p>
            )}
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingRepoTarget(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={
                  deletingRepo || deleteConfirmText.trim() !== deletingRepoTarget.full_name
                }
                onClick={() => void handleConfirmDeleteRepo()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {deletingRepo && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Hapus Permanen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE BRANCH CONFIRMATION MODAL */}
      {branchToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#111827]">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Hapus Branch &quot;{branchToDelete.name}&quot;?
            </h2>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
              Pointer branch akan dihapus dari repositori {config.owner}/{config.repo}.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setBranchToDelete(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingBranch}
                onClick={() => void handleConfirmDeleteBranch()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deletingBranch && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Hapus Branch
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE FILE CONFIRMATION MODAL */}
      {fileToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#111827]">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Hapus File &quot;{fileToDelete.name}&quot;?
            </h2>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
              File <code className="font-mono">{fileToDelete.path}</code> akan dihapus dari branch{' '}
              <code className="font-mono">{config.branch || 'main'}</code>.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setFileToDelete(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingFile}
                onClick={() => void handleConfirmDeleteFile()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deletingFile && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Hapus File
              </button>
            </div>
          </div>
        </div>
      )}

      {/* INLINE FILE EDITOR MODAL */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveEditorFile}
            className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#111827]"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editorSha ? 'Edit File di GitHub' : 'Buat File Baru di GitHub'}
              </h2>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex-1 space-y-3 overflow-y-auto">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Path File
                </label>
                <input
                  type="text"
                  value={editorPath}
                  onChange={(e) => setEditorPath(e.target.value)}
                  disabled={Boolean(editorSha)}
                  placeholder="misal: README.md atau docs/info.txt"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Isi File
                </label>
                {loadingEditorFile ? (
                  <div className="mt-1 flex h-56 items-center justify-center rounded-lg border border-slate-200 text-xs text-slate-500 dark:border-slate-700">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Memuat isi file...
                  </div>
                ) : (
                  <textarea
                    value={editorContent}
                    onChange={(e) => setEditorContent(e.target.value)}
                    rows={12}
                    placeholder="Tulis isi file di sini..."
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 font-mono text-xs leading-relaxed text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Pesan Commit
                </label>
                <input
                  type="text"
                  value={editorMessage}
                  onChange={(e) => setEditorMessage(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              {editorError && (
                <p className="text-xs text-red-600 dark:text-red-400">{editorError}</p>
              )}
            </div>

            <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingEditorFile || loadingEditorFile}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {savingEditorFile ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Simpan &amp; Commit
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
