import type { Question, QuizAnswer, QuizConfig } from '@/types/exam';

export interface StoredSession {
  config: QuizConfig;
  questions: Question[];
  answers: QuizAnswer[];
  current: number;
  timeLeft: number | null;
  totalTimeLimit: number;
  visited: number[];
  checkedQuestions?: number[];
  updatedAt: number;
}

const STORE_KEY = 'active_quiz_sessions';
const LEGACY_KEY = 'active_quiz_session';
const MAX_SESSIONS = 25;
const STALE_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

export function getSessionKey(config: QuizConfig): string {
  const exam = config.exam;
  const subject = config.subject ?? '*';
  const part = config.part ?? '*';
  const mode = config.mode ?? 'topic';
  const practiceMode = config.isTimed === false ? 'learn' : 'test';

  if (mode === 'pyq') {
    if (config.pyqVariant === 'full') {
      return `pyq:${practiceMode}:${exam}:${subject}:${part}:${config.pyqYear}:${config.pyqSession ?? '*'}:${config.pyqPaper ?? '*'}`;
    }
    const years = config.pyqYears && config.pyqYears.length > 0
      ? [...config.pyqYears].sort((a, b) => a - b).join(',')
      : config.pyqYear ?? '*';
    const topics = sortJoin(config.topics, config.topic);
    const subtopics = sortJoin(config.subtopics, config.subtopic);
    return `pyq-custom:${practiceMode}:${exam}:${subject}:${part}:${years}:${config.pyqSession ?? '*'}:${topics}:${subtopics}:${config.difficulty ?? '*'}`;
  }

  if (mode === 'full-length') {
    return `mock:${practiceMode}:${exam}:${subject}:${part}:${config.mockId ?? '*'}`;
  }

  if (mode === 'full-length-dynamic') {
    return `mock-dyn:${practiceMode}:${exam}:${subject}:${part}`;
  }

  const topics = sortJoin(config.topics, config.topic);
  const subtopics = sortJoin(config.subtopics, config.subtopic);
  return `practice:${practiceMode}:${exam}:${subject}:${part}:${mode}:${topics}:${subtopics}:${config.difficulty ?? '*'}`;
}

function sortJoin(arr: string[] | undefined, fallback: string | undefined): string {
  if (arr && arr.length) return [...arr].sort().join(',');
  if (fallback) return fallback;
  return '*';
}

function readAll(): Record<string, StoredSession> {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAll(sessions: Record<string, StoredSession>): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(sessions));
  } catch {
    // localStorage full or unavailable — drop oldest and retry once
    const trimmed = capByCount(sessions, Math.max(1, MAX_SESSIONS - 5));
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(trimmed));
    } catch {
      // give up silently — session save is best-effort
    }
  }
}

function capByCount(sessions: Record<string, StoredSession>, max: number): Record<string, StoredSession> {
  const entries = Object.entries(sessions);
  if (entries.length <= max) return sessions;
  entries.sort(([, a], [, b]) => b.updatedAt - a.updatedAt);
  return Object.fromEntries(entries.slice(0, max));
}

export function loadAllSessions(): Record<string, StoredSession> {
  return readAll();
}

export function loadSession(key: string): StoredSession | null {
  return readAll()[key] ?? null;
}

export function saveSession(key: string, data: Omit<StoredSession, 'updatedAt'>): void {
  const all = readAll();
  all[key] = { ...data, updatedAt: Date.now() };
  writeAll(capByCount(all, MAX_SESSIONS));
}

export function deleteSession(key: string): void {
  const all = readAll();
  if (key in all) {
    delete all[key];
    writeAll(all);
  }
}

export function pruneStaleSessions(maxAgeMs: number = STALE_AFTER_MS): void {
  const all = readAll();
  const cutoff = Date.now() - maxAgeMs;
  let changed = false;
  for (const [k, v] of Object.entries(all)) {
    if (!v?.updatedAt || v.updatedAt < cutoff) {
      delete all[k];
      changed = true;
    }
  }
  if (changed) writeAll(all);
  // Drop the legacy single-slot key if present — never read again.
  if (localStorage.getItem(LEGACY_KEY) !== null) {
    localStorage.removeItem(LEGACY_KEY);
  }
}
