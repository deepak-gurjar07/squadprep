import type { AppNotification, NotificationType } from '@/hooks/useNotifications';

// Version 2 refreshes cached report notifications into the multiline format.
const CACHE_VERSION = 2;
export const NOTIFICATION_CACHE_LIFETIME_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

const VALID_TYPES = new Set<NotificationType>([
  'ca_digest',
  'pyq',
  'mock',
  'streak',
  'report_resolved',
  'backup_reminder',
  'goal_reminder',
]);

interface NotificationCachePayload {
  version: typeof CACHE_VERSION;
  cachedAt: number;
  notifications: unknown[];
}

function cacheKey(userId: string): string {
  return `sp_notif_cache_${userId}`;
}

function sanitizedNotification(value: unknown, now: number): AppNotification | null {
  if (!value || typeof value !== 'object') return null;

  const candidate = value as Partial<AppNotification>;
  const createdAt = typeof candidate.createdAt === 'string'
    ? new Date(candidate.createdAt).getTime()
    : Number.NaN;
  const hrefIsSafe = typeof candidate.href === 'string'
    && candidate.href.startsWith('/')
    && !candidate.href.startsWith('//');

  if (
    typeof candidate.id !== 'string'
    || candidate.id.length === 0
    || candidate.id.length > 240
    || typeof candidate.type !== 'string'
    || !VALID_TYPES.has(candidate.type as NotificationType)
    || typeof candidate.title !== 'string'
    || candidate.title.length > 500
    || typeof candidate.subtitle !== 'string'
    || candidate.subtitle.length > 1500
    || !hrefIsSafe
    || !Number.isFinite(createdAt)
    || createdAt < now - NOTIFICATION_CACHE_LIFETIME_MS
    || createdAt > now + MAX_FUTURE_SKEW_MS
  ) {
    return null;
  }

  return {
    id: candidate.id,
    type: candidate.type as NotificationType,
    title: candidate.title,
    subtitle: candidate.subtitle,
    href: candidate.href as string,
    createdAt: candidate.createdAt as string,
    // Read IDs remain the source of truth and are applied after cache load.
    isRead: false,
  };
}

/** Returns null when no fresh cache exists; an empty array is a valid cache. */
export function loadNotificationCache(
  userId: string,
  now = Date.now()
): AppNotification[] | null {
  try {
    const key = cacheKey(userId);
    const raw = localStorage.getItem(key);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<NotificationCachePayload>;
    const cacheIsFresh = parsed.version === CACHE_VERSION
      && typeof parsed.cachedAt === 'number'
      && parsed.cachedAt <= now + MAX_FUTURE_SKEW_MS
      && now - parsed.cachedAt <= NOTIFICATION_CACHE_LIFETIME_MS
      && Array.isArray(parsed.notifications);

    if (!cacheIsFresh) {
      localStorage.removeItem(key);
      return null;
    }

    return (parsed.notifications ?? [])
      .map((notification) => sanitizedNotification(notification, now))
      .filter((notification): notification is AppNotification => notification !== null);
  } catch {
    return null;
  }
}

export function saveNotificationCache(
  userId: string,
  notifications: AppNotification[],
  now = Date.now()
): void {
  try {
    const safeNotifications = notifications
      .map((notification) => sanitizedNotification(notification, now))
      .filter((notification): notification is AppNotification => notification !== null);

    const payload: NotificationCachePayload = {
      version: CACHE_VERSION,
      cachedAt: now,
      notifications: safeNotifications,
    };
    localStorage.setItem(cacheKey(userId), JSON.stringify(payload));
  } catch {
    // Storage can be unavailable or full; live notifications still work.
  }
}
