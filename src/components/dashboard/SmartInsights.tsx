import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Target,
  TrendingUp,
  TrendingDown,
  Clock,
  Award,
  Sparkles,
  Shuffle,
  Flame,
  Lightbulb,
  BookOpen,
  Layers,
  Mountain,
  Snowflake,
  CircleDot,
  SkipForward,
  FileText,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import WeakTopicDrillFooter from '@/components/dashboard/WeakTopicDrillFooter';
import {
  getPerformanceTier,
  TIER_BAR_CLASSES,
  TIER_CLASSES,
  type computeDashboardStats,
} from '@/lib/quiz-utils';
import { examTypeToSlug } from '@/lib/exam-routing';
import type { ExamType, QuizResult } from '@/types/exam';

type Stats = ReturnType<typeof computeDashboardStats>;

type Severity = 'critical' | 'warning' | 'info' | 'success';

// Category drives the diversity logic in selectInsights() — see CATEGORY_CAP.
// It is about *what kind* of signal an insight is, independent of severity.
type Category = 'weakness' | 'trend' | 'behaviour' | 'strength' | 'coverage';

// Scope = the entities an insight is "about". Used to suppress near-duplicate
// cards that are really the same finding sliced at subject / topic / subtopic
// granularity (e.g. "GK is weak" + "Defence is weak" + "Indian Defence is weak"
// when those are nested and computed from the same small pool of questions).
type Scope = { subject?: string; topic?: string; subtopic?: string; mode?: string };

type InsightAction =
  | { kind: 'practice-topic'; label: string; subject: string; topic: string }
  | { kind: 'navigate'; label: string; to: string };

type Insight = {
  id: string;
  priority: number; // higher = shown earlier
  severity: Severity;
  category: Category;
  scope?: Scope;
  Icon: typeof Target;
  // Pre-rendered React children. Bolded keywords use <strong>.
  message: React.ReactNode;
  action?: InsightAction;
};

const SEVERITY_STYLES: Record<Severity, { border: string; iconBg: string; iconColor: string }> = {
  critical: { border: 'border-l-rose-500',    iconBg: 'bg-rose-500/10',    iconColor: 'text-rose-500'    },
  warning:  { border: 'border-l-amber-500',   iconBg: 'bg-amber-500/10',   iconColor: 'text-amber-500'   },
  info:     { border: 'border-l-indigo-500',  iconBg: 'bg-indigo-500/10',  iconColor: 'text-indigo-500'  },
  success:  { border: 'border-l-emerald-500', iconBg: 'bg-emerald-500/10', iconColor: 'text-emerald-500' },
};

const TOP_N = 4;
const MIN_ATTEMPTS_TO_SHOW = 10;

// At most this many cards per category may appear in the final panel.
// Behaviour is capped at 1 so the panel isn't half about skipping/timing;
// strength/coverage at 1 to keep them as accents, not the main event.
const CATEGORY_CAP: Record<Category, number> = {
  weakness: 2,
  trend: 2,
  behaviour: 1,
  strength: 1,
  coverage: 1,
};

// ── Confidence-aware ranking ──────────────────────────────────────────────
// Raw accuracy lets a 2/8 slice outrank a 22/60 one. The Wilson upper bound
// folds sample size into the score: a small sample has a wide interval and a
// HIGH upper bound, so ranking weakness candidates by upper bound ASCENDING
// surfaces topics we're genuinely confident are weak — not just unlucky.
function wilsonUpper(correct: number, n: number, z = 1.96): number {
  if (n <= 0) return 100;
  const p = correct / n;
  const denom = 1 + (z * z) / n;
  const centre = p + (z * z) / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n);
  return ((centre + margin) / denom) * 100;
}

// stats only expose accuracy + attempted; reconstruct an approximate correct
// count so we can feed Wilson. Lossy by ±0.5 of a question — fine for ranking.
const approxCorrect = (accuracyPct: number, attempted: number) =>
  Math.round((accuracyPct / 100) * attempted);

// Split a "Subject — Topic" display string into its parts.
function splitName(name: string): { subject?: string; display: string } {
  if (name.includes(' — ')) {
    const [subject, ...rest] = name.split(' — ');
    return { subject, display: rest.join(' — ') };
  }
  return { display: name };
}

