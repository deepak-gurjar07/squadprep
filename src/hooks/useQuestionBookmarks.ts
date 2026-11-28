import { useCallback, useEffect, useMemo, useState } from 'react';
import { getBookmarksForQuestions } from '@/lib/bookmark-utils';
import type { Bookmark } from '@/lib/bookmark-utils';

interface BookmarkState {
  scopeKey: string;
  bookmarks: Map<string, Bookmark>;
  loading: boolean;
  failed: boolean;
}

const EMPTY_BOOKMARKS = new Map<string, Bookmark>();

/**
 * Fetch all bookmark rows needed by a quiz in one request. If that request
 * fails, `managed` becomes false so BookmarkButton can use its original
 * single-question lookup as a safe fallback.
 */
export function useQuestionBookmarks(
  userId: string | undefined,
  source: string,
  questionIds: string[],
) {
  const questionIdsKey = useMemo(
    () => JSON.stringify(Array.from(new Set(questionIds.filter(Boolean))).sort()),
    [questionIds],
  );
  const stableQuestionIds = useMemo(
    () => JSON.parse(questionIdsKey) as string[],
    [questionIdsKey],
  );
  const canBulkLoad = Boolean(userId && source && stableQuestionIds.length > 0);
  const scopeKey = `${userId || ''}\u0000${source}\u0000${questionIdsKey}`;

  const [state, setState] = useState<BookmarkState>({
    scopeKey: '',
    bookmarks: EMPTY_BOOKMARKS,
    loading: false,
    failed: false,
  });

  useEffect(() => {
    let cancelled = false;

    if (!canBulkLoad || !userId) {
      setState({
        scopeKey,
        bookmarks: EMPTY_BOOKMARKS,
        loading: false,
        failed: false,
      });
      return () => { cancelled = true; };
    }

    setState({
      scopeKey,
      bookmarks: EMPTY_BOOKMARKS,
      loading: true,
      failed: false,
    });

    getBookmarksForQuestions(userId, stableQuestionIds, source)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          setState({
            scopeKey,
            bookmarks: EMPTY_BOOKMARKS,
            loading: false,
            failed: true,
          });
          return;
        }

        setState({
          scopeKey,
          bookmarks: new Map(data.map(bookmark => [bookmark.question_id, bookmark])),
          loading: false,
          failed: false,
        });
      })
      .catch(() => {
        if (cancelled) return;
        setState({
          scopeKey,
          bookmarks: EMPTY_BOOKMARKS,
          loading: false,
          failed: true,
        });
      });

    return () => { cancelled = true; };
  }, [canBulkLoad, questionIdsKey, scopeKey, source, stableQuestionIds, userId]);

  const currentState = state.scopeKey === scopeKey
    ? state
    : {
        scopeKey,
        bookmarks: EMPTY_BOOKMARKS,
        loading: canBulkLoad,
        failed: false,
      };

  const setBookmark = useCallback((questionId: string, bookmark: Bookmark | null) => {
    setState(previous => {
      if (previous.scopeKey !== scopeKey) return previous;
      const bookmarks = new Map(previous.bookmarks);
      if (bookmark) bookmarks.set(questionId, bookmark);
      else bookmarks.delete(questionId);
      return { ...previous, bookmarks };
    });
  }, [scopeKey]);

  return {
    bookmarks: currentState.bookmarks as ReadonlyMap<string, Bookmark>,
    loading: currentState.loading,
    managed: canBulkLoad && !currentState.failed,
    setBookmark,
  };
}
