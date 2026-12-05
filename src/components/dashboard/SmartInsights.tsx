import { useMemo } from 'react';
import {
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
import type { QuizResult } from '@/types/exam';
import type { getDashboardStats } from '@/lib/quiz-utils';

type Stats = Awaited<ReturnType<typeof getDashboardStats>>;

type Severity = 'critical' | 'warning' | 'info' | 'success';

// Category drives the diversity logic in selectInsights() — see CATEGORY_CAP.
// It is about *what kind* of signal an insight is, independent of severity.
type Category = 'weakness' | 'trend' | 'behaviour' | 'strength' | 'coverage';

// Scope = the entities an insight is "about". Used to suppress near-duplicate
// cards that are really the same finding sliced at subject / topic / subtopic
// granularity (e.g. "GK is weak" + "Defence is weak" + "Indian Defence is weak"
// when those are nested and computed from the same small pool of questions).
type Scope = { subject?: string; topic?: string; subtopic?: string; mode?: string };

type Insight = {
  id: string;
  priority: number; // higher = shown earlier
  severity: Severity;
  category: Category;
  scope?: Scope;
  Icon: typeof Target;
  // Pre-rendered React children. Bolded keywords use <strong>.
  message: React.ReactNode;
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

export default function SmartInsights({
  stats,
  allQuizzes,
}: {
  stats: Stats;
  allQuizzes: QuizResult[];
}) {
  const insights = useMemo<Insight[]>(() => {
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
            Focus on <strong>{stats.weakSubject.name}</strong> — you're at {stats.weakSubject.accuracy}% with {stats.weakSubject.attempted} attempts. Try a topic-wise quiz here next.
          </>
        ),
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
            You're scoring above 70% overall. Time to add <strong>harder mocks</strong> to push your ceiling.
          </>
        ),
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
              About {pct}% of your quiz time is spent on questions you got wrong or skipped. Try <strong>flagging instead of guessing</strong> when stuck.
            </>
          ),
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
      // Compare the most recent WINDOW against the WINDOW immediately preceding
      // it — NOT against the first attempts ever. Anchoring "before" to the
      // dawn of the user's history froze this insight: it never moved as new
      // questions arrived, which is why the panel felt static. Requiring two
      // full, non-overlapping windows also removes the slice-overlap bug at
      // length 15 (slice(0,8) and slice(-8) shared a record).
      const WINDOW = 8;
      const MIN_DELTA = -15;
      let worst: { topic: string; before: number; after: number; delta: number } | null = null;
      for (const [topic, records] of byTopic.entries()) {
        if (records.length < 2 * WINDOW) continue;
        const prior = records.slice(-2 * WINDOW, -WINDOW);
        const recent = records.slice(-WINDOW);
        const before = (prior.filter(x => x.isCorrect).length / WINDOW) * 100;
        const after = (recent.filter(x => x.isCorrect).length / WINDOW) * 100;
        const delta = after - before;
        if (delta <= MIN_DELTA && (!worst || delta < worst.delta)) {
          worst = { topic, before: Math.round(before), after: Math.round(after), delta: Math.round(delta) };
        }
      }
      if (worst) {
        out.push({
          id: 'declining-topic',
          priority: 90,
          severity: 'warning',
          category: 'trend',
          scope: { topic: worst.topic },
          Icon: TrendingDown,
          message: (
            <>
              Your accuracy on <strong>{worst.topic}</strong> dropped from {worst.before}% to {worst.after}% recently. Worth a quick revision.
            </>
          ),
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
                You've taken {topCount} <strong>{topMode}</strong> quizzes vs {otherTotal} others. Mix in a <strong>{leastUsed}</strong> quiz to round out your prep.
              </>
            ),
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
              You spend <strong>{ratio}× longer</strong> on hard questions than easy. Practice <strong>timed sections</strong> to build endurance.
            </>
          ),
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
              You've mastered <strong>{mastered.name}</strong> ({mastered.accuracy}%). Lock it in and shift focus elsewhere.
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
                You're on a streak — your last 5 quizzes are <strong>{delta}% above</strong> your overall average. Keep going.
              </>
            ),
          });
        }
      }
    }

    // ── Rule 9: weakest topic (accuracy < 40%, ≥12 attempts) ──
    // Raised from ≥5 → ≥12, and ranked by Wilson upper bound (most *confidently*
    // weak) rather than raw accuracy, so a tiny unlucky slice can't grab the
    // top critical slot.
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
              <strong>{display}</strong> is your weakest topic — {worst.accuracy}% across {worst.attempted} attempts. Drill it with a topic-wise quiz.
            </>
          ),
        });
      }
    }

    // ── Rule 10: weakest subtopic (accuracy < 40%, ≥8 attempts) ──
    // Raised from ≥3 → ≥8 (3 attempts is a coin-flip), and picked by Wilson
    // upper bound across all qualifying subtopics.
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
              Within {worst.topic}, the subtopic <strong>{worst.subtopic}</strong> is at {worst.accuracy}% ({worst.attempted} attempts). Targeted practice here will move the needle.
            </>
          ),
        });
      }
    }

    // ── Rule 11: high-volume but mediocre topic (50–65% with ≥15 attempts) ──
    {
      const stuck = stats.topicStats.filter(t => t.attempted >= 15 && t.accuracy >= 50 && t.accuracy < 65);
      // Pick the one with the most attempts — most "sunk practice" without payoff.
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
              You've put in {top.attempted} attempts on <strong>{display}</strong> but accuracy is stuck at {top.accuracy}%. Try reviewing wrong answers before practicing more.
            </>
          ),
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
                Big skill cliff — you score {Math.round(easyAcc)}% on easy questions but only {Math.round(hardAcc)}% on hard. Bridge it with <strong>medium-difficulty drills</strong>.
              </>
            ),
          });
        }
      }
    }

    // ── Rule 13: an expected subject (for the user's primary exam) hasn't been attempted ──
    {
      // NOTE: align these subject labels with whatever your question bank
      // actually tags. A mismatch just means the rule never fires (safe) —
      // it won't produce a wrong card. CAPF added per the user's exam set;
      // CAPF AC Paper I is "General Ability & Intelligence".
      const SUBJECTS_FOR_EXAM: Record<string, string[]> = {
        CDS:   ['English', 'General Knowledge', 'Elementary Mathematics'],
        NDA:   ['Mathematics', 'GAT'],
        AFCAT: ['English', 'General Knowledge', 'Mathematics', 'Reasoning'],
        CAPF:  ['General Ability & Intelligence'],
      };
      // Determine the user's primary exam: most-attempted exam in their history.
      const examCounts = new Map<string, number>();
      for (const q of allQuizzes) {
        const e = (q.config?.exam || '').toUpperCase();
        if (e) examCounts.set(e, (examCounts.get(e) || 0) + 1);
      }
      const primaryExam = Array.from(examCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
      const expected = primaryExam ? SUBJECTS_FOR_EXAM[primaryExam] : null;
      if (primaryExam && expected) {
        // Case-insensitive, whitespace-trimmed match. Subject names drift
        // ("Maths"/"Mathematics", "GK"/"General Knowledge"), and a strict
        // equality check silently misses obvious matches.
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
                You haven't attempted <strong>{missing[0]}</strong> yet — a core subject for {primaryExam}. Don't leave gaps before exam day.
              </>
            ),
          });
        }
      }
    }

    // ── Rule 14: rust — a previously strong topic hasn't been practiced in 14+ days ──
    {
      const FOURTEEN_DAYS = 14 * 24 * 60 * 60 * 1000;
      const cutoff = Date.now() - FOURTEEN_DAYS;
      // For each topic, find last-attempt date and accuracy on the most recent 5 records.
      const byTopic = new Map<string, FlatRecord[]>();
      for (const r of flat) {
        if (!r.topic || !r.attempted) continue;
        const arr = byTopic.get(r.topic) || [];
        arr.push(r);
        byTopic.set(r.topic, arr);
      }
      let rusty: { topic: string; days: number; lastAcc: number } | null = null;
      for (const [topic, records] of byTopic.entries()) {
        if (records.length < 5) continue;
        // Records are already chronological from buildFlatRecords.
        const lastDate = records[records.length - 1].date;
        if (lastDate >= cutoff) continue;
        const last5 = records.slice(-5);
        const lastAcc = (last5.filter(r => r.isCorrect).length / 5) * 100;
        if (lastAcc < 70) continue; // only flag rust on previously-strong topics
        const days = Math.floor((Date.now() - lastDate) / (24 * 60 * 60 * 1000));
        // Keep the topic that's been rusting the longest among strong ones.
        if (!rusty || days > rusty.days) {
          rusty = { topic, days, lastAcc: Math.round(lastAcc) };
        }
      }
      if (rusty) {
        out.push({
          id: 'rust',
          priority: 45,
          severity: 'info',
          category: 'trend',
          scope: { topic: rusty.topic },
          Icon: Snowflake,
          message: (
            <>
              <strong>{rusty.topic}</strong> hasn't been practiced in {rusty.days} days, but you were at {rusty.lastAcc}% on it. A quick refresher will keep it sharp.
            </>
          ),
        });
      }
    }

    // ── Rule 15: high aggregate skip-rate (≥30% across all attempts to date) ──
    // Defence exams have negative marking, so habitual skipping costs marks
    // when an educated guess would have done better. Aggregate signal — the
    // per-attempt Result page rule catches single quizzes, this catches the
    // habit across the user's whole history.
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
                You're skipping <strong>{pct}%</strong> of questions overall. With negative marking, an educated guess on familiar topics often beats a blank — only skip when you'd be guessing blind.
              </>
            ),
          });
        }
      }
    }

    // ── Rule 16: PYQ mastery floor — weak on past-year questions ──
    // PYQs are the gold standard for defence prep. Only fire when there's a
    // non-PYQ baseline to contrast against AND PYQ accuracy is materially
    // worse — otherwise (e.g. a user who has done nothing *but* PYQs) this
    // just restates the weak-subject card on the same questions, and the
    // "prioritise PYQs over other modes" advice is incoherent.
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
                You're at <strong>{pyqAcc}%</strong> on past-year questions ({pyqAttempted} attempted) vs {otherAcc}% on your other practice. PYQs mirror the real exam closest — close that gap before exam day.
              </>
            ),
          });
        }
      }
    }

    return selectInsights(out, TOP_N);
  }, [stats, allQuizzes]);

  // Onboarding state for users with too little data
  if (stats.totalAttempted < MIN_ATTEMPTS_TO_SHOW) {
    return (
      <div className="bg-card text-card-foreground p-4 sm:p-6 rounded-xl shadow-sm border border-border">
        <div className="flex items-baseline gap-2 mb-3">
          <Lightbulb className="w-4 h-4 text-amber-500" />
          <h2 className="text-lg font-semibold text-foreground">What to focus on</h2>
        </div>
        <p className="text-sm text-muted-foreground py-6 text-center">
          Take more quizzes to unlock personalized insights. We need at least {MIN_ATTEMPTS_TO_SHOW} attempted questions to start spotting patterns.
        </p>
      </div>
    );
  }

  // No high-threshold rule fired yet — keep the section visible with a clear baseline summary
  if (insights.length === 0) {
    const lowestTopic = stats.weakTopic;
    return (
      <div className="bg-card text-card-foreground p-4 sm:p-6 rounded-xl shadow-sm border border-border">
        <div className="flex items-baseline justify-between gap-3 mb-3 flex-wrap">
          <div className="flex items-baseline gap-2">
            <Sparkles className="w-4 h-4 text-amber-500" />
            <h2 className="text-lg font-semibold text-foreground">What to focus on</h2>
          </div>
          <span className="text-[11px] text-muted-foreground">
            Based on {stats.totalAttempted.toLocaleString()} questions across {stats.totalQuizzes}{' '}
            {stats.totalQuizzes === 1 ? 'quiz' : 'quizzes'}
          </span>
        </div>
        <div className="flex items-start gap-3 p-3 rounded-md bg-muted/30 border-l-4 border-l-indigo-500">
          <div className="shrink-0 w-8 h-8 rounded-md flex items-center justify-center bg-indigo-500/10">
            <Lightbulb className="w-4 h-4 text-indigo-500" />
          </div>
          <p className="text-sm text-foreground leading-relaxed pt-1">
            {lowestTopic ? (
              <>
                No major red flags yet — your early baseline is <strong>{stats.accuracy}%</strong>.{' '}
                <strong>{splitName(lowestTopic.name).display}</strong> ({lowestTopic.accuracy}% over {lowestTopic.attempted} Qs) is your lowest topic so far; take a few more quizzes to unlock deeper trend and weakness insights.
              </>
            ) : (
              <>
                No major red flags yet — your baseline accuracy is <strong>{stats.accuracy}%</strong>. Complete a few more quizzes across topics to unlock deeper weakness, speed, and trend insights.
              </>
            )}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-card text-card-foreground p-4 sm:p-6 rounded-xl shadow-sm border border-border">
      <div className="flex items-baseline justify-between gap-3 mb-4 flex-wrap">
        <div className="flex items-baseline gap-2">
          <Sparkles className="w-4 h-4 text-amber-500" />
          <h2 className="text-lg font-semibold text-foreground">What to focus on</h2>
        </div>
        <span className="text-[11px] text-muted-foreground">Based on {stats.totalAttempted.toLocaleString()} questions across {stats.totalQuizzes} {stats.totalQuizzes === 1 ? 'quiz' : 'quizzes'}</span>
      </div>

      <ul className="space-y-3">
        {insights.map(ins => {
          const styles = SEVERITY_STYLES[ins.severity];
          return (
            <li
              key={ins.id}
              className={`flex items-start gap-3 p-3 rounded-md bg-muted/30 border-l-4 ${styles.border}`}
            >
              <div className={`shrink-0 w-8 h-8 rounded-md flex items-center justify-center ${styles.iconBg}`}>
                <ins.Icon className={`w-4 h-4 ${styles.iconColor}`} />
              </div>
              <p className="text-sm text-foreground leading-relaxed pt-1">{ins.message}</p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
