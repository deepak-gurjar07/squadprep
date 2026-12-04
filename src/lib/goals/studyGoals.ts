import { db, getMeta, setMeta } from '@/lib/offline/db';
import type { ExamType, QuizResult } from '@/types/exam';
import type { ReviewLogEntry } from '@/lib/recall/types';

export interface ExamTarget {
  exam: ExamType;
  label: string;
  /** Local date string in YYYY-MM-DD format. */
  examDate: string;
}

export interface PrepChecklistItem {
  id: string;
  text: string;
  done: boolean;
  createdAt: string;
}

export interface StudyGoalsConfig {
  primaryExam: ExamTarget;
  secondaryExam?: ExamTarget | null;
  dailyQuestionsTarget: number;
  dailyRecallTarget: number;
  weeklyMocksTarget: number;
  bellRemindersEnabled: boolean;
  checklist: PrepChecklistItem[];
  updatedAt: string;
}

export interface ExamCyclePreset {
  exam: ExamType;
  label: string;
  examDate: string;
  note: string;
}

export interface DayGoalActivity {
  dateKey: string;
  date: Date;
  questionsSolved: number;
  recallReviewed: number;
  questionsHit: boolean;
  recallHit: boolean;
  fullHit: boolean;
  anyActivity: boolean;
  isToday: boolean;
}

export interface DailyGoalSnapshot {
  todayKey: string;
  todayQuestions: number;
  todayRecall: number;
  weeklyTests: number;
  questionsRemaining: number;
  recallRemaining: number;
  questionsPct: number;
  recallPct: number;
  weeklyTestsPct: number;
  allDailyTargetsMet: boolean;
  primaryDaysLeft: number | null;
  secondaryDaysLeft: number | null;
  projectedQuestionsBeforeExam: number | null;
  last30Days: DayGoalActivity[];
  goalHitDaysLast30: number;
  activeDaysLast30: number;
}

const LOCAL_CACHE_KEY = 'squadprep_study_goals_v1';
export const GOALS_UPDATED_EVENT = 'squadprep:goals-updated';

export function toLocalDateKey(input: Date | string | number): string {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function daysUntilExamDate(examDate: string, now: Date = new Date()): number | null {
  if (!examDate || !/^\d{4}-\d{2}-\d{2}$/.test(examDate)) return null;
  const [y, m, d] = examDate.split('-').map(Number);
  const target = new Date(y, m - 1, d, 0, 0, 0, 0);
  if (Number.isNaN(target.getTime())) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
}

/**
 * Generates upcoming defence exam cycle presets relative to today's date so
 * countdown presets never become outdated.
 */
export function getUpcomingExamPresets(exam: ExamType, now: Date = new Date()): ExamCyclePreset[] {
  const todayKey = toLocalDateKey(now);
  const year = now.getFullYear();
  const years = [year, year + 1, year + 2];

  const cyclesByExam: Record<
    ExamType,
    Array<{ cycleName: string; month: number; day: number; note: string }>
  > = {
    CDS: [
      { cycleName: 'CDS I', month: 4, day: 12, note: 'Typical April UPSC window' },
      { cycleName: 'CDS II', month: 9, day: 13, note: 'Typical September UPSC window' },
    ],
    NDA: [
      { cycleName: 'NDA & NA I', month: 4, day: 12, note: 'Typical April UPSC window' },
      { cycleName: 'NDA & NA II', month: 9, day: 13, note: 'Typical September UPSC window' },
    ],
    AFCAT: [
      { cycleName: 'AFCAT 1', month: 2, day: 22, note: 'Typical late-February IAF window' },
      { cycleName: 'AFCAT 2', month: 8, day: 24, note: 'Typical late-August IAF window' },
    ],
    CAPF: [
      { cycleName: 'CAPF (AC)', month: 8, day: 3, note: 'Typical August UPSC window' },
    ],
  };

  const results: ExamCyclePreset[] = [];
  for (const y of years) {
    for (const c of cyclesByExam[exam]) {
      const mm = String(c.month).padStart(2, '0');
      const dd = String(c.day).padStart(2, '0');
      const examDate = `${y}-${mm}-${dd}`;
      if (examDate >= todayKey) {
        results.push({
          exam,
          label: `${c.cycleName} ${y}`,
          examDate,
          note: c.note,
        });
      }
    }
  }
  return results.slice(0, 3);
}

export function createDefaultStudyGoals(preferredExam?: ExamType | null): StudyGoalsConfig {
  const exam: ExamType =
    preferredExam === 'CDS' || preferredExam === 'NDA' || preferredExam === 'AFCAT' || preferredExam === 'CAPF'
      ? preferredExam
      : 'CDS';
  const nextPreset = getUpcomingExamPresets(exam)[0];
  const fallbackDate = toLocalDateKey(new Date(Date.now() + 90 * 24 * 60 * 60 * 1000));

  return {
    primaryExam: {
      exam,
      label: nextPreset?.label || `${exam} Target`,
      examDate: nextPreset?.examDate || fallbackDate,
    },
    secondaryExam: null,
    dailyQuestionsTarget: 30,
    dailyRecallTarget: 20,
    weeklyMocksTarget: 2,
    bellRemindersEnabled: true,
    checklist: [],
    updatedAt: new Date().toISOString(),
  };
}

function sanitizeExamTarget(raw: unknown, fallbackExam: ExamType): ExamTarget {
  const obj = raw && typeof raw === 'object' ? (raw as Partial<ExamTarget>) : {};
  const exam: ExamType =
    obj.exam === 'CDS' || obj.exam === 'NDA' || obj.exam === 'AFCAT' || obj.exam === 'CAPF'
      ? obj.exam
      : fallbackExam;
  const presets = getUpcomingExamPresets(exam);
  const examDate =
    typeof obj.examDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.examDate)
      ? obj.examDate
      : presets[0]?.examDate || toLocalDateKey(new Date(Date.now() + 90 * 24 * 60 * 60 * 1000));
  const label =
    typeof obj.label === 'string' && obj.label.trim().length > 0
      ? obj.label.trim().slice(0, 60)
      : presets[0]?.label || `${exam} Exam`;
  return { exam, label, examDate };
}

