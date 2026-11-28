import { useMemo } from 'react';
import { Clock } from 'lucide-react';
import type { QuizResult } from '@/types/exam';

const DIFFICULTY_ORDER = ['easy', 'medium', 'hard', 'exam-level'] as const;
type Difficulty = typeof DIFFICULTY_ORDER[number];

const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy:         'Easy',
  medium:       'Medium',
  hard:         'Hard',
  'exam-level': 'Exam Level',
};

const DIFFICULTY_DOT: Record<Difficulty, string> = {
  easy:         'bg-emerald-500',
  medium:       'bg-amber-500',
  hard:         'bg-rose-500',
  'exam-level': 'bg-indigo-500',
};

const DIFFICULTY_TEXT: Record<Difficulty, string> = {
  easy:         'text-emerald-500',
  medium:       'text-amber-500',
  hard:         'text-rose-500',
  'exam-level': 'text-indigo-500',
};

type Bucket = {
  difficulty: Difficulty;
  totalSecs: number;
  count: number;
};

function formatSecs(secs: number): string {
  if (secs < 60) return `${secs.toFixed(1)}s`;
  const m = Math.floor(secs / 60);
  const s = Math.round(secs - m * 60);
  return `${m}m ${s}s`;
}

type Verdict = {
  label: string;
  tone: 'success' | 'info' | 'warning';
};

