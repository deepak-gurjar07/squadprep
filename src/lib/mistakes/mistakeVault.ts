import type { ExamType, Question, QuizAnswer, QuizResult } from '@/types/exam';
import { db } from '@/lib/offline/db';
import { warmPacksForExamSubject } from '@/lib/offline/githubSync';
import { getStoredResults } from '@/lib/quiz-utils';

export type MistakeCategory = 'wrong' | 'skipped' | 'slow' | 'all';
export type MistakeSort = 'recent' | 'slowest' | 'most-missed';

export interface VaultItem {
  questionId: string;
  question: Question;
  wrongCount: number;
  skippedCount: number;
  correctCount: number;
  attemptsCount: number;
  maxTimeTaken: number;
  avgTimeTaken: number;
  lastTimeTaken: number;
  lastOutcome: 'wrong' | 'skipped' | 'correct';
  lastSelectedAnswer: number | null;
  lastAttemptDate: string;
  lastResultId: string;
  /** True if the user got this question wrong earlier, but answered it correctly on their latest attempt. */
  hasRecovered: boolean;
}

export interface VaultFilterOptions {
  category: MistakeCategory;
  timeThresholdSec: number;
  exam: 'ALL' | ExamType;
  subject: string;
  topic: string;
  search: string;
  hideFixed: boolean;
  repeatedOnly: boolean;
  sort: MistakeSort;
}

export interface VaultCounts {
  wrong: number;
  repeatedWrong: number;
  skipped: number;
  slow: number;
  slowCorrect: number;
  all: number;
}

/**
 * Aggregates every question attempted across local QuizResult history into a
 * deduplicated per-question ledger with wrong/skip counts and timing stats.
 */
export function buildMistakeVault(results: QuizResult[]): VaultItem[] {
  if (!results || results.length === 0) return [];

  // Process newest attempts first so the latest question payload & outcome win cleanly.
  const sortedResults = [...results].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
  );

  const map = new Map<
    string,
    {
      question: Question;
      wrongCount: number;
      skippedCount: number;
      correctCount: number;
      attemptsCount: number;
      maxTimeTaken: number;
      totalPositiveTime: number;
      timedAttempts: number;
      lastTimeTaken: number;
      lastOutcome: 'wrong' | 'skipped' | 'correct';
      lastSelectedAnswer: number | null;
      lastAttemptDate: string;
      lastResultId: string;
    }
  >();

  for (const res of sortedResults) {
    const questions = res.questions || [];
    const answers = res.answers || [];
    const byId = new Map<string, QuizAnswer>();
    for (const a of answers) {
      if (a?.questionId) byId.set(a.questionId, a);
    }

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q?.id) continue;

      const ans = byId.get(q.id) ?? answers[i];
      const attempted = Boolean(ans && ans.selectedAnswer !== null && ans.selectedAnswer !== undefined);
      const isCorrect = attempted && ans!.selectedAnswer === q.correctAnswer;
      const outcome: 'wrong' | 'skipped' | 'correct' = !attempted
        ? 'skipped'
        : isCorrect
          ? 'correct'
          : 'wrong';
      const timeTaken = Math.max(0, Math.round(Number(ans?.timeTaken) || 0));

      const existing = map.get(q.id);
      if (!existing) {
        map.set(q.id, {
          question: q,
          wrongCount: outcome === 'wrong' ? 1 : 0,
          skippedCount: outcome === 'skipped' ? 1 : 0,
          correctCount: outcome === 'correct' ? 1 : 0,
          attemptsCount: 1,
          maxTimeTaken: timeTaken,
          totalPositiveTime: timeTaken > 0 ? timeTaken : 0,
          timedAttempts: timeTaken > 0 ? 1 : 0,
          lastTimeTaken: timeTaken,
          lastOutcome: outcome,
          lastSelectedAnswer: attempted ? ans!.selectedAnswer : null,
          lastAttemptDate: res.date,
          lastResultId: res.id,
        });
      } else {
        existing.attemptsCount += 1;
        if (outcome === 'wrong') existing.wrongCount += 1;
        else if (outcome === 'skipped') existing.skippedCount += 1;
        else existing.correctCount += 1;

        if (timeTaken > existing.maxTimeTaken) existing.maxTimeTaken = timeTaken;
        if (timeTaken > 0) {
          existing.totalPositiveTime += timeTaken;
          existing.timedAttempts += 1;
        }
      }
    }
  }

  const out: VaultItem[] = [];
  map.forEach((entry, questionId) => {
    out.push({
      questionId,
      question: entry.question,
      wrongCount: entry.wrongCount,
      skippedCount: entry.skippedCount,
      correctCount: entry.correctCount,
      attemptsCount: entry.attemptsCount,
      maxTimeTaken: entry.maxTimeTaken,
      avgTimeTaken: entry.timedAttempts > 0 ? Math.round(entry.totalPositiveTime / entry.timedAttempts) : 0,
      lastTimeTaken: entry.lastTimeTaken,
      lastOutcome: entry.lastOutcome,
      lastSelectedAnswer: entry.lastSelectedAnswer,
      lastAttemptDate: entry.lastAttemptDate,
      lastResultId: entry.lastResultId,
      hasRecovered: entry.wrongCount > 0 && entry.lastOutcome === 'correct',
    });
  });

  return out;
}