// ── Selection: dedup nested lineage + spread categories + guarantee a win ──
function selectInsights(all: Insight[], limit = TOP_N): Insight[] {
  const ranked = [...all].sort((a, b) => b.priority - a.priority);

  const chosen: Insight[] = [];
  const usedNames = new Set<string>();
  const catCount = new Map<Category, number>();

  const scopeNames = (s?: Scope): string[] =>
    s ? ([s.subject, s.topic, s.subtopic].filter(Boolean) as string[]) : [];

  // Two insights share lineage if any subject/topic/subtopic name matches —
  // that's how "GK 30%" and "Indian Defence 33%" get collapsed to one card.
  const sharesLineage = (s?: Scope): boolean => scopeNames(s).some(n => usedNames.has(n));

  const take = (ins: Insight) => {
    chosen.push(ins);
    scopeNames(ins.scope).forEach(n => usedNames.add(n));
    catCount.set(ins.category, (catCount.get(ins.category) ?? 0) + 1);
  };

  // Main greedy pass, highest priority first.
  for (const ins of ranked) {
    if (chosen.length >= limit) break;
    if (sharesLineage(ins.scope)) continue;
    if ((catCount.get(ins.category) ?? 0) >= CATEGORY_CAP[ins.category]) continue;
    take(ins);
  }

  // Bright-spot guarantee: if nothing positive made the cut but a genuine
  // strength exists (the strength rules require ≥70–80% accuracy, so this only
  // fires on a real win), swap it in for the lowest-priority chosen card so a
  // struggling user isn't staring at an all-red panel.
  if (!chosen.some(i => i.category === 'strength')) {
    const strength = ranked.find(
      i => i.category === 'strength' && !chosen.includes(i) && !sharesLineage(i.scope),
    );
    if (strength) {
      if (chosen.length < limit) {
        chosen.push(strength);
      } else {
        let lowestIdx = 0;
        for (let i = 1; i < chosen.length; i++) {
          if (chosen[i].priority < chosen[lowestIdx].priority) lowestIdx = i;
        }
        chosen.splice(lowestIdx, 1, strength);
      }
    }
  }

  // Backfill if dedup/caps left us short (relaxes constraints rather than
  // showing an empty slot).
  if (chosen.length < limit) {
    for (const ins of ranked) {
      if (chosen.length >= limit) break;
      if (!chosen.includes(ins)) chosen.push(ins);
    }
  }

  // Display in priority order for visual consistency.
  return chosen.sort((a, b) => b.priority - a.priority).slice(0, limit);
}

type FlatRecord = {
  topic: string;
  subject: string;
  difficulty: string;
  isCorrect: boolean;
  attempted: boolean;
  timeTaken: number;
  date: number;
};

function buildFlatRecords(allQuizzes: QuizResult[]): FlatRecord[] {
  const flat: FlatRecord[] = [];
  for (const q of allQuizzes) {
    const date = q.date ? new Date(q.date).getTime() : 0;
    if (!date || Number.isNaN(date)) continue;
    const answers = q.answers || [];
    const answerById = new Map<string, typeof answers[number]>();
    for (const a of answers) answerById.set(a.questionId, a);
    for (const question of q.questions || []) {
      const a = answerById.get(question.id);
      if (!a) continue;
      const attempted = a.selectedAnswer != null;
      flat.push({
        topic: question.topic || '',
        subject: question.subject || '',
        difficulty: question.difficulty || '',
        isCorrect: attempted && a.selectedAnswer === question.correctAnswer,
        attempted,
        timeTaken: a.timeTaken || 0,
        date,
      });
    }
  }
  flat.sort((a, b) => a.date - b.date);
  return flat;
}

interface SmartInsightsProps {
  stats: Stats;
  allQuizzes: QuizResult[];
  allResults: QuizResult[];
  examFilter: ExamType | 'ALL';
  fallbackExam: ExamType;
  onPracticeTopic: (subject: string, topic: string) => void;
  onViewTopicBreakdown: () => void;
}

