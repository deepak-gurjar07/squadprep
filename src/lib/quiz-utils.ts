import { db } from './offline/db';
import { ensurePaperQuestions, ensureQuestionsForExamSubject } from './offline/githubSync';
import {
  Question,
  QuizConfig,
  QuizResult,
  QuizAnswer,
  ExamType,
  Subject,
} from '@/types/exam';
import { EXAM_TIMING } from '@/data/exam-templates';
import { isGatSubject } from './nda-utils';

function shuffleQuestions<T>(array: T[]): T[] {
  const pool = [...array];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool;
}

function compareQuestionCodes(a: Question, b: Question): number {
  const codeA = a.questionCode || a.id;
  const codeB = b.questionCode || b.id;
  return codeA.localeCompare(codeB, undefined, { numeric: true });
}

// ─────────────────────────────────────────────
// Performance tiers
// ─────────────────────────────────────────────
export type PerformanceTier = 'weak' | 'average' | 'good' | 'excellent';

export function getPerformanceTier(accuracy: number): PerformanceTier {
  if (accuracy < 50) return 'weak';
  if (accuracy < 70) return 'average';
  if (accuracy < 80) return 'good';
  return 'excellent';
}

export const TIER_LABELS: Record<PerformanceTier, string> = {
  weak: 'Weak',
  average: 'Average',
  good: 'Good',
  excellent: 'Excellent',
};

export const TIER_CLASSES: Record<PerformanceTier, string> = {
  weak: 'text-destructive',
  average: 'text-warning',
  good: 'text-blue-500',
  excellent: 'text-success',
};

export const TIER_BAR_CLASSES: Record<PerformanceTier, string> = {
  weak: 'bg-destructive',
  average: 'bg-warning',
  good: 'bg-blue-500',
  excellent: 'bg-success',
};

// ─────────────────────────────────────────────
// Timer logic
// ─────────────────────────────────────────────
export function getQuizTimeLimit(config: QuizConfig): number {
  if (config.timeLimit) return config.timeLimit;
  const examRules = EXAM_TIMING[config.exam];
  if (!examRules) return config.count * 60;
  const subjectRate = config.subject ? examRules[config.subject] : undefined;
  const rate = subjectRate || examRules['default'];
  return Math.floor(config.count * rate * 60);
}

