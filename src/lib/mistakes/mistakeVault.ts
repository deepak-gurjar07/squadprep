import type { ExamType, Question, QuizAnswer, QuizResult } from '@/types/exam';
import { db } from '@/lib/offline/db';
import { ensureQuestionsForExamSubject } from '@/lib/offline/githubSync';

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

export function isItemWrong(item: VaultItem, hideFixed: boolean): boolean {
  if (item.wrongCount <= 0) return false;
  if (hideFixed && item.hasRecovered) return false;
  return true;
}

export function isItemSkipped(item: VaultItem): boolean {
  return item.skippedCount > 0;
}

export function isItemSlow(item: VaultItem, timeThresholdSec: number): boolean {
  return item.maxTimeTaken >= timeThresholdSec;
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
    const sk = isItemSkipped(item);
    const sl = isItemSlow(item, timeThresholdSec);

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
    const sk = isItemSkipped(item);
    const sl = isItemSlow(item, opts.timeThresholdSec);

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
  return Boolean(
    q &&
      typeof q.question === 'string' &&
      q.question.trim().length > 0 &&
      Array.isArray(q.options) &&
      q.options.length >= 2,
  );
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

/**
 * Saved attempts in IndexedDB store slimmed question snapshots (id + metadata
 * without full stem/options/explanation). This rehydrates every VaultItem from
 * the local Dexie question store—and loads missing bundled subject packs on
 * demand—so cards, Practice Drills, and Recall exports always have complete text.
 */
export async function hydrateVaultItems(items: VaultItem[]): Promise<VaultItem[]> {
  if (items.length === 0) return items;

  const missingIds = items
    .filter((item) => !isQuestionHydrated(item.question))
    .map((item) => item.questionId);

  if (missingIds.length === 0) return items;

  const liveById = new Map<string, Question>();

  try {
    const firstPass = await db.questions.bulkGet(missingIds);
    firstPass.forEach((row) => {
      if (row) liveById.set(row.id, row);
    });

    // If any questions weren't cached in Dexie yet, warm their (exam, subject) packs once.
    const stillMissingPairs = new Map<string, { exam: ExamType; subject?: string }>();
    for (const item of items) {
      if (isQuestionHydrated(item.question) || liveById.has(item.questionId)) continue;
      const exam = item.question.exam;
      const subject = item.question.subject;
      if (!exam) continue;
      const key = `${exam}::${subject || ''}`;
      if (!stillMissingPairs.has(key)) {
        stillMissingPairs.set(key, { exam, subject });
      }
    }

    if (stillMissingPairs.size > 0) {
      await Promise.all(
        Array.from(stillMissingPairs.values()).map(({ exam, subject }) =>
          ensureQuestionsForExamSubject(exam, subject).catch(() => undefined),
        ),
      );
      const stillMissingIds = missingIds.filter((id) => !liveById.has(id));
      if (stillMissingIds.length > 0) {
        const secondPass = await db.questions.bulkGet(stillMissingIds);
        secondPass.forEach((row) => {
          if (row) liveById.set(row.id, row);
        });
      }
    }
  } catch {
    // Keep whatever partial data was available
  }

  return items.map((item) => {
    const live = liveById.get(item.questionId);
    if (!live) return item;
    return {
      ...item,
      question: mergeHydratedQuestion(item.question, live),
    };
  });
}