export function sanitizeStudyGoals(raw: unknown, preferredExam?: ExamType | null): StudyGoalsConfig {
  const base = createDefaultStudyGoals(preferredExam);
  if (!raw || typeof raw !== 'object') return base;

  const obj = raw as Partial<StudyGoalsConfig>;
  const primaryExam = sanitizeExamTarget(obj.primaryExam, base.primaryExam.exam);

  let secondaryExam: ExamTarget | null = null;
  if (obj.secondaryExam && typeof obj.secondaryExam === 'object') {
    secondaryExam = sanitizeExamTarget(obj.secondaryExam, 'AFCAT');
  }

  const dailyQuestionsTarget = Number.isFinite(Number(obj.dailyQuestionsTarget))
    ? Math.min(300, Math.max(5, Math.round(Number(obj.dailyQuestionsTarget))))
    : base.dailyQuestionsTarget;

  const dailyRecallTarget = Number.isFinite(Number(obj.dailyRecallTarget))
    ? Math.min(200, Math.max(0, Math.round(Number(obj.dailyRecallTarget))))
    : base.dailyRecallTarget;

  const weeklyMocksTarget = Number.isFinite(Number(obj.weeklyMocksTarget))
    ? Math.min(14, Math.max(0, Math.round(Number(obj.weeklyMocksTarget))))
    : base.weeklyMocksTarget;

  const checklist: PrepChecklistItem[] = Array.isArray(obj.checklist)
    ? obj.checklist
        .filter((item): item is PrepChecklistItem =>
          Boolean(item && typeof item === 'object' && typeof item.text === 'string' && item.text.trim()),
        )
        .slice(0, 50)
        .map((item, idx) => ({
          id: typeof item.id === 'string' && item.id ? item.id : `goal_item_${idx}_${Date.now()}`,
          text: item.text.trim().slice(0, 160),
          done: Boolean(item.done),
          createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
        }))
    : [];

  return {
    primaryExam,
    secondaryExam,
    dailyQuestionsTarget,
    dailyRecallTarget,
    weeklyMocksTarget,
    bellRemindersEnabled:
      typeof obj.bellRemindersEnabled === 'boolean' ? obj.bellRemindersEnabled : true,
    checklist,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
  };
}

