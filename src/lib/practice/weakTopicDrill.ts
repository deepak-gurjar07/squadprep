import { db } from '@/lib/offline/db';
import { ensureQuestionsForExamSubject } from '@/lib/offline/githubSync';
import { isGatSubject } from '@/lib/nda-utils';
import type { ExamType, Question, QuizConfig, QuizResult, Subject } from '@/types/exam';

export interface WeakTopicTarget {
  name: string;
  accuracy: number;
  attempted: number;
  correct: number;
}

export interface SeenQuestionMeta {
  seenCount: number;
  everCorrect: boolean;
  wrongCount: number;
  skippedCount: number;
  lastSeenMs: number;
}

export interface WeakTopicAvailability {
  totalLocal: number;
  unseenCount: number;
  reviewFallbackCount: number;
}

export interface WeakTopicDrillResult {
  questions: Question[];
  config: QuizConfig;
  customTitle: string;
  freshCount: number;
  reviewCount: number;
  primaryExam: ExamType;
  topicNames: string[];
}

function normalizeKey(value: string | null | undefined): string {
  return (value || '').trim().toLowerCase();
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function isValidQuestion(q: Question | undefined): q is Question {
  return Boolean(
    q &&
      typeof q.id === 'string' &&
      typeof q.question === 'string' &&
      q.question.trim().length > 0 &&
      Array.isArray(q.options) &&
      q.options.length >= 2,
  );
}

/**
 * Matches a question against Dashboard's active subjectFilter,
 * including NDA GAT Part A/B mapping used in Dashboard analytics.
 */
function matchesSubjectFilter(q: Question, subjectFilter?: string): boolean {
  if (!subjectFilter || subjectFilter === 'ALL') return true;
  if (q.subject === subjectFilter) return true;
  if (q.exam === 'NDA' && q.subject === 'GAT') {
    if (subjectFilter === 'English') return q.part === 'A';
    if (subjectFilter === 'General Knowledge') return q.part !== 'A';
    if (isGatSubject(subjectFilter)) return true;
  }
  return false;
}

/**
 * Builds an index of every question ID previously encountered across local attempts.
 */
export function buildSeenQuestionIndex(
  results: QuizResult[],
  exam?: ExamType,
): Map<string, SeenQuestionMeta> {
  const index = new Map<string, SeenQuestionMeta>();

  for (const r of results) {
    if (exam && r.config?.exam !== exam) continue;
    const attemptMs = Date.parse(r.date) || 0;
    const questions = Array.isArray(r.questions) ? r.questions : [];
    const answers = Array.isArray(r.answers) ? r.answers : [];

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q?.id) continue;
      const ans = answers[i];
      const selected = ans?.selectedAnswer ?? null;
      const isCorrect = selected !== null && selected === q.correctAnswer;
      const isWrong = selected !== null && selected !== q.correctAnswer;
      const isSkipped = selected === null;

      const prev = index.get(q.id);
      if (!prev) {
        index.set(q.id, {
          seenCount: 1,
          everCorrect: isCorrect,
          wrongCount: isWrong ? 1 : 0,
          skippedCount: isSkipped ? 1 : 0,
          lastSeenMs: attemptMs,
        });
      } else {
        prev.seenCount += 1;
        if (isCorrect) prev.everCorrect = true;
        if (isWrong) prev.wrongCount += 1;
        if (isSkipped) prev.skippedCount += 1;
        if (attemptMs > prev.lastSeenMs) prev.lastSeenMs = attemptMs;
      }
    }
  }

  return index;
}

/**
 * Fast local Dexie count of how many unseen (and total) questions exist
 * on this device for the student's current weak topics.
 */
