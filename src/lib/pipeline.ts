import { zipSync } from 'fflate';
import type { CompressionFormat, GitHubConfig, QueuedUploadItem, UploadHistoryItem } from '../types';
import { compressPayload } from './compression';
import { computeSha256Hex, encryptDataAes256 } from './crypto';
import { uploadPayloadToGitHub } from './github';
import { isOptimizableImage, optimizeImageLocally } from './imageOptimizer';
import { cacheFilePayload } from './storage';

export interface ProcessedPayload {
  bytes: Uint8Array;
  targetName: string;
  effectiveMimeType: string;
  compressed: boolean;
  compressionFormat: CompressionFormat;
  encrypted: boolean;
  imageOptimized: boolean;
  sha256: string;
}

export async function bundleFilesAsZipFile(files: File[]): Promise<File> {
  const entries: Record<string, Uint8Array> = {};
  const usedNames = new Map<string, number>();

  for (const file of files) {
    let entryName = file.name;
    const count = usedNames.get(entryName) ?? 0;
    if (count > 0) {
      const dot = entryName.lastIndexOf('.');
      entryName =
        dot > 0
          ? `${entryName.slice(0, dot)}-${count}${entryName.slice(dot)}`
          : `${entryName}-${count}`;
    }
    usedNames.set(file.name, count + 1);
    entries[entryName] = new Uint8Array(await file.arrayBuffer());
  }

  const zipped = zipSync(entries, { level: 6 });
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
  const zipName = `bundle-${stamp}.zip`;
  return new File([zipped.slice().buffer], zipName, { type: 'application/zip' });
}

export async function processFileForUpload(params: {
  file: File;
  compressionFormat: CompressionFormat;
  skipIfLarger: boolean;
  encrypt: boolean;
  passphrase?: string;
  imageOptimize?: {
    enabled: boolean;
    maxDimension: number;
    quality: number;
    convertToWebp: boolean;
  };
}): Promise<ProcessedPayload> {
  let bytes: Uint8Array;
  let targetName = params.file.name;
  let effectiveMimeType = params.file.type || 'application/octet-stream';
  let imageOptimized = false;

  // Step 1: Optional client-side image optimization (resize + WebP + EXIF strip)
  if (params.imageOptimize?.enabled && isOptimizableImage(params.file)) {
    const opt = await optimizeImageLocally(params.file, {
      maxDimension: params.imageOptimize.maxDimension,
      quality: params.imageOptimize.quality,
      convertToWebp: params.imageOptimize.convertToWebp,
    });
    bytes = opt.bytes;
    targetName = opt.fileName;
    effectiveMimeType = opt.mimeType;
    imageOptimized = opt.applied;
  } else {
    bytes = new Uint8Array(await params.file.arrayBuffer());
  }

  // Step 2: Compress before encrypting (encrypted data has maximum entropy)
  let compressed = false;
  let actualFormat: CompressionFormat = 'none';
  if (params.compressionFormat !== 'none') {
    const result = compressPayload(
      bytes,
      targetName,
      params.compressionFormat,
      params.skipIfLarger
    );
    bytes = result.data;
    compressed = result.applied;
    actualFormat = result.format;
    targetName = result.outputFileName;
  }

  // Step 3: Local AES-256-GCM encryption
  let encrypted = false;
  if (params.encrypt) {
    if (!params.passphrase || params.passphrase.length < 4) {
      throw new Error('Masukkan kata sandi enkripsi AES-256 (minimal 4 karakter).');
    }
    const baseName = targetName.replace(/\.(gz|zip)$/i, '');
    bytes = await encryptDataAes256(bytes, params.passphrase, {
      name: baseName,
      mimeType: effectiveMimeType,
      compressionFormat: actualFormat,
    });
    targetName = `${targetName}.enc`;
    encrypted = true;
  }

  const sha256 = await computeSha256Hex(bytes);

  return {
    bytes,
    targetName,
    effectiveMimeType,
    compressed,
    compressionFormat: actualFormat,
    encrypted,
    imageOptimized,
    sha256,
  };
}