// ─────────────────────────────────────────────
// Quiz generation (100% local Dexie + GitHub/static JSON chunks)
// ─────────────────────────────────────────────
export async function generateQuiz(config: QuizConfig): Promise<Question[]> {
  let pool: Question[] = [];

  // 1. Full PYQ paper lookup via paperId / year+session+paper
  if (config.mode === 'pyq' && config.pyqYear && config.pyqVariant !== 'custom') {
    pool = await ensurePaperQuestions({
      exam: config.exam,
      pyqYear: config.pyqYear,
      pyqSession: config.pyqSession,
      pyqPaper: config.pyqPaper,
      subject: config.subject,
    });
  } else if (config.mockId) {
    // 2. Named full-length mock lookup from Dexie (hydrates exam packs if needed)
    const cachedMock = await db.questions
      .where('exam')
      .equals(config.exam)
      .filter((q) => q.mockId === config.mockId)
      .toArray();
    if (cachedMock.length > 0) {
      pool = cachedMock;
    } else {
      const hydrated = await ensureQuestionsForExamSubject(config.exam, config.subject);
      pool = hydrated.filter((q) => q.mockId === config.mockId);
      if (pool.length === 0) pool = hydrated;
    }
  } else {
    // 3. Subject / Topic / Subtopic / Custom PYQ / Mixed pool from Dexie (hydrating from JSON packs)
    const effectiveSubject =
      config.exam === 'NDA' && config.subject && isGatSubject(config.subject)
        ? 'GAT'
        : config.subject;
    pool = await ensureQuestionsForExamSubject(config.exam, effectiveSubject);
  }

  // Apply granular exam, subject, part, topic, subtopic, and difficulty filters
  let filtered = pool.filter((q) => {
    if (config.subject && config.subject !== 'Full') {
      const targetSubject =
        config.exam === 'NDA' && isGatSubject(config.subject) ? 'GAT' : config.subject;
      if (q.subject !== targetSubject && q.subject !== config.subject) return false;
    }

    if (config.part && q.part && q.part !== config.part) return false;

    if (config.topics && config.topics.length > 0) {
      if (!config.topics.includes(q.topic)) return false;
    } else if (config.topic && q.topic !== config.topic) {
      return false;
    }

    if (config.subtopics && config.subtopics.length > 0) {
      if (!q.subtopic || !config.subtopics.includes(q.subtopic)) return false;
    } else if (config.subtopic && q.subtopic !== config.subtopic) {
      return false;
    }

    if (config.pyqYears && config.pyqYears.length > 0) {
      if (!q.pyqYear || !config.pyqYears.includes(q.pyqYear)) return false;
    } else if (config.pyqYear && q.pyqYear && q.pyqYear !== config.pyqYear) {
      return false;
    }

    if (config.pyqSession != null && q.pyqSession != null && q.pyqSession !== config.pyqSession) {
      return false;
    }

    if (config.pyqPaper != null && q.pyqPaper != null && q.pyqPaper !== config.pyqPaper) {
      return false;
    }

    if (config.difficulty && q.difficulty !== config.difficulty) return false;

    return true;
  });

  // Deduplicate by question ID
  const seen = new Set<string>();
  filtered = filtered.filter((q) => {
    if (seen.has(q.id)) return false;
    seen.add(q.id);
    return true;
  });

  const ordered =
    config.order === 'sequential' || (config.mode === 'pyq' && config.pyqVariant !== 'custom')
      ? [...filtered].sort(compareQuestionCodes)
      : shuffleQuestions(filtered);

  const count = config.count > 0 ? config.count : ordered.length;
  return ordered.slice(0, Math.min(count, ordered.length));
}

// ─────────────────────────────────────────────
// Scoring logic (preserved verbatim)
// ─────────────────────────────────────────────
export interface QuestionMarksInfo {
  pos: number;
  neg: number;
  posLabel: string;
  negLabel: string;
}

export function getQuestionMarks(exam: ExamType | string, subject?: string): QuestionMarksInfo {
  const normalizedExam = (exam || 'CDS').toUpperCase();
  if (normalizedExam === 'AFCAT') {
    return { pos: 3, neg: 1, posLabel: '3', negLabel: '1' };
  }
  if (normalizedExam === 'NDA') {
    return subject === 'Mathematics'
      ? { pos: 2.5, neg: 0.83, posLabel: '2.5', negLabel: '0.83' }
      : { pos: 4, neg: 1.33, posLabel: '4', negLabel: '1.33' };
  }
  if (normalizedExam === 'CAPF') {
    return { pos: 2, neg: 0.67, posLabel: '2', negLabel: '0.67' };
  }
  return subject === 'Elementary Mathematics'
    ? { pos: 1, neg: 0.33, posLabel: '1', negLabel: '0.33' }
    : { pos: 0.83, neg: 0.28, posLabel: '0.83', negLabel: '0.28' };
}

export function calculateNetScore(
  exam: ExamType,
  subject: Subject,
  correct: number,
  incorrect: number,
): number {
  let marksPerQuestion = 1;
  let negativePenalty = 1 / 3;

  if (exam === 'CDS') {
    if (subject === 'Elementary Mathematics') {
      marksPerQuestion = 1.0;
      negativePenalty = 0.3333;
    } else {
      marksPerQuestion = 100 / 120;
      negativePenalty = 100 / 360;
    }
  } else if (exam === 'NDA') {
    if (subject === 'Mathematics') {
      marksPerQuestion = 2.5;
      negativePenalty = 2.5 / 3;
    } else {
      marksPerQuestion = 4.0;
      negativePenalty = 4.0 / 3;
    }
  } else if (exam === 'AFCAT') {
    marksPerQuestion = 3.0;
    negativePenalty = 1.0;
  } else if (exam === 'CAPF') {
    marksPerQuestion = 2.0;
    negativePenalty = 2 / 3;
  }

  return parseFloat((correct * marksPerQuestion - incorrect * negativePenalty).toFixed(2));
}

