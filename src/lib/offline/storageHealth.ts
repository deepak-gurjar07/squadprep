import type { StoredQuestion } from './db';
import { normalizeQuestionImageUrl } from '@/lib/question-images';

const LAST_BACKUP_AT_KEY = 'squadprep_last_backup_at';
const ATTEMPTS_AT_LAST_BACKUP_KEY = 'squadprep_attempts_at_last_backup';
const NUDGE_DISMISSED_AT_KEY = 'squadprep_backup_nudge_dismissed_at';

const LOCAL_IMAGE_CACHE_NAME = 'local-question-images-cache';
const LEGACY_IMAGE_CACHE_NAME = 'legacy-question-images-cache';

const NUDGE_SNOOZE_DAYS = 3;
const FIRST_BACKUP_MIN_ATTEMPTS = 5;
const NEW_ATTEMPTS_NUDGE_THRESHOLD = 10;
const DAYS_SINCE_BACKUP_NUDGE_THRESHOLD = 14;

export interface StorageHealth {
  supported: boolean;
  usageBytes: number;
  quotaBytes: number;
  usagePercent: number;
  persisted: boolean | null;
}

export interface BackupHealth {
  lastBackupAt: string | null;
  daysSinceBackup: number | null;
  newAttemptsSinceBackup: number;
  shouldNudge: boolean;
  nudgeReason: string | null;
}

export function formatStorageSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatRelativeBackupTime(iso: string | null): string {
  if (!iso) return 'Not backed up yet';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return 'Not backed up yet';
  const diffMs = Math.max(0, Date.now() - parsed);
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 30) return `${diffDays} days ago`;
  return new Date(parsed).toLocaleDateString();
}

export async function getStorageHealth(): Promise<StorageHealth> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return {
      supported: false,
      usageBytes: 0,
      quotaBytes: 0,
      usagePercent: 0,
      persisted: null,
    };
  }

  let usageBytes = 0;
  let quotaBytes = 0;
  let persisted: boolean | null = null;

  try {
    if (typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      usageBytes = est.usage ?? 0;
      quotaBytes = est.quota ?? 0;
    }
  } catch {
    // Ignore restricted storage API errors (e.g. private browsing)
  }

  try {
    if (typeof navigator.storage.persisted === 'function') {
      persisted = await navigator.storage.persisted();
    }
  } catch {
    persisted = null;
  }

  const usagePercent =
    quotaBytes > 0 ? Math.min(100, Math.round((usageBytes / quotaBytes) * 1000) / 10) : 0;

  return {
    supported: true,
    usageBytes,
    quotaBytes,
    usagePercent,
    persisted,
  };
}

let persistRequestedOnce = false;

/**
 * Asks the browser to mark local IndexedDB storage as persistent so mobile browsers
 * do not silently evict downloaded question packs or study history after inactivity.
 */
export async function requestPersistentStorage(force = false): Promise<boolean | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return null;
  }
  if (!force && persistRequestedOnce) {
    try {
      return typeof navigator.storage.persisted === 'function'
        ? await navigator.storage.persisted()
        : null;
    } catch {
      return null;
    }
  }

  persistRequestedOnce = true;
  try {
    const alreadyPersisted =
      typeof navigator.storage.persisted === 'function'
        ? await navigator.storage.persisted()
        : false;
    if (alreadyPersisted) return true;

    const granted = await navigator.storage.persist();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('squadprep:storage-updated'));
    }
    return granted;
  } catch {
    return null;
  }
}

export function markBackupCompleted(totalAttempts: number): void {
  try {
    localStorage.setItem(LAST_BACKUP_AT_KEY, new Date().toISOString());
    localStorage.setItem(ATTEMPTS_AT_LAST_BACKUP_KEY, String(Math.max(0, totalAttempts)));
    localStorage.removeItem(NUDGE_DISMISSED_AT_KEY);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('squadprep:backup-updated'));
    }
  } catch {
    // Ignore localStorage quota / private browsing errors
  }
}

export function dismissBackupNudge(): void {
  try {
    localStorage.setItem(NUDGE_DISMISSED_AT_KEY, new Date().toISOString());
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('squadprep:backup-updated'));
    }
  } catch {
    // ignore
  }
}