function writeLocalCache(config: StudyGoalsConfig): void {
  try {
    localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota
  }
}

export function getCachedStudyGoals(preferredExam?: ExamType | null): StudyGoalsConfig {
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (raw) return sanitizeStudyGoals(JSON.parse(raw), preferredExam);
  } catch {
    // ignore
  }
  return createDefaultStudyGoals(preferredExam);
}

export async function getStudyGoals(preferredExam?: ExamType | null): Promise<StudyGoalsConfig> {
  const stored = await getMeta<StudyGoalsConfig | null>('studyGoals', null);
  if (stored) {
    const clean = sanitizeStudyGoals(stored, preferredExam);
    writeLocalCache(clean);
    return clean;
  }
  const cached = getCachedStudyGoals(preferredExam);
  writeLocalCache(cached);
  return cached;
}

export async function saveStudyGoals(next: StudyGoalsConfig): Promise<StudyGoalsConfig> {
  const clean = sanitizeStudyGoals({
    ...next,
    updatedAt: new Date().toISOString(),
  });
  await setMeta('studyGoals', clean);
  writeLocalCache(clean);
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(GOALS_UPDATED_EVENT));
    }
  } catch {
    // ignore
  }
  return clean;
}

/**
 * Counts questions solved per local date from QuizResult attempts and Recall
 * reviews per local date from Recall's review log.
 */
export function computeDailyGoalSnapshot(
  goals: StudyGoalsConfig,
  attempts: QuizResult[],
  recallLog: ReviewLogEntry[],
  hasRecallCards: boolean,
  now: Date = new Date(),
): DailyGoalSnapshot {
  const todayKey = toLocalDateKey(now);
  const questionsByDay: Record<string, number> = {};
  const recallByDay: Record<string, number> = {};

  const sevenDaysAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0).getTime();
  let weeklyTests = 0;

  for (const attempt of attempts || []) {
    const dayKey = toLocalDateKey(attempt.date);
    if (!dayKey) continue;
    const answeredCount = Array.isArray(attempt.answers)
      ? attempt.answers.filter((a) => a && a.selectedAnswer !== null && a.selectedAnswer !== undefined).length
      : 0;
    const solvedCount = answeredCount > 0 ? answeredCount : attempt.questions?.length || 0;
    questionsByDay[dayKey] = (questionsByDay[dayKey] || 0) + solvedCount;

    const ts = new Date(attempt.date).getTime();
    if (Number.isFinite(ts) && ts >= sevenDaysAgo) {
      weeklyTests += 1;
    }
  }

  for (const entry of recallLog || []) {
    const dayKey = toLocalDateKey(entry.ts);
    if (!dayKey) continue;
    recallByDay[dayKey] = (recallByDay[dayKey] || 0) + 1;
  }

  const todayQuestions = questionsByDay[todayKey] || 0;
  const todayRecall = recallByDay[todayKey] || 0;

  // Only require Recall target when user has cards in Recall (or explicitly reviewed today)
  const effectiveRecallTarget =
    goals.dailyRecallTarget > 0 && (hasRecallCards || todayRecall > 0)
      ? goals.dailyRecallTarget
      : 0;

  const questionsRemaining = Math.max(0, goals.dailyQuestionsTarget - todayQuestions);
  const recallRemaining = Math.max(0, effectiveRecallTarget - todayRecall);

  const questionsPct =
    goals.dailyQuestionsTarget > 0
      ? Math.min(100, Math.round((todayQuestions / goals.dailyQuestionsTarget) * 100))
      : 100;
  const recallPct =
    goals.dailyRecallTarget > 0
      ? Math.min(100, Math.round((todayRecall / goals.dailyRecallTarget) * 100))
      : 100;
  const weeklyTestsPct =
    goals.weeklyMocksTarget > 0
      ? Math.min(100, Math.round((weeklyTests / goals.weeklyMocksTarget) * 100))
      : 100;

  const allDailyTargetsMet = questionsRemaining === 0 && recallRemaining === 0;

  const primaryDaysLeft = daysUntilExamDate(goals.primaryExam.examDate, now);
  const secondaryDaysLeft = goals.secondaryExam
    ? daysUntilExamDate(goals.secondaryExam.examDate, now)
    : null;

  const projectedQuestionsBeforeExam =
    primaryDaysLeft !== null && primaryDaysLeft > 0
      ? primaryDaysLeft * goals.dailyQuestionsTarget
      : null;

  // Build 30-day consistency strip (oldest → today)
  const last30Days: DayGoalActivity[] = [];
  let goalHitDaysLast30 = 0;
  let activeDaysLast30 = 0;

  for (let offset = 29; offset >= 0; offset--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset, 0, 0, 0, 0);
    const key = toLocalDateKey(d);
    const qSolved = questionsByDay[key] || 0;
    const rReviewed = recallByDay[key] || 0;
    const qHit = qSolved >= goals.dailyQuestionsTarget;
    const rHit = effectiveRecallTarget === 0 || rReviewed >= effectiveRecallTarget;
    const fullHit = qHit && rHit;
    const anyActivity = qSolved > 0 || rReviewed > 0;
    if (fullHit) goalHitDaysLast30 += 1;
    if (anyActivity) activeDaysLast30 += 1;

    last30Days.push({
      dateKey: key,
      date: d,
      questionsSolved: qSolved,
      recallReviewed: rReviewed,
      questionsHit: qHit,
      recallHit: rHit,
      fullHit,
      anyActivity,
      isToday: offset === 0,
    });
  }

  return {
    todayKey,
    todayQuestions,
    todayRecall,
    weeklyTests,
    questionsRemaining,
    recallRemaining,
    questionsPct,
    recallPct,
    weeklyTestsPct,
    allDailyTargetsMet,
    primaryDaysLeft,
    secondaryDaysLeft,
    projectedQuestionsBeforeExam,
    last30Days,
    goalHitDaysLast30,
    activeDaysLast30,
  };
}