export default function TimeEfficiency({ allQuizzes }: { allQuizzes: QuizResult[] }) {
  const { rows, totalCount, summary, verdict } = useMemo(() => {
    const map = new Map<Difficulty, Bucket>();

    for (const q of allQuizzes) {
      const answers = q.answers || [];
      const questions = q.questions || [];
      // Build a quick id→answer map (answers may not be in the same order).
      const answerById = new Map<string, typeof answers[number]>();
      for (const a of answers) answerById.set(a.questionId, a);

      for (const question of questions) {
        const a = answerById.get(question.id);
        if (!a) continue;
        // Only attempted questions with real time data.
        if (a.selectedAnswer == null) continue;
        if (!(a.timeTaken > 0)) continue;

        const diff = question.difficulty;
        if (!DIFFICULTY_ORDER.includes(diff as Difficulty)) continue;
        const key = diff as Difficulty;

        const existing = map.get(key) || { difficulty: key, totalSecs: 0, count: 0 };
        existing.totalSecs += a.timeTaken;
        existing.count++;
        map.set(key, existing);
      }
    }

    const rows = DIFFICULTY_ORDER
      .map(d => map.get(d))
      .filter((b): b is Bucket => !!b && b.count > 0)
      .map(b => ({
        ...b,
        avg: b.totalSecs / b.count,
      }));

    const totalCount = rows.reduce((sum, r) => sum + r.count, 0);

    let summary: string | null = null;
    const easy = rows.find(r => r.difficulty === 'easy');
    const hard = rows.find(r => r.difficulty === 'hard') || rows.find(r => r.difficulty === 'exam-level');
    if (easy && hard && easy.avg > 0) {
      const ratio = hard.avg / easy.avg;
      if (ratio >= 1.3) {
        summary = `You spend about ${ratio.toFixed(1)}× longer on ${DIFFICULTY_LABEL[hard.difficulty].toLowerCase()} questions than easy ones.`;
      } else if (ratio < 1.05) {
        summary = `Your pace is steady across difficulties — about ${formatSecs(easy.avg)} per question regardless of level.`;
      }
    }

    // Verdict — translates the data into a one-word grade.
    // Only emit when there's enough sample to trust the average; on a handful
    // of short drills the per-question pace varies too much to label.
    let verdict: Verdict | null = null;
    const MIN_SAMPLE_FOR_VERDICT = 30;
    if (rows.length > 0 && totalCount >= MIN_SAMPLE_FOR_VERDICT) {
      const overallAvg = rows.reduce((sum, r) => sum + r.totalSecs, 0)
        / rows.reduce((sum, r) => sum + r.count, 1);
      const easyAvg = easy?.avg ?? null;
      const hardAvg = hard?.avg ?? null;
      const ratio = easyAvg && hardAvg ? hardAvg / easyAvg : 1;

      // 30s/Q feels fine in a 10-Q topic drill but is slow in a 100-Q full-length;
      // tighten the threshold so casual practice doesn't get labelled harshly.
      if (overallAvg >= 40) {
        verdict = { label: 'Slow pacer', tone: 'warning' };
      } else if (ratio >= 1.5) {
        verdict = { label: 'Slow on hard', tone: 'warning' };
      } else if (ratio < 1.1 && overallAvg < 15) {
        verdict = { label: 'Steady pacer', tone: 'success' };
      } else if (overallAvg < 20) {
        verdict = { label: 'Good pace', tone: 'success' };
      } else {
        verdict = { label: 'Average pace', tone: 'info' };
      }
    }

    return { rows, totalCount, summary, verdict };
  }, [allQuizzes]);

  if (rows.length === 0) {
    return (
      <div className="bg-card text-card-foreground p-4 sm:p-6 rounded-xl shadow-sm border border-border">
        <h2 className="text-lg font-semibold text-foreground mb-2">Time Efficiency</h2>
        <p className="text-sm text-muted-foreground py-8 text-center">
          Take a few timed quizzes to see how your pacing changes by difficulty.
        </p>
      </div>
    );
  }

  const maxAvg = Math.max(...rows.map(r => r.avg), 1);

  const verdictStyles: Record<Verdict['tone'], string> = {
    success: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20',
    info:    'bg-indigo-500/10 text-indigo-500 border-indigo-500/20',
    warning: 'bg-amber-500/10 text-amber-500 border-amber-500/20',
  };

  // Dot size by sample-size confidence: scale between 12px (smallest sample) and 22px (largest).
  const maxCount = Math.max(...rows.map(r => r.count), 1);
  const minCount = Math.min(...rows.map(r => r.count), 1);
  const dotSizePx = (count: number) => {
    if (maxCount === minCount) return 16;
    const t = (count - minCount) / (maxCount - minCount); // 0..1
    return Math.round(12 + t * 10); // 12..22
  };

  return (
    <div className="bg-card text-card-foreground p-4 sm:p-6 rounded-xl shadow-sm border border-border">
      <div className="flex items-baseline justify-between gap-3 mb-2 flex-wrap">
        <div className="flex items-baseline gap-3">
          <h2 className="text-lg font-semibold text-foreground">Time Efficiency</h2>
          <span className="text-xs text-muted-foreground">
            Avg seconds per attempted question
          </span>
        </div>
        <span className="text-[11px] text-muted-foreground tabular-nums">
          {totalCount.toLocaleString()} questions
        </span>
      </div>

      {verdict && (
        <div className="flex items-center gap-2 mb-4">
          <span className={`inline-flex items-center text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border ${verdictStyles[verdict.tone]}`}>
            {verdict.label}
          </span>
          <span className="text-[11px] text-muted-foreground">overall pace verdict</span>
        </div>
      )}

      {/* Shared horizontal axis showing all difficulties as markers along one scale.
          Axis goes from 0 to a rounded ceiling above the slowest difficulty. */}
      {(() => {
        const ceiling = Math.max(5, Math.ceil(maxAvg * 1.15 / 5) * 5); // round up to nearest 5
        const ticks = [0, ceiling / 4, ceiling / 2, (3 * ceiling) / 4, ceiling];
        // Detect collisions between markers; offset them vertically so labels don't overlap.
        const sortedByAvg = [...rows].sort((a, b) => a.avg - b.avg);
        const markerLanes = new Map<typeof rows[number]['difficulty'], number>();
        for (let i = 0; i < sortedByAvg.length; i++) {
          const cur = sortedByAvg[i];
          const prev = i > 0 ? sortedByAvg[i - 1] : null;
          // If marker is within 5% of axis span from previous, alternate to lane 1, otherwise lane 0.
          if (prev && (cur.avg - prev.avg) / ceiling < 0.05) {
            markerLanes.set(cur.difficulty, ((markerLanes.get(prev.difficulty) ?? 0) + 1) % 2);
          } else {
            markerLanes.set(cur.difficulty, 0);
          }
        }

        // Pace zones along the same axis: Fast (0–10s), OK (10–20s), Slow (20s+).
        // Clamp to ceiling so zones never overflow the visible scale.
        const fastEnd = Math.min(10, ceiling);
        const okEnd = Math.min(20, ceiling);
        const fastWidth = (fastEnd / ceiling) * 100;
        const okWidth = ((okEnd - fastEnd) / ceiling) * 100;
        const slowWidth = ((ceiling - okEnd) / ceiling) * 100;

        return (
          <div className="bg-muted/20 border border-border rounded-lg p-4 sm:p-5">
            {/* Zone legend */}
            <div className="flex items-center gap-3 mb-2 text-[10px] text-muted-foreground">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-emerald-500/40" /> Fast
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-amber-500/40" /> OK
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-rose-500/40" /> Slow
              </span>
              <span className="ml-auto opacity-70">Dot size = sample weight</span>
            </div>

            <div className="relative h-24">
              {/* Zoned axis track */}
              <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-2 rounded-full overflow-hidden flex" aria-hidden="true">
                {fastWidth > 0 && (
                  <div className="bg-emerald-500/25 h-full" style={{ width: `${fastWidth}%` }} />
                )}
                {okWidth > 0 && (
                  <div className="bg-amber-500/25 h-full" style={{ width: `${okWidth}%` }} />
                )}
                {slowWidth > 0 && (
                  <div className="bg-rose-500/25 h-full" style={{ width: `${slowWidth}%` }} />
                )}
              </div>
              {/* Tick gridlines */}
              {ticks.map((t, i) => (
                <div
                  key={i}
                  className="absolute top-1/2 -translate-y-1/2 w-px h-3 bg-border"
                  style={{ left: `${(t / ceiling) * 100}%` }}
                  aria-hidden="true"
                />
              ))}
              {/* Difficulty markers — size scales with sample count */}
              {rows.map(r => {
                const pct = (r.avg / ceiling) * 100;
                const lane = markerLanes.get(r.difficulty) ?? 0;
                const size = dotSizePx(r.count);
                return (
                  <div
                    key={r.difficulty}
                    className="absolute top-1/2 -translate-x-1/2"
                    style={{ left: `${pct}%` }}
                  >
                    {/* Marker dot, sized by sample weight */}
                    <div
                      className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card shadow-md ${DIFFICULTY_DOT[r.difficulty]}`}
                      style={{ left: 0, top: 0, width: `${size}px`, height: `${size}px` }}
                      title={`${DIFFICULTY_LABEL[r.difficulty]}: ${formatSecs(r.avg)} (${r.count} Qs)`}
                    />
                    {/* Label callout */}
                    <div
                      className={`absolute whitespace-nowrap text-center ${lane === 0 ? '-top-9' : 'top-3'}`}
                      style={{ transform: 'translateX(-50%)' }}
                    >
                      <p className={`text-xs font-semibold ${DIFFICULTY_TEXT[r.difficulty]}`}>
                        {DIFFICULTY_LABEL[r.difficulty]}
                      </p>
                      <p className="text-[10px] text-muted-foreground tabular-nums">
                        {formatSecs(r.avg)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
            {/* Axis scale labels */}
            <div className="flex justify-between mt-1 text-[10px] text-muted-foreground tabular-nums">
              {ticks.map((t, i) => (
                <span key={i}>{t.toFixed(0)}s</span>
              ))}
            </div>
          </div>
        );
      })()}

      {/* Per-difficulty stat row — counts visible at a glance under the speedometer */}
      <div className="flex flex-wrap justify-center gap-3 mt-4">
        {rows.map(r => (
          <div
            key={r.difficulty}
            className="border border-border rounded-md p-2.5 bg-muted/10 text-center w-[calc(50%-0.375rem)] sm:w-32"
          >
            <p className={`text-[10px] font-bold uppercase tracking-wider ${DIFFICULTY_TEXT[r.difficulty]}`}>
              {DIFFICULTY_LABEL[r.difficulty]}
            </p>
            <p className={`text-lg font-bold tabular-nums mt-0.5 ${DIFFICULTY_TEXT[r.difficulty]}`}>
              {formatSecs(r.avg)}
            </p>
            <p className="text-[10px] text-muted-foreground tabular-nums">
              {r.count.toLocaleString()} {r.count === 1 ? 'question' : 'questions'}
            </p>
          </div>
        ))}
      </div>

      {summary && (
        <div className="mt-4 flex items-start gap-2 text-sm text-muted-foreground">
          <Clock className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{summary}</span>
        </div>
      )}
    </div>
  );
}