export async function executeDirectUpload(params: {
  id: string;
  file: File;
  processed: ProcessedPayload;
  config: GitHubConfig;
}): Promise<UploadHistoryItem> {
  const { id, file, processed, config } = params;
  const uploadResult = await uploadPayloadToGitHub({
    config,
    targetName: processed.targetName,
    payload: processed.bytes,
  });

  // Cache processed bytes locally so in-app preview works instantaneously even offline
  const bufferCopy = processed.bytes.slice().buffer;
  await cacheFilePayload(id, bufferCopy);

  return {
    id,
    originalName: file.name,
    uploadedName: uploadResult.uploadedName,
    originalSize: file.size,
    finalSize: processed.bytes.byteLength,
    mimeType: processed.effectiveMimeType,
    compressed: processed.compressed,
    compressionFormat: processed.compressionFormat,
    encrypted: processed.encrypted,
    imageOptimized: processed.imageOptimized,
    sha256: processed.sha256,
    owner: config.owner.trim(),
    repo: config.repo.trim(),
    branch: config.branch.trim() || 'main',
    repoPath: uploadResult.repoPath,
    rawUrl: uploadResult.rawUrl,
    cdnUrl: uploadResult.cdnUrl,
    blobUrl: uploadResult.blobUrl,
    sha: uploadResult.sha,
    uploadedAt: Date.now(),
    status: 'uploaded',
  };
}

export function buildQueuedItem(params: {
  id: string;
  file: File;
  processed: ProcessedPayload;
  config: GitHubConfig;
}): QueuedUploadItem {
  const { id, file, processed, config } = params;
  const commitMessage = (config.commitTemplate || 'chore: upload {filename} via GitDrop').replace(
    /\{filename\}/g,
    processed.targetName
  );
  return {
    id,
    originalName: file.name,
    targetName: processed.targetName,
    mimeType: processed.effectiveMimeType,
    originalSize: file.size,
    finalSize: processed.bytes.byteLength,
    compressed: processed.compressed,
    compressionFormat: processed.compressionFormat,
    encrypted: processed.encrypted,
    imageOptimized: processed.imageOptimized,
    sha256: processed.sha256,
    payload: processed.bytes.slice().buffer,
    createdAt: Date.now(),
    status: 'queued',
    owner: config.owner.trim(),
    repo: config.repo.trim(),
    branch: config.branch.trim() || 'main',
    basePath: config.basePath.trim(),
    commitMessage,
    overwriteExisting: config.overwriteExisting,
  };
}

export async function syncQueuedItemToGitHub(
  queued: QueuedUploadItem,
  activeConfig: GitHubConfig
): Promise<UploadHistoryItem> {
  const effectiveConfig: GitHubConfig = {
    ...activeConfig,
    owner: queued.owner || activeConfig.owner,
    repo: queued.repo || activeConfig.repo,
    branch: queued.branch || activeConfig.branch,
    basePath: queued.basePath ?? activeConfig.basePath,
    overwriteExisting: queued.overwriteExisting,
  };

  const payloadBytes = new Uint8Array(queued.payload);
  const uploadResult = await uploadPayloadToGitHub({
    config: effectiveConfig,
    targetName: queued.targetName,
    payload: payloadBytes,
    commitMessage: queued.commitMessage,
  });

  await cacheFilePayload(queued.id, queued.payload);

  return {
    id: queued.id,
    originalName: queued.originalName,
    uploadedName: uploadResult.uploadedName,
    originalSize: queued.originalSize,
    finalSize: queued.finalSize,
    mimeType: queued.mimeType,
    compressed: queued.compressed,
    compressionFormat: queued.compressionFormat,
    encrypted: queued.encrypted,
    imageOptimized: queued.imageOptimized,
    sha256: queued.sha256,
    owner: effectiveConfig.owner.trim(),
    repo: effectiveConfig.repo.trim(),
    branch: effectiveConfig.branch.trim() || 'main',
    repoPath: uploadResult.repoPath,
    rawUrl: uploadResult.rawUrl,
    cdnUrl: uploadResult.cdnUrl,
    blobUrl: uploadResult.blobUrl,
    sha: uploadResult.sha,
    uploadedAt: Date.now(),
    status: 'uploaded',
  };
}
