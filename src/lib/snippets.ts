import type { UploadHistoryItem } from '../types';

export function buildEmbedSnippets(item: UploadHistoryItem) {
  const isImage =
    !item.encrypted &&
    !item.compressed &&
    (item.mimeType.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif|svg)$/i.test(item.uploadedName));

  const markdown = isImage
    ? `![${item.originalName}](${item.cdnUrl})`
    : `[${item.uploadedName}](${item.rawUrl})`;

  const html = isImage
    ? `<img src="${item.cdnUrl}" alt="${item.originalName}" loading="lazy" />`
    : `<a href="${item.rawUrl}" download="${item.uploadedName}">${item.uploadedName}</a>`;

  const curl = `curl -L -o "${item.uploadedName}" "${item.rawUrl}"`;

  return { markdown, html, curl };
}
