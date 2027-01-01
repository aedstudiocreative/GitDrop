export type CompressionFormat = 'none' | 'gzip' | 'zip';

export type WorkspaceTab =
  | 'upload'
  | 'repos'
  | 'zip-deploy'
  | 'pages-deploy'
  | 'history'
  | 'queue'
  | 'terminal'
  | 'settings'
  | 'about'
  | 'privacy'
  | 'guide';

export type ThemeMode = 'light' | 'dark';

export interface GitHubConfig {
  token: string;
  owner: string;
  repo: string;
  branch: string;
  basePath: string;
  commitTemplate: string;
  overwriteExisting: boolean;
}

export interface GitHubUserInfo {
  login: string;
  name: string | null;
  avatar_url: string;
}

export interface GitHubRepoInfo {
  full_name: string;
  private: boolean;
  default_branch: string;
  permissions?: {
    push?: boolean;
    admin?: boolean;
  };
}

export interface DetailedGitHubRepo {
  id: number;
  name: string;
  full_name: string;
  owner: string;
  owner_avatar: string;
  private: boolean;
  description: string | null;
  homepage: string | null;
  html_url: string;
  default_branch: string;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  size: number; // KB
  archived: boolean;
  has_pages: boolean;
  updated_at: string;
  pushed_at: string | null;
  permissions?: {
    push?: boolean;
    admin?: boolean;
  };
}

export interface GitHubOrgInfo {
  login: string;
  avatar_url: string;
}

export interface GitHubBranchInfo {
  name: string;
  protected: boolean;
  sha: string;
}

export interface GitHubContentItem {
  name: string;
  path: string;
  sha: string;
  size: number;
  type: 'file' | 'dir' | 'symlink' | 'submodule';
  html_url: string;
  download_url: string | null;
}

export interface UploadPreferences {
  compressionEnabled: boolean;
  compressionFormat: 'gzip' | 'zip';
  skipIfLarger: boolean;
  encryptionEnabled: boolean;
  imageOptimizeEnabled: boolean;
  imageMaxDimension: number; // 0 = original, 1920, 1280
  imageQuality: number; // 0.6 - 0.95
  imageConvertWebp: boolean;
}

export interface SecuritySettings {
  blockCopyCut: boolean;
  blockPasteText: boolean;
  blockContextMenu: boolean;
  blockDragAssets: boolean;
  blockInspectShortcuts: boolean;
  blockPrint: boolean;
  blurOnWindowLeave: boolean;
  scanSecretsBeforeUpload: boolean;
  sessionOnlyToken: boolean;
  pinEnabled: boolean;
  pinHash: string;
  pinSalt: string;
  autoLockMinutes: number; // 0 = off, 1, 5, 15, 30
}

export interface UploadHistoryItem {
  id: string;
  originalName: string;
  uploadedName: string;
  originalSize: number;
  finalSize: number;
  mimeType: string;
  compressed: boolean;
  compressionFormat: CompressionFormat;
  encrypted: boolean;
  imageOptimized?: boolean;
  sha256?: string;
  owner: string;
  repo: string;
  branch: string;
  repoPath: string;
  rawUrl: string;
  cdnUrl: string;
  blobUrl: string;
  sha?: string;
  uploadedAt: number;
  status: 'uploaded' | 'queued' | 'syncing' | 'failed';
  errorMessage?: string;
}

export interface QueuedUploadItem {
  id: string;
  originalName: string;
  targetName: string;
  mimeType: string;
  originalSize: number;
  finalSize: number;
  compressed: boolean;
  compressionFormat: CompressionFormat;
  encrypted: boolean;
  imageOptimized?: boolean;
  sha256?: string;
  payload: ArrayBuffer;
  createdAt: number;
  status: 'queued' | 'syncing' | 'failed';
  errorMessage?: string;
  owner: string;
  repo: string;
  branch: string;
  basePath: string;
  commitMessage: string;
  overwriteExisting: boolean;
}

export interface StagedFile {
  id: string;
  file: File;
  originalName: string;
  size: number;
  mimeType: string;
  compressionFormat: CompressionFormat;
  encrypt: boolean;
  status: 'ready' | 'processing' | 'uploading' | 'queued' | 'error';
  errorMessage?: string;
}