export function getBackupHealth(totalAttempts: number): BackupHealth {
  let lastBackupAt: string | null = null;
  let attemptsAtLastBackup = 0;
  let dismissedAt: string | null = null;

  try {
    lastBackupAt = localStorage.getItem(LAST_BACKUP_AT_KEY);
    const rawCount = localStorage.getItem(ATTEMPTS_AT_LAST_BACKUP_KEY);
    attemptsAtLastBackup = rawCount ? Math.max(0, parseInt(rawCount, 10) || 0) : 0;
    dismissedAt = localStorage.getItem(NUDGE_DISMISSED_AT_KEY);
  } catch {
    // ignore
  }

  const now = Date.now();
  const daysSinceBackup =
    lastBackupAt && !Number.isNaN(Date.parse(lastBackupAt))
      ? Math.floor(Math.max(0, now - Date.parse(lastBackupAt)) / (1000 * 60 * 60 * 24))
      : null;

  const newAttemptsSinceBackup = Math.max(0, totalAttempts - attemptsAtLastBackup);

  const isSnoozed =
    dismissedAt !== null &&
    !Number.isNaN(Date.parse(dismissedAt)) &&
    now - Date.parse(dismissedAt) < NUDGE_SNOOZE_DAYS * 24 * 60 * 60 * 1000;

  let shouldNudge = false;
  let nudgeReason: string | null = null;

  if (!isSnoozed && totalAttempts > 0) {
    if (!lastBackupAt && totalAttempts >= FIRST_BACKUP_MIN_ATTEMPTS) {
      shouldNudge = true;
      nudgeReason = `You've completed ${totalAttempts} tests and haven't saved a backup file yet.`;
    } else if (lastBackupAt && newAttemptsSinceBackup >= NEW_ATTEMPTS_NUDGE_THRESHOLD) {
      shouldNudge = true;
      nudgeReason = `You've completed ${newAttemptsSinceBackup} new tests since your last backup.`;
    } else if (daysSinceBackup !== null && daysSinceBackup >= DAYS_SINCE_BACKUP_NUDGE_THRESHOLD) {
      shouldNudge = true;
      nudgeReason = `It's been ${daysSinceBackup} days since your last backup.`;
    }
  }

  return {
    lastBackupAt,
    daysSinceBackup,
    newAttemptsSinceBackup,
    shouldNudge,
    nudgeReason,
  };
}

/**
 * Collects all unique diagram/figure image URLs referenced by a list of questions.
 */
export function collectQuestionImageUrls(questions: StoredQuestion[]): string[] {
  const urls = new Set<string>();
  const add = (val: string | null | undefined) => {
    if (typeof val !== 'string') return;
    const normalized = normalizeQuestionImageUrl(val);
    if (!normalized) return;
    if (
      normalized.startsWith('/') ||
      normalized.startsWith('https://') ||
      normalized.startsWith('http://')
    ) {
      urls.add(normalized);
    }
  };

  for (const q of questions) {
    add(q.image_url);
    add(q.passage_image_url);
    add(q.explanation_image_url);
    if (Array.isArray(q.question_image_urls)) {
      q.question_image_urls.forEach(add);
    }
    if (Array.isArray(q.option_image_urls)) {
      q.option_image_urls.forEach(add);
    }
  }

  return Array.from(urls);
}

/**
 * Pre-caches question diagram images into the browser's Cache Storage (matching Workbox
 * runtime cache names in vite.config.ts) so diagram questions render cleanly offline.
 */
export async function precacheQuestionImages(
  questions: StoredQuestion[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ total: number; cached: number }> {
  const urls = collectQuestionImageUrls(questions);
  if (urls.length === 0) {
    return { total: 0, cached: 0 };
  }
  if (typeof caches === 'undefined') {
    return { total: urls.length, cached: 0 };
  }

  let localCache: Cache | null = null;
  let remoteCache: Cache | null = null;
  try {
    [localCache, remoteCache] = await Promise.all([
      caches.open(LOCAL_IMAGE_CACHE_NAME),
      caches.open(LEGACY_IMAGE_CACHE_NAME),
    ]);
  } catch {
    return { total: urls.length, cached: 0 };
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  let done = 0;
  let cached = 0;
  let consecutiveFailures = 0;
  let abortedRemote = false;
  const concurrency = 6;
  const PER_IMAGE_TIMEOUT_MS = 6000;
  const MAX_CONSECUTIVE_FAILURES = 6;

  const worker = async (queue: string[]) => {
    while (queue.length > 0) {
      const url = queue.shift();
      if (!url) break;
      const isLocal = url.startsWith('/') || (origin && url.startsWith(origin));
      const targetCache = isLocal ? localCache : remoteCache;
      if (!targetCache || (!isLocal && abortedRemote)) {
        done += 1;
        onProgress?.(done, urls.length);
        continue;
      }

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), PER_IMAGE_TIMEOUT_MS);

      try {
        const existing = await targetCache.match(url);
        if (existing) {
          cached += 1;
          consecutiveFailures = 0;
        } else {
          const req = new Request(url, {
            mode: isLocal ? 'same-origin' : 'no-cors',
            credentials: isLocal ? 'same-origin' : 'omit',
          });
          const res = await fetch(req, { signal: controller.signal });
          if (res.ok || res.type === 'opaque') {
            await targetCache.put(url, res.clone());
            cached += 1;
            consecutiveFailures = 0;
          } else if (!isLocal) {
            consecutiveFailures += 1;
            if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
              abortedRemote = true;
            }
          }
        }
      } catch {
        // Never fail pack sync because a single remote diagram could not be fetched
        if (!isLocal) {
          consecutiveFailures += 1;
          if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
            abortedRemote = true;
          }
        }
      } finally {
        window.clearTimeout(timeoutId);
        done += 1;
        onProgress?.(done, urls.length);
      }
    }
  };

  const queue = [...urls];
  await Promise.all(
    Array.from({ length: Math.min(concurrency, urls.length) }, () => worker(queue)),
  );

  if (cached > 0 && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('squadprep:storage-updated'));
  }

  return { total: urls.length, cached };
}
