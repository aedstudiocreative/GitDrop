export type CompressionFormat = 'none' | 'gzip' | 'zip';

export type WorkspaceTab =
  | 'upload'
  | 'zip-deploy'
  | 'pages-deploy'
  | 'history'
  | 'queue'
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
