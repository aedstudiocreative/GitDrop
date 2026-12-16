import { gunzipSync, gzipSync, unzipSync, zipSync } from 'fflate';
import type { CompressionFormat } from '../types';

export interface CompressionResult {
  data: Uint8Array;
  applied: boolean;
  format: CompressionFormat;
  outputFileName: string;
}

export function compressPayload(
  data: Uint8Array,
  fileName: string,
  format: 'gzip' | 'zip',
  skipIfLarger: boolean
): CompressionResult {
  const compressed =
    format === 'gzip'
      ? gzipSync(data, { level: 6 })
      : zipSync({ [fileName]: data }, { level: 6 });

  if (skipIfLarger && compressed.byteLength >= data.byteLength) {
    return {
      data,
      applied: false,
      format: 'none',
      outputFileName: fileName,
    };
  }

  const suffix = format === 'gzip' ? '.gz' : '.zip';
  return {
    data: compressed,
    applied: true,
    format,
    outputFileName: fileName.endsWith(suffix) ? fileName : `${fileName}${suffix}`,
  };
}

export function decompressPayload(
  data: Uint8Array,
  format: CompressionFormat,
  preferredFileName?: string
): { data: Uint8Array; extractedName?: string } {
  if (format === 'none') {
    return { data };
  }

  if (format === 'gzip') {
    const out = gunzipSync(data);
    return { data: out, extractedName: preferredFileName?.replace(/\.gz$/i, '') };
  }

  if (format === 'zip') {
    const archive = unzipSync(data);
    const entries = Object.keys(archive);
    if (entries.length === 0) {
      throw new Error('Arsip ZIP kosong.');
    }
    const chosen =
      (preferredFileName && entries.find((k) => k === preferredFileName)) || entries[0];
    return { data: archive[chosen], extractedName: chosen };
  }

  return { data };
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 100 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}