export function isWrongFixed(item: VaultItem): boolean {
  return item.wrongCount > 0 && item.lastOutcome === 'correct';
}

export function isSkippedFixed(item: VaultItem): boolean {
  return item.skippedCount > 0 && item.lastOutcome === 'correct';
}

export function isSlowFixed(item: VaultItem, timeThresholdSec: number): boolean {
  return (
    item.maxTimeTaken >= timeThresholdSec &&
    item.lastOutcome === 'correct' &&
    item.lastTimeTaken < timeThresholdSec
  );
}

export function isItemWrong(item: VaultItem, hideFixed: boolean): boolean {
  if (item.wrongCount <= 0) return false;
  if (hideFixed && isWrongFixed(item)) return false;
  return true;
}

export function isItemSkipped(item: VaultItem, hideFixed = false): boolean {
  if (item.skippedCount <= 0) return false;
  if (hideFixed && isSkippedFixed(item)) return false;
  return true;
}

export function isItemSlow(
  item: VaultItem,
  timeThresholdSec: number,
  hideFixed = false,
): boolean {
  if (item.maxTimeTaken < timeThresholdSec) return false;
  if (hideFixed && isSlowFixed(item, timeThresholdSec)) return false;
  return true;
}

export function isItemFixedInCategory(
  item: VaultItem,
  category: MistakeCategory,
  timeThresholdSec: number,
): boolean {
  if (category === 'wrong') return isWrongFixed(item);
  if (category === 'skipped') return isSkippedFixed(item);
  if (category === 'slow') return isSlowFixed(item, timeThresholdSec);
  const wasFlagged =
    item.wrongCount > 0 ||
    item.skippedCount > 0 ||
    item.maxTimeTaken >= timeThresholdSec;
  if (!wasFlagged) return false;
  return (
    !isItemWrong(item, true) &&
    !isItemSkipped(item, true) &&
    !isItemSlow(item, timeThresholdSec, true)
  );
}

export function getVaultCounts(
  items: VaultItem[],
  timeThresholdSec: number,
  hideFixed: boolean,
): VaultCounts {
  let wrong = 0;
  let repeatedWrong = 0;
  let skipped = 0;
  let slow = 0;
  let slowCorrect = 0;
  let all = 0;

  for (const item of items) {
    const w = isItemWrong(item, hideFixed);
    const sk = isItemSkipped(item, hideFixed);
    const sl = isItemSlow(item, timeThresholdSec, hideFixed);

    if (w) {
      wrong++;
      if (item.wrongCount >= 2) repeatedWrong++;
    }
    if (sk) skipped++;
    if (sl) {
      slow++;
      if (item.lastOutcome === 'correct') slowCorrect++;
    }
    if (w || sk || sl) all++;
  }

  return { wrong, repeatedWrong, skipped, slow, slowCorrect, all };
}