export function calculateResult(
  questions: Question[],
  answers: QuizAnswer[],
  totalTime: number,
  config: QuizConfig,
): QuizResult {
  let correct = 0;
  let attempted = 0;

  answers.forEach((a) => {
    if (a.selectedAnswer !== null) {
      attempted++;
      const q = questions.find((item) => item.id === a.questionId);
      if (q && a.selectedAnswer === q.correctAnswer) correct++;
    }
  });

  const incorrect = attempted - correct;
  const subject = questions.length > 0 ? questions[0].subject : 'General Knowledge';
  const netScore =
    config.isTimed === false
      ? 0
      : calculateNetScore(config.exam, subject as Subject, correct, incorrect);

  return {
    id:
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : Date.now().toString(),
    date: new Date().toISOString(),
    config,
    questions,
    answers,
    totalTime,
    score: netScore,
    accuracy: attempted > 0 ? Math.round((correct / attempted) * 100) : 0,
    v2: true,
  };
}

// ─────────────────────────────────────────────
// Local Dexie.js + localStorage mirror persistence
// ─────────────────────────────────────────────
export function getStoredResults(): QuizResult[] {
  try {
    return JSON.parse(localStorage.getItem('quiz_results') || '[]');
  } catch {
    return [];
  }
}

export function getStoredResultById(resultId?: string): QuizResult | null {
  if (!resultId) return null;
  const legacy = getStoredResults();
  const synced = JSON.parse(localStorage.getItem('quiz_results_synced') || '[]') as QuizResult[];
  return [...legacy, ...synced].find((r) => r.id === resultId) ?? null;
}

export async function getResultByIdAsync(
  resultId: string | undefined,
  _userId?: string,
): Promise<QuizResult | null> {
  if (!resultId) return null;
  const fromDexie = await db.attempts.get(resultId);
  if (fromDexie) return fromDexie;
  return getStoredResultById(resultId);
}

function upsertStoredResult(result: QuizResult) {
  try {
    const existing = getStoredResults().filter((r) => r.id !== result.id);
    existing.unshift(result);
    localStorage.setItem('quiz_results', JSON.stringify(existing.slice(0, 50)));
  } catch {
    // Dexie holds the full durable copy even if localStorage is full
  }
}

export type SaveOutcome =
  | { saved: 'cloud' }
  | { saved: 'local'; reason: 'offline-db' | 'anonymous' }
  | { saved: 'pending'; reason: string };

export function getPendingAttempts(): QuizResult[] {
  return [];
}

export function slimQuestionForDashboard(q: Question): Question {
  if (!q) return q;
  const { id, subject, topic, subtopic, difficulty, correctAnswer, exam } = q;
  return { id, subject, topic, subtopic, difficulty, correctAnswer, exam } as Question;
}

export function slimResultForDashboard(result: QuizResult): QuizResult {
  if (!result || !Array.isArray(result.questions) || result.questions.length === 0) return result;
  return {
    ...result,
    questions: result.questions.map(slimQuestionForDashboard),
  };
}

export function slimResultForStorage(result: QuizResult): QuizResult {
  if (!Array.isArray(result.questions) || result.questions.length === 0) return result;
  return {
    ...result,
    questions: result.questions.map((q) => ({ id: q.id }) as unknown as Question),
  };
}

export function toSubjectFilter(subject?: string | null): string | null {
  if (!subject || subject === 'Full') return null;
  return subject;
}

export async function flushPendingAttempts(_userId: string): Promise<number> {
  return 0;
}

export async function reconcileOrphanedAttempts(_userId: string): Promise<number> {
  return 0;
}