export default function SmartInsights({
  stats,
  allQuizzes,
  allResults,
  examFilter,
  fallbackExam,
  onPracticeTopic,
  onViewTopicBreakdown,
}: SmartInsightsProps) {
  const primaryExam = useMemo<ExamType>(() => {
    if (examFilter !== 'ALL') return examFilter;
    const examCounts = new Map<ExamType, number>();
    for (const q of allQuizzes) {
      const e = q.config?.exam;
      if (e) examCounts.set(e, (examCounts.get(e) || 0) + 1);
    }
    const top = Array.from(examCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
    return top || fallbackExam;
  }, [examFilter, allQuizzes, fallbackExam]);

  const primaryExamSlug = examTypeToSlug(primaryExam);

  const insights = useMemo<Insight[]>(() => {
    if (stats.totalAttempted < MIN_ATTEMPTS_TO_SHOW) return [];

    const flat = buildFlatRecords(allQuizzes);
    const out: Insight[] = [];

    // ── Rule 1: weak subject (< 50%) with enough volume ──
    if (stats.weakSubject && stats.weakSubject.accuracy < 50 && stats.weakSubject.attempted >= 10) {
      out.push({
        id: 'weak-subject',
        priority: 100,
        severity: 'critical',
        category: 'weakness',
        scope: { subject: stats.weakSubject.name },
        Icon: Target,
        message: (
          <>
            Focus on <strong>{stats.weakSubject.name}</strong> — you&apos;re at{' '}
            <span className="tabular-nums">{stats.weakSubject.accuracy}%</span> with{' '}
            <span className="tabular-nums">{stats.weakSubject.attempted}</span> attempts. Try a topic-wise quiz here next.
          </>
        ),
        action: {
          kind: 'navigate',
          label: 'Topic PYQs',
          to: `/exams/${primaryExamSlug}/pyq-topic-wise`,
        },
      });
    }

    // ── Rule 2: high overall accuracy → push for harder content ──
    if (stats.accuracy >= 70 && stats.totalAttempted >= 50) {
      out.push({
        id: 'push-harder',
        priority: 50,
        severity: 'info',
        category: 'strength',
        Icon: TrendingUp,
        message: (
          <>
            You&apos;re scoring above 70% overall. Time to add <strong>harder mocks</strong> to push your ceiling.
          </>
        ),
        action: {
          kind: 'navigate',
          label: 'Full Mocks',
          to: `/exams/${primaryExamSlug}/full-mocks`,
        },
      });
    }

    // ── Rule 3: dead time > 30% of total time spent ──
    const totalTime = allQuizzes.reduce((sum, q) => sum + (q.totalTime || 0), 0);
    if (stats.deadTimeSeconds > 0 && totalTime > 0) {
      const pct = Math.round((stats.deadTimeSeconds / totalTime) * 100);
      if (pct >= 30) {
        out.push({
          id: 'dead-time',
          priority: 80,
          severity: 'warning',
          category: 'behaviour',
          Icon: Clock,
          message: (
            <>
              About <span className="tabular-nums">{pct}%</span> of your quiz time is spent on questions you got wrong or skipped. Try <strong>flagging instead of guessing</strong> when stuck.
            </>
          ),
          action: {
            kind: 'navigate',
            label: 'Slow Qs',
            to: '/mistakes?tab=slow',
          },
        });
      }
    }

    // ── Rule 4: a topic trending down — recent window vs the window *before* it ──
    {
      const byTopic = new Map<string, FlatRecord[]>();
      for (const r of flat) {
        if (!r.topic || !r.attempted) continue;
        const arr = byTopic.get(r.topic) || [];
        arr.push(r);
        byTopic.set(r.topic, arr);
      }
      const WINDOW = 8;
      const MIN_DELTA = -15;
      let worst: { topic: string; subject: string; before: number; after: number; delta: number } | null = null;
      for (const [topic, records] of byTopic.entries()) {
        if (records.length < 2 * WINDOW) continue;
        const prior = records.slice(-2 * WINDOW, -WINDOW);
        const recent = records.slice(-WINDOW);
        const before = (prior.filter(x => x.isCorrect).length / WINDOW) * 100;
        const after = (recent.filter(x => x.isCorrect).length / WINDOW) * 100;
        const delta = after - before;
        if (delta <= MIN_DELTA && (!worst || delta < worst.delta)) {
          worst = {
            topic,
            subject: records[records.length - 1].subject,
            before: Math.round(before),
            after: Math.round(after),
            delta: Math.round(delta),
          };
        }
      }
      if (worst) {
        out.push({
          id: 'declining-topic',
          priority: 90,
          severity: 'warning',
          category: 'trend',
          scope: { subject: worst.subject || undefined, topic: worst.topic },
          Icon: TrendingDown,
          message: (
            <>
              Your accuracy on <strong>{worst.topic}</strong> dropped from{' '}
              <span className="tabular-nums">{worst.before}%</span> to{' '}
              <span className="tabular-nums">{worst.after}%</span> recently. Worth a quick revision.
            </>
          ),
          action: worst.subject
            ? { kind: 'practice-topic', label: 'Revise', subject: worst.subject, topic: worst.topic }
            : undefined,
        });
      }
    }

    // ── Rule 5: one mode dominates volume — suggest mixing ──
    if (allQuizzes.length >= 10) {
      const modeCounts = new Map<string, number>();
      for (const q of allQuizzes) {
        const m = q.config?.mode || 'other';
        const key = m === 'full-length-dynamic' ? 'full-length' : m;
        modeCounts.set(key, (modeCounts.get(key) || 0) + 1);
      }
      const sorted = Array.from(modeCounts.entries()).sort((a, b) => b[1] - a[1]);
      if (sorted.length >= 2) {
        const [topMode, topCount] = sorted[0];
        const otherTotal = sorted.slice(1).reduce((sum, [, n]) => sum + n, 0);
        if (topCount >= 3 * Math.max(otherTotal, 1) && otherTotal >= 1) {
          const leastUsed = sorted[sorted.length - 1][0];
          out.push({
            id: 'mode-mix',
            priority: 30,
            severity: 'info',
            category: 'coverage',
            Icon: Shuffle,
            message: (
              <>
                You&apos;ve taken <span className="tabular-nums">{topCount}</span>{' '}
                <strong>{topMode}</strong> quizzes vs <span className="tabular-nums">{otherTotal}</span> others. Mix in a{' '}
                <strong>{leastUsed}</strong> quiz to round out your prep.
              </>
            ),
            action: {
              kind: 'navigate',
              label: 'Explore Modes',
              to: `/exams/${primaryExamSlug}`,
            },
          });
        }
      }
    }

    // ── Rule 6: hard avg time > 2× easy avg time ──
    {
      const byDiff = new Map<string, { sum: number; n: number }>();
      for (const r of flat) {
        if (!r.attempted || r.timeTaken <= 0) continue;
        const e = byDiff.get(r.difficulty) || { sum: 0, n: 0 };
        e.sum += r.timeTaken;
        e.n++;
        byDiff.set(r.difficulty, e);
      }
      const easyAvg = byDiff.get('easy') && byDiff.get('easy')!.n > 0
        ? byDiff.get('easy')!.sum / byDiff.get('easy')!.n
        : null;
      const hardAvg = byDiff.get('hard') && byDiff.get('hard')!.n > 0
        ? byDiff.get('hard')!.sum / byDiff.get('hard')!.n
        : null;
      if (easyAvg && hardAvg && hardAvg / easyAvg >= 2) {
        const ratio = (hardAvg / easyAvg).toFixed(1);
        out.push({
          id: 'time-gap',
          priority: 40,
          severity: 'info',
          category: 'behaviour',
          Icon: Clock,
          message: (
            <>
              You spend <strong className="tabular-nums">{ratio}× longer</strong> on hard questions than easy. Practice{' '}
              <strong>timed sections</strong> to build endurance.
            </>
          ),
          action: {
            kind: 'navigate',
            label: 'Timed Mocks',
            to: `/exams/${primaryExamSlug}/topic-wise-mocks`,
          },
        });
      }
    }

    // ── Rule 7: a subject mastered (≥80% accuracy with ≥20 attempts) ──
    {
      const mastered = stats.subjectStats.find(s => s.accuracy >= 80 && s.attempted >= 20);
      if (mastered) {
        out.push({
          id: 'mastered-subject',
          priority: 20,
          severity: 'success',
          category: 'strength',
          scope: { subject: mastered.name },
          Icon: Award,
          message: (
            <>
              You&apos;ve mastered <strong>{mastered.name}</strong> (
              <span className="tabular-nums">{mastered.accuracy}%</span>). Lock it in and shift focus elsewhere.
            </>
          ),
        });
      }
    }

    // ── Rule 8: last 5 quizzes' avg ≥ overall avg + 10 → on a streak ──
    {
      const sortedByDate = [...allQuizzes]
        .filter(q => q.date)
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      if (sortedByDate.length >= 10) {
        const last5 = sortedByDate.slice(-5);
        const last5Avg = last5.reduce((sum, q) => sum + (q.accuracy || 0), 0) / 5;
        const delta = Math.round(last5Avg - stats.accuracy);
        if (delta >= 10) {
          out.push({
            id: 'on-streak',
            priority: 60,
            severity: 'success',
            category: 'strength',
            Icon: Flame,
            message: (
              <>
                You&apos;re on a streak — your last 5 quizzes are{' '}
                <strong className="tabular-nums">{delta}% above</strong> your overall average. Keep going.
              </>
            ),
          });
        }
      }
    }

    // ── Rule 9: weakest topic (accuracy < 40%, ≥12 attempts) ──
    {
      const candidates = stats.topicStats.filter(t => t.attempted >= 12 && t.accuracy < 40);
      const worst = candidates
        .map(t => ({ t, score: wilsonUpper(approxCorrect(t.accuracy, t.attempted), t.attempted) }))
        .sort((a, b) => a.score - b.score)[0]?.t;
      if (worst) {
        const { subject, display } = splitName(worst.name);
        out.push({
          id: 'weak-topic',
          priority: 95,
          severity: 'critical',
          category: 'weakness',
          scope: { subject, topic: display },
          Icon: BookOpen,
          message: (
            <>
              <strong>{display}</strong> is your weakest topic —{' '}
              <span className="tabular-nums">{worst.accuracy}%</span> across{' '}
              <span className="tabular-nums">{worst.attempted}</span> attempts. Drill it with a topic-wise quiz.
            </>
          ),
          action: subject
            ? { kind: 'practice-topic', label: 'Practice', subject, topic: display }
            : undefined,
        });
      }
    }

    // ── Rule 10: weakest subtopic (accuracy < 40%, ≥8 attempts) ──
    {
      type SubtopicHit = { subject: string; topic: string; subtopic: string; accuracy: number; attempted: number; score: number };
      const hits: SubtopicHit[] = [];
      for (const subj of stats.hierarchicalStats) {
        for (const top of subj.topics) {
          for (const sub of top.subtopics) {
            if (sub.attempted < 8) continue;
            if (sub.accuracy >= 40) continue;
            if (!sub.name || sub.name === 'General') continue;
            hits.push({
              subject: subj.name,
              topic: top.name,
              subtopic: sub.name,
              accuracy: sub.accuracy,
              attempted: sub.attempted,
              score: wilsonUpper(approxCorrect(sub.accuracy, sub.attempted), sub.attempted),
            });
          }
        }
      }
      const worst = hits.sort((a, b) => a.score - b.score)[0];
      if (worst) {
        out.push({
          id: 'weak-subtopic',
          priority: 92,
          severity: 'critical',
          category: 'weakness',
          scope: { subject: worst.subject, topic: worst.topic, subtopic: worst.subtopic },
          Icon: Layers,
          message: (
            <>
              Within {worst.topic}, the subtopic <strong>{worst.subtopic}</strong> is at{' '}
              <span className="tabular-nums">{worst.accuracy}%</span> (
              <span className="tabular-nums">{worst.attempted}</span> attempts). Targeted practice here will move the needle.
            </>
          ),
          action: {
            kind: 'practice-topic',
            label: 'Practice',
            subject: worst.subject,
            topic: worst.topic,
          },
        });
      }
    }

    // ── Rule 11: high-volume but mediocre topic (50–65% with ≥15 attempts) ──
    {
      const stuck = stats.topicStats.filter(t => t.attempted >= 15 && t.accuracy >= 50 && t.accuracy < 65);
      const top = stuck.sort((a, b) => b.attempted - a.attempted)[0];
      if (top) {
        const { subject, display } = splitName(top.name);
        out.push({
          id: 'plateau-topic',
          priority: 70,
          severity: 'warning',
          category: 'weakness',
          scope: { subject, topic: display },
          Icon: CircleDot,
          message: (
            <>
              You&apos;ve put in <span className="tabular-nums">{top.attempted}</span> attempts on{' '}
              <strong>{display}</strong> but accuracy is stuck at{' '}
              <span className="tabular-nums">{top.accuracy}%</span>. Try reviewing wrong answers before practicing more.
            </>
          ),
          action: {
            kind: 'navigate',
            label: 'Revision Vault',
            to: '/mistakes?tab=wrong',
          },
        });
      }
    }

    // ── Rule 12: difficulty cliff — hard accuracy is ≥30% lower than easy ──
    {
      const byDiffAcc = new Map<string, { correct: number; attempted: number }>();
      for (const r of flat) {
        if (!r.attempted || !r.difficulty) continue;
        const e = byDiffAcc.get(r.difficulty) || { correct: 0, attempted: 0 };
        e.attempted++;
        if (r.isCorrect) e.correct++;
        byDiffAcc.set(r.difficulty, e);
      }
      const easy = byDiffAcc.get('easy');
      const hard = byDiffAcc.get('hard');
      if (easy && easy.attempted >= 10 && hard && hard.attempted >= 10) {
        const easyAcc = (easy.correct / easy.attempted) * 100;
        const hardAcc = (hard.correct / hard.attempted) * 100;
        const gap = Math.round(easyAcc - hardAcc);
        if (gap >= 30) {
          out.push({
            id: 'difficulty-cliff',
            priority: 75,
            severity: 'warning',
            category: 'weakness',
            Icon: Mountain,
            message: (
              <>
                Big skill cliff — you score <span className="tabular-nums">{Math.round(easyAcc)}%</span> on easy questions but only{' '}
                <span className="tabular-nums">{Math.round(hardAcc)}%</span> on hard. Bridge it with{' '}
                <strong>medium-difficulty drills</strong>.
              </>
            ),
            action: {
              kind: 'navigate',
              label: 'Start Drill',
              to: `/exams/${primaryExamSlug}/topic-wise-mocks`,
            },
          });
        }
      }
    }

    // ── Rule 13: an expected subject (for the user's primary exam) hasn't been attempted ──
    {
      const SUBJECTS_FOR_EXAM: Record<string, string[]> = {
        CDS:   ['English', 'General Knowledge', 'Elementary Mathematics'],
        NDA:   ['Mathematics', 'GAT'],
        AFCAT: ['English', 'General Knowledge', 'Mathematics', 'Reasoning'],
        CAPF:  ['General Ability & Intelligence'],
      };
      const expected = SUBJECTS_FOR_EXAM[primaryExam] ?? null;
      if (expected) {
        const norm = (s: string) => s.toLowerCase().trim();
        const attemptedNorm = new Set(stats.subjectStats.map(s => norm(s.name)));
        const missing = expected.filter(s => !attemptedNorm.has(norm(s)));
        if (missing.length > 0 && allQuizzes.length >= 5) {
          out.push({
            id: 'untouched-subject',
            priority: 65,
            severity: 'warning',
            category: 'coverage',
            scope: { subject: missing[0] },
            Icon: Target,
            message: (
              <>
                You haven&apos;t attempted <strong>{missing[0]}</strong> yet — a core subject for {primaryExam}. Don&apos;t leave gaps before exam day.
              </>
            ),
            action: {
              kind: 'navigate',
              label: 'Start Subject',
              to: `/exams/${primaryExamSlug}/pyq-topic-wise`,
            },
          });
        }
      }
    }

    // ── Rule 14: rust — a previously strong topic hasn't been practiced in 14+ days ──
    {
      const FOURTEEN_DAYS = 14 * 24 * 60 * 60 * 1000;
      const cutoff = Date.now() - FOURTEEN_DAYS;
      const byTopic = new Map<string, FlatRecord[]>();
      for (const r of flat) {
        if (!r.topic || !r.attempted) continue;
        const arr = byTopic.get(r.topic) || [];
        arr.push(r);
        byTopic.set(r.topic, arr);
      }
      let rusty: { topic: string; subject: string; days: number; lastAcc: number } | null = null;
      for (const [topic, records] of byTopic.entries()) {
        if (records.length < 5) continue;
        const lastDate = records[records.length - 1].date;
        if (lastDate >= cutoff) continue;
        const last5 = records.slice(-5);
        const lastAcc = (last5.filter(r => r.isCorrect).length / 5) * 100;
        if (lastAcc < 70) continue;
        const days = Math.floor((Date.now() - lastDate) / (24 * 60 * 60 * 1000));
        if (!rusty || days > rusty.days) {
          rusty = {
            topic,
            subject: records[records.length - 1].subject,
            days,
            lastAcc: Math.round(lastAcc),
          };
        }
      }
      if (rusty) {
        out.push({
          id: 'rust',
          priority: 45,
          severity: 'info',
          category: 'trend',
          scope: { subject: rusty.subject || undefined, topic: rusty.topic },
          Icon: Snowflake,
          message: (
            <>
              <strong>{rusty.topic}</strong> hasn&apos;t been practiced in{' '}
              <span className="tabular-nums">{rusty.days}</span> days, but you were at{' '}
              <span className="tabular-nums">{rusty.lastAcc}%</span> on it. A quick refresher will keep it sharp.
            </>
          ),
          action: rusty.subject
            ? { kind: 'practice-topic', label: 'Refresher', subject: rusty.subject, topic: rusty.topic }
            : undefined,
        });
      }
    }

    // ── Rule 15: high aggregate skip-rate (≥30% across all attempts to date) ──
    {
      let totalQs = 0;
      let totalSkipped = 0;
      for (const r of flat) {
        totalQs++;
        if (!r.attempted) totalSkipped++;
      }
      if (totalQs >= 50) {
        const skipRate = totalSkipped / totalQs;
        if (skipRate >= 0.3) {
          const pct = Math.round(skipRate * 100);
          out.push({
            id: 'high-skip-rate',
            priority: 78,
            severity: 'warning',
            category: 'behaviour',
            Icon: SkipForward,
            message: (
              <>
                You&apos;re skipping <strong className="tabular-nums">{pct}%</strong> of questions overall. With negative marking, an educated guess on familiar topics often beats a blank — only skip when you&apos;d be guessing blind.
              </>
            ),
            action: {
              kind: 'navigate',
              label: 'Skipped Qs',
              to: '/mistakes?tab=skipped',
            },
          });
        }
      }
    }

    // ── Rule 16: PYQ mastery floor — weak on past-year questions ──
    {
      let pyqAttempted = 0, pyqCorrect = 0;
      let otherAttempted = 0, otherCorrect = 0;
      for (const q of allQuizzes) {
        const isPyq = q.config?.mode === 'pyq';
        const answers = q.answers || [];
        const questions = q.questions || [];
        const byId = new Map<string, typeof answers[number]>();
        for (const a of answers) byId.set(a.questionId, a);
        for (const qu of questions) {
          const a = byId.get(qu.id);
          if (!a || a.selectedAnswer == null) continue;
          const correct = a.selectedAnswer === qu.correctAnswer;
          if (isPyq) {
            pyqAttempted++;
            if (correct) pyqCorrect++;
          } else {
            otherAttempted++;
            if (correct) otherCorrect++;
          }
        }
      }
      if (pyqAttempted >= 20 && otherAttempted >= 20) {
        const pyqAcc = Math.round((pyqCorrect / pyqAttempted) * 100);
        const otherAcc = Math.round((otherCorrect / otherAttempted) * 100);
        if (pyqAcc < 50 && pyqAcc < otherAcc - 5) {
          out.push({
            id: 'pyq-floor',
            priority: 98,
            severity: 'critical',
            category: 'weakness',
            scope: { mode: 'pyq' },
            Icon: FileText,
            message: (
              <>
                You&apos;re at <strong className="tabular-nums">{pyqAcc}%</strong> on past-year questions (
                <span className="tabular-nums">{pyqAttempted}</span> attempted) vs{' '}
                <span className="tabular-nums">{otherAcc}%</span> on your other practice. PYQs mirror the real exam closest — close that gap before exam day.
              </>
            ),
            action: {
              kind: 'navigate',
              label: 'Practice PYQs',
              to: `/exams/${primaryExamSlug}/pyq-year-wise`,
            },
          });
        }
      }
    }

    return selectInsights(out, TOP_N);
  }, [stats, allQuizzes, primaryExam, primaryExamSlug]);

  const lowestTopic = stats.weakTopic;

  const renderInsightAction = (action?: InsightAction) => {
    if (!action) return null;
    const baseClass =
      'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-border/70 bg-background/80 text-foreground hover:text-primary hover:border-primary/40 transition-colors whitespace-nowrap shrink-0 self-start sm:self-center ml-11 sm:ml-0';

    if (action.kind === 'practice-topic') {
      return (
        <button
          type="button"
          onClick={() => onPracticeTopic(action.subject, action.topic)}
          className={baseClass}
        >
          {action.label}
          <ArrowRight className="w-3 h-3" />
        </button>
      );
    }

    return (
      <Link to={action.to} className={baseClass}>
        {action.label}
        <ArrowRight className="w-3 h-3" />
      </Link>
    );
  };

  return (
    <section className="rounded-xl border border-border bg-card text-card-foreground p-4 sm:p-5">
      {/* Header */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 mb-4">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
          <h2 className="text-base sm:text-lg font-semibold text-foreground">What to focus on</h2>
        </div>
        <span className="text-[11px] text-muted-foreground tabular-nums">
          Based on {stats.totalAttempted.toLocaleString()} questions across {stats.totalQuizzes}{' '}
          {stats.totalQuizzes === 1 ? 'quiz' : 'quizzes'}
        </span>
      </div>

      {/* Part A: Conditional Coaching Signals (original SmartInsights style + inline actions) */}
      {stats.totalAttempted < MIN_ATTEMPTS_TO_SHOW ? (
        <div className="flex items-start gap-3 p-3 rounded-md bg-muted/30 border-l-4 border-l-indigo-500">
          <div className="shrink-0 w-8 h-8 rounded-md flex items-center justify-center bg-indigo-500/10">
            <Lightbulb className="w-4 h-4 text-indigo-500" />
          </div>
          <p className="text-sm text-foreground leading-relaxed pt-0.5">
            Attempt at least <span className="tabular-nums font-medium">{MIN_ATTEMPTS_TO_SHOW}</span> questions to unlock personalized weakness, pacing, and trend signals (currently at{' '}
            <span className="tabular-nums font-medium">{stats.totalAttempted}</span>).
          </p>
        </div>
      ) : insights.length === 0 ? (
        <div className="flex items-start gap-3 p-3 rounded-md bg-muted/30 border-l-4 border-l-indigo-500">
          <div className="shrink-0 w-8 h-8 rounded-md flex items-center justify-center bg-indigo-500/10">
            <Lightbulb className="w-4 h-4 text-indigo-500" />
          </div>
          <p className="text-sm text-foreground leading-relaxed pt-0.5">
            {lowestTopic ? (
              <>
                No major red flags yet — your early baseline is{' '}
                <strong className="tabular-nums">{stats.accuracy}%</strong>.{' '}
                <strong>{splitName(lowestTopic.name).display}</strong> (
                <span className="tabular-nums">{lowestTopic.accuracy}%</span> over{' '}
                <span className="tabular-nums">{lowestTopic.attempted}</span> Qs) is your lowest topic so far; take a few more quizzes to unlock deeper trend and weakness signals.
              </>
            ) : (
              <>
                No major red flags yet — your baseline accuracy is{' '}
                <strong className="tabular-nums">{stats.accuracy}%</strong>. Complete a few more quizzes across topics to unlock deeper weakness, speed, and trend signals.
              </>
            )}
          </p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {insights.map(ins => {
            const styles = SEVERITY_STYLES[ins.severity];
            return (
              <li
                key={ins.id}
                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 p-3 rounded-md bg-muted/30 border-l-4 ${styles.border}`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className={`shrink-0 w-8 h-8 rounded-md flex items-center justify-center ${styles.iconBg}`}>
                    <ins.Icon className={`w-4 h-4 ${styles.iconColor}`} />
                  </div>
                  <p className="text-sm text-foreground leading-relaxed pt-0.5">{ins.message}</p>
                </div>
                {renderInsightAction(ins.action)}
              </li>
            );
          })}
        </ul>
      )}

      {/* Part B: Priority Topics to Drill + 1-Click Multi-Topic Drill Launcher */}
      <div className="mt-5 pt-4 border-t border-border/60">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h3 className="text-sm font-semibold text-foreground">Lowest-Accuracy Topics</h3>
            <span className="text-xs text-muted-foreground">Min. 3 attempts</span>
          </div>
          <button
            type="button"
            onClick={onViewTopicBreakdown}
            className="text-xs font-medium text-primary hover:underline whitespace-nowrap"
          >
            Full topic breakdown
          </button>
        </div>

        {stats.weakest5Topics.length === 0 ? (
          <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              Attempt at least 3 questions in a topic to rank weak spots and unlock 1-click drills.
            </p>
            <Button asChild size="sm" variant="outline" className="h-8 text-xs whitespace-nowrap self-start sm:self-auto">
              <Link to="/exams">Explore Practice Topics</Link>
            </Button>
          </div>
        ) : (
          <>
            <ul className="divide-y divide-border/60">
              {stats.weakest5Topics.map((item) => {
                const [rawSubject, rawTopic] = item.fullName.includes(' — ')
                  ? item.fullName.split(' — ')
                  : ['', item.name];
                const topicLabel = rawTopic || item.name;
                const subjectLabel = rawSubject || '';
                const tier = getPerformanceTier(item.accuracy);

                return (
                  <li
                    key={item.fullName}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                        <div className="min-w-0">
                          <span className="text-sm font-medium text-foreground">
                            {topicLabel}
                          </span>
                          {subjectLabel && (
                            <span className="text-xs text-muted-foreground">
                              {' '}· {subjectLabel}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-xs tabular-nums shrink-0">
                          <span className="text-muted-foreground">
                            {item.correct}/{item.attempted}
                          </span>
                          <span className={`font-semibold ${TIER_CLASSES[tier]}`}>
                            {item.accuracy}%
                          </span>
                        </div>
                      </div>
                      <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${TIER_BAR_CLASSES[tier]}`}
                          style={{ width: `${Math.max(0, Math.min(100, item.accuracy))}%` }}
                        />
                      </div>
                    </div>

                    {subjectLabel && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => onPracticeTopic(subjectLabel, topicLabel)}
                        className="h-8 px-3 text-xs gap-1 whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        Practice
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>

            <WeakTopicDrillFooter
              exam={examFilter === 'ALL' ? undefined : examFilter}
              fallbackExam={fallbackExam}
              subjectFilter="ALL"
              weakTopics={stats.weakest5Topics}
              results={allResults}
            />
          </>
        )}
      </div>
    </section>
  );
}