export function filterMistakeVault(items: VaultItem[], opts: VaultFilterOptions): VaultItem[] {
  const query = opts.search.trim().toLowerCase();

  const filtered = items.filter((item) => {
    const w = isItemWrong(item, opts.hideFixed);
    const sk = isItemSkipped(item, opts.hideFixed);
    const sl = isItemSlow(item, opts.timeThresholdSec, opts.hideFixed);

    if (opts.category === 'wrong') {
      if (!w) return false;
      if (opts.repeatedOnly && item.wrongCount < 2) return false;
    } else if (opts.category === 'skipped') {
      if (!sk) return false;
    } else if (opts.category === 'slow') {
      if (!sl) return false;
    } else {
      if (!(w || sk || sl)) return false;
    }

    if (opts.exam !== 'ALL' && item.question.exam !== opts.exam) return false;
    if (opts.subject !== 'ALL' && item.question.subject !== opts.subject) return false;
    if (opts.topic !== 'ALL' && item.question.topic !== opts.topic) return false;

    if (query) {
      const hay = [
        item.question.question,
        item.question.topic,
        item.question.subtopic || '',
        item.question.subject,
        item.question.questionCode || '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(query)) return false;
    }

    return true;
  });

  filtered.sort((a, b) => {
    if (opts.sort === 'slowest') {
      return b.maxTimeTaken - a.maxTimeTaken || b.wrongCount - a.wrongCount;
    }
    if (opts.sort === 'most-missed') {
      return (
        b.wrongCount - a.wrongCount ||
        b.skippedCount - a.skippedCount ||
        b.maxTimeTaken - a.maxTimeTaken
      );
    }
    // default: 'recent'
    return new Date(b.lastAttemptDate).getTime() - new Date(a.lastAttemptDate).getTime();
  });

  return filtered;
}

export function formatDurationShort(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${m}m ${rem}s` : `${m}m`;
}

export function isQuestionHydrated(q: Question | undefined | null): boolean {
  if (!q) return false;
  const hasStem =
    (typeof q.question === 'string' && q.question.trim().length > 0) ||
    Boolean(q.image_url) ||
    (Array.isArray(q.question_image_urls) && q.question_image_urls.length > 0);
  const hasOptions =
    (Array.isArray(q.options) && q.options.length >= 2) ||
    (Array.isArray(q.option_image_urls) && q.option_image_urls.filter(Boolean).length >= 2);
  return hasStem && hasOptions;
}

function mergeHydratedQuestion(snapshot: Question, live: Question): Question {
  return {
    ...snapshot,
    question: live.question ?? snapshot.question,
    options: Array.isArray(live.options) && live.options.length > 0 ? live.options : snapshot.options,
    correctAnswer: typeof live.correctAnswer === 'number' ? live.correctAnswer : snapshot.correctAnswer,
    explanation: live.explanation ?? snapshot.explanation ?? '',
    passage: live.passage ?? snapshot.passage,
    subject: live.subject ?? snapshot.subject,
    difficulty: live.difficulty ?? snapshot.difficulty,
    topic: live.topic ?? snapshot.topic,
    subtopic: live.subtopic ?? snapshot.subtopic,
    questionCode: live.questionCode ?? snapshot.questionCode,
    pyqYear: live.pyqYear ?? snapshot.pyqYear,
    pyqSession: live.pyqSession ?? snapshot.pyqSession,
    pyqPaper: live.pyqPaper ?? snapshot.pyqPaper,
    image_url: live.image_url ?? snapshot.image_url,
    passage_image_url: live.passage_image_url ?? snapshot.passage_image_url,
    explanation_image_url: live.explanation_image_url ?? snapshot.explanation_image_url,
    question_image_urls: live.question_image_urls ?? snapshot.question_image_urls,
    option_image_urls: live.option_image_urls ?? snapshot.option_image_urls,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Session-level in-memory caches so revisiting Revision Vault renders instantly
// without re-scanning IndexedDB or repeatedly warming packs for unresolvable IDs.
// ─────────────────────────────────────────────────────────────────────────────
const RESOLVED_QUESTION_CACHE = new Map<string, Question>();
const WARMED_EXAM_SUBJECT_PAIRS = new Set<string>();
let cachedVaultSignature: string | null = null;
let cachedVaultItems: VaultItem[] | null = null;

if (typeof window !== 'undefined') {
  const invalidateVaultCache = () => {
    cachedVaultSignature = null;
    cachedVaultItems = null;
    WARMED_EXAM_SUBJECT_PAIRS.clear();
  };
  window.addEventListener('squadprep:packs-updated', invalidateVaultCache);
  window.addEventListener('squadprep:data-restored', invalidateVaultCache);
  window.addEventListener('sp:attempt-saved', () => {
    cachedVaultSignature = null;
    cachedVaultItems = null;
  });
}

function computeVaultSignature(items: VaultItem[]): string {
  if (items.length === 0) return 'empty';
  let latest = '';
  let attemptsSum = 0;
  for (const it of items) {
    attemptsSum += it.attemptsCount;
    if (it.lastAttemptDate > latest) latest = it.lastAttemptDate;
  }
  const first = items[0];
  const last = items[items.length - 1];
  return `${items.length}|${attemptsSum}|${latest}|${first.questionId}|${last.questionId}`;
}

/**
 * Synchronously returns cached hydrated vault items if the underlying attempt
 * history hasn't changed, letting Revision Vault mount instantaneously with 0ms
 * loading flicker on repeat visits.
 */
export function getCachedHydratedVault(rawItems: VaultItem[]): VaultItem[] | null {
  if (rawItems.length === 0) return [];
  const sig = computeVaultSignature(rawItems);
  if (cachedVaultSignature === sig && cachedVaultItems) {
    return cachedVaultItems;
  }
  return null;
}

/**
 * Saved attempts loaded by AttemptHistoryProvider are slimmed for dashboard
 * speed (id + metadata without full stem/options/explanation). This rehydrates
 * every VaultItem using a fast 3-tier cache:
 *   1. In-memory resolved question cache
 *   2. Local Dexie `db.questions` primary-key lookup
 *   3. Full question snapshots already saved in `db.attempts` / localStorage
 *      (essential for mock tests or imported legacy attempts)
 *   4. On-demand pack warming (only once per `(exam, subject)` per session)
 *      followed by ID + questionCode lookup.
 */
export async function hydrateVaultItems(items: VaultItem[]): Promise<VaultItem[]> {
  if (items.length === 0) return items;

  const sig = computeVaultSignature(items);
  if (cachedVaultSignature === sig && cachedVaultItems) {
    return cachedVaultItems;
  }

  const liveById = new Map<string, Question>();
  const missingIds: string[] = [];

  for (const item of items) {
    if (isQuestionHydrated(item.question)) {
      RESOLVED_QUESTION_CACHE.set(item.questionId, item.question);
      continue;
    }
    const memHit = RESOLVED_QUESTION_CACHE.get(item.questionId);
    if (memHit && isQuestionHydrated(memHit)) {
      liveById.set(item.questionId, memHit);
    } else {
      missingIds.push(item.questionId);
    }
  }

  try {
    // Tier 1: fast primary-key lookup in Dexie question cache
    if (missingIds.length > 0) {
      const firstPass = await db.questions.bulkGet(missingIds);
      firstPass.forEach((row) => {
        if (row && isQuestionHydrated(row)) {
          liveById.set(row.id, row);
          RESOLVED_QUESTION_CACHE.set(row.id, row);
        }
      });
    }

    // Tier 2: recover full question snapshots from full stored attempts
    // (covers mock questions, custom drills, and legacy migrated attempts whose
    // IDs aren't in the static PYQ packs)
    let remainingItems = items.filter(
      (item) => !isQuestionHydrated(item.question) && !liveById.has(item.questionId),
    );
    if (remainingItems.length > 0) {
      const resultIds = Array.from(
        new Set(remainingItems.map((i) => i.lastResultId).filter(Boolean)),
      );
      const remainingSet = new Set(remainingItems.map((i) => i.questionId));
      const fullAttempts = await db.attempts.bulkGet(resultIds);
      const attemptSources: QuizResult[] = fullAttempts.filter(
        (r): r is QuizResult => Boolean(r && Array.isArray(r.questions)),
      );

      // Also check legacy localStorage mirror if any IDs weren't in db.attempts
      if (attemptSources.length < resultIds.length) {
        const legacyMap = new Map(getStoredResults().map((r) => [r.id, r]));
        const loadedIds = new Set(attemptSources.map((r) => r.id));
        for (const rid of resultIds) {
          if (!loadedIds.has(rid)) {
            const legacy = legacyMap.get(rid);
            if (legacy) attemptSources.push(legacy);
          }
        }
      }

      for (const attempt of attemptSources) {
        for (const q of attempt.questions || []) {
          if (!q?.id || !remainingSet.has(q.id)) continue;
          if (isQuestionHydrated(q)) {
            liveById.set(q.id, q);
            RESOLVED_QUESTION_CACHE.set(q.id, q);
            remainingSet.delete(q.id);
          }
        }
      }
    }

    // Tier 3: warm missing static subject packs at most once per (exam, subject) per session
    remainingItems = items.filter(
      (item) => !isQuestionHydrated(item.question) && !liveById.has(item.questionId),
    );
    if (remainingItems.length > 0) {
      const pairsToWarm = new Map<string, { exam: ExamType; subject?: string }>();
      for (const item of remainingItems) {
        const exam = item.question.exam;
        const subject = item.question.subject;
        if (!exam) continue;
        const key = `${exam}::${subject || ''}`;
        if (!WARMED_EXAM_SUBJECT_PAIRS.has(key) && !pairsToWarm.has(key)) {
          pairsToWarm.set(key, { exam, subject });
        }
      }

      if (pairsToWarm.size > 0) {
        await Promise.all(
          Array.from(pairsToWarm.entries()).map(async ([key, { exam, subject }]) => {
            WARMED_EXAM_SUBJECT_PAIRS.add(key);
            await warmPacksForExamSubject(exam, subject).catch(() => false);
          }),
        );

        const stillMissingIds = remainingItems.map((i) => i.questionId);
        const secondPass = await db.questions.bulkGet(stillMissingIds);
        secondPass.forEach((row) => {
          if (row && isQuestionHydrated(row)) {
            liveById.set(row.id, row);
            RESOLVED_QUESTION_CACHE.set(row.id, row);
          }
        });
      }

      // Final fallback: match by questionCode for migrated attempts whose IDs changed
      const codeCandidates = remainingItems.filter(
        (item) => !liveById.has(item.questionId) && item.question.questionCode,
      );
      if (codeCandidates.length > 0) {
        const codes = Array.from(
          new Set(codeCandidates.map((i) => i.question.questionCode as string)),
        );
        const byCodeRows = await db.questions.where('questionCode').anyOf(codes).toArray();
        const byCodeMap = new Map<string, Question>();
        byCodeRows.forEach((row) => {
          if (row.questionCode && isQuestionHydrated(row)) {
            byCodeMap.set(row.questionCode, row);
          }
        });
        for (const item of codeCandidates) {
          const hit = byCodeMap.get(item.question.questionCode as string);
          if (hit) {
            liveById.set(item.questionId, hit);
            RESOLVED_QUESTION_CACHE.set(item.questionId, hit);
          }
        }
      }
    }
  } catch {
    // Keep whatever partial data was available
  }

  const hydrated = items.map((item) => {
    const live = liveById.get(item.questionId);
    if (!live) return item;
    return {
      ...item,
      question: mergeHydratedQuestion(item.question, live),
    };
  });

  cachedVaultSignature = sig;
  cachedVaultItems = hydrated;
  return hydrated;
}