export async function countAvailableWeakTopicQuestions(params: {
  exam?: ExamType;
  subjectFilter?: string;
  weakTopics: WeakTopicTarget[];
  results: QuizResult[];
}): Promise<WeakTopicAvailability> {
  const { exam, subjectFilter, weakTopics, results } = params;
  if (weakTopics.length === 0) {
    return { totalLocal: 0, unseenCount: 0, reviewFallbackCount: 0 };
  }

  const topicSet = new Set(weakTopics.map((t) => normalizeKey(t.name)));
  const seenIndex = buildSeenQuestionIndex(results, exam);

  const rawPool = exam
    ? await db.questions.where('exam').equals(exam).toArray()
    : await db.questions.toArray();

  const deduped = new Map<string, Question>();
  for (const q of rawPool) {
    if (!isValidQuestion(q)) continue;
    if (!matchesSubjectFilter(q, subjectFilter)) continue;
    if (!topicSet.has(normalizeKey(q.topic))) continue;
    if (!deduped.has(q.id)) deduped.set(q.id, q);
  }

  let unseenCount = 0;
  for (const id of deduped.keys()) {
    if (!seenIndex.has(id)) unseenCount += 1;
  }

  const totalLocal = deduped.size;
  return {
    totalLocal,
    unseenCount,
    reviewFallbackCount: Math.max(0, totalLocal - unseenCount),
  };
}

/**
 * Builds a weighted, unseen-first practice drill targeting the student's
 * bottom 3–5 weakest topics from local offline question packs.
 */
