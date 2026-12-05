import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { cn } from '@/lib/utils';
import { DAY, activeWeights } from '@/lib/recall/fsrs';
import { buildSeqs, evaluate, optimize } from '@/lib/recall/optimizer';
import { activityData } from '@/lib/recall/store';
import type { RecallData, ReviewLogEntry } from '@/lib/recall/types';
import { BADGE, MINI_DANGER, NOTE, PANEL, PANEL_H3, PANEL_SUB } from './ui';

export interface TuneResult {
  startLoss: number;
  endLoss: number;
  n: number;
}

interface TuneTabProps {
  data: RecallData;
  mutate: (fn: (cur: RecallData) => RecallData) => void;
  now: number;
  /** Lifted to the page so an in-flight optimization survives tab switches. */
  tuning: boolean;
  setTuning: (v: boolean) => void;
  tuneResult: TuneResult | null;
  setTuneResult: (r: TuneResult | null) => void;
}

export default function TuneTab({ data, mutate, now, tuning, setTuning, tuneResult, setTuneResult }: TuneTabProps) {
  const aw = activeWeights(data.settings);
  const seqs = buildSeqs(data.log);
  const ev = seqs.length ? evaluate(aw, seqs) : { loss: Infinity, n: 0, act: 0, pred: 0 };
  const total = data.log.length;
  const personalized = !!data.settings.weights;
  const days = total
    ? Math.max(1, Math.round((Math.max(...data.log.map((e) => e.ts)) - Math.min(...data.log.map((e) => e.ts))) / DAY))
    : 0;
  const enough = ev.n >= 50;

  const [progress, setProgress] = useState(0);
  const [progStat, setProgStat] = useState('optimizing…');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const runOptimize = async () => {
    setTuning(true);
    setProgress(0);
    setProgStat('optimizing…');
    try {
      const res = await optimize(data.log, data.settings.weights, (p, cur, start) => {
        setProgress(Math.round(p * 100));
        setProgStat(`log-loss ${start.toFixed(3)} → ${cur.toFixed(3)}`);
      });
      mutate((cur) => ({ ...cur, settings: { ...cur.settings, weights: res.weights } }));
      setTuneResult({ startLoss: res.startLoss, endLoss: res.endLoss, n: res.n });
      toast.success('FSRS tuned to your history.');
    } catch {
      toast.error('Tuning failed — try again.');
    }
    setTuning(false);
  };

  const revert = () => {
    mutate((cur) => ({ ...cur, settings: { ...cur.settings, weights: null } }));
    setTuneResult(null);
    toast.success('Reverted to default weights.');
  };

  const clearLog = () => {
    setConfirmClearOpen(true);
  };

  const confirmClearLog = () => {
    setConfirmClearOpen(false);
    mutate((cur) => ({ ...cur, log: [] }));
    setTuneResult(null);
    toast.success('Review log cleared.');
  };

  return (
    <div>
      <div className={PANEL}>
        <h3 className={PANEL_H3}>Desired retention</h3>
        <p className={cn(PANEL_SUB, 'mb-2.5')}>
          Target chance of recalling a card when it comes due. Higher = more reviews, shorter intervals.
        </p>
        <div className="flex items-center gap-3.5">
          <input
            type="range"
            min={80}
            max={97}
            value={Math.round(data.settings.retention * 100)}
            onChange={(e) =>
              mutate((cur) => ({ ...cur, settings: { ...cur.settings, retention: +e.target.value / 100 } }))
            }
            className="flex-1 accent-primary"
            aria-label="Desired retention"
          />
          <span className="min-w-[48px] text-right font-heading text-lg text-heading">
            {Math.round(data.settings.retention * 100)}%
          </span>
        </div>
      </div>

      <div className={PANEL}>
        <h3 className={PANEL_H3}>Personalize FSRS</h3>
        <p className={PANEL_SUB}>
          FSRS ships with population-average weights. Once you've built up review history it can re-fit those weights to
          how <i>you</i> forget — fewer needless reviews for the same retention.
        </p>
        <div className="flex items-center justify-between gap-3.5 py-1">
          <div>
            <div className="text-[13.5px] font-semibold text-heading">Weights</div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {personalized ? 'Personalized · fitted to your reviews' : 'Default · population average'}
            </div>
          </div>
          <span className={BADGE}>{personalized ? 'custom' : 'default'}</span>
        </div>

        {!enough && (
          <div className={cn(NOTE, 'mt-3')}>
            Keep studying first. Tuning needs at least ~50 reviews spaced a day or more apart (a few hundred is
            stabler). You have <b>{ev.n}</b>.
          </div>
        )}

        {tuning ? (
          <div className={cn(NOTE, 'mt-3')}>
            <div className="h-2 overflow-hidden rounded-full border border-border bg-card">
              <div className="h-full bg-primary transition-[width] duration-200" style={{ width: `${progress}%` }} />
            </div>
            <div className="mt-2">{progStat}</div>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button className="bg-cta text-cta-foreground hover:bg-cta/90" disabled={!enough} onClick={runOptimize}>
              Optimize from my history
            </Button>
            {personalized && (
              <>
                <Button variant="outline" onClick={revert}>
                  Revert to default
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard?.writeText(JSON.stringify(aw));
                    toast.success('FSRS parameters copied.');
                  }}
                >
                  Copy parameters
                </Button>
              </>
            )}
          </div>
        )}

        {tuneResult && (
          <div className={cn(NOTE, 'mt-3')}>
            <b>Done.</b> Fitted on {tuneResult.n} reviews · log-loss {tuneResult.startLoss.toFixed(3)} →{' '}
            {tuneResult.endLoss.toFixed(3)} (lower = better predictions). Your personalized weights are now active.
          </div>
        )}
      </div>

      <div className="mb-4 grid grid-cols-3 gap-2.5">
        {[
          { v: String(total), l: 'reviews logged' },
          { v: ev.n ? Math.round(ev.act * 100) + '%' : '—', l: 'measured recall' },
          { v: String(days), l: 'days active' },
        ].map((s) => (
          <div key={s.l} className="rounded-xl border border-border bg-card px-3.5 py-4 text-center">
            <b className="block font-heading text-[28px] font-semibold leading-none text-heading">{s.v}</b>
            <span className="mt-2 block text-[11px] font-bold uppercase tracking-widest text-muted-foreground">{s.l}</span>
          </div>
        ))}
      </div>

      <ActivityPanel log={data.log} now={now} />

      {ev.n ? (
        <div className={NOTE}>
          Across {ev.n} reviews a day or more apart, you actually recalled <b>{Math.round(ev.act * 100)}%</b> of cards
          on time; the model predicted <b>{Math.round(ev.pred * 100)}%</b>, and your target is{' '}
          <b>{Math.round(data.settings.retention * 100)}%</b>.
          {total ? (
            <div className="mt-2">
              <button type="button" className={MINI_DANGER} onClick={clearLog}>
                Clear review log
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className={NOTE}>No reviews logged yet — grade some cards in Study and your history builds up here.</div>
      )}

      <AlertDialog open={confirmClearOpen} onOpenChange={setConfirmClearOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear review log?</AlertDialogTitle>
            <AlertDialogDescription>
              Clear all logged review history? FSRS personalization needs this data to tune weights.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmClearLog}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Clear log
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ActivityPanel({ log, now }: { log: ReviewLogEntry[]; now: number }) {
  if (!log.length) {
    return (
      <div className={PANEL}>
        <h3 className={PANEL_H3}>Daily activity</h3>
        <div className={cn(NOTE, 'mt-2')}>No activity yet — grade some cards in Study and your streak begins today.</div>
      </div>
    );
  }
  const a = activityData(log, now, 21);
  return (
    <div className={PANEL}>
      <h3 className={cn(PANEL_H3, 'mb-3')}>Daily activity</h3>
      <div className="mb-4 flex flex-wrap items-baseline gap-2.5">
        {a.streak > 0 ? (
          <>
            <span className="font-heading text-[34px] font-semibold leading-none text-heading">{a.streak}</span>
            <span className="text-[13px] font-semibold text-foreground">day{a.streak === 1 ? '' : 's'} in a row</span>
          </>
        ) : (
          <span className="text-[13px] font-semibold text-foreground">No streak right now — review today to start one.</span>
        )}
        <span className="ml-auto text-xs text-muted-foreground">
          best {a.best} · {a.windowTotal} reviews in 21 days
        </span>
      </div>
      <div className="flex h-[110px] items-end gap-1">
        {a.arr.map((d, idx) => {
          const h = d.count ? Math.max(8, Math.round((d.count / a.maxCount) * 100)) : 0;
          const lbl = d.isToday || (a.nDays - 1 - idx) % 5 === 0 ? String(d.date.getDate()) : '';
          const tip =
            d.date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) +
            ' — ' + d.count + (d.count === 1 ? ' review' : ' reviews');
          return (
            <div key={d.key} className="flex h-full min-w-0 flex-1 flex-col items-center" title={tip}>
              <div className="flex w-full flex-1 items-end justify-center">
                <div
                  className={cn(
                    'w-[64%] min-h-[3px] rounded-t',
                    d.isToday ? 'bg-primary' : d.count ? 'bg-secondary dark:bg-[hsl(70_40%_45%)]' : 'bg-muted',
                  )}
                  style={{ height: `${h}%` }}
                />
              </div>
              <div className="mt-1.5 h-[11px] whitespace-nowrap text-[9px] leading-[11px] text-muted-foreground">{lbl}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
