export interface ImageOptimizeOptions {
  maxDimension: number; // 0 means keep original resolution
  quality: number; // 0.6 - 0.95
  convertToWebp: boolean;
}

export interface ImageOptimizeResult {
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
  applied: boolean;
}

const OPTIMIZABLE_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/bmp',
]);

export function isOptimizableImage(file: File): boolean {
  if (OPTIMIZABLE_MIME.has(file.type)) return true;
  const lower = file.name.toLowerCase();
  return (
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.png') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.bmp')
  );
}

export async function optimizeImageLocally(
  file: File,
  options: ImageOptimizeOptions
): Promise<ImageOptimizeResult> {
  const rawBuffer = await file.arrayBuffer();
  const originalBytes = new Uint8Array(rawBuffer);

  if (!isOptimizableImage(file)) {
    return {
      bytes: originalBytes,
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      applied: false,
    };
  }

  const bitmap = await createImageBitmap(file);
  try {
    let targetW = bitmap.width;
    let targetH = bitmap.height;

    if (options.maxDimension > 0 && (targetW > options.maxDimension || targetH > options.maxDimension)) {
      const ratio = Math.min(options.maxDimension / targetW, options.maxDimension / targetH);
      targetW = Math.max(1, Math.round(targetW * ratio));
      targetH = Math.max(1, Math.round(targetH * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        bytes: originalBytes,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        applied: false,
      };
    }

    // Drawing to canvas naturally strips EXIF metadata (GPS, device info)
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);

    const outMime = options.convertToWebp
      ? 'image/webp'
      : file.type === 'image/png'
      ? 'image/png'
      : 'image/jpeg';

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), outMime, options.quality)
    );

    if (!blob) {
      return {
        bytes: originalBytes,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        applied: false,
      };
    }

    const outBytes = new Uint8Array(await blob.arrayBuffer());

    // Keep original if size did not decrease and user did not resize or convert format
    const resized = targetW !== bitmap.width || targetH !== bitmap.height;
    if (outBytes.byteLength >= originalBytes.byteLength && !resized && !options.convertToWebp) {
      return {
        bytes: originalBytes,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        applied: false,
      };
    }

    let nextName = file.name;
    if (options.convertToWebp && !nextName.toLowerCase().endsWith('.webp')) {
      const dotIdx = nextName.lastIndexOf('.');
      nextName = dotIdx > 0 ? `${nextName.slice(0, dotIdx)}.webp` : `${nextName}.webp`;
    }

    return {
      bytes: outBytes,
      fileName: nextName,
      mimeType: outMime,
      applied: true,
    };
  } finally {
    bitmap.close();
  }
}
