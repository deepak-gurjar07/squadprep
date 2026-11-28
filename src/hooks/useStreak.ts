import { useContext } from 'react';
import { StreakContext } from '@/context/streak-context';

export interface StreakData {
  currentStreak: number;
  longestStreak: number;
  lastActiveDate: string | null; // Format: YYYY-MM-DD (device-local)
}

function getLocalDateString(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDays(date: Date, delta: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + delta);
  return d;
}

/** Whole-day difference between two YYYY-MM-DD strings (b - a), DST-safe. */
function dayDiff(a: string, b: string): number {
  const da = new Date(`${a}T00:00:00`);
  const db = new Date(`${b}T00:00:00`);
  return Math.round((db.getTime() - da.getTime()) / 86_400_000);
}

/**
 * Derive the streak from the distinct local-calendar days a user has attempts on.
 * This is the single source of truth — it's computed from `user_attempts`, so it
 * is automatically consistent across every device the user signs in on.
 */
function computeStreakFromDays(days: Set<string>): StreakData {
  if (days.size === 0) {
    return { currentStreak: 0, longestStreak: 0, lastActiveDate: null };
  }

  // YYYY-MM-DD sorts chronologically as plain strings.
  const sorted = Array.from(days).sort();

  // Longest run of consecutive days anywhere in history.
  let longest = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    run = dayDiff(sorted[i - 1], sorted[i]) === 1 ? run + 1 : 1;
    if (run > longest) longest = run;
  }

  // Current streak: the trailing run, but only if it reaches today or yesterday
  // (a streak stays "alive" until the end of today even if the last attempt was
  // yesterday).
  const today = getLocalDateString();
  const yesterday = getLocalDateString(addDays(new Date(), -1));
  const last = sorted[sorted.length - 1];

  let current = 0;
  if (last === today || last === yesterday) {
    current = 1;
    for (let i = sorted.length - 1; i > 0; i--) {
      if (dayDiff(sorted[i - 1], sorted[i]) === 1) current++;
      else break;
    }
  }

  return {
    currentStreak: current,
    longestStreak: Math.max(longest, current),
    lastActiveDate: last,
  };
}

/**
 * Derive a streak straight from a list of `completed_at` timestamps. Shared by
 * the live header/dashboard streak and the admin per-user view so both compute
 * it identically. Note: days are bucketed in the *caller's* local timezone
 * (same as the rest of the app), so an admin viewing another user sees the
 * streak in the admin's timezone — an accepted approximation.
 */
export function computeStreakFromAttempts(
  completedAts: Array<string | null | undefined>,
): StreakData {
  const days = new Set<string>();
  for (const ts of completedAts) {
    if (ts) days.add(getLocalDateString(new Date(ts)));
  }
  return computeStreakFromDays(days);
}

export function useStreak() {
  const context = useContext(StreakContext);
  if (!context) throw new Error('useStreak must be used inside <StreakProvider>');
  return context;
}
