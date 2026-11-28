import { useMemo } from 'react';
import { Target, Clock, SkipForward, Mountain, Zap, Award, Lightbulb, Sparkles, Minus, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { QuizResult } from '@/types/exam';
import { calculateNetScore } from '@/lib/quiz-utils';
import type { ExamType, Subject } from '@/types/exam';

type Severity = 'critical' | 'warning' | 'info' | 'success';

// `priority` drives which items survive the top-4 cut (higher = kept first).
// `category` lets selectFocusItems cap how many of one kind show, so the panel
// can't fill with three behaviour cards and drop a critical one. Terminal
// cards (clean-sweep, none-attempted, fallback) return early and never reach
// selection, so their category is irrelevant — left undefined.
type FocusCategory = 'content' | 'behaviour' | 'success';

type FocusItem = {
  id: string;
  priority: number;
  category?: FocusCategory;
  severity: Severity;
  Icon: LucideIcon;
  title: string;
  body: React.ReactNode;
  action?: { label: string; onClick: () => void };
};

const CATEGORY_CAP: Record<FocusCategory, number> = {
  content: 2,
  behaviour: 2,
  success: 1,
};

// Confidence-aware ranking for weak areas. Per-attempt groups are small (a quiz
// splits across many topics), so raw accuracy lets a 0/3 subtopic outrank a
// genuinely-weak 8/30 one. The Wilson upper bound folds sample size in — lower
// bound = more confidently weak — so the large reliable signal leads.
// (Same helper as SmartInsights; worth extracting both to lib/insights-math.ts.)
function wilsonUpper(correct: number, n: number, z = 1.96): number {
  if (n <= 0) return 100;
  const p = correct / n;
  const denom = 1 + (z * z) / n;
  const centre = p + (z * z) / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n);
  return ((centre + margin) / denom) * 100;
}

// Pick the top `limit` items by priority, respecting per-category caps. Falls
// back to relaxing the caps rather than showing fewer than `limit`.
function selectFocusItems(items: FocusItem[], limit = 4): FocusItem[] {
  const ranked = [...items].sort((a, b) => b.priority - a.priority);
  const chosen: FocusItem[] = [];
  const catCount = new Map<FocusCategory, number>();

  for (const it of ranked) {
    if (chosen.length >= limit) break;
    if (it.category) {
      const cap = CATEGORY_CAP[it.category];
      if ((catCount.get(it.category) ?? 0) >= cap) continue;
    }
    chosen.push(it);
    if (it.category) catCount.set(it.category, (catCount.get(it.category) ?? 0) + 1);
  }

  if (chosen.length < limit) {
    for (const it of ranked) {
      if (chosen.length >= limit) break;
      if (!chosen.includes(it)) chosen.push(it);
    }
  }

  return chosen.sort((a, b) => b.priority - a.priority).slice(0, limit);
}

const SEVERITY_STYLES: Record<Severity, { border: string; iconBg: string; iconColor: string }> = {
  critical: { border: 'border-l-rose-500',    iconBg: 'bg-rose-500/10',    iconColor: 'text-rose-500'    },
  warning:  { border: 'border-l-amber-500',   iconBg: 'bg-amber-500/10',   iconColor: 'text-amber-500'   },
  info:     { border: 'border-l-indigo-500',  iconBg: 'bg-indigo-500/10',  iconColor: 'text-indigo-500'  },
  success:  { border: 'border-l-emerald-500', iconBg: 'bg-emerald-500/10', iconColor: 'text-emerald-500' },
};

function formatDuration(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  if (m === 0) return `${s}s`;
  if (s === 0) return `${m}m`;
  return `${m}m ${s}s`;
}

type GroupAgg = { total: number; attempted: number; correct: number };
type DiffAgg = { attempted: number; correct: number };

type WeakArea = {
  level: 'subtopic' | 'topic' | 'subject';
  key: string;        // unique map key
  label: string;      // display label
  parentKey?: string; // for child→parent suppression
  agg: GroupAgg;
  acc: number;        // percent 0-100
};

const LARGE_QUIZ_THRESHOLD = 30;

