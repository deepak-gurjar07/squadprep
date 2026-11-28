import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '@/context/AuthContext';
import { StreakContext, type StreakContextValue } from '@/context/streak-context';
import { computeStreakFromAttempts, type StreakData } from '@/hooks/useStreak';
import { db, getMeta, setMeta } from '@/lib/offline/db';

const EMPTY_STREAK: StreakData = {
  currentStreak: 0,
  longestStreak: 0,
  lastActiveDate: null,
};

function getLocalDateString(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDays(date: Date, delta: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + delta);
  return next;
}

export function StreakProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id;
  const refreshPromiseRef = useRef<Promise<void> | null>(null);
  const [streak, setStreak] = useState<StreakData>(EMPTY_STREAK);

  const writeCache = useCallback(
    (data: StreakData) => {
      if (!userId) return;
      try {
        localStorage.setItem(`sp_streak_${userId}`, JSON.stringify(data));
      } catch {
        // ignore quota errors
      }
    },
    [userId],
  );

  const refresh = useCallback((): Promise<void> => {
    if (!userId) {
      setStreak(EMPTY_STREAK);
      return Promise.resolve();
    }

    if (refreshPromiseRef.current) return refreshPromiseRef.current;

    let request!: Promise<void>;
    request = (async () => {
      try {
        const [attempts, storedDates] = await Promise.all([
          db.attempts.toArray(),
          getMeta<string[]>('streakDates', []),
        ]);

        const allDates = [
          ...attempts.map((a) => a.date).filter(Boolean),
          ...storedDates,
        ];

        const computed = computeStreakFromAttempts(allDates);
        setStreak(computed);
        writeCache(computed);
      } finally {
        if (refreshPromiseRef.current === request) {
          refreshPromiseRef.current = null;
        }
      }
    })();

    refreshPromiseRef.current = request;
    return request;
  }, [userId, writeCache]);

  useEffect(() => {
    if (!userId) {
      setStreak(EMPTY_STREAK);
      return;
    }

    try {
      const raw = localStorage.getItem(`sp_streak_${userId}`);
      if (raw) {
        const cached = JSON.parse(raw) as StreakData;
        const today = getLocalDateString();
        const yesterday = getLocalDateString(addDays(new Date(), -1));
        if (
          cached.lastActiveDate &&
          cached.lastActiveDate !== today &&
          cached.lastActiveDate !== yesterday
        ) {
          cached.currentStreak = 0;
        }
        setStreak(cached);
      }
    } catch {
      setStreak(EMPTY_STREAK);
    }

    void refresh();
  }, [userId, refresh]);

  useEffect(() => {
    const handleSyncRefresh = () => {
      void refresh();
    };
    window.addEventListener('sp:streak-refresh', handleSyncRefresh);
    window.addEventListener('squadprep:streak-updated', handleSyncRefresh);
    window.addEventListener('squadprep:data-restored', handleSyncRefresh);
    return () => {
      window.removeEventListener('sp:streak-refresh', handleSyncRefresh);
      window.removeEventListener('squadprep:streak-updated', handleSyncRefresh);
      window.removeEventListener('squadprep:data-restored', handleSyncRefresh);
    };
  }, [refresh]);

  const recordActivity = useCallback(() => {
    if (!userId) return;

    const today = getLocalDateString();
    const yesterday = getLocalDateString(addDays(new Date(), -1));

    setStreak((previous) => {
      if (previous.lastActiveDate === today) return previous;
      const currentStreak =
        previous.lastActiveDate === yesterday ? previous.currentStreak + 1 : 1;
      const next: StreakData = {
        currentStreak,
        longestStreak: Math.max(previous.longestStreak, currentStreak),
        lastActiveDate: today,
      };
      writeCache(next);
      return next;
    });

    void (async () => {
      const existing = await getMeta<string[]>('streakDates', []);
      const isoToday = new Date().toISOString();
      if (!existing.some((d) => d.slice(0, 10) === today)) {
        await setMeta('streakDates', [...existing, isoToday]);
      }
      await refresh();
    })();
  }, [userId, writeCache, refresh]);

  const value = useMemo<StreakContextValue>(
    () => ({
      ...streak,
      recordActivity,
      refresh,
    }),
    [streak, recordActivity, refresh],
  );

  return <StreakContext.Provider value={value}>{children}</StreakContext.Provider>;
}
