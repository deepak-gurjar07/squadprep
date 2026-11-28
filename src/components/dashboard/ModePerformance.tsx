import { useMemo } from 'react';
import type { QuizResult } from '@/types/exam';

type ModeKey = 'pyq' | 'full-length' | 'subject' | 'topic' | 'mixed' | 'other';

const MODE_LABEL: Record<ModeKey, string> = {
  pyq:           'PYQ',
  'full-length': 'Full-Length Mock',
  subject:       'Subject Mock',
  topic:         'Topic Practice',
  mixed:         'Mixed Mock',
  other:         'Custom',
};

const MODE_DESCRIPTION: Record<ModeKey, string> = {
  pyq:           'Real exam questions from previous years',
  'full-length': 'End-to-end mock papers',
  subject:       'One subject, many topics',
  topic:         'Single topic deep-dive',
  mixed:         'Mixed-bag practice',
  other:         'Custom configurations',
};

const MODE_ACCENT: Record<ModeKey, { value: string; bar: string; chip: string }> = {
  pyq:           { value: 'text-primary',     bar: 'bg-primary/60',     chip: 'bg-primary/10 text-primary'           },
  'full-length': { value: 'text-emerald-500', bar: 'bg-emerald-500/60', chip: 'bg-emerald-500/10 text-emerald-500'   },
  subject:       { value: 'text-indigo-500',  bar: 'bg-indigo-500/60',  chip: 'bg-indigo-500/10 text-indigo-500'     },
  topic:         { value: 'text-amber-500',   bar: 'bg-amber-500/60',   chip: 'bg-amber-500/10 text-amber-500'       },
  mixed:         { value: 'text-rose-500',    bar: 'bg-rose-500/60',    chip: 'bg-rose-500/10 text-rose-500'         },
  other:         { value: 'text-muted-foreground', bar: 'bg-muted-foreground/40', chip: 'bg-muted text-muted-foreground' },
};

function classifyMode(q: QuizResult): ModeKey {
  const m = q.config?.mode;
  if (m === 'pyq') return 'pyq';
  if (m === 'full-length' || m === 'full-length-dynamic') return 'full-length';
  if (m === 'subject') return 'subject';
  if (m === 'topic') return 'topic';
  if (m === 'mixed') return 'mixed';
  return 'other';
}

type Bucket = {
  key: ModeKey;
  attempts: number;
  totalQuestions: number;
  totalAccuracySum: number;
  totalAccuracyN: number;
  totalScore: number;
};

export default function ModePerformance({ allQuizzes }: { allQuizzes: QuizResult[] }) {
  const buckets = useMemo(() => {
    const map = new Map<ModeKey, Bucket>();
    for (const q of allQuizzes) {
      const key = classifyMode(q);
      const existing = map.get(key) || {
        key,
        attempts: 0,
        totalQuestions: 0,
        totalAccuracySum: 0,
        totalAccuracyN: 0,
        totalScore: 0,
      };
      existing.attempts++;
      existing.totalQuestions += q.questions?.length || 0;
      if (typeof q.accuracy === 'number') {
        existing.totalAccuracySum += q.accuracy;
        existing.totalAccuracyN++;
      }
      if (typeof q.score === 'number') existing.totalScore += q.score;
      map.set(key, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.attempts - a.attempts);
  }, [allQuizzes]);

  if (buckets.length === 0) {
    return (
      <div className="bg-card text-card-foreground p-4 sm:p-6 rounded-xl shadow-sm border border-border">
        <h2 className="text-lg font-semibold text-foreground mb-2">Performance by Quiz Mode</h2>
        <p className="text-sm text-muted-foreground py-8 text-center">
          Take a quiz to see your performance across different formats.
        </p>
      </div>
    );
  }

  const maxAttempts = Math.max(...buckets.map(b => b.attempts), 1);
  const totalAttempts = buckets.reduce((sum, b) => sum + b.attempts, 0);

  // Best mode = highest accuracy among modes with at least 3 attempts.
  const accurate = buckets.filter(b => b.attempts >= 3 && b.totalAccuracyN > 0);
  const bestMode = accurate.length > 0
    ? accurate.reduce((best, b) =>
        (b.totalAccuracySum / b.totalAccuracyN) > (best.totalAccuracySum / best.totalAccuracyN) ? b : best,
        accurate[0])
    : null;
  const bestAcc = bestMode ? Math.round(bestMode.totalAccuracySum / bestMode.totalAccuracyN) : null;

  return (
    <div className="bg-card text-card-foreground p-4 sm:p-6 rounded-xl shadow-sm border border-border">
      <div className="flex items-baseline justify-between gap-3 mb-4 flex-wrap">
        <h2 className="text-lg font-semibold text-foreground">Performance by Quiz Mode</h2>
        <span className="text-xs text-muted-foreground">{totalAttempts} attempts across {buckets.length} {buckets.length === 1 ? 'format' : 'formats'}</span>
      </div>

      <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
        {buckets.map(b => {
          const acc = b.totalAccuracyN > 0 ? Math.round(b.totalAccuracySum / b.totalAccuracyN) : null;
          const sharePct = totalAttempts > 0 ? Math.round((b.attempts / totalAttempts) * 100) : 0;
          const barWidth = (b.attempts / maxAttempts) * 100;
          const accent = MODE_ACCENT[b.key];
          return (
            <div key={b.key} className="border border-border rounded-lg p-4 bg-muted/20 flex flex-col">
              <div className="flex items-start justify-between gap-2 mb-1">
                <p className={`text-xs font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${accent.chip}`}>
                  {MODE_LABEL[b.key]}
                </p>
                <span className="text-[10px] text-muted-foreground tabular-nums whitespace-nowrap">{sharePct}%</span>
              </div>
              <p className="text-[11px] text-muted-foreground mb-2">{MODE_DESCRIPTION[b.key]}</p>

              <div className="flex items-baseline gap-2 mb-2">
                <p className={`text-2xl font-bold tabular-nums ${accent.value}`}>
                  {acc != null ? `${acc}%` : '—'}
                </p>
                <span className="text-[10px] text-muted-foreground">avg accuracy</span>
              </div>

              <div className="flex items-baseline justify-between text-[11px] text-muted-foreground tabular-nums mb-1">
                <span>{b.attempts.toLocaleString()} {b.attempts === 1 ? 'quiz' : 'quizzes'}</span>
                <span>{b.totalQuestions.toLocaleString()} Qs</span>
              </div>
              <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                <div className={`h-full ${accent.bar}`} style={{ width: `${barWidth}%` }} aria-hidden="true" />
              </div>
            </div>
          );
        })}
      </div>

      {bestMode && bestAcc != null && buckets.length > 1 && (
        <p className="mt-3 text-sm text-muted-foreground">
          You're strongest on <strong className="text-foreground">{MODE_LABEL[bestMode.key]}</strong> — {bestAcc}% avg accuracy across {bestMode.attempts} {bestMode.attempts === 1 ? 'quiz' : 'quizzes'}.
        </p>
      )}
    </div>
  );
}