export interface GoalBellReminder {
  id: string;
  title: string;
  subtitle: string;
  href: string;
}

/**
 * Computes whether the header Notification Bell should display a daily goal
 * reminder right now. Clears automatically as soon as today's target is hit.
 */
export async function getGoalBellReminder(now: Date = new Date()): Promise<GoalBellReminder | null> {
  const goals = await getStudyGoals();
  if (!goals.bellRemindersEnabled) return null;

  const attempts = await db.attempts.toArray();

  // Read Recall log/cards synchronously via localStorage keys used by Recall store
  let recallLog: ReviewLogEntry[] = [];
  let hasRecallCards = false;
  try {
    const rawLog = localStorage.getItem('recall:log');
    if (rawLog) recallLog = JSON.parse(rawLog) as ReviewLogEntry[];
    const rawCards = localStorage.getItem('recall:cards');
    if (rawCards) {
      const parsedCards = JSON.parse(rawCards);
      hasRecallCards = Array.isArray(parsedCards) && parsedCards.length > 0;
    }
  } catch {
    // ignore
  }

  const snap = computeDailyGoalSnapshot(goals, attempts, recallLog, hasRecallCards, now);

  if (snap.allDailyTargetsMet) return null;

  const parts: string[] = [];
  if (snap.questionsRemaining > 0) {
    parts.push(`${snap.questionsRemaining} question${snap.questionsRemaining === 1 ? '' : 's'}`);
  }
  if (snap.recallRemaining > 0) {
    parts.push(`${snap.recallRemaining} Recall card${snap.recallRemaining === 1 ? '' : 's'}`);
  }

  const countdownSuffix =
    snap.primaryDaysLeft !== null && snap.primaryDaysLeft > 0
      ? ` · ${snap.primaryDaysLeft} day${snap.primaryDaysLeft === 1 ? '' : 's'} to ${goals.primaryExam.label}`
      : snap.primaryDaysLeft === 0
        ? ` · ${goals.primaryExam.label} is today!`
        : '';

  const title =
    snap.todayQuestions === 0 && snap.todayRecall === 0
      ? `Today's study goal is waiting`
      : `Almost there on today's goal`;

  return {
    id: `goal_reminder_${snap.todayKey}`,
    title,
    subtitle: `${parts.join(' and ')} left to hit your daily target${countdownSuffix}.`,
    href: '/goals',
  };
}