export async function saveResult(result: QuizResult, userId?: string): Promise<SaveOutcome> {
  cacheLatestResult(result, userId);
  invalidateProfileStats(userId);

  await db.attempts.put(result);
  upsertStoredResult(result);

  window.dispatchEvent(new CustomEvent('sp:attempt-saved', { detail: result }));
  window.dispatchEvent(new CustomEvent('sp:streak-refresh'));
  return { saved: 'local', reason: 'offline-db' };
}

// ─────────────────────────────────────────────
// Dashboard stats (100% preserved calculations, read from Dexie)
// ─────────────────────────────────────────────
export interface StatEntry {
  name: string;
  attempted: number;
  correct: number;
  accuracy: number;
  tier: PerformanceTier;
}

const latestResultCache = new Map<string, QuizResult | null>();
const profileStatsCache = new Map<string, ProfileStats>();

export interface ProfileStats {
  totalQuizzes: number;
  accuracy: number;
}

function invalidateProfileStats(userId?: string): void {
  profileStatsCache.delete(userId ?? 'local-aspirant');
  profileStatsCache.clear();
}

function profileStatsFromTotals(
  totalQuizzes: number,
  attempted: number,
  correct: number,
): ProfileStats {
  return {
    totalQuizzes,
    accuracy: attempted > 0 ? Math.round((correct / attempted) * 100) : 0,
  };
}

function profileStatsFromResults(results: QuizResult[]): ProfileStats {
  const timedResults = results.filter((result) => result.config?.isTimed !== false);
  let attempted = 0;
  let correct = 0;

  timedResults.forEach((result) => {
    const qMap = new Map(result.questions.map((q) => [q.id, q]));
    result.answers.forEach((answer, index) => {
      if (answer.selectedAnswer === null) return;
      attempted++;
      const matched = qMap.get(answer.questionId) ?? result.questions[index];
      if (matched && answer.selectedAnswer === matched.correctAnswer) correct++;
    });
  });

  return profileStatsFromTotals(timedResults.length, attempted, correct);
}

function latestResultCacheKey(userId: string | undefined, exam: ExamType): string {
  return `${userId ?? 'local-aspirant'}:${exam}`;
}

function cacheLatestResult(result: QuizResult, userId?: string): void {
  const exam = result.config?.exam;
  if (!exam) return;
  latestResultCache.set(latestResultCacheKey(userId, exam), result);
}

export async function fetchLatestResult(
  userId: string | undefined,
  exam: ExamType,
): Promise<QuizResult | null> {
  const all = await fetchAllResults(userId);
  const latest = all.find((r) => r.config?.exam === exam) ?? null;
  latestResultCache.set(latestResultCacheKey(userId, exam), latest);
  return latest;
}

export async function fetchProfileStats(userId?: string): Promise<ProfileStats> {
  const all = await fetchAllResults(userId);
  const stats = profileStatsFromResults(all);
  profileStatsCache.set(userId ?? 'local-aspirant', stats);
  return stats;
}

export async function fetchAllResults(userId?: string): Promise<QuizResult[]> {
  const dexieRows = await db.attempts.orderBy('date').reverse().toArray();
  const legacyRows = getStoredResults();

  const seen = new Set<string>();
  const combined: QuizResult[] = [];
  for (const r of [...dexieRows, ...legacyRows]) {
    if (!r?.id || seen.has(r.id)) continue;
    seen.add(r.id);
    const slimmed = slimResultForDashboard(r);
    combined.push(slimmed);
    const exam = slimmed.config?.exam;
    if (exam) {
      const ck = latestResultCacheKey(userId, exam);
      if (!latestResultCache.has(ck)) latestResultCache.set(ck, slimmed);
    }
  }
  combined.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  profileStatsCache.set(userId ?? 'local-aspirant', profileStatsFromResults(combined));
  return combined;
}

export type DashboardModeFilter = 'ALL' | 'PYQ' | 'MOCK';

