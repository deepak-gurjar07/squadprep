import Dexie, { type Table } from 'dexie';
import type { ExamType, GatPart, Question, QuizResult, Subject } from '@/types/exam';

export type QuestionPool = 'pyq' | 'mock' | 'practice';

export interface StoredPack {
  packId: string;
  exam: ExamType;
  pool: QuestionPool;
  subject: string;
  title: string;
  file: string;
  sha256: string;
  version: string;
  questionCount: number;
  years?: number[];
  paperIds?: string[];
  topics?: { name: string; count: number; subtopics: string[] }[];
  syncedAt: string;
  source: 'local-static' | 'github' | 'custom';
}

export interface StoredPaper {
  paperId: string;
  exam: ExamType;
  pool: QuestionPool;
  year?: number;
  session?: number | null;
  paper?: number;
  mockId?: string;
  title: string;
  subjects: string[];
  subjectCounts: Record<string, number>;
  count: number;
  file: string;
  sha256: string;
  syncedAt?: string | null;
}

export interface StoredQuestion extends Question {
  packId: string;
  packIds?: string[];
  paperId?: string | null;
  pool: QuestionPool;
  mockId?: string | null;
}

export interface StoredBookmark {
  id: string;
  user_id: string;
  question_id: string;
  question_source: string;
  exam: string;
  subject?: string;
  topic?: string;
  subtopic?: string;
  notes?: string;
  folder_id?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface StoredBookmarkFolder {
  id: string;
  user_id: string;
  name: string;
  created_at: string;
}

export interface LocalQuestionDraft {
  draftId: string;
  action: 'new' | 'edit';
  targetPackId: string;
  paperId: string;
  pool: QuestionPool;
  exam: ExamType;
  subject: Subject;
  part: GatPart | null;
  topic: string;
  subtopic: string;
  difficulty: Question['difficulty'];
  questionCode: string;
  pyqYear?: number;
  pyqSession?: number | null;
  pyqPaper?: number;
  mockId?: string;
  passage: string;
  question: string;
  options: [string, string, string, string];
  correctAnswer: number;
  explanation: string;
  image_url?: string | null;
  passage_image_url?: string | null;
  explanation_image_url?: string | null;
  question_image_urls?: string[] | null;
  option_image_urls?: (string | null)[] | null;
  contributorNote?: string;
  sourceQuestionId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredSession {
  sessionKey: string;
  payload: unknown;
  updatedAt: string;
}

export interface LocalProfile {
  id: string;
  full_name: string;
  target_exam: ExamType | null;
  created_at: string;
  updated_at: string;
}

export interface GitHubSyncConfig {
  mode: 'bundled' | 'github';
  owner: string;
  repo: string;
  branch: string;
  manifestPath: string;
  lastCheckedAt?: string | null;
}

export interface MetaRecord {
  key: string;
  value: unknown;
}

export class SquadPrepDB extends Dexie {
  packs!: Table<StoredPack, string>;
  papers!: Table<StoredPaper, string>;
  questions!: Table<StoredQuestion, string>;
  attempts!: Table<QuizResult, string>;
  bookmarks!: Table<StoredBookmark, string>;
  bookmarkFolders!: Table<StoredBookmarkFolder, string>;
  drafts!: Table<LocalQuestionDraft, string>;
  sessions!: Table<StoredSession, string>;
  meta!: Table<MetaRecord, string>;

  constructor() {
    super('SquadPrepOpenDB');
    this.version(1).stores({
      packs: '&packId, exam, pool, subject, sha256, syncedAt',
      papers: '&paperId, exam, pool, year, session, paper, mockId, sha256',
      questions:
        '&id, questionCode, packId, paperId, pool, exam, subject, part, topic, subtopic, difficulty, pyqYear, pyqSession, pyqPaper, mockId, [exam+pool], [exam+subject], [exam+topic], [exam+pyqYear], [exam+paperId]',
      attempts: '&id, date, config.exam, config.mode',
      bookmarks: '&id, question_id, question_source, [question_id+question_source], folder_id, exam, created_at',
      bookmarkFolders: '&id, name, created_at',
      drafts: '&draftId, action, targetPackId, exam, subject, updatedAt',
      sessions: '&sessionKey, updatedAt',
      meta: '&key',
    });

    this.version(2)
      .stores({
        packs: '&packId, exam, pool, subject, sha256, syncedAt',
        papers: '&paperId, exam, pool, year, session, paper, mockId, sha256',
        questions:
          '&id, questionCode, packId, *packIds, paperId, pool, exam, subject, part, topic, subtopic, difficulty, pyqYear, pyqSession, pyqPaper, mockId, [exam+pool], [exam+subject], [exam+topic], [exam+pyqYear], [exam+paperId]',
        attempts: '&id, date, config.exam, config.mode',
        bookmarks: '&id, question_id, question_source, [question_id+question_source], folder_id, exam, created_at',
        bookmarkFolders: '&id, name, created_at',
        drafts: '&draftId, action, targetPackId, exam, subject, updatedAt',
        sessions: '&sessionKey, updatedAt',
        meta: '&key',
      })
      .upgrade(async (tx) => {
        await tx
          .table('questions')
          .toCollection()
          .modify((q: { packId?: string; packIds?: string[] }) => {
            if (!Array.isArray(q.packIds)) {
              q.packIds = q.packId ? [q.packId] : [];
            }
          });
      });
  }
}

export const db = new SquadPrepDB();

export const DEFAULT_LOCAL_USER_ID = 'local-aspirant';

export const DEFAULT_SYNC_CONFIG: GitHubSyncConfig = {
  mode: 'bundled',
  owner: 'deepak-gurjar07',
  repo: 'squadprep',
  branch: 'main',
  manifestPath: 'public/pyq-static/2026-08-17/manifest.json',
  lastCheckedAt: null,
};

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  try {
    const row = await db.meta.get(key);
    return row ? (row.value as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function setMeta<T>(key: string, value: T): Promise<void> {
  await db.meta.put({ key, value });
}

export async function getLocalProfile(): Promise<LocalProfile> {
  const existing = await getMeta<LocalProfile | null>('localProfile', null);
  if (existing) return existing;
  const now = new Date().toISOString();
  const created: LocalProfile = {
    id: DEFAULT_LOCAL_USER_ID,
    full_name: 'Aspirant',
    target_exam: 'CDS',
    created_at: now,
    updated_at: now,
  };
  await setMeta('localProfile', created);
  return created;
}

export async function saveLocalProfile(patch: Partial<Pick<LocalProfile, 'full_name' | 'target_exam'>>): Promise<LocalProfile> {
  const current = await getLocalProfile();
  const next: LocalProfile = {
    ...current,
    ...patch,
    updated_at: new Date().toISOString(),
  };
  await setMeta('localProfile', next);
  return next;
}

export async function getSyncConfig(): Promise<GitHubSyncConfig> {
  const stored = await getMeta<Partial<GitHubSyncConfig> | null>('syncConfig', null);
  return {
    ...DEFAULT_SYNC_CONFIG,
    ...(stored || {}),
    owner: stored?.owner?.trim() ? stored.owner : DEFAULT_SYNC_CONFIG.owner,
    repo: stored?.repo?.trim() ? stored.repo : DEFAULT_SYNC_CONFIG.repo,
  };
}

export async function saveSyncConfig(patch: Partial<GitHubSyncConfig>): Promise<GitHubSyncConfig> {
  const current = await getSyncConfig();
  const next: GitHubSyncConfig = { ...current, ...patch };
  await setMeta('syncConfig', next);
  return next;
}