export default function QuizFocusPanel({
  result,
  onFilterReview,
}: {
  result: QuizResult;
  onFilterReview?: (filter: 'incorrect' | 'unattempted') => void;
}) {
  const items = useMemo<FocusItem[]>(() => {
    const { questions, answers } = result;
    const total = questions.length;
    const subjectMap = new Map<string, GroupAgg>();
    const topicMap = new Map<string, GroupAgg>();      // key: `${subject}|${topic}`
    const subtopicMap = new Map<string, GroupAgg>();   // key: `${subject}|${topic}|${subtopic}`
    const topicParent = new Map<string, string>();     // topicKey → subjectKey
    const subtopicParent = new Map<string, string>();  // subtopicKey → topicKey
    const topicLabel = new Map<string, string>();      // topicKey → display label
    const diffMap = new Map<string, DiffAgg>();
    let attempted = 0;
    const slowWrong: { idx: number; t: number }[] = [];
    const rushedWrong: number[] = [];
    const skippedByTopic: string[] = []; // raw topic labels for skipped Qs

    const bump = (m: Map<string, GroupAgg>, k: string, isCorrect: boolean | null) => {
      const cur = m.get(k) ?? { total: 0, attempted: 0, correct: 0 };
      cur.total++;
      if (isCorrect !== null) {
        cur.attempted++;
        if (isCorrect) cur.correct++;
      }
      m.set(k, cur);
    };

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      const a = answers[i];
      const subject = q.subject || 'General';
      const topic = q.topic || 'General';
      const subtopic = (q.subtopic && q.subtopic !== 'General') ? q.subtopic : null;
      const diff = (q.difficulty || 'medium') as string;

      const subjectKey = subject;
      const topicKey = `${subject}|${topic}`;
      const subtopicKey = subtopic ? `${subject}|${topic}|${subtopic}` : null;

      topicParent.set(topicKey, subjectKey);
      topicLabel.set(topicKey, topic);
      if (subtopicKey) subtopicParent.set(subtopicKey, topicKey);

      const isAttempted = a.selectedAnswer !== null;
      const isCorrect = isAttempted ? (a.selectedAnswer === q.correctAnswer) : null;

      bump(subjectMap, subjectKey, isCorrect);
      bump(topicMap, topicKey, isCorrect);
      if (subtopicKey) bump(subtopicMap, subtopicKey, isCorrect);

      if (isAttempted) {
        attempted++;
        const dAgg = diffMap.get(diff) ?? { attempted: 0, correct: 0 };
        dAgg.attempted++;
        if (isCorrect) dAgg.correct++;
        diffMap.set(diff, dAgg);

        if (isCorrect === false) {
          if (a.timeTaken >= 90) slowWrong.push({ idx: i, t: a.timeTaken });
          if (a.timeTaken < 20) rushedWrong.push(i);
        }
      } else {
        skippedByTopic.push(topic);
      }
    }

    const out: FocusItem[] = [];
    const accuracy = attempted > 0 ? Math.round(((answers.reduce((acc, a, i) => acc + (a.selectedAnswer === questions[i].correctAnswer ? 1 : 0), 0)) / attempted) * 100) : 0;

    // Rule 6: Clean sweep — only short-circuit when there are also no skipped Qs.
    // If the user got 100% on what they attempted but left several blank, that's
    // not a clean sweep — Rule 3 (skipped) should still fire below.
    const skippedCount = total - attempted;
    if (attempted > 0 && accuracy === 100 && skippedCount === 0) {
      const big = attempted >= 10;
      out.push({
        id: 'clean-sweep',
        priority: 100,
        category: 'success',
        severity: 'success',
        Icon: Award,
        title: big ? 'Clean sweep' : 'Perfect on this set',
        body: big
          ? <>Every attempt correct. <strong>Step up to a harder mock</strong> to find your real ceiling.</>
          : <>Nice — perfect on a short set. Try a full-length mock to stress-test it.</>,
      });
      return out;
    }

    // If accuracy is 100% but some questions were skipped, push a tempered
    // success line first so the praise still lands — but do NOT short-circuit,
    // so the skipped-questions warning below can also surface.
    if (attempted > 0 && accuracy === 100 && skippedCount > 0) {
      out.push({
        id: 'perfect-on-attempted',
        priority: 88,
        category: 'success',
        severity: 'success',
        Icon: Award,
        title: 'Perfect on what you attempted',
        body: <><strong>{attempted}/{attempted}</strong> correct — but you left <strong>{skippedCount}</strong> {skippedCount === 1 ? 'question' : 'questions'} blank. Have a look at those before calling it a clean sweep.</>,
        action: onFilterReview ? { label: 'Show skipped', onClick: () => onFilterReview('unattempted') } : undefined,
      });
    }

    // Rule 0 fallback: 0 attempted
    if (attempted === 0) {
      out.push({
        id: 'none-attempted',
        priority: 100,
        severity: 'warning',
        Icon: SkipForward,
        title: 'You didn\'t attempt any questions',
        body: <>Re-attempt this set when you're ready. Educated guesses on familiar questions often beat blanks, but skip ones you'd be guessing blind on given the negative marking. Bookmark anything you want to revise.</>,
        action: onFilterReview ? { label: 'Show skipped', onClick: () => onFilterReview('unattempted') } : undefined,
      });
      return out;
    }

    // Rule 1: Weak areas — hierarchy roll-up across subject / topic / subtopic.
    // Threshold scales with the group's own size (not the whole quiz), so a
    // small subtopic of 4 Qs and a big subject of 60 Qs both qualify fairly.
    const minAttempts = (groupTotal: number) => Math.max(3, Math.ceil(groupTotal * 0.3));

    const collect = (
      m: Map<string, GroupAgg>,
      level: WeakArea['level'],
      labelOf: (key: string) => string,
      parentOf?: (key: string) => string | undefined,
    ): WeakArea[] => {
      const arr: WeakArea[] = [];
      m.forEach((agg, key) => {
        if (agg.attempted < minAttempts(agg.total)) return;
        const acc = (agg.correct / agg.attempted) * 100;
        arr.push({ level, key, label: labelOf(key), parentKey: parentOf?.(key), agg, acc });
      });
      return arr;
    };

    const subjectAreas = collect(subjectMap, 'subject', (k) => k);
    const topicAreas = collect(topicMap, 'topic', (k) => topicLabel.get(k) ?? k.split('|')[1], (k) => topicParent.get(k));
    const subtopicAreas = collect(subtopicMap, 'subtopic', (k) => k.split('|')[2] ?? k, (k) => subtopicParent.get(k));

    // Suppress levels that just restate the user's quiz filter. If they
    // filtered to one subject, "Math needs work" tells them nothing new —
    // drill straight to topic / subtopic findings.
    const subjectsInQuiz = subjectMap.size;
    const topicsInQuiz = topicMap.size;
    const userPickedOneSubject = subjectsInQuiz === 1;
    const userPickedOneTopic = topicsInQuiz === 1;

    // Hierarchy roll-up: if a child qualifies, suppress its parents from the
    // candidate list so we don't repeat the same finding at multiple levels.
    const suppressedParents = new Set<string>();
    [...subtopicAreas, ...topicAreas].forEach((a) => {
      if (a.parentKey) suppressedParents.add(a.parentKey);
    });

    let candidates: WeakArea[] = [
      ...subtopicAreas,
      ...(userPickedOneTopic ? [] : topicAreas.filter((a) => !suppressedParents.has(a.key))),
      ...(userPickedOneSubject ? [] : subjectAreas.filter((a) => !suppressedParents.has(a.key))),
    ];

    // Sort by Wilson upper bound ascending (most *confidently* weak first);
    // break ties by attempted desc. This stops a tiny 0/3 slice from leading
    // ahead of a larger, more reliably weak group. The acc<50 / acc<70 gates
    // below are unchanged — only the ordering within them is now confidence-aware.
    candidates.sort(
      (a, b) =>
        wilsonUpper(a.agg.correct, a.agg.attempted) - wilsonUpper(b.agg.correct, b.agg.attempted) ||
        b.agg.attempted - a.agg.attempted,
    );

    const weakAreas = candidates.filter((a) => a.acc < 50);
    const softAreas = weakAreas.length === 0 ? candidates.filter((a) => a.acc < 70) : [];
    const picked = (weakAreas.length > 0 ? weakAreas : softAreas).slice(0, 3);
    const isSoft = weakAreas.length === 0 && picked.length > 0;

    if (picked.length > 0) {
      const isLargeQuiz = total >= LARGE_QUIZ_THRESHOLD;
      const headlineTitle = isSoft ? 'Areas to revisit' : 'Weak areas to revisit';

      if (isLargeQuiz || picked.length > 1) {
        out.push({
          id: 'weak-areas',
          priority: isSoft ? 90 : 95,
          category: 'content',
          severity: isSoft ? 'warning' : 'critical',
          Icon: Target,
          title: headlineTitle,
          body: (
            <ul className="space-y-1 mt-1">
              {picked.map((a) => (
                <li key={a.key}>
                  <strong>{a.label}</strong>
                  {a.level !== 'subject' && <span className="opacity-70"> ({a.level})</span>}
                  {' — '}
                  {a.agg.correct}/{a.agg.attempted} ({Math.round(a.acc)}%)
                </li>
              ))}
            </ul>
          ),
          action: onFilterReview ? { label: 'Show in review', onClick: () => onFilterReview('incorrect') } : undefined,
        });
      } else {
        const a = picked[0];
        out.push({
          id: 'weak-area',
          priority: isSoft ? 90 : 95,
          category: 'content',
          severity: isSoft ? 'warning' : 'critical',
          Icon: Target,
          title: `${a.label} needs work`,
          body: <><strong>{a.agg.correct}/{a.agg.attempted}</strong> correct ({Math.round(a.acc)}%). Revisit this {a.level} before your next attempt.</>,
          action: onFilterReview ? { label: 'Show in review', onClick: () => onFilterReview('incorrect') } : undefined,
        });
      }
    }

    // Rule 2: Time wasters
    if (slowWrong.length >= 2) {
      const totalSlow = slowWrong.reduce((s, x) => s + x.t, 0);
      out.push({
        id: 'time-wasters',
        priority: 58,
        category: 'behaviour',
        severity: 'warning',
        Icon: Clock,
        title: 'Time spent on wrong answers',
        body: <>You spent <strong>{formatDuration(totalSlow)}</strong> on {slowWrong.length} wrong answers. Bookmark them and review to spot the trap patterns.</>,
        action: onFilterReview ? { label: 'Show in review', onClick: () => onFilterReview('incorrect') } : undefined,
      });
    }

    // Rule 3: Skipped questions
    // Scale with quiz size: fire when at least 20% of the quiz is skipped AND
    // at least 2 were skipped. A flat >=3 over-fires on long mocks (3 of 150
    // is nothing) and under-fires on short drills (2 of 5 is 40% blank).
    const skipFraction = total > 0 ? skippedByTopic.length / total : 0;
    if (skippedByTopic.length >= 2 && skipFraction >= 0.2) {
      let strongHint: string | null = null;
      const topicCount = new Map<string, number>();
      skippedByTopic.forEach(t => topicCount.set(t, (topicCount.get(t) ?? 0) + 1));
      topicCount.forEach((count, topicName) => {
        if (count < 2) return;
        // Find any topicMap entry whose label matches (keys are `${subject}|${topic}`).
        for (const [key, agg] of topicMap.entries()) {
          if ((topicLabel.get(key) ?? key.split('|')[1]) !== topicName) continue;
          if (agg.attempted >= 2 && (agg.correct / agg.attempted) >= 0.7) {
            strongHint = topicName;
            break;
          }
        }
      });
      out.push({
        id: 'skipped',
        priority: 72,
        category: 'behaviour',
        severity: 'warning',
        Icon: SkipForward,
        title: `${skippedByTopic.length} questions skipped`,
        body: strongHint
          ? <>Several were in <strong>{strongHint}</strong>, your strong area — don't leave marks on the table. Bookmark the tricky ones for later review.</>
          : <>Identify which were genuinely unfamiliar versus skipped for time, and bookmark them to revise later.</>,
        action: onFilterReview ? { label: 'Show skipped', onClick: () => onFilterReview('unattempted') } : undefined,
      });
    }

    // Rule 4: Difficulty cliff
    const easy = diffMap.get('easy');
    const hard = diffMap.get('hard');
    if (easy && hard && hard.attempted >= 2) {
      const easyAcc = easy.attempted > 0 ? easy.correct / easy.attempted : 0;
      const hardAcc = hard.correct / hard.attempted;
      if (easyAcc >= 0.8 && hardAcc <= 0.3) {
        out.push({
          id: 'difficulty-cliff',
          priority: 45,
          category: 'content',
          severity: 'info',
          Icon: Mountain,
          title: 'Hard questions are your gap',
          body: <>Solid on easy ({easy.correct}/{easy.attempted}) but <strong>{hard.correct}/{hard.attempted} on hard</strong>. Try a mixed-difficulty practice next.</>,
        });
      }
    }

    // Rule 5: Rushed errors
    if (rushedWrong.length >= 3) {
      out.push({
        id: 'rushed',
        priority: 62,
        category: 'behaviour',
        severity: 'info',
        Icon: Zap,
        title: 'Rushed answers',
        body: <><strong>{rushedWrong.length} wrong answers in under 20s each</strong> — slow down on multi-step questions.</>,
        action: onFilterReview ? { label: 'Show in review', onClick: () => onFilterReview('incorrect') } : undefined,
      });
    }

    // Rule 7: Negative-marking penalty quantifier
    // Make the cost of wrong answers concrete in marks. CDS/NDA penalties vary
    // by subject, so bucket wrongs by subject before scoring.
    const exam = (result.config?.exam || 'CDS') as ExamType;
    const wrongBySubject = new Map<string, number>();
    let totalWrong = 0;
    for (let i = 0; i < questions.length; i++) {
      const a = answers[i];
      if (a.selectedAnswer === null) continue;
      if (a.selectedAnswer === questions[i].correctAnswer) continue;
      totalWrong++;
      const subj = questions[i].subject || 'General Knowledge';
      wrongBySubject.set(subj, (wrongBySubject.get(subj) || 0) + 1);
    }
    if (totalWrong >= 2) {
      let penalty = 0;
      for (const [subj, wrong] of wrongBySubject.entries()) {
        // calculateNetScore with correct=0 returns just the negative component.
        const subjPenalty = -calculateNetScore(exam, subj as Subject, 0, wrong);
        penalty += subjPenalty;
      }
      const penaltyRounded = Math.round(penalty * 100) / 100;
      // Only surface when penalty is meaningful — skip near-zero noise.
      if (penaltyRounded >= 1) {
        out.push({
          id: 'negative-marks',
          priority: 92,
          category: 'content',
          severity: penaltyRounded >= 5 ? 'critical' : 'warning',
          Icon: Minus,
          title: 'Wrong answers cost you marks',
          body: <>Your <strong>{totalWrong} wrong {totalWrong === 1 ? 'answer' : 'answers'}</strong> cost you <strong>−{penaltyRounded} marks</strong> under {exam} negative marking. Review them to spot the trap patterns before the next attempt.</>,
          action: onFilterReview ? { label: 'Show in review', onClick: () => onFilterReview('incorrect') } : undefined,
        });
      }
    }

    if (out.length === 0) {
      out.push({
        id: 'fallback',
        priority: 10,
        severity: 'info',
        Icon: Lightbulb,
        title: 'Solid attempt overall',
        body: <>Use the subject and topic breakdowns below to spot specific weak areas.</>,
      });
      return out;
    }

    // Select the top 4 by priority (not insertion order), capped per category.
    // The old `out.slice(0, 4)` could drop a critical card (e.g. negative-marks,
    // pushed last) in favour of an earlier info card like difficulty-cliff.
    return selectFocusItems(out, 4);
  }, [result, onFilterReview]);

  return (
    <div className="bg-card text-card-foreground p-4 sm:p-6 rounded-xl shadow-sm border border-border">
      <div className="flex items-baseline justify-between gap-3 mb-4 flex-wrap">
        <div className="flex items-baseline gap-2">
          <Sparkles className="w-4 h-4 text-amber-500" />
          <h2 className="text-lg font-semibold text-foreground">What to focus on</h2>
        </div>
        <span className="text-[11px] text-muted-foreground">Tailored to this attempt</span>
      </div>

      <ul className="space-y-3">
        {items.map(item => {
          const styles = SEVERITY_STYLES[item.severity];
          return (
            <li
              key={item.id}
              className={`flex items-start gap-3 p-3 rounded-md bg-muted/30 border-l-4 ${styles.border}`}
            >
              <div className={`shrink-0 w-8 h-8 rounded-md flex items-center justify-center ${styles.iconBg}`}>
                <item.Icon className={`w-4 h-4 ${styles.iconColor}`} />
              </div>
              {/* Text + action stack vertically on narrow screens and only sit
                  side-by-side from sm up, so the action button can't squeeze the
                  text into a one-word-per-line column on mobile. */}
              <div className="flex-1 min-w-0 pt-0.5 flex flex-col sm:flex-row sm:items-start sm:gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-foreground">{item.title}</p>
                  <div className="text-sm text-muted-foreground leading-relaxed mt-1">{item.body}</div>
                </div>
                {item.action && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="shrink-0 h-7 px-2 text-xs self-start mt-2 sm:mt-0 -ml-2 sm:ml-0"
                    onClick={item.action.onClick}
                  >
                    {item.action.label}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
