import { useEffect, useRef, useState } from 'react';
import { useLocation, Link, useParams, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Question, QuizResult } from '@/types/exam';
import { CheckCircle, XCircle, ArrowRight, Sparkles, Loader2, AlertTriangle, ChevronRight, BarChart3, ListChecks, Trophy, PlaySquare, Heart, RotateCcw } from 'lucide-react';
import QuizFocusPanel from '@/components/result/QuizFocusPanel';
import ShareScoreButton from '@/components/result/ShareScoreButton';
import ExportToRecallButton from '@/components/result/ExportToRecallButton';
import { getResultByIdAsync, calculateNetScore } from '@/lib/quiz-utils';
import { refreshResultContent } from '@/lib/refresh-result-content';
import { GAT_SUBJECT_LABEL } from '@/lib/nda-utils';
import { useAuth } from '@/context/AuthContext';
import { useFeatureFlags } from '@/hooks/useFeatureFlags';
import SEO from '@/components/SEO';
import { examTypeToSlug, quizConfigToSectionPath } from '@/lib/exam-routing';
import { encodeQuizConfig } from '@/lib/quiz-url-state';
import { evaluateSingleAttemptForResult } from '@/lib/cutoffs/historicalCutoffs';

function formatSubjectLabel(subject: string): string {
  return subject === 'GAT' ? GAT_SUBJECT_LABEL : subject;
}

/** Returns max marks for a given exam + subject + question count. Returns null for CDS (no special treatment). */
function getMaxMarks(exam: string, subject: string, questionCount: number): number | null {
  const e = (exam || 'CDS').toUpperCase();
  if (e !== 'NDA') return null;
  const s = (subject || '').toLowerCase();
  return s.includes('math') ? questionCount * 2.5 : questionCount * 4.0;
}

type ReviewFilter = 'all' | 'correct' | 'incorrect' | 'unattempted';

