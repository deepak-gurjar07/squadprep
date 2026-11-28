import { useMemo } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
} from 'recharts';
import type { QuizResult } from '@/types/exam';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';

const WINDOW = 20;
const ROLLING = 5;

const TOOLTIP_STYLE = {
  backgroundColor: 'hsl(var(--card))',
  borderColor: 'hsl(var(--border))',
  borderRadius: '8px',
  color: 'hsl(var(--foreground))',
  fontSize: '12px',
};

function shortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/**
 * For one quiz result, compute accuracy considering only questions in the
 * given subject. Returns null if the quiz had no questions in that subject
 * (so the quiz drops out of the timeline rather than charting as 0%).
 */
function quizAccuracyForSubject(q: QuizResult, subject: string | null): number | null {
  if (!subject) {
    return q.accuracy || 0;
  }
  let attempted = 0;
  let correct = 0;
  const answersById = new Map<string, number | null>();
  for (const a of q.answers || []) {
    answersById.set(a.questionId, a.selectedAnswer);
  }
  for (const question of q.questions || []) {
    if (question.subject !== subject) continue;
    const selected = answersById.get(question.id);
    if (selected == null) continue;
    attempted++;
    if (selected === question.correctAnswer) correct++;
  }
  if (attempted === 0) return null;
  return Math.round((correct / attempted) * 100);
}

export default function MasteryTimeline({
  allQuizzes,
  subjectFilter,
}: {
  allQuizzes: QuizResult[];
  /** 'ALL' for no filter, or a subject name. Driven by the parent dropdown. */
  subjectFilter: string;
}) {
  const { points, delta, hasEnoughData, droppedCount } = useMemo(() => {
    const subject = subjectFilter === 'ALL' ? null : subjectFilter;

    // Annotate each quiz with the subject-scoped accuracy; drop quizzes with
    // no questions in that subject.
    const sorted = [...allQuizzes]
      .filter(q => q.date)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    const totalSorted = sorted.length;
    const annotated = sorted
      .map(q => {
        const acc = quizAccuracyForSubject(q, subject);
        return acc == null ? null : { date: q.date, accuracy: acc };
      })
      .filter((x): x is { date: string; accuracy: number } => x != null);

    const droppedCount = subject ? totalSorted - annotated.length : 0;

    const window = annotated.slice(-WINDOW);
    const points = window.map((q, i) => {
      const start = Math.max(0, i - ROLLING + 1);
      const slice = window.slice(start, i + 1);
      const avg = slice.reduce((sum, x) => sum + x.accuracy, 0) / slice.length;
      return {
        idx: i + 1,
        date: shortDate(q.date),
        accuracy: q.accuracy,
        rolling: Math.round(avg),
      };
    });

    let delta: number | null = null;
    if (window.length >= 10) {
      const first5 = window.slice(0, 5).reduce((s, x) => s + x.accuracy, 0) / 5;
      const last5 = window.slice(-5).reduce((s, x) => s + x.accuracy, 0) / 5;
      delta = Math.round(last5 - first5);
    }

    return { points, delta, hasEnoughData: window.length >= 5, droppedCount };
  }, [allQuizzes, subjectFilter]);

  const subjectLabel = subjectFilter === 'ALL' ? 'All subjects' : subjectFilter;
  const isFiltered = subjectFilter !== 'ALL';

  if (!hasEnoughData) {
    return (
      <div className="bg-card text-card-foreground p-4 sm:p-6 rounded-xl shadow-sm border border-border">
        <h2 className="text-lg font-semibold text-foreground mb-2">Mastery Timeline</h2>
        <p className="text-sm text-muted-foreground py-8 text-center">
          {isFiltered
            ? `Take a few more quizzes that include ${subjectLabel} to see your trend.`
            : 'Take a few more quizzes to see your accuracy trend over time.'}
        </p>
      </div>
    );
  }

  const TrendIcon = delta == null || Math.abs(delta) < 2 ? Minus : delta > 0 ? TrendingUp : TrendingDown;
  const trendColor =
    delta == null || Math.abs(delta) < 2
      ? 'text-muted-foreground'
      : delta > 0
        ? 'text-emerald-500'
        : 'text-red-500';

  const trendSubject = isFiltered ? ` in ${subjectLabel}` : '';
  let summaryText: string | null = null;
  if (delta != null) {
    if (Math.abs(delta) < 2) {
      summaryText = `Your accuracy${trendSubject} is steady across your last ${points.length} quizzes.`;
    } else if (delta > 0) {
      summaryText = `Your accuracy${trendSubject} is up ${delta}% over your last ${points.length} quizzes — keep it going.`;
    } else {
      summaryText = `Your accuracy${trendSubject} is down ${Math.abs(delta)}% over your last ${points.length} quizzes. Time to revisit weak topics.`;
    }
  }

  return (
    <div className="bg-card text-card-foreground p-4 sm:p-6 rounded-xl shadow-sm border border-border">
      <div className="flex items-baseline justify-between gap-3 mb-4 flex-wrap">
        <div className="flex items-baseline gap-3">
          <h2 className="text-lg font-semibold text-foreground">Mastery Timeline</h2>
          <span className="text-xs text-muted-foreground">Last {points.length} quizzes</span>
        </div>
        {isFiltered && (
          <span className="text-[11px] text-muted-foreground">Filter: {subjectLabel}</span>
        )}
      </div>

      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
            <XAxis
              dataKey="date"
              tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              interval="preserveStartEnd"
            />
            <YAxis
              domain={[0, 100]}
              tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v) => `${v}%`}
            />
            <RechartsTooltip
              contentStyle={TOOLTIP_STYLE}
              itemStyle={{ color: 'hsl(var(--foreground))' }}
              formatter={(value) => `${value ?? 0}%`}
            />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
            <Line
              type="monotone"
              dataKey="accuracy"
              name={isFiltered ? `${subjectLabel} accuracy` : 'Quiz accuracy'}
              stroke="#f59e0b"
              strokeWidth={1.5}
              strokeDasharray="4 4"
              dot={{ r: 3, fill: '#f59e0b', stroke: '#f59e0b' }}
              activeDot={{ r: 5 }}
            />
            <Line
              type="monotone"
              dataKey="rolling"
              name="5-quiz avg"
              stroke="hsl(var(--primary))"
              strokeWidth={3}
              dot={{ r: 3, fill: 'hsl(var(--primary))' }}
              activeDot={{ r: 5 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {summaryText && (
        <div className={`mt-3 flex items-start gap-2 text-sm ${trendColor}`}>
          <TrendIcon className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{summaryText}</span>
        </div>
      )}

      {isFiltered && droppedCount > 0 && (
        <p className="mt-2 text-[11px] text-muted-foreground">
          {droppedCount} {droppedCount === 1 ? 'quiz' : 'quizzes'} excluded — they had no {subjectLabel} questions.
        </p>
      )}
    </div>
  );
}
