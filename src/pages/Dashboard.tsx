import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import SEO from '@/components/SEO';
import MasteryTimeline from '@/components/dashboard/MasteryTimeline';
import SmartInsights from '@/components/dashboard/SmartInsights';
import TimeEfficiency from '@/components/dashboard/TimeEfficiency';
import DashboardBackupNote from '@/components/dashboard/DashboardBackupNote';
import DashboardGoalsStrip from '@/components/goals/DashboardGoalsStrip';
import { useExam } from '@/context/ExamContext';
import { useAttemptHistory } from '@/hooks/useAttemptHistory';
import {
  computeDashboardStats,
  getPerformanceTier,
  TIER_BAR_CLASSES,
  TIER_CLASSES,
  TIER_LABELS,
  type DashboardModeFilter,
} from '@/lib/quiz-utils';
import { getQuizDisplayTitle } from '@/lib/quiz-display-title';
import { encodeQuizConfig } from '@/lib/quiz-url-state';
import { examTypeToSlug } from '@/lib/exam-routing';
import type { ExamType, QuizResult, Subject } from '@/types/exam';

const PAGE_SIZE = 10;
const EXAM_FILTERS = ['ALL', 'CDS', 'NDA', 'AFCAT', 'CAPF'] as const;
type ExamFilterValue = (typeof EXAM_FILTERS)[number];

const TAB_KEYS = ['overview', 'topics', 'history'] as const;
type TabKey = (typeof TAB_KEYS)[number];

function resolveDashboardTab(raw: string | null): TabKey {
  if (raw === 'overview' || raw === 'topics' || raw === 'history') return raw;
  // Gracefully map legacy tab query params so existing bookmarks/links still land cleanly
  if (raw === 'analytics' || raw === 'deep') return 'topics';
  return 'overview';
}