export function computeDashboardStats(
  allResults: QuizResult[],
  examFilter?: string,
  modeFilter: DashboardModeFilter = 'ALL',
) {
  let results = examFilter
    ? allResults.filter(
        (r) => (r.config?.exam || 'CDS').toUpperCase() === examFilter.toUpperCase(),
      )
    : allResults;

  results = results.filter((r) => r.config?.isTimed !== false);

  if (modeFilter === 'PYQ') {
    results = results.filter((r) => r.config?.mode === 'pyq');
  } else if (modeFilter === 'MOCK') {
    results = results.filter((r) => r.config?.mode !== 'pyq');
  }

  const totalAttempted = results.reduce(
    (sum, r) => sum + r.answers.filter((a) => a.selectedAnswer !== null).length,
    0,
  );
  const totalCorrect = results.reduce((sum, r) => {
    const qMap = new Map(r.questions.map((q) => [q.id, q]));
    return (
      sum +
      r.answers.filter((a, i) => {
        if (a.selectedAnswer === null) return false;
        const matched = qMap.get(a.questionId) ?? r.questions[i];
        return Boolean(matched && a.selectedAnswer === matched.correctAnswer);
      }).length
    );
  }, 0);
  const accuracy = totalAttempted > 0 ? Math.round((totalCorrect / totalAttempted) * 100) : 0;

  const subjectMap: Record<string, { attempted: number; correct: number }> = {};
  const topicMap: Record<string, { attempted: number; correct: number }> = {};

  results.forEach((r) => {
    const isNDA = (r.config?.exam || '').toUpperCase() === 'NDA';
    const ndaPart = (r.config?.part || '').toString().toUpperCase();
    const aMap = new Map(r.answers.map((a) => [a.questionId, a]));

    r.questions.forEach((q, i) => {
      const answer = aMap.get(q.id) ?? r.answers[i];
      if (answer && answer.selectedAnswer !== null) {
        let subjectKey = q.subject;
        if (isNDA && q.subject === 'GAT') {
          if (ndaPart === 'A') subjectKey = 'English';
          else if (ndaPart === 'B') subjectKey = 'General Knowledge';
        }

        if (!subjectMap[subjectKey]) subjectMap[subjectKey] = { attempted: 0, correct: 0 };
        subjectMap[subjectKey].attempted++;
        if (answer.selectedAnswer === q.correctAnswer) subjectMap[subjectKey].correct++;

        const topicKey = `${subjectKey} — ${q.topic}`;
        if (!topicMap[topicKey]) topicMap[topicKey] = { attempted: 0, correct: 0 };
        topicMap[topicKey].attempted++;
        if (answer.selectedAnswer === q.correctAnswer) topicMap[topicKey].correct++;
      }
    });
  });

  let deadTimeTimedQuizCount = 0;
  let trackedSecondsTotal = 0;
  let trackedQuestionsCount = 0;
  const deadTimeSeconds = results.reduce((sum, r) => {
    const aMap = new Map(r.answers.map((a) => [a.questionId, a]));
    r.questions.forEach((q, i) => {
      const a = aMap.get(q.id) ?? r.answers[i];
      if (a && a.selectedAnswer !== null && a.timeTaken > 0) {
        trackedSecondsTotal += a.timeTaken;
        trackedQuestionsCount++;
      }
    });
    if (r.config?.isTimed === false) return sum;
    deadTimeTimedQuizCount++;
    let testDeadTime = 0;
    r.questions.forEach((q, i) => {
      const a = aMap.get(q.id) ?? r.answers[i];
      if (a && a.selectedAnswer !== q.correctAnswer) {
        testDeadTime += a.timeTaken || 0;
      }
    });
    return sum + testDeadTime;
  }, 0);
  const avgPaceSeconds =
    trackedQuestionsCount > 0 ? Math.round(trackedSecondsTotal / trackedQuestionsCount) : null;

  const difficultyMap: Record<
    string,
    { attempted: number; correct: number; total: number; wrong: number; unattempted: number }
  > = {
    Easy: { attempted: 0, correct: 0, total: 0, wrong: 0, unattempted: 0 },
    Medium: { attempted: 0, correct: 0, total: 0, wrong: 0, unattempted: 0 },
    Hard: { attempted: 0, correct: 0, total: 0, wrong: 0, unattempted: 0 },
  };

  const hierarchyMap: Record<
    string,
    {
      attempted: number;
      correct: number;
      overall: number;
      topics: Record<
        string,
        {
          attempted: number;
          correct: number;
          overall: number;
          subtopics: Record<string, { attempted: number; correct: number; overall: number }>;
        }
      >;
    }
  > = {};

  results.forEach((r) => {
    const aMap = new Map(r.answers.map((a) => [a.questionId, a]));
    r.questions.forEach((q, i) => {
      const a = aMap.get(q.id) ?? r.answers[i];
      const isAttempted = a && a.selectedAnswer !== null;
      const isCorrect = isAttempted && a.selectedAnswer === q.correctAnswer;

      const rawDiff = q.difficulty?.toLowerCase() || 'medium';
      let diff = 'Medium';
      if (rawDiff.includes('easy')) diff = 'Easy';
      else if (rawDiff.includes('hard') || rawDiff.includes('exam')) diff = 'Hard';

      if (!difficultyMap[diff]) {
        difficultyMap[diff] = { attempted: 0, correct: 0, total: 0, wrong: 0, unattempted: 0 };
      }

      difficultyMap[diff].total++;
      if (isAttempted) {
        difficultyMap[diff].attempted++;
        if (isCorrect) difficultyMap[diff].correct++;
        else difficultyMap[diff].wrong++;
      } else {
        difficultyMap[diff].unattempted++;
      }

      const subj = q.subject || 'Uncategorized';
      const top = q.topic || 'General';
      const sub = q.subtopic || 'General';

      if (!hierarchyMap[subj]) {
        hierarchyMap[subj] = { attempted: 0, correct: 0, overall: 0, topics: {} };
      }
      if (!hierarchyMap[subj].topics[top]) {
        hierarchyMap[subj].topics[top] = { attempted: 0, correct: 0, overall: 0, subtopics: {} };
      }
      if (!hierarchyMap[subj].topics[top].subtopics[sub]) {
        hierarchyMap[subj].topics[top].subtopics[sub] = { attempted: 0, correct: 0, overall: 0 };
      }

      hierarchyMap[subj].overall++;
      hierarchyMap[subj].topics[top].overall++;
      hierarchyMap[subj].topics[top].subtopics[sub].overall++;

      if (isAttempted) {
        hierarchyMap[subj].attempted++;
        hierarchyMap[subj].topics[top].attempted++;
        hierarchyMap[subj].topics[top].subtopics[sub].attempted++;

        if (isCorrect) {
          hierarchyMap[subj].correct++;
          hierarchyMap[subj].topics[top].correct++;
          hierarchyMap[subj].topics[top].subtopics[sub].correct++;
        }
      }
    });
  });

  const hierarchicalStats = Object.entries(hierarchyMap)
    .map(([subj, sData]) => ({
      name: subj,
      attempted: sData.attempted,
      correct: sData.correct,
      overall: sData.overall,
      skipped: sData.overall - sData.attempted,
      accuracy: sData.attempted > 0 ? Math.round((sData.correct / sData.attempted) * 100) : 0,
      topics: Object.entries(sData.topics)
        .map(([top, tData]) => ({
          name: top,
          attempted: tData.attempted,
          correct: tData.correct,
          overall: tData.overall,
          skipped: tData.overall - tData.attempted,
          accuracy: tData.attempted > 0 ? Math.round((tData.correct / tData.attempted) * 100) : 0,
          subtopics: Object.entries(tData.subtopics)
            .map(([sub, subData]) => ({
              name: sub,
              attempted: subData.attempted,
              correct: subData.correct,
              overall: subData.overall,
              skipped: subData.overall - subData.attempted,
              accuracy:
                subData.attempted > 0
                  ? Math.round((subData.correct / subData.attempted) * 100)
                  : 0,
            }))
            .sort((a, b) => b.accuracy - a.accuracy),
        }))
        .sort((a, b) => b.accuracy - a.accuracy),
    }))
    .sort((a, b) => b.accuracy - a.accuracy);

  const buildEntries = (
    map: Record<string, { attempted: number; correct: number }>,
  ): StatEntry[] =>
    Object.entries(map).map(([name, s]) => {
      const acc = s.attempted > 0 ? Math.round((s.correct / s.attempted) * 100) : 0;
      return {
        name,
        attempted: s.attempted,
        correct: s.correct,
        accuracy: acc,
        tier: getPerformanceTier(acc),
      };
    });

  const isNdaFilter = examFilter?.toUpperCase() === 'NDA';
  const subjectStats = buildEntries(subjectMap)
    .filter((s) => !(isNdaFilter && s.name === 'GAT'))
    .sort((a, b) => b.accuracy - a.accuracy);
  const topicStats = buildEntries(topicMap)
    .filter((t) => !(isNdaFilter && t.name.startsWith('GAT —')))
    .sort((a, b) => b.accuracy - a.accuracy);
  const strongSubject = subjectStats.find((s) => s.accuracy > 30) ?? null;
  const weakSubject = subjectStats.length > 0 ? subjectStats[subjectStats.length - 1] : null;

  const validTopicStats = topicStats.filter((t) => t.attempted >= 3);
  const strongTopic = validTopicStats.length > 0 ? validTopicStats[0] : null;
  const weakTopic = validTopicStats.length > 0 ? validTopicStats[validTopicStats.length - 1] : null;

  const weakest5Topics = [...validTopicStats]
    .sort((a, b) => a.accuracy - b.accuracy)
    .slice(0, 5)
    .map((t) => ({
      name: t.name.includes(' — ') ? t.name.split(' — ')[1] : t.name,
      fullName: t.name,
      accuracy: t.accuracy,
      attempted: t.attempted,
      correct: t.correct,
      wrong: t.attempted - t.correct,
    }));

  const strongest5Topics = [...validTopicStats]
    .sort((a, b) => b.accuracy - a.accuracy)
    .slice(0, 5)
    .map((t) => ({
      name: t.name.includes(' — ') ? t.name.split(' — ')[1] : t.name,
      fullName: t.name,
      accuracy: t.accuracy,
      attempted: t.attempted,
      correct: t.correct,
      wrong: t.attempted - t.correct,
    }));

  const topicHeatmap = Object.entries(topicMap)
    .filter(([, s]) => s.attempted > 0)
    .map(([name, s]) => {
      const acc = s.attempted > 0 ? Math.round((s.correct / s.attempted) * 100) : 0;
      const subject = name.includes(' — ') ? name.split(' — ')[0] : 'General';
      const topic = name.includes(' — ') ? name.split(' — ')[1] : name;
      return { name: topic, subject, accuracy: acc, attempted: s.attempted, correct: s.correct };
    })
    .sort((a, b) => a.subject.localeCompare(b.subject) || a.name.localeCompare(b.name));

  return {
    totalAttempted,
    totalCorrect,
    accuracy,
    totalQuizzes: results.length,
    strongSubject,
    weakSubject,
    strongTopic,
    weakTopic,
    weakest5Topics,
    strongest5Topics,
    topicHeatmap,
    subjectStats,
    topicStats,
    hierarchicalStats,
    difficultyStats: Object.entries(difficultyMap).map(([diff, stats]) => ({
      name: diff,
      ...stats,
    })),
    allQuizzes: results,
    deadTimeSeconds,
    deadTimeTimedQuizCount,
    avgPaceSeconds,
    trackedQuestionsCount,
    totalQuestionsInBank: '9,500+',
    examFilter: examFilter ?? null,
  };
}

export async function getDashboardStats(userId?: string) {
  const all = await fetchAllResults(userId);
  return computeDashboardStats(all);
}
