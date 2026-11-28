/**
 * PDF URL parsing and helper utilities.
 * Supports converting Google Drive & Telegram post links into:
 * - Embedded preview iframe URLs (Google Drive / Telegram embed)
 * - Direct download URLs
 * - Direct view links
 */

/**
 * Checks if an input URL is a Telegram channel or group link.
 */
export function isTelegramUrl(input: string | undefined | null): boolean {
  if (!input) return false;
  return /t\.me\/|telegram\.me\//i.test(input.trim());
}

/**
 * Formats a Telegram link into an embeddable iframe preview URL.
 */
export function getTelegramEmbedUrl(input: string | undefined | null): string | null {
  if (!input || !isTelegramUrl(input)) return null;
  const trimmed = input.trim();
  if (trimmed.includes('?embed=')) return trimmed;
  const separator = trimmed.includes('?') ? '&' : '?';
  return `${trimmed}${separator}embed=1`;
}

/**
 * Formats a canonical Telegram direct link.
 */
export function getTelegramDirectUrl(input: string | undefined | null): string {
  if (!input) return 'https://t.me/squadprep';
  const trimmed = input.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return `https://t.me/${trimmed.replace(/^@/, '')}`;
}

/**
 * Extracts a Google Drive File ID from various share link formats or raw ID string.
 */
export function extractDriveFileId(input: string | undefined | null): string | null {
  if (!input || isTelegramUrl(input)) return null;
  const trimmed = input.trim();

  // Pattern 1: https://drive.google.com/file/d/{FILE_ID}/view or /preview
  const fileDMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileDMatch?.[1]) return fileDMatch[1];

  // Pattern 2: https://drive.google.com/open?id={FILE_ID} or uc?id={FILE_ID}
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParamMatch?.[1]) return idParamMatch[1];

  // Pattern 3: Raw Google Drive alphanumeric file ID (20+ chars)
  if (/^[a-zA-Z0-9_-]{20,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

/**
 * Generates an iframe preview URL suitable for Google Drive or Telegram embedding.
 */
export function getDriveEmbedUrl(urlOrId: string | undefined | null): string | null {
  if (isTelegramUrl(urlOrId)) {
    return getTelegramEmbedUrl(urlOrId);
  }
  const fileId = extractDriveFileId(urlOrId);
  if (!fileId) return null;
  return `https://drive.google.com/file/d/${fileId}/preview`;
}

/**
 * Generates a direct download link for a Google Drive file ID or Telegram link.
 */
export function getDriveDownloadUrl(urlOrId: string | undefined | null): string | null {
  if (isTelegramUrl(urlOrId)) {
    return getTelegramDirectUrl(urlOrId);
  }
  const fileId = extractDriveFileId(urlOrId);
  if (!fileId) return null;
  return `https://drive.google.com/uc?export=download&id=${fileId}`;
}

/**
 * Generates a canonical view link (Drive or Telegram).
 */
export function getDriveViewUrl(urlOrId: string | undefined | null): string {
  if (!urlOrId) return '#';
  if (isTelegramUrl(urlOrId)) {
    return getTelegramDirectUrl(urlOrId);
  }
  const fileId = extractDriveFileId(urlOrId);
  if (!fileId) return urlOrId;
  return `https://drive.google.com/file/d/${fileId}/view?usp=sharing`;
}