function formatPaceShort(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return '—';
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

function getMaxMarks(exam: string, subject: string, questionCount: number): number | null {
  const e = (exam || 'CDS').toUpperCase();
  const s = (subject || '').toLowerCase();
  if (e === 'NDA') {
    if (s.includes('math')) return questionCount * 2.5;
    return questionCount * 4.0;
  }
  return null;
}

function getAttemptDisplayTitle(result: QuizResult): string {
  const cfg = result.config;
  if (!cfg) return 'Practice Test';
  if (
    cfg.mode === 'pyq' &&
    cfg.pyqVariant !== 'custom' &&
    cfg.pyqYear !== undefined &&
    cfg.pyqPaper !== undefined
  ) {
    return getQuizDisplayTitle(cfg);
  }
  if (cfg.mode === 'full-length' || cfg.mode === 'full-length-dynamic') {
    return getQuizDisplayTitle(cfg);
  }
  const subjectLabel =
    cfg.subject === 'GAT' ? 'General Ability Test' : cfg.subject || cfg.exam || 'Mixed';
  const partSuffix = cfg.part ? ` (Part ${cfg.part})` : '';
  const topicLabel = cfg.topics?.length ? cfg.topics.join(', ') : cfg.topic;
  const modeTag = cfg.mode === 'pyq' ? 'PYQ' : 'Practice';
  return `${subjectLabel}${partSuffix}${topicLabel ? ` — ${topicLabel}` : ''} · ${modeTag}`;
}

function AccuracyBar({ accuracy }: { accuracy: number }) {
  const tier = getPerformanceTier(accuracy);
  return (
    <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
      <div
        className={`h-full rounded-full transition-all ${TIER_BAR_CLASSES[tier]}`}
        style={{ width: `${Math.max(0, Math.min(100, accuracy))}%` }}
      />
    </div>
  );
}

function TierLabel({ accuracy }: { accuracy: number }) {
  const tier = getPerformanceTier(accuracy);
  return <span className={`text-xs font-semibold ${TIER_CLASSES[tier]}`}>{TIER_LABELS[tier]}</span>;
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const { selectedExam } = useExam();
  const { results: allResults, loading: statsLoading } = useAttemptHistory();

  const [examFilter, setExamFilter] = useState<ExamFilterValue>('ALL');
  const [modeFilter, setModeFilter] = useState<DashboardModeFilter>('ALL');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');
  const [attemptPage, setAttemptPage] = useState(0);

  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = resolveDashboardTab(searchParams.get('tab'));

  const setActiveTab = (next: string) => {
    const params = new URLSearchParams(searchParams);
    params.set('tab', next);
    setSearchParams(params, { replace: true });
  };

  const stats = useMemo(
    () =>
      statsLoading
        ? null
        : computeDashboardStats(allResults, examFilter === 'ALL' ? undefined : examFilter, modeFilter),
    [allResults, statsLoading, examFilter, modeFilter],
  );

  // Reset pagination & subject scope when top-level filters change
  useEffect(() => {
    setAttemptPage(0);
    setSubjectFilter('ALL');
  }, [examFilter, modeFilter]);

  // Infer the best exam for launching a topic drill when viewing "ALL" exams
  const resolveExamForTopic = (subject: string, topic: string): ExamType => {
    if (examFilter !== 'ALL') return examFilter;
    const matched = stats?.allQuizzes.find((r) =>
      r.questions.some((q) => q.subject === subject && q.topic === topic),
    );
    if (matched?.config?.exam) return matched.config.exam;
    return selectedExam;
  };

  const handlePracticeTopic = (subject: string, topic: string) => {
    const targetExam = resolveExamForTopic(subject, topic);
    const slug = examTypeToSlug(targetExam);
    const config = encodeQuizConfig({
      exam: targetExam,
      mode: 'pyq',
      pyqVariant: 'custom',
      subject: subject as Subject,
      topic,
      count: 20,
      isTimed: false,
    });
    navigate(`/exams/${slug}/pyq-topic-wise?c=${config}`);
  };

  if (statsLoading || !stats) {
    return (
      <div className="min-h-[calc(100vh-3.5rem)] py-12 flex flex-col items-center justify-center">
        <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-muted-foreground text-sm">Loading dashboard…</p>
      </div>
    );
  }

  const availableSubjects = Array.from(new Set(stats.hierarchicalStats.map((s) => s.name))).sort();
  const filteredHierarchy =
    subjectFilter === 'ALL'
      ? stats.hierarchicalStats
      : stats.hierarchicalStats.filter((s) => s.name === subjectFilter);

  const overallTier = getPerformanceTier(stats.accuracy);
  const recentAttempts = stats.allQuizzes.slice(0, 3);
  const totalHistoryPages = Math.max(1, Math.ceil(stats.allQuizzes.length / PAGE_SIZE));
  const safeAttemptPage = Math.min(attemptPage, totalHistoryPages - 1);
  const pagedAttempts = stats.allQuizzes.slice(
    safeAttemptPage * PAGE_SIZE,
    (safeAttemptPage + 1) * PAGE_SIZE,
  );

  return (
    <div className="min-h-[calc(100vh-3.5rem)] py-8">
      <SEO
        title="Performance Dashboard"
        description="Track your test performance, analyze topic-wise accuracy, and focus your revision for CDS, NDA, AFCAT, and CAPF exams."
        noIndex
      />

      <div className="container mx-auto px-4 max-w-4xl">
        {/* Header & Filter Controls */}
        <div className="flex flex-col gap-3 mb-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Dashboard</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              {examFilter === 'ALL' ? 'All exams' : examFilter}
              {modeFilter === 'PYQ' ? ' · PYQs only' : modeFilter === 'MOCK' ? ' · Mocks only' : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <div className="flex items-center gap-0.5 bg-muted rounded-lg p-1 overflow-x-auto max-w-full">
              {EXAM_FILTERS.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setExamFilter(f)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    examFilter === f
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {f === 'ALL' ? 'All' : f}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-0.5 bg-muted rounded-lg p-1">
              {(['ALL', 'PYQ', 'MOCK'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setModeFilter(f)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    modeFilter === f
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {f === 'MOCK' ? 'Mocks' : f === 'PYQ' ? 'PYQs' : 'All'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Unified Goals, Countdown & Streak Strip */}
        <DashboardGoalsStrip className="mb-5" />

        {stats.totalQuizzes === 0 ? (
          <div className="border border-border rounded-xl bg-card p-10 text-center space-y-3">
            <h2 className="text-base font-semibold text-foreground">No attempts in this view yet</h2>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              {examFilter === 'ALL' && modeFilter === 'ALL'
                ? 'Finish your first PYQ paper or topic drill to unlock accuracy trends, weak-topic drills, and pacing insights.'
                : `No ${[
                    examFilter !== 'ALL' ? examFilter : '',
                    modeFilter === 'PYQ' ? 'PYQ' : modeFilter === 'MOCK' ? 'mock' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')} attempts recorded yet. Switch the filter above or start a new test.`}
            </p>
            <div className="pt-1">
              <Button asChild>
                <Link to="/exams">Start a Test</Link>
              </Button>
            </div>
          </div>
        ) : (
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="grid w-full grid-cols-3 h-auto mb-5">
              <TabsTrigger value="overview" className="text-xs sm:text-sm whitespace-nowrap">
                Overview
              </TabsTrigger>
              <TabsTrigger value="topics" className="text-xs sm:text-sm whitespace-nowrap">
                Topics &amp; Trends
              </TabsTrigger>
              <TabsTrigger value="history" className="text-xs sm:text-sm whitespace-nowrap tabular-nums">
                History ({stats.allQuizzes.length})
              </TabsTrigger>
            </TabsList>

            {/* ══════════════════════════════════════════════════
                TAB 1 — OVERVIEW (KPIs + Focus Next + Recent)
               ══════════════════════════════════════════════════ */}
            <TabsContent value="overview" className="mt-0 space-y-6 focus-visible:ring-0">
              {/* 4-Column KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Questions Attempted</p>
                  <p className="text-2xl font-bold text-foreground tabular-nums mt-1">
                    {stats.totalAttempted.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-muted-foreground tabular-nums mt-0.5">
                    {stats.totalCorrect.toLocaleString()} correct
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Overall Accuracy</p>
                  <p className={`text-2xl font-bold tabular-nums mt-1 ${TIER_CLASSES[overallTier]}`}>
                    {stats.accuracy}%
                  </p>
                  <p className={`text-[11px] font-medium mt-0.5 ${TIER_CLASSES[overallTier]}`}>
                    {TIER_LABELS[overallTier]}
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Tests Taken</p>
                  <p className="text-2xl font-bold text-foreground tabular-nums mt-1">
                    {stats.totalQuizzes.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Saved locally
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Avg Pace / Q</p>
                  <p className="text-2xl font-bold text-foreground tabular-nums mt-1">
                    {formatPaceShort(stats.avgPaceSeconds)}
                  </p>
                  <p className="text-[11px] text-muted-foreground tabular-nums mt-0.5">
                    {stats.trackedQuestionsCount > 0
                      ? `Across ${stats.trackedQuestionsCount.toLocaleString()} Qs`
                      : 'Take a timed test'}
                  </p>
                </div>
              </div>

              {/* What to focus on: Conditional Insights + Weak-Topic Drills */}
              <SmartInsights
                stats={stats}
                allQuizzes={stats.allQuizzes}
                allResults={allResults}
                examFilter={examFilter}
                fallbackExam={selectedExam}
                onPracticeTopic={handlePracticeTopic}
                onViewTopicBreakdown={() => setActiveTab('topics')}
              />

              {/* Recent Attempts Snapshot */}
              <section className="rounded-xl border border-border bg-card p-5">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-border/60">
                  <h2 className="text-base font-semibold text-foreground">Recent Attempts</h2>
                  {stats.allQuizzes.length > 3 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('history')}
                      className="text-xs font-medium text-primary hover:underline whitespace-nowrap"
                    >
                      View all ({stats.allQuizzes.length})
                    </button>
                  )}
                </div>

                <ul className="divide-y divide-border/60">
                  {recentAttempts.map((r, index) => {
                    const tier = getPerformanceTier(r.accuracy);
                    return (
                      <li
                        key={r.id ? `recent-${r.id}-${index}` : `recent-${index}`}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-foreground truncate">
                            {getAttemptDisplayTitle(r)}
                          </p>
                          <p className="text-xs text-muted-foreground tabular-nums mt-0.5">
                            {new Date(r.date).toLocaleDateString(undefined, {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                            {' · '}
                            {r.questions.length} Qs
                            {r.score !== 0 && ` · Score ${r.score}`}
                          </p>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span className={`text-sm font-semibold tabular-nums ${TIER_CLASSES[tier]}`}>
                            {r.accuracy}%
                          </span>
                          {r.id && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => navigate(`/results/${r.id}`)}
                              className="h-8 px-3 text-xs whitespace-nowrap"
                            >
                              View Result
                            </Button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </TabsContent>

            {/* ══════════════════════════════════════════════════
                TAB 2 — TOPICS & TRENDS (Trend + Tree + Pacing)
               ══════════════════════════════════════════════════ */}
            <TabsContent value="topics" className="mt-0 space-y-6 focus-visible:ring-0">
              {/* Subject Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  Filter accuracy trend and breakdown by subject.
                </p>
                <select
                  aria-label="Filter by subject"
                  value={subjectFilter}
                  onChange={(e) => setSubjectFilter(e.target.value)}
                  className="h-8 rounded-md border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="ALL">All Subjects</option>
                  {availableSubjects.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              {/* Longitudinal Accuracy Trend */}
              <MasteryTimeline allQuizzes={stats.allQuizzes} subjectFilter={subjectFilter} />

              {/* Unified Subject -> Topic -> Subtopic Breakdown */}
              <section className="rounded-xl border border-border bg-card p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-base font-semibold text-foreground">
                      Subject &amp; Topic Breakdown
                    </h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Expand any subject to inspect topic and subtopic accuracy, or launch a targeted drill.
                    </p>
                  </div>
                </div>

                {filteredHierarchy.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-6">
                    No subject breakdown available for this filter yet.
                  </p>
                ) : (
                  <Accordion type="multiple" className="w-full space-y-3">
                    {filteredHierarchy.map((subj) => (
                      <AccordionItem
                        value={`subj-${subj.name}`}
                        key={`subj-${subj.name}`}
                        className="border border-border rounded-lg px-4"
                      >
                        <AccordionTrigger className="hover:no-underline py-3">
                          <div className="flex items-center justify-between w-full gap-3 min-w-0 pr-2">
                            <span
                              className="text-sm font-semibold text-foreground flex-1 min-w-0 truncate text-left"
                              title={subj.name}
                            >
                              {subj.name}
                            </span>
                            <div className="flex items-center gap-3 shrink-0 tabular-nums">
                              <span className="text-xs text-muted-foreground font-normal hidden sm:inline">
                                {subj.correct}/{subj.attempted}
                                {subj.skipped > 0 && ` · ${subj.skipped} skipped`}
                              </span>
                              <span className="text-sm font-bold text-foreground w-10 text-right">
                                {subj.accuracy}%
                              </span>
                              <div className="hidden sm:block sm:w-16 text-right">
                                <TierLabel accuracy={subj.accuracy} />
                              </div>
                            </div>
                          </div>
                        </AccordionTrigger>
                        <AccordionContent className="pt-1 pb-4">
                          <AccuracyBar accuracy={subj.accuracy} />
                          <div className="mt-3 divide-y divide-border/60">
                            {subj.topics.map((top) => {
                              const namedSubtopics = top.subtopics.filter(
                                (s) => s.name !== 'General',
                              );
                              return (
                                <div key={`top-${top.name}`} className="py-2.5 first:pt-2">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="min-w-0 flex-1">
                                      <p className="text-sm font-medium text-foreground truncate">
                                        {top.name}
                                      </p>
                                      <p className="text-[11px] text-muted-foreground tabular-nums">
                                        {top.correct}/{top.attempted} correct
                                        {top.skipped > 0 && ` · ${top.skipped} skipped`}
                                      </p>
                                    </div>

                                    <div className="flex items-center gap-3 shrink-0">
                                      <span
                                        className={`text-sm font-semibold tabular-nums ${
                                          TIER_CLASSES[getPerformanceTier(top.accuracy)]
                                        }`}
                                      >
                                        {top.accuracy}%
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handlePracticeTopic(subj.name, top.name)}
                                        className="text-xs font-medium text-primary hover:underline whitespace-nowrap"
                                      >
                                        Practice
                                      </button>
                                    </div>
                                  </div>

                                  <div className="mt-1.5">
                                    <AccuracyBar accuracy={top.accuracy} />
                                  </div>

                                  {namedSubtopics.length > 0 && (
                                    <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 pl-3">
                                      {namedSubtopics.map((sub) => {
                                        const subTier = getPerformanceTier(sub.accuracy);
                                        return (
                                          <div
                                            key={sub.name}
                                            className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-muted/20 px-2.5 py-1.5 text-xs"
                                          >
                                            <span
                                              className="text-muted-foreground truncate"
                                              title={sub.name}
                                            >
                                              {sub.name}
                                            </span>
                                            <span className="flex items-center gap-2 shrink-0 tabular-nums">
                                              <span className="text-[11px] text-muted-foreground">
                                                {sub.correct}/{sub.attempted}
                                              </span>
                                              <span className={`font-semibold ${TIER_CLASSES[subTier]}`}>
                                                {sub.accuracy}%
                                              </span>
                                            </span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    ))}
                  </Accordion>
                )}
              </section>

              {/* Time & Pacing Efficiency */}
              <TimeEfficiency allQuizzes={stats.allQuizzes} />
            </TabsContent>

            {/* ══════════════════════════════════════════════════
                TAB 3 — HISTORY (Paginated Attempts)
               ══════════════════════════════════════════════════ */}
            <TabsContent value="history" className="mt-0 space-y-4 focus-visible:ring-0">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-foreground">Attempt History</h2>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {stats.allQuizzes.length} attempt{stats.allQuizzes.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="rounded-xl border border-border bg-card divide-y divide-border/60">
                {pagedAttempts.map((r, index) => {
                  const tier = getPerformanceTier(r.accuracy);
                  const maxM = getMaxMarks(
                    r.config?.exam || '',
                    r.config?.subject || '',
                    r.questions.length,
                  );

                  return (
                    <div
                      key={r.id ? `${r.id}-${index}` : `quiz-${safeAttemptPage}-${index}`}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-muted/25 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground">
                          {getAttemptDisplayTitle(r)}
                        </p>
                        <p className="text-xs text-muted-foreground tabular-nums mt-0.5">
                          {new Date(r.date).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                          {' · '}
                          {r.questions.length} Qs
                          {maxM !== null && ` · Max ${maxM} marks`}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 shrink-0">
                        <div className="text-right tabular-nums">
                          <p className={`text-sm font-bold ${TIER_CLASSES[tier]}`}>
                            {r.accuracy}%{' '}
                            <span className="text-xs font-normal text-muted-foreground">acc</span>
                          </p>
                          <p className="text-xs font-medium text-foreground">
                            {r.score}{' '}
                            <span className="text-muted-foreground font-normal">score</span>
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          {r.id && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => navigate(`/results/${r.id}`)}
                              className="h-8 text-xs whitespace-nowrap"
                            >
                              View Result
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                              const urlConfig = encodeQuizConfig(r.config);
                              navigate(`/quiz?c=${urlConfig}`);
                            }}
                            className="h-8 text-xs whitespace-nowrap bg-cta text-cta-foreground hover:bg-cta/90"
                          >
                            Attempt Again
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {totalHistoryPages > 1 && (
                <div className="flex items-center justify-between pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={safeAttemptPage === 0}
                    onClick={() => setAttemptPage((p) => Math.max(0, p - 1))}
                    className="h-8 px-2.5 text-xs gap-1"
                  >
                    <ChevronLeft className="w-4 h-4" /> Prev
                  </Button>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    Page {safeAttemptPage + 1} of {totalHistoryPages}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={safeAttemptPage >= totalHistoryPages - 1}
                    onClick={() => setAttemptPage((p) => Math.min(totalHistoryPages - 1, p + 1))}
                    className="h-8 px-2.5 text-xs gap-1"
                  >
                    Next <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>
              )}

              <div className="pt-2">
                <Button asChild size="sm" variant="outline">
                  <Link to="/exams">Take Another Test</Link>
                </Button>
              </div>
            </TabsContent>
          </Tabs>
        )}

        {/* Subtle permanent reminder to export local backups regularly */}
        <DashboardBackupNote totalAttempts={allResults.length} />
      </div>
    </div>
  );
}
