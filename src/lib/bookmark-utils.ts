import { db, DEFAULT_LOCAL_USER_ID, type StoredBookmark, type StoredBookmarkFolder } from './offline/db';
import { ensureQuestionsForExamSubject } from './offline/githubSync';
import type { ExamType, Question } from '@/types/exam';

export type Bookmark = StoredBookmark;
export type BookmarkFolder = StoredBookmarkFolder;

export interface LocalDbError {
  message: string;
}

function makeId(): string {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `bm-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export async function toggleBookmark(
  userId: string,
  questionId: string,
  source: string,
  exam: string,
  subject?: string,
  topic?: string,
  subtopic?: string,
): Promise<{ isBookmarked: boolean; bookmark: Bookmark | null; error: LocalDbError | null }> {
  try {
    const existing = await db.bookmarks
      .where('[question_id+question_source]')
      .equals([questionId, source])
      .first();

    if (existing) {
      await db.bookmarks.delete(existing.id);
      return { isBookmarked: false, bookmark: null, error: null };
    }

    const now = new Date().toISOString();
    const created: Bookmark = {
      id: makeId(),
      user_id: userId || DEFAULT_LOCAL_USER_ID,
      question_id: questionId,
      question_source: source,
      exam,
      subject,
      topic,
      subtopic,
      folder_id: null,
      created_at: now,
      updated_at: now,
    };
    await db.bookmarks.put(created);
    return { isBookmarked: true, bookmark: created, error: null };
  } catch (err) {
    return {
      isBookmarked: false,
      bookmark: null,
      error: { message: err instanceof Error ? err.message : 'Failed to toggle bookmark' },
    };
  }
}

export async function getBookmark(
  _userId: string,
  questionId: string,
  source: string,
): Promise<Bookmark | null> {
  const found = await db.bookmarks
    .where('[question_id+question_source]')
    .equals([questionId, source])
    .first();
  return found ?? null;
}

export async function getBookmarksForQuestions(
  _userId: string,
  questionIds: string[],
  source: string,
): Promise<{ data: Bookmark[]; error: LocalDbError | null }> {
  const uniqueIds = Array.from(new Set(questionIds.filter(Boolean)));
  if (uniqueIds.length === 0) return { data: [], error: null };
  try {
    const allForSource = await db.bookmarks.where('question_source').equals(source).toArray();
    const idSet = new Set(uniqueIds);
    return { data: allForSource.filter((b) => idSet.has(b.question_id)), error: null };
  } catch (err) {
    return {
      data: [],
      error: { message: err instanceof Error ? err.message : 'Failed to fetch bookmarks' },
    };
  }
}

export async function checkIsBookmarked(
  userId: string,
  questionId: string,
  source: string,
): Promise<boolean> {
  const bm = await getBookmark(userId, questionId, source);
  return Boolean(bm);
}

export async function getUserBookmarks(_userId: string): Promise<{ data: Bookmark[]; error: LocalDbError | null }> {
  try {
    const data = await db.bookmarks.orderBy('created_at').reverse().toArray();
    return { data, error: null };
  } catch (err) {
    return { data: [], error: { message: err instanceof Error ? err.message : 'Failed to load bookmarks' } };
  }
}

export async function deleteBookmarkById(bookmarkId: string): Promise<{ error: LocalDbError | null }> {
  try {
    await db.bookmarks.delete(bookmarkId);
    return { error: null };
  } catch (err) {
    return { error: { message: err instanceof Error ? err.message : 'Failed to delete bookmark' } };
  }
}

export async function updateBookmarkNotes(bookmarkId: string, notes: string): Promise<{ error: LocalDbError | null }> {
  try {
    await db.bookmarks.update(bookmarkId, { notes, updated_at: new Date().toISOString() });
    return { error: null };
  } catch (err) {
    return { error: { message: err instanceof Error ? err.message : 'Failed to update notes' } };
  }
}

export async function getBookmarkFolders(userId: string): Promise<{ data: BookmarkFolder[]; error: LocalDbError | null }> {
  try {
    const existing = await db.bookmarkFolders.orderBy('created_at').toArray();
    if (existing.length === 0) {
      const initKey = `sp_folders_init_${userId || DEFAULT_LOCAL_USER_ID}`;
      if (!localStorage.getItem(initKey)) {
        const defaults = ['Revision', 'Conceptual Errors', 'Important Trivia', 'Calculation Mistakes'];
        const now = Date.now();
        const created: BookmarkFolder[] = defaults.map((name, idx) => ({
          id: makeId(),
          user_id: userId || DEFAULT_LOCAL_USER_ID,
          name,
          created_at: new Date(now + idx).toISOString(),
        }));
        await db.bookmarkFolders.bulkPut(created);
        try {
          localStorage.setItem(initKey, 'true');
        } catch {
          // ignore
        }
        return { data: created, error: null };
      }
    }
    return { data: existing, error: null };
  } catch (err) {
    return { data: [], error: { message: err instanceof Error ? err.message : 'Failed to load folders' } };
  }
}

export async function createBookmarkFolder(
  userId: string,
  name: string,
): Promise<{ data: BookmarkFolder | null; error: LocalDbError | null }> {
  try {
    const folder: BookmarkFolder = {
      id: makeId(),
      user_id: userId || DEFAULT_LOCAL_USER_ID,
      name,
      created_at: new Date().toISOString(),
    };
    await db.bookmarkFolders.put(folder);
    return { data: folder, error: null };
  } catch (err) {
    return { data: null, error: { message: err instanceof Error ? err.message : 'Failed to create folder' } };
  }
}

export async function deleteBookmarkFolder(folderId: string): Promise<{ error: LocalDbError | null }> {
  try {
    await db.transaction('rw', [db.bookmarkFolders, db.bookmarks], async () => {
      await db.bookmarkFolders.delete(folderId);
      const linked = await db.bookmarks.where('folder_id').equals(folderId).toArray();
      if (linked.length > 0) {
        await db.bookmarks.bulkPut(
          linked.map((b) => ({ ...b, folder_id: null, updated_at: new Date().toISOString() })),
        );
      }
    });
    return { error: null };
  } catch (err) {
    return { error: { message: err instanceof Error ? err.message : 'Failed to delete folder' } };
  }
}

export async function renameBookmarkFolder(folderId: string, name: string): Promise<{ error: LocalDbError | null }> {
  try {
    await db.bookmarkFolders.update(folderId, { name });
    return { error: null };
  } catch (err) {
    return { error: { message: err instanceof Error ? err.message : 'Failed to rename folder' } };
  }
}

export async function updateBookmarkFolder(
  bookmarkId: string,
  folderId: string | null,
): Promise<{ error: LocalDbError | null }> {
  try {
    await db.bookmarks.update(bookmarkId, {
      folder_id: folderId,
      updated_at: new Date().toISOString(),
    });
    return { error: null };
  } catch (err) {
    return { error: { message: err instanceof Error ? err.message : 'Failed to update bookmark folder' } };
  }
}

export function isHydratedBookmarkQuestion(q: Question | undefined): q is Question {
  if (!q || !Array.isArray(q.options) || q.options.length < 2) return false;
  const hasText = typeof q.question === 'string' && q.question.trim().length > 0;
  const hasImage = Boolean(
    q.image_url?.trim() ||
      (Array.isArray(q.question_image_urls) && q.question_image_urls.some((u) => u?.trim().length > 0)),
  );
  return hasText || hasImage;
}

/**
 * Bulk-loads full Question records from local Dexie for a list of bookmarks.
 * When `hydrateMissingPacks` is true (e.g. before starting a Folder Practice quiz),
 * attempts to hydrate any missing exam/subject packs from local/static manifests.
 */
export async function hydrateBookmarkedQuestions(
  bookmarks: Bookmark[],
  hydrateMissingPacks = false,
): Promise<Map<string, Question>> {
  const result = new Map<string, Question>();
  const uniqueIds = Array.from(new Set(bookmarks.map((b) => b.question_id).filter(Boolean)));
  if (uniqueIds.length === 0) return result;

  const localHits = await db.questions.bulkGet(uniqueIds);
  for (let i = 0; i < uniqueIds.length; i++) {
    const q = localHits[i];
    if (isHydratedBookmarkQuestion(q)) {
      result.set(uniqueIds[i], q);
    }
  }

  if (!hydrateMissingPacks || result.size === uniqueIds.length) {
    return result;
  }

  // Hydrate missing exam+subject packs on demand
  const missingPairs = new Map<string, { exam: ExamType; subject?: string }>();
  for (const b of bookmarks) {
    if (result.has(b.question_id)) continue;
    if (!b.exam) continue;
    const key = `${b.exam}::${b.subject || ''}`;
    if (!missingPairs.has(key)) {
      missingPairs.set(key, { exam: b.exam as ExamType, subject: b.subject || undefined });
    }
  }

  for (const pair of missingPairs.values()) {
    try {
      await ensureQuestionsForExamSubject(pair.exam, pair.subject);
    } catch {
      // Offline or unavailable pack — continue with what is already cached
    }
  }

  const stillMissingIds = uniqueIds.filter((id) => !result.has(id));
  if (stillMissingIds.length > 0) {
    const retryHits = await db.questions.bulkGet(stillMissingIds);
    for (let i = 0; i < stillMissingIds.length; i++) {
      const q = retryHits[i];
      if (isHydratedBookmarkQuestion(q)) {
        result.set(stillMissingIds[i], q);
      }
    }
  }

  return result;
}

