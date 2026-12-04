import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, RotateCcw, Target, XCircle } from 'lucide-react';
import { useAttemptHistory } from '@/hooks/useAttemptHistory';
import {
  evaluateCutoffScore,
  extractLatestPaperScores,
  formatMarks,
  getCutoffSpec,
  getDefaultTargetKey,
  type AutoFilledPaperScore,
} from '@/lib/cutoffs/historicalCutoffs';
import type { ExamType } from '@/types/exam';

export interface CutoffPrefillState {
  paperKey: string;
  score: number;
  targetKey?: string;
}

interface HistoricalCutoffSectionProps {
  exam: ExamType;
  prefill?: CutoffPrefillState | null;
  scrollOnMount?: boolean;
}

function parseScoreInput(raw: string, minMarks: number, maxMarks: number): number | null {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === '-' || trimmed === '.') return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return null;
  return Math.max(minMarks, Math.min(maxMarks, num));
}

export default function HistoricalCutoffSection({
  exam,
  prefill,
  scrollOnMount = false,
}: HistoricalCutoffSectionProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const { results, loading: historyLoading } = useAttemptHistory();

  const [targetKey, setTargetKey] = useState<string>(
    () => prefill?.targetKey || getDefaultTargetKey(exam),
  );
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [autoFillAppliedForExam, setAutoFillAppliedForExam] = useState<string | null>(null);
  const [usingAutoFill, setUsingAutoFill] = useState(false);

  // Reset target & inputs whenever the active Exam Hub changes
  useEffect(() => {
    setTargetKey(prefill?.targetKey || getDefaultTargetKey(exam));
    setInputs({});
    setAutoFillAppliedForExam(null);
    setUsingAutoFill(false);
  }, [exam, prefill?.targetKey]);

  // Smooth scroll when navigated via /exams/:slug#cutoffs
  useEffect(() => {
    if (!scrollOnMount) return;
    const timer = window.setTimeout(() => {
      sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [scrollOnMount, exam]);

  const spec = useMemo(() => getCutoffSpec(exam, targetKey), [exam, targetKey]);

  const autoFilledMap = useMemo<Record<string, AutoFilledPaperScore>>(
    () => (historyLoading ? {} : extractLatestPaperScores(exam, results)),
    [exam, results, historyLoading],
  );

  const hasAutoFillData = Object.keys(autoFilledMap).length > 0;

  // Apply initial auto-fill (and optional Result prefill) once history finishes loading for this exam
  useEffect(() => {
    if (historyLoading) return;
    if (autoFillAppliedForExam === exam) return;

    const nextInputs: Record<string, string> = {};
    let filledAny = false;

    for (const [key, entry] of Object.entries(autoFilledMap)) {
      nextInputs[key] = formatMarks(entry.score);
      filledAny = true;
    }

    if (prefill && prefill.paperKey && Number.isFinite(prefill.score)) {
      nextInputs[prefill.paperKey] = formatMarks(prefill.score);
      filledAny = true;
    }

    if (filledAny) {
      setInputs(nextInputs);
      setUsingAutoFill(true);
    }
    setAutoFillAppliedForExam(exam);
  }, [historyLoading, exam, autoFilledMap, prefill, autoFillAppliedForExam]);

  const parsedScores = useMemo(() => {
    const map: Record<string, number | null> = {};
    for (const p of spec.papers) {
      map[p.key] = parseScoreInput(inputs[p.key] ?? '', p.minMarks, p.maxMarks);
    }
    return map;
  }, [spec.papers, inputs]);

  const evaluation = useMemo(
    () => evaluateCutoffScore(spec, parsedScores),
    [spec, parsedScores],
  );

  const handleScoreChange = (paperKey: string, value: string) => {
    // Allow empty, minus sign, digits, and up to one decimal point while typing
    if (value !== '' && !/^-?\d*\.?\d{0,2}$/.test(value)) return;
    setInputs((prev) => ({ ...prev, [paperKey]: value }));
    setUsingAutoFill(false);
  };

  const handleUseLatestAttempts = () => {
    const next: Record<string, string> = {};
    for (const [key, entry] of Object.entries(autoFilledMap)) {
      next[key] = formatMarks(entry.score);
    }
    setInputs(next);
    setUsingAutoFill(true);
  };

  const handleClear = () => {
    setInputs({});
    setUsingAutoFill(false);
  };

  const anyInputPresent = spec.papers.some((p) => (inputs[p.key] ?? '').trim() !== '');

  // Compute scale positions for the visual cutoff range bar (0..maxTotalMarks)
  const clampPct = (val: number) => Math.max(0, Math.min(100, (val / spec.maxTotalMarks) * 100));
  const minPct = clampPct(spec.minCutoff);
  const maxPct = clampPct(spec.maxCutoff);
  const avgPct = clampPct(spec.avgCutoff);
  const userPct = evaluation.isComplete ? clampPct(evaluation.totalScore) : null;

  const statusMeta = useMemo(() => {
    if (evaluation.status === 'safe') {
      return {
        icon: CheckCircle2,
        textClass: 'text-success',
        surfaceClass: 'bg-success/5 border-success/25',
      };
    }
    if (evaluation.status === 'borderline') {
      return {
        icon: AlertTriangle,
        textClass: 'text-warning',
        surfaceClass: 'bg-warning/5 border-warning/30',
      };
    }
    if (evaluation.status === 'below') {
      return {
        icon: XCircle,
        textClass: 'text-destructive',
        surfaceClass: 'bg-destructive/5 border-destructive/25',
      };
    }
    return {
      icon: Target,
      textClass: 'text-muted-foreground',
      surfaceClass: 'bg-muted/30 border-border',
    };
  }, [evaluation.status]);

  const StatusIcon = statusMeta.icon;

  return (
    <section
      id="cutoffs"
      ref={sectionRef}
      className="mt-10 scroll-mt-20 border border-border rounded-xl bg-card p-5 sm:p-6"
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-4 border-b border-border">
        <div>
          <h2 className="text-xl font-semibold text-heading">
            {exam} Historical Cutoffs &amp; Score Checker
          </h2>
          <p className="text-xs text-muted-foreground mt-1 tabular-nums">
            {spec.markingSummary}
          </p>
        </div>

        {/* Target selector (CDS Academy / NDA Sectional / CAPF Category) */}
        {spec.targetOptions.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {spec.targetGroupLabel && (
              <span className="text-xs text-muted-foreground whitespace-nowrap">
                {spec.targetGroupLabel}:
              </span>
            )}
            <div
              className="inline-flex items-center p-0.5 rounded-lg bg-muted border border-border/60"
              role="group"
              aria-label={spec.targetGroupLabel || 'Target option'}
            >
              {spec.targetOptions.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setTargetKey(opt.key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    targetKey === opt.key
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Main Two-Zone Body */}
      <div className="mt-5 grid lg:grid-cols-12 gap-6 lg:gap-8">
        {/* Left Zone (7 cols): Interactive Paper Score Checker */}
        <div className="lg:col-span-7 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-foreground">Check Your Written Score</p>
              <div className="flex items-center gap-3 text-xs">
                {hasAutoFillData && (
                  <button
                    type="button"
                    onClick={handleUseLatestAttempts}
                    className="inline-flex items-center gap-1 text-primary hover:underline font-medium whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Use latest attempts
                  </button>
                )}
                {anyInputPresent && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {/* Paper Input Rows */}
            <div className="space-y-3">
              {evaluation.paperDetails.map((detail) => {
                const { paper, score, sectionalRequiredMarks, sectionalCleared, sectionalGap } = detail;
                const autoMeta = autoFilledMap[paper.key];
                const inputId = `cutoff-input-${exam}-${paper.key}`;

                return (
                  <div
                    key={paper.key}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-border/60 last:border-b-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <label
                        htmlFor={inputId}
                        className="text-sm font-medium text-foreground block"
                      >
                        {paper.label}
                      </label>
                      <p className="text-[11px] text-muted-foreground tabular-nums mt-0.5">
                        Out of {paper.maxMarks}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        {paper.markingRule}
                        {sectionalRequiredMarks !== null && (
                          <>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            Min {paper.sectionalPct}% ({formatMarks(sectionalRequiredMarks)})
                          </>
                        )}
                      </p>
                      {usingAutoFill && autoMeta && (
                        <p className="text-[11px] text-primary/90 mt-0.5">
                          From {autoMeta.attemptTitle} (
                          {new Date(autoMeta.date).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                          })}
                          )
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {/* Dual-coded inline sectional status (text + icon, unboxed) */}
                      {score !== null && sectionalRequiredMarks !== null && (
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap tabular-nums ${
                            sectionalCleared ? 'text-success' : 'text-destructive'
                          }`}
                        >
                          {sectionalCleared ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Clears {paper.sectionalPct}%</span>
                            </>
                          ) : (
                            <>
                              <XCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>−{formatMarks(sectionalGap)} short</span>
                            </>
                          )}
                        </span>
                      )}

                      <div className="relative w-28">
                        <input
                          id={inputId}
                          type="text"
                          inputMode="decimal"
                          value={inputs[paper.key] ?? ''}
                          onChange={(e) => handleScoreChange(paper.key, e.target.value)}
                          placeholder={paper.placeholder}
                          aria-label={`${paper.label} score out of ${paper.maxMarks}`}
                          className="w-full h-9 rounded-md border border-input bg-background px-2.5 pr-11 text-sm font-medium text-foreground text-right tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />
                        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground tabular-nums">
                          /{paper.maxMarks}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live Verdict Summary Strip */}
          <div className={`rounded-lg border p-4 transition-colors ${statusMeta.surfaceClass}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className={`flex items-center gap-2 font-semibold text-sm ${statusMeta.textClass}`}>
                <StatusIcon className="w-4 h-4 shrink-0" />
                <span>{evaluation.headline}</span>
              </div>
              {evaluation.enteredPaperCount > 0 && (
                <p className="text-sm font-bold text-foreground tabular-nums">
                  {formatMarks(evaluation.totalScore)}{' '}
                  <span className="text-xs font-normal text-muted-foreground">
                    / {evaluation.maxTotalMarks}
                  </span>
                </p>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed tabular-nums">
              {evaluation.subline}
            </p>
          </div>
        </div>

        {/* Right Zone (5 cols): Visual Cutoff Band + 5–6 Cycle Official Table */}
        <div className="lg:col-span-5 lg:border-l lg:border-border lg:pl-7 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            {/* Compact Range Band Visualizer */}
            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-semibold text-foreground">
                  Official Written Cutoff Band
                </span>
                <span className="text-muted-foreground tabular-nums">
                  Avg {formatMarks(spec.avgCutoff)} / {spec.maxTotalMarks}
                </span>
              </div>

              <div className="relative h-3 rounded-full bg-muted overflow-visible">
                {/* Historical min–max band */}
                <div
                  className="absolute top-0 h-full rounded-full bg-primary/25 border border-primary/40"
                  style={{
                    left: `${minPct}%`,
                    width: `${Math.max(2, maxPct - minPct)}%`,
                  }}
                  title={`Historical range: ${formatMarks(spec.minCutoff)} – ${formatMarks(spec.maxCutoff)}`}
                />
                {/* Historical average marker */}
                <div
                  className="absolute -top-0.5 h-4 w-0.5 bg-primary"
                  style={{ left: `${avgPct}%` }}
                  title={`Average: ${formatMarks(spec.avgCutoff)}`}
                />
                {/* Live user score marker */}
                {userPct !== null && (
                  <div
                    className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full border-2 border-background shadow-sm transition-all ${
                      evaluation.status === 'safe'
                        ? 'bg-success'
                        : evaluation.status === 'borderline'
                          ? 'bg-warning'
                          : 'bg-destructive'
                    }`}
                    style={{ left: `${userPct}%` }}
                    title={`Your score: ${formatMarks(evaluation.totalScore)}`}
                  />
                )}
              </div>

              <div className="flex items-center justify-between text-[11px] text-muted-foreground mt-1.5 tabular-nums">
                <span>Low: {formatMarks(spec.minCutoff)}</span>
                <span>Avg: {formatMarks(spec.avgCutoff)}</span>
                <span>High: {formatMarks(spec.maxCutoff)}</span>
              </div>
            </div>

            {/* High-density Official Cutoff Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="py-1.5 text-left font-medium">Exam Cycle</th>
                    <th className="py-1.5 text-right font-medium">
                      Written Cutoff ({spec.maxTotalMarks})
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {spec.cycles.map((c, idx) => (
                    <tr
                      key={c.cycle}
                      className={idx === 0 ? 'text-foreground font-medium' : 'text-muted-foreground'}
                    >
                      <td className="py-2 pr-2">
                        <span>{c.cycle}</span>
                        {c.note && (
                          <span className="ml-1.5 text-[11px] text-muted-foreground font-normal">
                            · {c.note}
                          </span>
                        )}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums text-foreground">
                        {formatMarks(c.cutoff)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex items-start gap-2 pt-3 border-t border-border/60 text-[11px] text-muted-foreground leading-relaxed">
            <Info className="w-3.5 h-3.5 mt-0.5 shrink-0 text-muted-foreground" />
            <p>{spec.footnote}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
