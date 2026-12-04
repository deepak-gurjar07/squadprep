import {
  db,
  getLocalProfile,
  getMeta,
  getSyncConfig,
  setMeta,
  type GitHubSyncConfig,
  type LocalProfile,
  type LocalQuestionDraft,
  type StoredBookmark,
  type StoredBookmarkFolder,
} from './db';
import { computeSha256Hex } from './schema';
import { markBackupCompleted } from './storageHealth';
import { loadRecallState, persistRecallState } from '@/lib/recall/store';
import { smartMerge as smartMergeRecall } from '@/lib/recall/merge';
import type { RecallData } from '@/lib/recall/types';
import { getStudyGoals, sanitizeStudyGoals, type StudyGoalsConfig } from '@/lib/goals/studyGoals';
import type { QuizResult } from '@/types/exam';

export const BACKUP_SCHEMA_VERSION = 1;

export interface SquadPrepBackupPayload {
  attempts: QuizResult[];
  bookmarks: StoredBookmark[];
  bookmarkFolders: StoredBookmarkFolder[];
  drafts: LocalQuestionDraft[];
  recall: RecallData;
  streakDates: string[];
  profile: LocalProfile;
  syncConfig?: GitHubSyncConfig;
  studyGoals?: StudyGoalsConfig;
}

export interface SquadPrepBackupFile {
  app: 'SquadPrep';
  schemaVersion: number;
  exportedAt: string;
  sha256: string;
  payload: SquadPrepBackupPayload;
}

export interface BackupImportPreview {
  valid: boolean;
  error?: string;
  checksumValid: boolean;
  exportedAt: string;
  incomingCounts: {
    attempts: number;
    bookmarks: number;
    bookmarkFolders: number;
    drafts: number;
    recallCards: number;
    streakDays: number;
  };
  mergeDiff: {
    attemptsToAdd: number;
    attemptsSkipped: number;
    bookmarksToAdd: number;
    bookmarksToUpdate: number;
    foldersToAdd: number;
    draftsToAdd: number;
    draftsToUpdate: number;
    recallCardsAfterMerge: number;
    streakDaysToAdd: number;
  };
  parsed?: SquadPrepBackupFile;
}

export async function buildBackupObject(): Promise<SquadPrepBackupFile> {
  const [attempts, bookmarks, bookmarkFolders, drafts, profile, streakDates, syncConfig, studyGoals] =
    await Promise.all([
      db.attempts.toArray(),
      db.bookmarks.toArray(),
      db.bookmarkFolders.toArray(),
      db.drafts.toArray(),
      getLocalProfile(),
      getMeta<string[]>('streakDates', []),
      getSyncConfig(),
      getStudyGoals(),
    ]);

  const recall = loadRecallState();

  const payload: SquadPrepBackupPayload = {
    attempts,
    bookmarks,
    bookmarkFolders,
    drafts,
    recall,
    streakDates,
    profile,
    syncConfig,
    studyGoals,
  };

  const payloadJson = JSON.stringify(payload);
  const sha256 = await computeSha256Hex(payloadJson);

  return {
    app: 'SquadPrep',
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    sha256,
    payload,
  };
}

export async function downloadLocalDatabaseBackup(): Promise<{ filename: string; bytes: number }> {
  const backup = await buildBackupObject();
  const content = JSON.stringify(backup, null, 2);
  const datePart = new Date().toISOString().slice(0, 10);
  const filename = `squadprep-backup-${datePart}.json`;
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  markBackupCompleted(backup.payload.attempts.length);
  return { filename, bytes: blob.size };
}

