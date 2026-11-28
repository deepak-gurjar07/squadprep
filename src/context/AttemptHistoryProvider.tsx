import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '@/context/AuthContext';
import {
  AttemptHistoryContext,
  type AttemptHistoryContextValue,
} from '@/context/attempt-history-context';
import { fetchAllResults } from '@/lib/quiz-utils';
import type { QuizResult } from '@/types/exam';

export function AttemptHistoryProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id;
  const userKey = userId ?? 'local-aspirant';
  const activeUserKeyRef = useRef(userKey);
  const loadedUserKeyRef = useRef<string | null>(null);
  const refreshPromiseRef = useRef<Promise<void> | null>(null);
  const [results, setResults] = useState<QuizResult[]>([]);
  const [loading, setLoading] = useState(true);

  activeUserKeyRef.current = userKey;

  const fetchHistory = useCallback(
    (force: boolean): Promise<void> => {
      if (authLoading) return Promise.resolve();
      if (!force && loadedUserKeyRef.current === userKey) return Promise.resolve();
      if (refreshPromiseRef.current && !force) return refreshPromiseRef.current;

      const requestedUserId = userId;
      const requestedUserKey = userKey;
      setLoading(true);

      let request!: Promise<void>;
      request = (async () => {
        try {
          const next = await fetchAllResults(requestedUserId);
          if (activeUserKeyRef.current === requestedUserKey) {
            loadedUserKeyRef.current = requestedUserKey;
            setResults(next);
          }
        } finally {
          if (activeUserKeyRef.current === requestedUserKey) setLoading(false);
          if (refreshPromiseRef.current === request) refreshPromiseRef.current = null;
        }
      })();

      refreshPromiseRef.current = request;
      return request;
    },
    [authLoading, userId, userKey],
  );

  const load = useCallback(() => fetchHistory(false), [fetchHistory]);
  const refresh = useCallback(() => fetchHistory(true), [fetchHistory]);

  useEffect(() => {
    void fetchHistory(false);
  }, [fetchHistory]);

  useEffect(() => {
    const handleSaved = (event: Event) => {
      const saved = (event as CustomEvent<QuizResult>).detail;
      if (!saved?.id) return;
      setResults((prev) => [saved, ...prev.filter((r) => r.id !== saved.id)]);
    };
    const handleRefresh = () => {
      void fetchHistory(true);
    };

    window.addEventListener('sp:attempt-saved', handleSaved);
    window.addEventListener('sp:attempts-synced', handleRefresh);
    window.addEventListener('squadprep:data-restored', handleRefresh);
    return () => {
      window.removeEventListener('sp:attempt-saved', handleSaved);
      window.removeEventListener('sp:attempts-synced', handleRefresh);
      window.removeEventListener('squadprep:data-restored', handleRefresh);
    };
  }, [fetchHistory]);

  const value = useMemo<AttemptHistoryContextValue>(
    () => ({ results, loading, load, refresh }),
    [results, loading, load, refresh],
  );

  return <AttemptHistoryContext.Provider value={value}>{children}</AttemptHistoryContext.Provider>;
}