export default function ResultPage() {
  const { resultId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const flags = useFeatureFlags();
  const stateResult = (location.state as { result?: QuizResult } | null)?.result;
  const [result, setResult] = useState<QuizResult | null>(stateResult ?? null);
  const [loading, setLoading] = useState<boolean>(!stateResult);
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('all');
  const [tab, setTab] = useState<'overview' | 'review'>('overview');

  useEffect(() => {
    setTab('overview');
  }, [result?.id]);

  useEffect(() => {
    if (stateResult) return; // already have it from navigation state
    let cancelled = false;
    (async () => {
      setLoading(true);
      const r = await getResultByIdAsync(resultId, user?.id);
      if (!cancelled) {
        setResult(r);
        setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [resultId, user?.id, stateResult]);

  // Overlay current question content over the attempt's snapshot, so a later
  // correction to an option or answer key is reflected in the subject/topic
  // breakdowns rather than replaying what the candidate saw. The stored score
  // and the candidate's answers are untouched — see refresh-result-content.ts.
  const refreshedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!result || refreshedFor.current === result.id) return;
    refreshedFor.current = result.id;
    let cancelled = false;
    (async () => {
      const fresh = await refreshResultContent(result);
      if (!cancelled && fresh && fresh !== result) setResult(fresh);
    })();
    return () => { cancelled = true; };
  }, [result]);

  if (loading) {
    return (
      <div className="min-h-[calc(100vh-3.5rem)] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!result) {
    return (
      <div className="min-h-[calc(100vh-3.5rem)] flex items-center justify-center">
        <div className="text-center">
          <p className="text-muted-foreground mb-4">No result found.</p>
          <Button asChild><Link to="/exams">Go to Exams</Link></Button>
        </div>
      </div>
    );
  }

  const attempted = result.answers.filter(a => a.selectedAnswer !== null).length;
  const isLearnMode = result.config?.isTimed === false;
  const formatTime = (s: number) => `${Math.floor(s / 60)}m ${s % 60}s`;
  const formatQTime = (s: number) => (s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`);

  // Per-question timing. Attempts saved before time tracking existed have no
  // timeTaken values — in that case the timing UI is hidden entirely.
  const questionTimes = result.answers.map(a => a.timeTaken || 0);
  const totalTrackedTime = questionTimes.reduce((sum, t) => sum + t, 0);
  const hasTimeData = totalTrackedTime > 0;
  const maxQuestionTime = Math.max(...questionTimes, 1);
  const slowestIdx = questionTimes.indexOf(maxQuestionTime);

  // Only questions the candidate actually opened — averaging over untouched
  // questions would dilute the number into meaninglessness on long papers.
  const visitedEntries = result.questions
    .map((q, i) => ({ q, a: result.answers[i], i, t: questionTimes[i] }))
    .filter(e => e.t > 0);
  const avgQuestionTime = visitedEntries.length > 0 ? Math.round(totalTrackedTime / visitedEntries.length) : 0;
  const slowestEntries = [...visitedEntries].sort((x, y) => y.t - x.t).slice(0, 10);
  // The per-question bar strip stops being readable past ~50 questions; long
  // papers get the time-sinks list + subject split instead.
  const showTimeStrip = result.questions.length <= 50;

  const pacingBuckets = [
    { label: '< 30s', test: (t: number) => t < 30 },
    { label: '30–60s', test: (t: number) => t >= 30 && t < 60 },
    { label: '1–2m', test: (t: number) => t >= 60 && t < 120 },
    { label: '> 2m', test: (t: number) => t >= 120 },
  ].map(b => {
    let correct = 0, incorrect = 0, unattempted = 0;
    visitedEntries.forEach(({ q, a, t }) => {
      if (!b.test(t)) return;
      if (a.selectedAnswer === null) unattempted++;
      else if (a.selectedAnswer === q.correctAnswer) correct++;
      else incorrect++;
    });
    return { label: b.label, correct, incorrect, unattempted, total: correct + incorrect + unattempted };
  });
  const maxBucketTotal = Math.max(1, ...pacingBuckets.map(p => p.total));

  const subjectTimes = Object.entries(
    result.questions.reduce((m, q, i) => {
      m[q.subject] = (m[q.subject] || 0) + questionTimes[i];
      return m;
    }, {} as Record<string, number>)
  );

  // Time-sinks entries open straight in the solutions console — the review tab
  // is now a palette, so there is no per-question card to scroll to.
  const jumpToQuestion = (i: number) => {
    navigate(`/results/${result.id}/solutions?q=${i + 1}`, { state: { result } });
  };

  const reviewCounts = result.questions.reduce(
    (acc, q, i) => {
      const a = result.answers[i];
      if (a.selectedAnswer === null) acc.unattempted++;
      else if (a.selectedAnswer === q.correctAnswer) acc.correct++;
      else acc.incorrect++;
      return acc;
    },
    { correct: 0, incorrect: 0, unattempted: 0 }
  );

  const filterTabs: { key: ReviewFilter; label: string; count: number; activeClass: string }[] = [
    { key: 'all', label: 'All', count: result.questions.length, activeClass: 'bg-foreground text-background border-foreground' },
    { key: 'correct', label: 'Correct', count: reviewCounts.correct, activeClass: 'bg-success text-white border-success' },
    { key: 'incorrect', label: 'Incorrect', count: reviewCounts.incorrect, activeClass: 'bg-destructive text-white border-destructive' },
    { key: 'unattempted', label: 'Unattempted', count: reviewCounts.unattempted, activeClass: 'bg-muted-foreground text-background border-muted-foreground' },
  ];

  const visibleEntries = result.questions
    .map((q, i) => ({ q, a: result.answers[i], i }))
    .filter(({ q, a }) => {
      const wasAttempted = a.selectedAnswer !== null;
      const isCorrect = a.selectedAnswer === q.correctAnswer;
      if (reviewFilter === 'correct') return wasAttempted && isCorrect;
      if (reviewFilter === 'incorrect') return wasAttempted && !isCorrect;
      if (reviewFilter === 'unattempted') return !wasAttempted;
      return true;
    });

  // Palette groups, in first-appearance order so an NDA paper reads
  // Mathematics then GAT rather than alphabetically. Single-subject papers
  // render one unlabelled group.
  const reviewGroups = visibleEntries.reduce<{ subject: string; entries: typeof visibleEntries }[]>(
    (groups, entry) => {
      const last = groups[groups.length - 1];
      if (last && last.subject === entry.q.subject) last.entries.push(entry);
      else groups.push({ subject: entry.q.subject, entries: [entry] });
      return groups;
    },
    [],
  );

  // Track both attempted (denominator for accuracy) and overall (for skipped count).
  const subjectMap: Record<string, { attempted: number; correct: number; overall: number }> = {};
  const topicMap: Record<string, { attempted: number; correct: number; overall: number }> = {};
  result.questions.forEach((q, i) => {
    const a = result.answers[i];
    if (!subjectMap[q.subject]) subjectMap[q.subject] = { attempted: 0, correct: 0, overall: 0 };
    subjectMap[q.subject].overall++;
    if (!topicMap[q.topic]) topicMap[q.topic] = { attempted: 0, correct: 0, overall: 0 };
    topicMap[q.topic].overall++;
    if (a.selectedAnswer === null) return;
    subjectMap[q.subject].attempted++;
    if (a.selectedAnswer === q.correctAnswer) subjectMap[q.subject].correct++;
    topicMap[q.topic].attempted++;
    if (a.selectedAnswer === q.correctAnswer) topicMap[q.topic].correct++;
  });

  const exam = result.config?.exam || 'CDS';
  const examHubPath = `/exams/${examTypeToSlug(exam)}`;
  const sectionPath = quizConfigToSectionPath(result.config);
  const attemptAgainPath = `${sectionPath}/session?c=${encodeQuizConfig(result.config)}&fresh=true`;
  const primarySubject = result.questions.length > 0 ? result.questions[0].subject : '';
  const maxMarks = getMaxMarks(exam, primarySubject, result.questions.length);

  return (
    <div className="min-h-[calc(100vh-3.5rem)] py-8">
      <SEO
        title={isLearnMode ? 'Learn Session Result' : 'Mock Test Result'}
        description={isLearnMode
          ? `Completed a Learn session with ${result.accuracy}% accuracy on SquadPrep.`
          : `I scored ${result.score} marks with ${result.accuracy}% accuracy on SquadPrep. Check out my performance report!`}
        noIndex
      />
      <div className="container mx-auto px-4 max-w-3xl">
        <div className="flex items-center justify-between gap-3 mb-6 flex-wrap">
          <h1 className="text-2xl font-bold text-foreground">{isLearnMode ? 'Learn Session Result' : 'Mock Test Result'}</h1>
          <div className="flex items-center gap-3 flex-wrap">
            {!isLearnMode && (
              <ShareScoreButton
                exam={exam}
                subject={primarySubject}
                score={result.score}
                total={maxMarks ?? result.questions.length}
                accuracy={result.accuracy}
                mode={result.config?.mode === 'pyq' ? 'pyq' : 'mock'}
              />
            )}
            <ExportToRecallButton result={result} />
          </div>
        </div>

        {/* Score Card */}
        {(() => {
          const accTier =
            result.accuracy < 50 ? 'text-destructive' :
              result.accuracy < 70 ? 'text-warning' :
                result.accuracy < 80 ? 'text-blue-500' :
                  'text-success';
          return (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mb-6">
              {[
                {
                  label: isLearnMode ? 'Correct' : 'Net Score',
                  value: isLearnMode
                    ? `${reviewCounts.correct} / ${result.questions.length}`
                    : maxMarks !== null
                      ? `${result.score} / ${maxMarks}`
                      : `${result.score}`,
                  color: 'bg-primary/5 border-primary/20 text-primary',
                },
                {
                  label: 'Accuracy',
                  value: <span className={accTier}>{result.accuracy}%</span>,
                  color: 'bg-accent/10 border-accent/20 text-foreground',
                },
                {
                  label: 'Time Taken',
                  value: formatTime(result.totalTime),
                  color: 'bg-indigo-500/5 border-indigo-500/20 text-indigo-600 dark:text-indigo-400',
                },
                {
                  label: 'Attempted',
                  value: `${attempted} / ${result.questions.length} Qs`,
                  color: 'bg-amber-500/5 border-amber-500/20 text-amber-600 dark:text-amber-400',
                },
              ].map(item => (
                <div key={item.label} className={`border rounded-xl p-4 text-center shadow-sm ${item.color}`}>
                  <p className="text-2xl font-bold">{item.value}</p>
                  <p className="text-xs font-medium opacity-80 mt-1 uppercase tracking-wider">{item.label}</p>
                </div>
              ))}
            </div>
          );
        })()}

        {/* Quiet one-line historical cutoff reference for timed full-length & PYQ papers */}
        {(() => {
          const cutoffSummary = evaluateSingleAttemptForResult(result);
          if (!cutoffSummary) return null;
          const statusCls =
            cutoffSummary.status === 'safe'
              ? 'text-success'
              : cutoffSummary.status === 'borderline'
                ? 'text-warning'
                : 'text-destructive';
          const Icon =
            cutoffSummary.status === 'safe'
              ? CheckCircle
              : cutoffSummary.status === 'borderline'
                ? AlertTriangle
                : XCircle;
          return (
            <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-lg border border-border bg-card px-4 py-2.5 text-xs">
              <div className="flex items-start sm:items-center gap-2 min-w-0">
                <Icon className={`w-3.5 h-3.5 mt-0.5 sm:mt-0 shrink-0 ${statusCls}`} />
                <p className="text-muted-foreground leading-snug tabular-nums">
                  <span className={`font-semibold ${statusCls}`}>{cutoffSummary.headline}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{cutoffSummary.detail}</span>
                </p>
              </div>
              <Link
                to={`/exams/${cutoffSummary.examSlug}#cutoffs`}
                state={{
                  cutoffPrefill: {
                    paperKey: cutoffSummary.prefillPaperKey,
                    score: cutoffSummary.prefillScore,
                    targetKey: cutoffSummary.prefillTargetKey,
                  },
                }}
                className="inline-flex items-center gap-1 font-medium text-primary hover:underline whitespace-nowrap shrink-0 self-end sm:self-auto"
              >
                Cutoff checker
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
          );
        })()}

        {/* Placed directly under the score card, where attention is highest and
            the candidate has just received the thing being funded. It sat at the
            very bottom first, but between the page buttons and the footer's own
            Support link it read as footer furniture and was easy to miss.
            A bordered strip rather than a button: it should register as part of
            the page, without competing with the report itself. */}
        {flags.support && (
          <div className="mb-6 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 rounded-lg border border-cta/20 bg-cta/5 px-4 py-2.5 text-center text-xs text-foreground/80">
            <Heart className="w-3.5 h-3.5 text-cta shrink-0" fill="currentColor" />
            <span>SquadPrep is free, independent, and has no ads.</span>
            <Link to="/support" className="font-semibold text-cta hover:underline">
              Support adding more PYQs &amp; updates
            </Link>
            <span>if it&apos;s helping your prep.</span>
          </div>
        )}

        {/* Proctoring record — only when the candidate left the exam screen. */}
        {(result.proctorViolations ?? 0) > 0 && (
          <div className="mb-6 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/5 px-4 py-3 text-sm">
            <AlertTriangle className="w-4 h-4 text-warning mt-0.5 shrink-0" />
            <p className="text-muted-foreground">
              You left the exam screen{' '}
              <span className="font-semibold text-foreground">
                {result.proctorViolations} {result.proctorViolations === 1 ? 'time' : 'times'}
              </span>{' '}
              during this test (tab-switch, exiting fullscreen, or a reload attempt). In a real
              proctored exam this is flagged — practising without leaving the screen builds the habit.
            </p>
          </div>
        )}

        {/* Tabbed sections — score cards stay pinned above; the Leaderboard tab
            appears only for shared-paper results (mock / full PYQ). Splits the
            long analysis / review content so users don't scroll. */}
        <div className="flex items-center gap-2 border-b border-border mb-6 overflow-x-auto">
          {([
            { key: 'overview' as const, label: 'Overview', icon: BarChart3 },
            { key: 'review' as const, label: 'Question Review', icon: ListChecks },
          ]).map(t => {
            const Icon = t.icon;
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`flex items-center gap-1.5 px-4 py-2.5 -mb-px text-sm font-semibold border-b-2 whitespace-nowrap transition-colors ${
                  active
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon className="w-4 h-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* ── OVERVIEW TAB ── */}
        {tab === 'overview' && (
        <>
        {/* Per-quiz focus panel */}
        {user ? (
          <div className="mb-8">
            <QuizFocusPanel
              result={result}
              onFilterReview={(filter) => {
                setReviewFilter(filter);
                setTab('review');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </div>
        ) : (
          <div className="mb-8 border border-primary/30 bg-primary/5 rounded-lg p-5 flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="flex-1">
              <p className="text-sm font-semibold text-foreground">Your progress stays saved privately on this device</p>
              <p className="text-xs text-muted-foreground mt-1">
                No account required. Download a quick backup file anytime from Profile or save question packs for 100% offline practice.
              </p>
            </div>
            <div className="flex gap-2 shrink-0 w-full sm:w-auto">
              <Button asChild variant="outline" size="sm" className="flex-1 sm:flex-none">
                <Link to="/offline-exams">Offline Library</Link>
              </Button>
              <Button asChild size="sm" className="flex-1 sm:flex-none">
                <Link to="/profile">Back Up Progress</Link>
              </Button>
            </div>
          </div>
        )}

        {/* Subject Breakdown */}
        <div className="mb-8">
          <h2 className="text-lg font-semibold text-foreground mb-3">Subject-wise Performance</h2>
          <div className="space-y-2">
            {Object.entries(subjectMap).map(([subject, stats]) => {
              const acc = stats.attempted > 0 ? Math.round((stats.correct / stats.attempted) * 100) : 0;
              const skipped = stats.overall - stats.attempted;
              const subjectMaxMarks = getMaxMarks(exam, subject, stats.overall);
              const subjectScore = subjectMaxMarks !== null
                ? calculateNetScore(exam as 'CDS' | 'NDA', subject as any, stats.correct, stats.attempted - stats.correct)
                : null;
              return (
                <div key={subject} className="flex items-center justify-between border border-border rounded-md p-3">
                  <span className="text-sm font-medium text-foreground">{formatSubjectLabel(subject)}</span>
                  <div className="flex items-center gap-3">
                    {subjectScore !== null
                      ? (
                        <span className="text-sm text-muted-foreground">
                          {subjectScore} / {subjectMaxMarks} marks
                          {skipped > 0 && <span className="text-warning ml-1">· {skipped} skipped</span>}
                        </span>
                      )
                      : (
                        <span className="text-sm text-muted-foreground">
                          {stats.correct}/{stats.attempted} of {stats.overall} Qs
                          {skipped > 0 && <span className="text-warning ml-1">· {skipped} skipped</span>}
                        </span>
                      )
                    }
                    <span className={`text-sm font-medium ${stats.attempted === 0 ? 'text-muted-foreground' : acc >= 70 ? 'text-success' : acc >= 40 ? 'text-warning' : 'text-destructive'}`}>
                      {stats.attempted === 0 ? '—' : `${acc}%`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Topic Breakdown */}
        <div className="mb-8">
          <h2 className="text-lg font-semibold text-foreground mb-3">Topic-wise Performance</h2>
          <div className="space-y-2">
            {Object.entries(topicMap).map(([topic, stats]) => {
              const acc = stats.attempted > 0 ? Math.round((stats.correct / stats.attempted) * 100) : 0;
              const skipped = stats.overall - stats.attempted;
              return (
                <div key={topic} className="flex items-center justify-between border border-border rounded-md p-3">
                  <span className="text-sm text-foreground">{topic}</span>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-muted-foreground">
                      {stats.correct}/{stats.attempted} of {stats.overall}
                      {skipped > 0 && <span className="text-warning ml-1">· {skipped} skipped</span>}
                    </span>
                    <span className={`text-sm font-medium ${stats.attempted === 0 ? 'text-muted-foreground' : acc >= 70 ? 'text-success' : acc >= 40 ? 'text-warning' : 'text-destructive'}`}>
                      {stats.attempted === 0 ? '—' : `${acc}%`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Time per Question */}
        {hasTimeData && (
        <div className="mb-8">
          <h2 className="text-lg font-semibold text-foreground mb-3">Time per Question</h2>
          <div className="border border-border rounded-md p-4">
            <div className="flex flex-wrap gap-x-6 gap-y-1 mb-4 text-xs text-muted-foreground">
              <span>Avg per visited question: <span className="font-medium text-foreground">{formatQTime(avgQuestionTime)}</span></span>
              <span>Slowest: <span className="font-medium text-foreground">Q{slowestIdx + 1} · {formatQTime(questionTimes[slowestIdx])}</span></span>
              <span>Total tracked: <span className="font-medium text-foreground">{formatQTime(totalTrackedTime)}</span></span>
            </div>

            {showTimeStrip ? (
            <>
            <div className="relative">
              <div className="flex items-end gap-[2px] h-24" role="img" aria-label="Time spent on each question">
                {result.questions.map((q, i) => {
                  const a = result.answers[i];
                  const t = questionTimes[i];
                  const wasAttempted = a.selectedAnswer !== null;
                  const isCorrect = a.selectedAnswer === q.correctAnswer;
                  const barColor = !wasAttempted ? 'bg-muted-foreground/50' : isCorrect ? 'bg-success' : 'bg-destructive';
                  const status = !wasAttempted ? 'Unattempted' : isCorrect ? 'Correct' : 'Incorrect';
                  return (
                    <div
                      key={q.id}
                      title={`Q${i + 1} · ${formatQTime(t)} · ${status}`}
                      className="flex-1 min-w-0 h-full flex items-end"
                    >
                      <div
                        className={`w-full rounded-t-sm ${barColor}`}
                        style={{ height: `${Math.max(4, Math.round((t / maxQuestionTime) * 100))}%` }}
                      />
                    </div>
                  );
                })}
              </div>
              {/* Average marker */}
              <div
                className="absolute left-0 right-0 border-t border-dashed border-foreground/40 pointer-events-none"
                style={{ bottom: `${Math.min(100, (avgQuestionTime / maxQuestionTime) * 100)}%` }}
              />
            </div>
            <div className="flex justify-between mt-1 text-[10px] text-muted-foreground tabular-nums">
              <span>Q1</span>
              <span>Q{result.questions.length}</span>
            </div>
            </>
            ) : (
            <>
            {/* Long papers: where the time actually went */}
            {slowestEntries.length > 0 && (
            <div className="mb-5">
              <h3 className="text-sm font-medium text-foreground mb-2">Top time sinks</h3>
              <div className="space-y-1">
                {slowestEntries.map(({ q, a, i, t }, rank) => {
                  const wasAttempted = a.selectedAnswer !== null;
                  const isCorrect = a.selectedAnswer === q.correctAnswer;
                  return (
                    <button
                      key={q.id}
                      onClick={() => jumpToQuestion(i)}
                      title="Open this question in the review tab"
                      className="w-full flex items-center gap-3 rounded-md border border-border px-3 py-2 text-left hover:bg-muted/50 transition-colors"
                    >
                      <span className="text-xs text-muted-foreground w-6 shrink-0 tabular-nums">#{rank + 1}</span>
                      <span className="text-sm font-medium text-foreground shrink-0 tabular-nums">Q{i + 1}</span>
                      {wasAttempted ? (
                        isCorrect
                          ? <CheckCircle className="w-3.5 h-3.5 text-success shrink-0" />
                          : <XCircle className="w-3.5 h-3.5 text-destructive shrink-0" />
                      ) : (
                        <span className="w-3.5 h-3.5 rounded-full border border-border shrink-0 inline-block" />
                      )}
                      <span className="text-xs text-muted-foreground flex-1 truncate">{formatSubjectLabel(q.subject)} — {q.topic}</span>
                      <span className="text-sm font-medium text-foreground tabular-nums shrink-0">{formatQTime(t)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            )}

            {/* Time split across subjects — only meaningful on multi-subject papers */}
            {subjectTimes.length > 1 && (
            <div className="mb-5">
              <h3 className="text-sm font-medium text-foreground mb-2">Time by subject</h3>
              <div className="space-y-1.5">
                {subjectTimes.map(([subject, t]) => (
                  <div key={subject} className="flex items-center gap-3">
                    <span className="w-40 text-xs text-muted-foreground truncate shrink-0">{formatSubjectLabel(subject)}</span>
                    <div className="flex-1 h-3 rounded-sm bg-muted overflow-hidden">
                      <div className="h-full bg-primary/70" style={{ width: `${Math.round((t / Math.max(1, totalTrackedTime)) * 100)}%` }} />
                    </div>
                    <span className="w-14 text-xs text-foreground text-right tabular-nums shrink-0">{formatQTime(t)}</span>
                  </div>
                ))}
              </div>
            </div>
            )}
            </>
            )}

            {/* Pacing histogram: how many visited questions fell in each time band */}
            <div className={showTimeStrip ? 'mt-4' : ''}>
              <h3 className="text-sm font-medium text-foreground mb-2">Pacing</h3>
              <div className="space-y-1.5">
                {pacingBuckets.map(b => (
                  <div key={b.label} className="flex items-center gap-3">
                    <span className="w-14 text-xs text-muted-foreground tabular-nums shrink-0">{b.label}</span>
                    <div className="flex-1 h-3 flex items-center gap-[2px]">
                      {b.correct > 0 && (
                        <div className="h-full rounded-sm bg-success" title={`${b.correct} correct`} style={{ width: `${(b.correct / maxBucketTotal) * 100}%` }} />
                      )}
                      {b.incorrect > 0 && (
                        <div className="h-full rounded-sm bg-destructive" title={`${b.incorrect} incorrect`} style={{ width: `${(b.incorrect / maxBucketTotal) * 100}%` }} />
                      )}
                      {b.unattempted > 0 && (
                        <div className="h-full rounded-sm bg-muted-foreground/50" title={`${b.unattempted} viewed but skipped`} style={{ width: `${(b.unattempted / maxBucketTotal) * 100}%` }} />
                      )}
                    </div>
                    <span className="w-12 text-xs text-muted-foreground text-right tabular-nums shrink-0">{b.total} Qs</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-4 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-success inline-block" /> Correct</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-destructive inline-block" /> Incorrect</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-muted-foreground/50 inline-block" /> Unattempted</span>
              {showTimeStrip && (
                <span className="inline-flex items-center gap-1.5"><span className="w-4 border-t border-dashed border-foreground/40 inline-block" /> Average</span>
              )}
            </div>
          </div>
        </div>
        )}

        </>
        )}

        {/* ── QUESTION REVIEW TAB ── */}
        {tab === 'review' && (
        <div className="mb-8" id="question-review">
          <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
            <h2 className="text-lg font-semibold text-foreground">Question Review</h2>
            {/* Opens the same questions in the exam console, one at a time,
                with the correct answer and explanation revealed. Carries the
                active filter across so a filtered list opens filtered. */}
            <Button
              size="sm"
              className="gap-1.5"
              onClick={() =>
                navigate(
                  `/results/${result.id}/solutions${reviewFilter !== 'all' ? `?filter=${reviewFilter}` : ''}`,
                  { state: { result } },
                )
              }
            >
              <PlaySquare className="w-4 h-4" />
              View Solutions
            </Button>
          </div>

          <div className="flex flex-wrap gap-2 mb-4">
            {filterTabs.map(tab => {
              const isActive = reviewFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => setReviewFilter(tab.key)}
                  className={`text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${isActive
                      ? tab.activeClass
                      : 'bg-background text-muted-foreground border-border hover:text-foreground'
                    }`}
                >
                  {tab.label} ({tab.count})
                </button>
              );
            })}
          </div>

          {visibleEntries.length === 0 ? (
            <div className="border border-dashed border-border rounded-md p-6 text-center text-sm text-muted-foreground">
              No {reviewFilter} questions to show.
            </div>
          ) : (
            <>
              {/* One row per question: colour-coded number chip, then topic and
                  subtopic spelled out on screen. Grouped by subject so a
                  two-part NDA paper stays legible. The full stem, options and
                  explanation live in the solutions console — a row is a way in,
                  not a second copy of it. */}
              <div className="space-y-5">
                {reviewGroups.map(group => (
                  <div key={group.subject}>
                    {reviewGroups.length > 1 && (
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                        {formatSubjectLabel(group.subject)}
                        <span className="ml-1.5 font-normal normal-case tracking-normal">
                          ({group.entries.length})
                        </span>
                      </h3>
                    )}
                    <div className="space-y-1">
                      {group.entries.map(({ q, a, i }) => {
                        const wasAttempted = a.selectedAnswer !== null;
                        const status = !wasAttempted
                          ? 'unattempted'
                          : a.selectedAnswer === q.correctAnswer ? 'correct' : 'incorrect';
                        const shape = status === 'correct'
                          ? 'exam-shape-answered'
                          : status === 'incorrect' ? 'exam-shape-notans' : 'exam-shape-notvisit';
                        return (
                          <button
                            key={q.id}
                            onClick={() =>
                              navigate(`/results/${result.id}/solutions?q=${i + 1}`, { state: { result } })
                            }
                            aria-label={`Question ${i + 1}, ${status}, ${q.topic}${q.subtopic ? `, ${q.subtopic}` : ''}. Open in the solutions console.`}
                            className="w-full flex items-center gap-3 rounded-md border border-border px-2.5 py-2 text-left hover:bg-muted/50 hover:border-primary/40 transition-colors"
                          >
                            <span
                              className={`shrink-0 w-8 h-8 text-xs font-semibold flex items-center justify-center ${shape}`}
                              aria-hidden
                            >
                              {i + 1}
                            </span>
                            <span className="flex-1 min-w-0">
                              <span className="block text-sm text-foreground truncate">{q.topic}</span>
                              {q.subtopic && (
                                <span className="block text-xs text-muted-foreground truncate">{q.subtopic}</span>
                              )}
                            </span>
                            {hasTimeData && (
                              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                                {formatQTime(a.timeTaken || 0)}
                              </span>
                            )}
                            <ChevronRight className="shrink-0 w-4 h-4 text-muted-foreground" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-4 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 exam-shape-answered inline-block" /> Correct</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 exam-shape-notans inline-block" /> Incorrect</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 exam-shape-notvisit inline-block" /> Unattempted</span>
              </div>
            </>
          )}

        </div>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <Button asChild className="w-full gap-2 sm:w-auto">
            <Link to={attemptAgainPath} state={{ config: result.config }}>
              <RotateCcw className="h-4 w-4" />
              Attempt Again
            </Link>
          </Button>
          <Button asChild variant="outline" className="w-full sm:w-auto">
            <Link to={examHubPath}>Choose Another Test</Link>
          </Button>
          <Button asChild variant="outline" className="w-full sm:w-auto">
            <Link to="/dashboard">View Dashboard <ArrowRight className="ml-2 w-4 h-4" /></Link>
          </Button>
        </div>

      </div>
    </div>
  );
}