export async function previewBackupImport(rawText: string): Promise<BackupImportPreview> {
  const emptyPreview = (error: string): BackupImportPreview => ({
    valid: false,
    error,
    checksumValid: false,
    exportedAt: '',
    incomingCounts: {
      attempts: 0,
      bookmarks: 0,
      bookmarkFolders: 0,
      drafts: 0,
      recallCards: 0,
      streakDays: 0,
    },
    mergeDiff: {
      attemptsToAdd: 0,
      attemptsSkipped: 0,
      bookmarksToAdd: 0,
      bookmarksToUpdate: 0,
      foldersToAdd: 0,
      draftsToAdd: 0,
      draftsToUpdate: 0,
      recallCardsAfterMerge: 0,
      streakDaysToAdd: 0,
    },
  });

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return emptyPreview('Selected file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    return emptyPreview('Invalid backup structure.');
  }

  const file = parsed as Partial<SquadPrepBackupFile>;
  if (file.app !== 'SquadPrep' || !file.payload || typeof file.payload !== 'object') {
    return emptyPreview('This file does not look like a SquadPrep backup export.');
  }

  const payload = file.payload as Partial<SquadPrepBackupPayload>;
  const incomingAttempts = Array.isArray(payload.attempts) ? payload.attempts : [];
  const incomingBookmarks = Array.isArray(payload.bookmarks) ? payload.bookmarks : [];
  const incomingFolders = Array.isArray(payload.bookmarkFolders) ? payload.bookmarkFolders : [];
  const incomingDrafts = Array.isArray(payload.drafts) ? payload.drafts : [];
  const incomingStreak = Array.isArray(payload.streakDates) ? payload.streakDates : [];
  const incomingRecall: Partial<RecallData> = payload.recall ?? {};

  let checksumValid = false;
  if (typeof file.sha256 === 'string' && file.sha256.length === 64) {
    const recomputed = await computeSha256Hex(JSON.stringify(file.payload));
    checksumValid = recomputed.toLowerCase() === file.sha256.toLowerCase();
  }

  const [localAttempts, localBookmarks, localFolders, localDrafts, localStreak] = await Promise.all([
    db.attempts.toArray(),
    db.bookmarks.toArray(),
    db.bookmarkFolders.toArray(),
    db.drafts.toArray(),
    getMeta<string[]>('streakDates', []),
  ]);

  const existingAttemptIds = new Set(localAttempts.map((a) => a.id));
  let attemptsToAdd = 0;
  let attemptsSkipped = 0;
  for (const att of incomingAttempts) {
    if (!att?.id) continue;
    if (existingAttemptIds.has(att.id)) attemptsSkipped += 1;
    else attemptsToAdd += 1;
  }

  const existingFolderIds = new Set(localFolders.map((f) => f.id));
  const foldersToAdd = incomingFolders.filter((f) => f?.id && !existingFolderIds.has(f.id)).length;

  const localBookmarkKeyMap = new Map(
    localBookmarks.map((b) => [`${b.question_id}\u0000${b.question_source}`, b]),
  );
  let bookmarksToAdd = 0;
  let bookmarksToUpdate = 0;
  for (const bm of incomingBookmarks) {
    if (!bm?.question_id) continue;
    const key = `${bm.question_id}\u0000${bm.question_source}`;
    const existing = localBookmarkKeyMap.get(key);
    if (!existing) {
      bookmarksToAdd += 1;
    } else {
      const incTs = Date.parse(bm.updated_at || bm.created_at || '') || 0;
      const locTs = Date.parse(existing.updated_at || existing.created_at || '') || 0;
      if (incTs > locTs && (bm.notes !== existing.notes || bm.folder_id !== existing.folder_id)) {
        bookmarksToUpdate += 1;
      }
    }
  }

  const localDraftMap = new Map(localDrafts.map((d) => [d.draftId, d]));
  let draftsToAdd = 0;
  let draftsToUpdate = 0;
  for (const d of incomingDrafts) {
    if (!d?.draftId) continue;
    const existing = localDraftMap.get(d.draftId);
    if (!existing) draftsToAdd += 1;
    else if ((Date.parse(d.updatedAt) || 0) > (Date.parse(existing.updatedAt) || 0)) {
      draftsToUpdate += 1;
    }
  }

  const localRecall = loadRecallState();
  const mergedRecall = smartMergeRecall(localRecall, incomingRecall);
  const localStreakSet = new Set(localStreak);
  const streakDaysToAdd = incomingStreak.filter((d) => !localStreakSet.has(d)).length;

  return {
    valid: true,
    checksumValid,
    exportedAt: file.exportedAt || 'Unknown date',
    incomingCounts: {
      attempts: incomingAttempts.length,
      bookmarks: incomingBookmarks.length,
      bookmarkFolders: incomingFolders.length,
      drafts: incomingDrafts.length,
      recallCards: incomingRecall.cards?.length ?? 0,
      streakDays: incomingStreak.length,
    },
    mergeDiff: {
      attemptsToAdd,
      attemptsSkipped,
      bookmarksToAdd,
      bookmarksToUpdate,
      foldersToAdd,
      draftsToAdd,
      draftsToUpdate,
      recallCardsAfterMerge: mergedRecall.cards.length,
      streakDaysToAdd,
    },
    parsed: file as SquadPrepBackupFile,
  };
}

