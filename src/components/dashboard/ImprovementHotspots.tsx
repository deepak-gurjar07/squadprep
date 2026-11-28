import { useMemo } from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import type { QuizResult } from '@/types/exam';

const MIN_RECORDS_PER_TOPIC = 10;
const SAMPLE_SIZE = 5;
const TOP_N = 5;

type FlatRecord = {
  topic: string;
  subject: string;
  isCorrect: boolean;
  date: number;
};

type Hotspot = {
  topic: string;
  subject: string;
  before: number;
  after: number;
  delta: number;
  total: number;
};

export default function ImprovementHotspots({ allQuizzes }: { allQuizzes: QuizResult[] }) {
  const hotspots = useMemo<Hotspot[]>(() => {
    // Build flat (topic, subject, isCorrect, date) records.
    const flat: FlatRecord[] = [];
    for (const q of allQuizzes) {
      const date = q.date ? new Date(q.date).getTime() : 0;
      if (!date || Number.isNaN(date)) continue;
      const answers = q.answers || [];
      const answerById = new Map<string, typeof answers[number]>();
      for (const a of answers) answerById.set(a.questionId, a);

      for (const question of q.questions || []) {
        if (!question.topic || !question.subject) continue;
        const a = answerById.get(question.id);
        if (!a) continue;
        if (a.selectedAnswer == null) continue; // skip skipped
        flat.push({
          topic: question.topic,
          subject: question.subject,
          isCorrect: a.selectedAnswer === question.correctAnswer,
          date,
        });
      }
    }

    flat.sort((a, b) => a.date - b.date);

    const byTopic = new Map<string, FlatRecord[]>();
    for (const r of flat) {
      const arr = byTopic.get(r.topic) || [];
      arr.push(r);
      byTopic.set(r.topic, arr);
    }

    const results: Hotspot[] = [];
    for (const [topic, records] of byTopic.entries()) {
      if (records.length < MIN_RECORDS_PER_TOPIC) continue;
      const first = records.slice(0, SAMPLE_SIZE);
      const last = records.slice(-SAMPLE_SIZE);
      const before = Math.round((first.filter(r => r.isCorrect).length / SAMPLE_SIZE) * 100);
      const after = Math.round((last.filter(r => r.isCorrect).length / SAMPLE_SIZE) * 100);
      const delta = after - before;

      const subjectCounts = new Map<string, number>();
      for (const r of records) {
        subjectCounts.set(r.subject, (subjectCounts.get(r.subject) || 0) + 1);
      }
      const subject = Array.from(subjectCounts.entries()).sort((a, b) => b[1] - a[1])[0][0];

      results.push({ topic, subject, before, after, delta, total: records.length });
    }

    // Sort: biggest movers first (by |delta|); steady topics tie-break by record volume.
    return results
      .sort((a, b) => {
        const absDiff = Math.abs(b.delta) - Math.abs(a.delta);
        if (absDiff !== 0) return absDiff;
        return b.total - a.total;
      })
      .slice(0, TOP_N);
  }, [allQuizzes]);

  if (hotspots.length === 0) {
    return (
      <div className="bg-card text-card-foreground p-4 sm:p-6 rounded-xl shadow-sm border border-border">
        <h2 className="text-lg font-semibold text-foreground mb-2">Topic Momentum</h2>
        <p className="text-sm text-muted-foreground py-8 text-center">
          Need at least 10 attempted questions on a topic to spot momentum.
          Once you do, topics where your accuracy is changing — up or down — will show up here.
        </p>
      </div>
    );
  }

  const improvingCount = hotspots.filter(h => h.delta > 0).length;
  const slippingCount = hotspots.filter(h => h.delta < 0).length;
  const steadyCount = hotspots.filter(h => h.delta === 0).length;

  const summaryParts: string[] = [];
  if (improvingCount > 0) summaryParts.push(`${improvingCount} improving`);
  if (slippingCount > 0) summaryParts.push(`${slippingCount} slipping`);
  if (steadyCount > 0) summaryParts.push(`${steadyCount} steady`);
  const summary = summaryParts.join(' · ');

  // Verdict: net trend across qualifying topics.
  const netDelta = hotspots.reduce((sum, h) => sum + h.delta, 0);
  let verdict: { label: string; tone: 'success' | 'info' | 'warning' };
  if (slippingCount > improvingCount && netDelta < 0) {
    verdict = { label: 'Trending down', tone: 'warning' };
  } else if (improvingCount > slippingCount && netDelta > 0) {
    verdict = { label: 'Trending up', tone: 'success' };
  } else if (improvingCount > 0 && slippingCount > 0) {
    verdict = { label: 'Mixed momentum', tone: 'info' };
  } else if (steadyCount === hotspots.length) {
    verdict = { label: 'Holding steady', tone: 'info' };
  } else if (improvingCount > 0) {
    verdict = { label: 'Trending up', tone: 'success' };
  } else {
    verdict = { label: 'Trending down', tone: 'warning' };
  }

  const verdictStyles: Record<typeof verdict.tone, string> = {
    success: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20',
    info:    'bg-indigo-500/10 text-indigo-500 border-indigo-500/20',
    warning: 'bg-amber-500/10 text-amber-500 border-amber-500/20',
  };

  return (
    <div className="bg-card text-card-foreground p-4 sm:p-6 rounded-xl shadow-sm border border-border">
      <div className="flex items-baseline justify-between gap-3 mb-2 flex-wrap">
        <div className="flex items-baseline gap-3">
          <h2 className="text-lg font-semibold text-foreground">Topic Momentum</h2>
          <span className="text-xs text-muted-foreground">First 5 attempts vs last 5</span>
        </div>
        <span className="text-[11px] text-muted-foreground">{summary}</span>
      </div>

      <div className="flex items-center gap-2 mb-4">
        <span className={`inline-flex items-center text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border ${verdictStyles[verdict.tone]}`}>
          {verdict.label}
        </span>
        <span className="text-[11px] text-muted-foreground">overall trend across {hotspots.length} {hotspots.length === 1 ? 'topic' : 'topics'}</span>
      </div>

      <ul className="divide-y divide-border/60">
        {hotspots.map((h, i) => {
          const steady = h.delta === 0;
          const improving = h.delta > 0;
          const Icon = steady ? Minus : improving ? TrendingUp : TrendingDown;
          const badgeCls = steady
            ? 'bg-muted text-muted-foreground'
            : improving
              ? 'bg-emerald-500/10 text-emerald-500'
              : 'bg-rose-500/10 text-rose-500';
          const sign = improving ? '+' : '';
          const badgeText = steady ? 'Steady' : `${sign}${h.delta}%`;
          // For steady rows, render a single grey bar at the held accuracy.
          const segStart = Math.min(h.before, h.after);
          const segEnd = Math.max(h.before, h.after);
          const segWidth = segEnd - segStart;
          const segColor = improving ? 'bg-emerald-500/60' : 'bg-rose-500/60';
          return (
            <li key={h.topic} className="py-3 first:pt-0 last:pb-0">
              <div className="flex items-baseline justify-between gap-3 mb-1.5">
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="text-[10px] text-muted-foreground tabular-nums w-5 shrink-0">#{i + 1}</span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{h.topic}</p>
                    <p className="text-[11px] text-muted-foreground truncate">{h.subject} · {h.total} attempts</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {steady ? `${h.after}% held` : `${h.before}% → ${h.after}%`}
                  </span>
                  <span className={`inline-flex items-center gap-0.5 text-xs font-bold px-1.5 py-0.5 rounded tabular-nums ${badgeCls}`}>
                    <Icon className="w-3 h-3" />
                    {badgeText}
                  </span>
                </div>
              </div>
              {/* Track + endpoint markers showing the journey from before% to after%. */}
              <div className="relative h-5 mt-2">
                {/* 0–100% baseline track (full width) */}
                <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-1 rounded-full bg-muted" aria-hidden="true" />
                {/* Pre-segment grey fill from 0 to min(before, after) */}
                <div
                  className="absolute top-1/2 -translate-y-1/2 left-0 h-1 bg-muted-foreground/30 rounded-l-full"
                  style={{ width: `${segStart}%` }}
                  aria-hidden="true"
                />
                {/* Change region: colored bar between the two markers */}
                {!steady && (
                  <div
                    className={`absolute top-1/2 -translate-y-1/2 h-1 ${segColor}`}
                    style={{ left: `${segStart}%`, width: `${segWidth}%` }}
                    aria-label={improving ? `Gain: +${h.delta}%` : `Loss: ${h.delta}%`}
                  />
                )}
                {/* Hollow "before" marker */}
                <div
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full border-2 border-muted-foreground/60 bg-card"
                  style={{ left: `${h.before}%` }}
                  title={`Before: ${h.before}%`}
                  aria-label={`Before: ${h.before}%`}
                />
                {/* Filled "after" marker — colored to match the direction */}
                <div
                  className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full border-2 border-card shadow-sm ${
                    steady ? 'bg-muted-foreground' : improving ? 'bg-emerald-500' : 'bg-rose-500'
                  }`}
                  style={{ left: `${h.after}%` }}
                  title={`After: ${h.after}%`}
                  aria-label={`After: ${h.after}%`}
                />
              </div>
              {/* 0% / 100% scale labels under the track */}
              <div className="flex justify-between text-[9px] text-muted-foreground/70 tabular-nums mt-0.5">
                <span>0%</span>
                <span>100%</span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