export async function buildWeakTopicDrill(params: {
  exam?: ExamType;
  fallbackExam: ExamType;
  subjectFilter?: string;
  weakTopics: WeakTopicTarget[];
  results: QuizResult[];
  count: 15 | 25 | 40;
  mode: 'learn' | 'timed';
}): Promise<WeakTopicDrillResult> {
  const { exam, fallbackExam, subjectFilter, weakTopics, results, count, mode } = params;
  const targets = weakTopics.slice(0, 5);
  const topicKeys = new Set(targets.map((t) => normalizeKey(t.name)));
  const seenIndex = buildSeenQuestionIndex(results, exam);

  // Determine which exams to query (active exam filter, or exams present in history)
  const candidateExams: ExamType[] = exam
    ? [exam]
    : Array.from(
        new Set(
          results
            .map((r) => r.config?.exam)
            .filter((e): e is ExamType => Boolean(e)),
        ),
      );
  if (candidateExams.length === 0) candidateExams.push(fallbackExam);

  // 1. Query local Dexie bank first
  let rawPool: Question[] = exam
    ? await db.questions.where('exam').equals(exam).toArray()
    : await db.questions.toArray();

  const filterPool = (items: Question[]) => {
    const map = new Map<string, Question>();
    for (const q of items) {
      if (!isValidQuestion(q)) continue;
      if (exam && q.exam !== exam) continue;
      if (!matchesSubjectFilter(q, subjectFilter)) continue;
      if (!topicKeys.has(normalizeKey(q.topic))) continue;
      if (!map.has(q.id)) map.set(q.id, q);
    }
    return Array.from(map.values());
  };

  let matched = filterPool(rawPool);

  // 2. If local cache has fewer unseen/total questions than requested, hydrate packs for target exam(s)
  if (matched.length < count) {
    const effectiveSubject =
      subjectFilter && subjectFilter !== 'ALL'
        ? (exam === 'NDA' && isGatSubject(subjectFilter) ? 'GAT' : (subjectFilter as Subject))
        : undefined;

    for (const targetEx of candidateExams.slice(0, 2)) {
      try {
        const hydrated = await ensureQuestionsForExamSubject(targetEx, effectiveSubject);
        rawPool = rawPool.concat(hydrated);
      } catch {
        // Offline or pack missing — gracefully proceed with whatever is already cached
      }
    }
    matched = filterPool(rawPool);
  }

  // Group matched questions by normalized topic name into 3 priority tiers
  type TopicBucket = {
    target: WeakTopicTarget;
    weight: number;
    tier1Fresh: Question[];
    tier2Retry: Question[];
    tier3OlderCorrect: Question[];
  };

  const bucketsByKey = new Map<string, TopicBucket>();
  for (const target of targets) {
    const key = normalizeKey(target.name);
    bucketsByKey.set(key, {
      target,
      weight: Math.max(12, 100 - Math.min(95, Math.max(0, target.accuracy))),
      tier1Fresh: [],
      tier2Retry: [],
      tier3OlderCorrect: [],
    });
  }

  for (const q of matched) {
    const bucket = bucketsByKey.get(normalizeKey(q.topic));
    if (!bucket) continue;
    const meta = seenIndex.get(q.id);
    if (!meta) {
      bucket.tier1Fresh.push(q);
    } else if (!meta.everCorrect || meta.wrongCount > 0 || meta.skippedCount > 0) {
      bucket.tier2Retry.push(q);
    } else {
      bucket.tier3OlderCorrect.push(q);
    }
  }

  // Order within each tier: shuffle fresh, oldest-seen-first for retries/older correct
  const buckets = Array.from(bucketsByKey.values());
  for (const b of buckets) {
    b.tier1Fresh = shuffleArray(b.tier1Fresh);
    b.tier2Retry.sort((a, c) => (seenIndex.get(a.id)?.lastSeenMs ?? 0) - (seenIndex.get(c.id)?.lastSeenMs ?? 0));
    b.tier3OlderCorrect.sort((a, c) => (seenIndex.get(a.id)?.lastSeenMs ?? 0) - (seenIndex.get(c.id)?.lastSeenMs ?? 0));
  }

  // Weighted quota per topic (weakest topics get highest representation)
  const totalWeight = buckets.reduce((sum, b) => sum + b.weight, 0) || 1;
  const quotas = buckets.map((b) => Math.max(1, Math.round((b.weight / totalWeight) * count)));

  const selected: Question[] = [];
  const selectedIds = new Set<string>();
  let freshCount = 0;

  const takeFrom = (list: Question[], limit: number, isFresh: boolean) => {
    let taken = 0;
    while (list.length > 0 && taken < limit && selected.length < count) {
      const q = list.shift()!;
      if (selectedIds.has(q.id)) continue;
      selectedIds.add(q.id);
      selected.push(q);
      if (isFresh) freshCount += 1;
      taken += 1;
    }
  };

  // Pass 1: Fill each topic's weighted quota using Tier 1 (Fresh Unseen) first
  buckets.forEach((b, idx) => {
    takeFrom(b.tier1Fresh, quotas[idx], true);
  });

  // Pass 2: Spillover from any remaining Tier 1 (Fresh Unseen) across weak topics (weakest first)
  if (selected.length < count) {
    const remainingFresh = buckets.flatMap((b) => b.tier1Fresh);
    takeFrom(remainingFresh, count - selected.length, true);
  }

  // Pass 3: Fallback to Tier 2 (previously wrong/skipped, oldest first)
  if (selected.length < count) {
    buckets.forEach((b, idx) => {
      if (selected.length < count) {
        takeFrom(b.tier2Retry, quotas[idx], false);
      }
    });
    if (selected.length < count) {
      const remainingRetry = buckets.flatMap((b) => b.tier2Retry);
      takeFrom(remainingRetry, count - selected.length, false);
    }
  }

  // Pass 4: Final fallback to Tier 3 (oldest previously correct)
  if (selected.length < count) {
    const remainingCorrect = buckets.flatMap((b) => b.tier3OlderCorrect);
    takeFrom(remainingCorrect, count - selected.length, false);
  }

  // Interleave selected questions naturally
  const finalQuestions = shuffleArray(selected);
  const reviewCount = Math.max(0, finalQuestions.length - freshCount);
  const primaryExam: ExamType = exam ?? finalQuestions[0]?.exam ?? fallbackExam;

  const config: QuizConfig = {
    exam: primaryExam,
    count: finalQuestions.length,
    subject: subjectFilter && subjectFilter !== 'ALL' ? (subjectFilter as Subject) : undefined,
    topics: targets.map((t) => t.name),
    mode: 'mixed',
    isTimed: mode === 'timed',
    timeLimit: mode === 'timed' ? Math.max(60, finalQuestions.length * 60) : undefined,
    order: 'shuffled',
  };

  const scopeLabel =
    subjectFilter && subjectFilter !== 'ALL' ? `${primaryExam} · ${subjectFilter}` : primaryExam;

  return {
    questions: finalQuestions,
    config,
    customTitle: `${scopeLabel} · Weak-Topic Drill (${finalQuestions.length} Qs)`,
    freshCount,
    reviewCount,
    primaryExam,
    topicNames: targets.map((t) => t.name),
  };
}