export async function applyBackupImport(
  backup: SquadPrepBackupFile,
  mode: 'merge' | 'replace',
): Promise<{
  attemptsAdded: number;
  bookmarksMerged: number;
  draftsMerged: number;
}> {
  const payload = backup.payload;
  const incomingAttempts = Array.isArray(payload.attempts) ? payload.attempts : [];
  const incomingBookmarks = Array.isArray(payload.bookmarks) ? payload.bookmarks : [];
  const incomingFolders = Array.isArray(payload.bookmarkFolders) ? payload.bookmarkFolders : [];
  const incomingDrafts = Array.isArray(payload.drafts) ? payload.drafts : [];
  const incomingStreak = Array.isArray(payload.streakDates) ? payload.streakDates : [];

  let attemptsAdded = 0;
  let bookmarksMerged = 0;
  let draftsMerged = 0;

  await db.transaction(
    'rw',
    [db.attempts, db.bookmarks, db.bookmarkFolders, db.drafts, db.meta],
    async () => {
      if (mode === 'replace') {
        await db.attempts.clear();
        await db.bookmarks.clear();
        await db.bookmarkFolders.clear();
        await db.drafts.clear();

        if (incomingAttempts.length) await db.attempts.bulkPut(incomingAttempts);
        if (incomingFolders.length) await db.bookmarkFolders.bulkPut(incomingFolders);
        if (incomingBookmarks.length) await db.bookmarks.bulkPut(incomingBookmarks);
        if (incomingDrafts.length) await db.drafts.bulkPut(incomingDrafts);

        attemptsAdded = incomingAttempts.length;
        bookmarksMerged = incomingBookmarks.length;
        draftsMerged = incomingDrafts.length;

        await setMeta('streakDates', Array.from(new Set(incomingStreak)).sort());
        if (payload.profile) await setMeta('localProfile', payload.profile);
        if (payload.syncConfig) await setMeta('syncConfig', payload.syncConfig);
        if (payload.studyGoals) await setMeta('studyGoals', sanitizeStudyGoals(payload.studyGoals));
      } else {
        // Smart Merge
        const existingAttemptIds = new Set((await db.attempts.toArray()).map((a) => a.id));
        const newAttempts = incomingAttempts.filter((a) => a?.id && !existingAttemptIds.has(a.id));
        if (newAttempts.length) await db.attempts.bulkPut(newAttempts);
        attemptsAdded = newAttempts.length;

        const existingFolderIds = new Set((await db.bookmarkFolders.toArray()).map((f) => f.id));
        const newFolders = incomingFolders.filter((f) => f?.id && !existingFolderIds.has(f.id));
        if (newFolders.length) await db.bookmarkFolders.bulkPut(newFolders);

        const localBookmarks = await db.bookmarks.toArray();
        const localBmMap = new Map(
          localBookmarks.map((b) => [`${b.question_id}\u0000${b.question_source}`, b]),
        );
        const bmToPut: StoredBookmark[] = [];
        for (const bm of incomingBookmarks) {
          if (!bm?.question_id) continue;
          const key = `${bm.question_id}\u0000${bm.question_source}`;
          const existing = localBmMap.get(key);
          if (!existing) {
            bmToPut.push(bm);
          } else {
            const incTs = Date.parse(bm.updated_at || bm.created_at || '') || 0;
            const locTs = Date.parse(existing.updated_at || existing.created_at || '') || 0;
            if (incTs > locTs) {
              bmToPut.push({ ...existing, ...bm, id: existing.id });
            }
          }
        }
        if (bmToPut.length) await db.bookmarks.bulkPut(bmToPut);
        bookmarksMerged = bmToPut.length;

        const localDrafts = await db.drafts.toArray();
        const localDraftMap = new Map(localDrafts.map((d) => [d.draftId, d]));
        const draftsToPut: LocalQuestionDraft[] = [];
        for (const d of incomingDrafts) {
          if (!d?.draftId) continue;
          const existing = localDraftMap.get(d.draftId);
          if (!existing || (Date.parse(d.updatedAt) || 0) > (Date.parse(existing.updatedAt) || 0)) {
            draftsToPut.push(d);
          }
        }
        if (draftsToPut.length) await db.drafts.bulkPut(draftsToPut);
        draftsMerged = draftsToPut.length;

        const localStreak = await getMeta<string[]>('streakDates', []);
        const mergedStreak = Array.from(new Set([...localStreak, ...incomingStreak])).sort();
        await setMeta('streakDates', mergedStreak);

        if (payload.studyGoals) {
          const localGoals = await getMeta<StudyGoalsConfig | null>('studyGoals', null);
          const incomingGoals = sanitizeStudyGoals(payload.studyGoals);
          if (!localGoals || (Date.parse(incomingGoals.updatedAt) || 0) > (Date.parse(localGoals.updatedAt) || 0)) {
            await setMeta('studyGoals', incomingGoals);
          }
        }
      }
    },
  );

  // Recall FSRS state merge / replace
  if (payload.recall) {
    if (mode === 'replace') {
      persistRecallState(payload.recall);
    } else {
      const merged = smartMergeRecall(loadRecallState(), payload.recall);
      persistRecallState({
        cards: merged.cards,
        decks: merged.decks,
        log: merged.log,
        settings: merged.settings,
      });
    }
  }

  // Keep localStorage mirror synchronized so legacy readers update too
  const allAttempts = await db.attempts.orderBy('date').reverse().toArray();
  try {
    localStorage.setItem('squadprep_results', JSON.stringify(allAttempts.slice(0, 50)));
  } catch {
    // ignore quota
  }

  // Refresh local goals cache so synchronous readers reflect restored goals
  await getStudyGoals();

  window.dispatchEvent(new CustomEvent('squadprep:data-restored'));
  window.dispatchEvent(new CustomEvent('squadprep:streak-updated'));
  window.dispatchEvent(new CustomEvent('squadprep:goals-updated'));

  return { attemptsAdded, bookmarksMerged, draftsMerged };
}
