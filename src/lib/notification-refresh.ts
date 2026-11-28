export const NOTIFICATION_REFRESH_MS = 30 * 60 * 1000;

/**
 * Return the remaining delay before another notification fetch is allowed.
 * The deadline is anchored to the last real fetch, so remounting the app does
 * not restart a fresh thirty-minute wait.
 */
export function notificationRefreshDelay(lastFetchAt: number, now = Date.now()): number {
  if (!Number.isFinite(lastFetchAt) || lastFetchAt <= 0 || lastFetchAt > now) return 0;
  return Math.max(0, NOTIFICATION_REFRESH_MS - (now - lastFetchAt));
}
