import { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight, Target, AlertTriangle, ArrowRight, Flame } from 'lucide-react';
import { fetchManifest } from '@/lib/offline/githubSync';
import { db } from '@/lib/offline/db';
import { useExam } from '@/context/ExamContext';
import SEO from '@/components/SEO';
import { RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar, ResponsiveContainer, BarChart, CartesianGrid, XAxis, YAxis, Tooltip as RechartsTooltip, Legend, Bar, Cell } from 'recharts';
import {
  computeDashboardStats,
  StatEntry,
  TIER_CLASSES,
  TIER_BAR_CLASSES,
  TIER_LABELS,
  type DashboardModeFilter,
} from '@/lib/quiz-utils';
import { encodeQuizConfig } from '@/lib/quiz-url-state';
import { examTypeToSlug } from '@/lib/exam-routing';
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from '@/components/ui/accordion';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useAuth } from '@/context/AuthContext';
import MasteryTimeline from '@/components/dashboard/MasteryTimeline';
import ModePerformance from '@/components/dashboard/ModePerformance';
import { useStreak } from '@/hooks/useStreak';
import { useAttemptHistory } from '@/hooks/useAttemptHistory';
import TimeEfficiency from '@/components/dashboard/TimeEfficiency';
import ImprovementHotspots from '@/components/dashboard/ImprovementHotspots';
import SmartInsights from '@/components/dashboard/SmartInsights';
import BackupNudgeBanner from '@/components/BackupNudgeBanner';
import DashboardGoalsStrip from '@/components/goals/DashboardGoalsStrip';

// ─────────────────────────────────────────────────────────
// Performance badge
// ─────────────────────────────────────────────────────────
function TierBadge({ accuracy }: { accuracy: number }) {
  const tier =
    accuracy < 50 ? 'weak' :
      accuracy < 70 ? 'average' :
        accuracy < 80 ? 'good' :
          'excellent';

  const label = TIER_LABELS[tier as keyof typeof TIER_LABELS];
  const cls = TIER_CLASSES[tier as keyof typeof TIER_CLASSES];
  return (
    <span className={`text-xs font-semibold ${cls}`}>{label}</span>
  );
}

// ─────────────────────────────────────────────────────────
// Progress bar
// ─────────────────────────────────────────────────────────
function AccuracyBar({ accuracy }: { accuracy: number }) {
  const tier =
    accuracy < 50 ? 'weak' :
      accuracy < 70 ? 'average' :
        accuracy < 80 ? 'good' :
          'excellent';
  const barCls = TIER_BAR_CLASSES[tier as keyof typeof TIER_BAR_CLASSES];
  return (
    <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
      <div className={`h-full rounded-full transition-all ${barCls}`} style={{ width: `${accuracy}%` }} />
    </div>
  );
}

const PAGE_SIZE = 10;

/** Returns the max possible marks for a quiz based on exam + subject + question count. */
function getMaxMarks(exam: string, subject: string, questionCount: number): number | null {
  const e = (exam || 'CDS').toUpperCase();
  const s = (subject || '').toLowerCase();
  if (e === 'NDA') {
    if (s.includes('math')) return questionCount * 2.5;
    return questionCount * 4.0; // GAT, English, General Knowledge
  }
  return null; // CDS: don't show, just questions
}

// ─────────────────────────────────────────────────────────
// Dashboard page
// ─────────────────────────────────────────────────────────
export default function DashboardPage() {
  return <ActiveDashboardPage />;
}

function ActiveDashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { currentStreak, longestStreak } = useStreak();
  const { results: allResults, loading: statsLoading } = useAttemptHistory();
  const [attemptPage, setAttemptPage] = useState(0);
  const [examFilter, setExamFilter] = useState<'ALL' | 'CDS' | 'NDA' | 'AFCAT'>('ALL');
  const [modeFilter, setModeFilter] = useState<DashboardModeFilter>('ALL');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');

  const { selectedExam } = useExam();
  const [bankCount, setBankCount] = useState<number | string>('...');

  const [searchParams, setSearchParams] = useSearchParams();
  const TAB_KEYS = ['overview', 'analytics', 'deep', 'history'] as const;
  type TabKey = typeof TAB_KEYS[number];
  const activeTab: TabKey = (() => {
    const t = searchParams.get('tab');
    return (TAB_KEYS as readonly string[]).includes(t ?? '') ? (t as TabKey) : 'overview';
  })();
  const setActiveTab = (next: string) => {
    const params = new URLSearchParams(searchParams);
    params.set('tab', next);
    setSearchParams(params, { replace: true });
  };

  const stats = useMemo(() => statsLoading
    ? null
    : computeDashboardStats(allResults, examFilter === 'ALL' ? undefined : examFilter, modeFilter),
  [allResults, statsLoading, examFilter, modeFilter]);

  // Derived stats scoped to the subject filter (for visual analytics charts only)
  const chartStats = stats && subjectFilter !== 'ALL'
    ? computeDashboardStats(
        allResults.filter(r =>
          r.questions.some(q => {
            const subj = q.subject === 'GAT'
              ? ((r.config?.part || '').toString().toUpperCase() === 'A' ? 'English' : 'General Knowledge')
              : q.subject;
            return subj === subjectFilter;
          })
        ),
        examFilter === 'ALL' ? undefined : examFilter,
        modeFilter,
      )
    : stats;

  // Reset view-only filters when the result scope changes (no DB call).
  useEffect(() => {
    setAttemptPage(0); // reset pagination
    setSubjectFilter('ALL');
  }, [examFilter, modeFilter]);

  useEffect(() => {
    let active = true;
    async function fetchBankCount() {
      try {
        const manifest = await fetchManifest(false);
        const manifestTotal = manifest.subjects
          .filter((s) => s.exam === selectedExam)
          .reduce((sum, s) => sum + s.count, 0);
        if (manifestTotal > 0) {
          if (active) setBankCount(manifestTotal);
          return;
        }
        const localCount = await db.questions.where('exam').equals(selectedExam).count();
        if (active) setBankCount(localCount);
      } catch {
        const localCount = await db.questions.where('exam').equals(selectedExam).count();
        if (active) setBankCount(localCount);
      }
    }
    fetchBankCount();
    return () => { active = false; };
  }, [selectedExam]);

  if (statsLoading || !stats) {
    return (
      <div className="min-h-[calc(100vh-3.5rem)] py-8 flex flex-col items-center justify-center">
        <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-muted-foreground text-sm animate-pulse">Loading dashboard...</p>
      </div>
    );
  }

  // Subjects available in the current exam filter (for the subject dropdown)
  const availableSubjects = Array.from(
    new Set(stats.subjectStats.map(s => s.name))
  ).sort();

  const overallAccuracy = stats.accuracy;
  const overallTier =
    overallAccuracy < 50 ? 'weak' :
      overallAccuracy < 70 ? 'average' :
        overallAccuracy < 80 ? 'good' :
          'excellent';

  return (
    <div className="min-h-[calc(100vh-3.5rem)] py-8">
      <SEO
        title="Performance Dashboard"
        description="Track your test performance, analyze topic-wise accuracy, and identify your strengths and weaknesses for CDS, NDA, and AFCAT exams."
        noIndex
      />
      <div className="container mx-auto px-4 max-w-3xl">
        <div className="flex flex-col gap-2 mb-1 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
          {/* Filter Toggles */}
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
              {(['ALL', 'CDS', 'NDA', 'AFCAT'] as const).map(f => (
                <button
                  key={f}
                  onClick={() => setExamFilter(f)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-all ${
                    examFilter === f
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
              {(['ALL', 'PYQ', 'MOCK'] as const).map(f => (
                <button
                  key={f}
                  onClick={() => setModeFilter(f)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-all ${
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
        <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
          <p className="text-muted-foreground text-sm">
            {(() => {
              const examLabel = examFilter === 'ALL' ? 'all exams' : examFilter;
              const modeLabel = modeFilter === 'ALL' ? '' : modeFilter === 'PYQ' ? ' · PYQs only' : ' · Mocks only';
              return `Showing stats for ${examLabel}${modeLabel}.`;
            })()}
          </p>
          <Button asChild variant="outline" size="sm" className="gap-1.5 h-8 text-xs">
            <Link to="/mistakes">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              Mistake &amp; Speed Vault
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </Button>
        </div>

        <BackupNudgeBanner className="mb-4" />
        <DashboardGoalsStrip className="mb-6" />

        {stats.totalQuizzes === 0 ? (
          <div className="border border-border rounded-md p-8 text-center">
            <p className="text-muted-foreground mb-4">
              {(() => {
                const isFiltered = examFilter !== 'ALL' || modeFilter !== 'ALL';
                if (!isFiltered) return 'No tests attempted yet. Start practicing to see your stats.';
                const parts: string[] = [];
                if (examFilter !== 'ALL') parts.push(examFilter);
                if (modeFilter === 'PYQ') parts.push('PYQ');
                if (modeFilter === 'MOCK') parts.push('mock');
                return `No ${parts.join(' ')} tests attempted yet. Switch the filters or start practicing to see stats here.`;
              })()}
            </p>
            <Button asChild><Link to="/exams">Start a Test</Link></Button>
          </div>
        ) : (
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-4 h-auto mb-4">
            <TabsTrigger value="overview" className="text-xs sm:text-sm">Overview</TabsTrigger>
            <TabsTrigger value="analytics" className="text-xs sm:text-sm">Analytics</TabsTrigger>
            <TabsTrigger value="deep" className="text-xs sm:text-sm">Deep Dive</TabsTrigger>
            <TabsTrigger value="history" className="text-xs sm:text-sm">History</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="mt-2 focus-visible:ring-0 focus-visible:ring-offset-0">
            {user && currentStreak > 0 && (
              <div className="flex items-center gap-3 mb-4 w-full bg-orange-500/5 dark:bg-orange-500/10 border border-orange-500/10 rounded-xl p-3 shadow-sm">
                <span className="flex items-center justify-center w-8 h-8 rounded-full bg-orange-100 dark:bg-orange-950/40 text-orange-600 dark:text-orange-500 shrink-0">
                  <Flame className="w-4 h-4 fill-orange-500 text-orange-500 animate-pulse" />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-orange-800 dark:text-orange-300">
                    You're on a {currentStreak}-day learning streak!
                  </p>
                  <p className="text-xs text-orange-600/80 dark:text-orange-400/80 mt-0.5">
                    Longest streak: {longestStreak} day{longestStreak !== 1 ? 's' : ''}. Keep practicing daily to maintain it!
                  </p>
                </div>
              </div>
            )}
        {/* ── Overall Stats Grid ── */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 sm:gap-4 mb-6">
          {[
            { label: 'Questions Attempted', value: stats.totalAttempted, color: 'bg-primary/5 border-primary/20 text-primary' },
            {
              label: 'Overall Accuracy',
              value: (
                <span className={TIER_CLASSES[overallTier as keyof typeof TIER_CLASSES]}>
                  {stats.accuracy}%
                </span>
              ),
              color: 'bg-accent/10 border-accent/20 text-foreground'
            },
            { label: 'Tests Taken', value: stats.totalQuizzes, color: 'bg-amber-500/5 border-amber-500/20 text-amber-600 dark:text-amber-400' },
            { label: 'Percentile Rank', value: stats.percentile, color: 'bg-indigo-500/5 border-indigo-500/20 text-indigo-600 dark:text-indigo-400' },
            (() => {
              const avgSec = stats.deadTimeTimedQuizCount > 0
                ? Math.round(stats.deadTimeSeconds / stats.deadTimeTimedQuizCount)
                : null;
              return {
                label: 'Avg Dead Time',
                value: avgSec === null ? '—' : `${Math.floor(avgSec / 60)}m ${avgSec % 60}s`,
                color: 'bg-rose-500/5 border-rose-500/20 text-rose-600 dark:text-rose-400',
              };
            })(),
          ].map((item, i) => (
            <div key={i} className={`border rounded-xl p-4 text-center shadow-sm relative ${item.color}`}>
              <p className="text-2xl font-bold">{item.value}</p>
              <p className="text-xs font-medium opacity-80 mt-1 uppercase tracking-wider">{item.label}</p>
              {item.label === 'Percentile Rank' && (
                <p className="text-[9px] opacity-60 absolute bottom-1 w-full left-0 text-center">Based on registered users</p>
              )}
              {item.label === 'Avg Dead Time' && (
                <p className="text-[9px] opacity-60 absolute bottom-1 w-full left-0 text-center">
                  Total: {Math.floor(stats.deadTimeSeconds / 60)}m {stats.deadTimeSeconds % 60}s
                </p>
              )}
            </div>
          ))}
        </div>

        {/* ── Smart Insights (top placement — most actionable card) ── */}
        <div className="mb-8">
          <SmartInsights stats={stats} allQuizzes={stats.allQuizzes} />
        </div>

        {/* ── Performance Key ── */}
        <div className="border border-border rounded-md p-3 mb-8 flex flex-wrap gap-4">
          <span className="text-xs text-muted-foreground font-medium">Performance scale:</span>
          {[
            { label: 'Weak', cls: 'text-destructive', range: '<50%' },
            { label: 'Average', cls: 'text-warning', range: '50–69%' },
            { label: 'Good', cls: 'text-blue-500', range: '70–79%' },
            { label: 'Excellent', cls: 'text-success', range: '80%+' },
          ].map(t => (
            <span key={t.label} className="text-xs">
              <span className={`font-semibold ${t.cls}`}>{t.label}</span>
              <span className="text-muted-foreground ml-1">({t.range})</span>
            </span>
          ))}
        </div>

        {/* ── Strong / Weak highlight cards ── */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <div className="border border-border rounded-md p-4 bg-success/5 border-success/20">
            <p className="text-xs text-muted-foreground mb-1 flex items-center gap-1"><Target className="w-3 h-3"/> Strongest Subject</p>
            {stats.strongSubject ? (
              <>
                <p className="text-sm font-semibold text-success break-words" title={stats.strongSubject.name}>{stats.strongSubject.name}</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {stats.strongSubject.accuracy}% accuracy
                </p>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">Not enough data.</p>
            )}
          </div>
          <div className="border border-border rounded-md p-4 bg-destructive/5 border-destructive/20">
            <p className="text-xs text-muted-foreground mb-1 flex items-center gap-1"><AlertTriangle className="w-3 h-3"/> Weakest Subject</p>
            {stats.weakSubject ? (
              <>
                <p className="text-sm font-semibold text-destructive break-words" title={stats.weakSubject.name}>{stats.weakSubject.name}</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {stats.weakSubject.accuracy}% accuracy
                </p>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">Not enough data.</p>
            )}
          </div>
          <div className="border border-border rounded-md p-4 bg-success/5 border-success/20">
            <p className="text-xs text-muted-foreground mb-1 flex items-center gap-1"><Target className="w-3 h-3"/> Strongest Topic</p>
            {stats.strongTopic ? (() => {
              const [subject, topic] = stats.strongTopic.name.split(' — ');
              const topicLabel = topic ?? subject;
              return (
                <>
                  <p className="text-sm font-semibold text-success break-words" title={stats.strongTopic.name}>{topicLabel}</p>
                  {topic && <p className="text-[11px] text-muted-foreground mt-0.5">in {subject}</p>}
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {stats.strongTopic.accuracy}% acc · {stats.strongTopic.attempted} att
                  </p>
                </>
              );
            })() : (
              <p className="text-xs text-muted-foreground">Need 3+ attempts.</p>
            )}
          </div>
          <div className="border border-border rounded-md p-4 bg-destructive/5 border-destructive/20">
            <p className="text-xs text-muted-foreground mb-1 flex items-center gap-1"><AlertTriangle className="w-3 h-3"/> Weakest Topic</p>
            {stats.weakTopic ? (() => {
              const [subject, topic] = stats.weakTopic.name.split(' — ');
              const topicLabel = topic ?? subject;
              const canPractice = !!stats.examFilter;
              return (
                <>
                  <p className="text-sm font-semibold text-destructive break-words" title={stats.weakTopic.name}>{topicLabel}</p>
                  {topic && <p className="text-[11px] text-muted-foreground mt-0.5">in {subject}</p>}
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {stats.weakTopic.accuracy}% acc · {stats.weakTopic.attempted} att
                  </p>
                  {canPractice && (
                    <button
                      onClick={() => {
                        const exam = stats.examFilter as string;
                        const slug = examTypeToSlug(exam as any);
                        const config = encodeQuizConfig({
                          exam: exam as any,
                          mode: 'pyq',
                          pyqVariant: 'custom',
                          subject: subject as any,
                          topic,
                          count: 20,
                          isTimed: false,
                        });
                        navigate(`/exams/${slug}/pyq-topic-wise?c=${config}`);
                      }}
                      className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-destructive hover:text-destructive/80 transition-colors"
                    >
                      Practice this topic <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </>
              );
            })() : (
              <p className="text-xs text-muted-foreground">Need 3+ attempts.</p>
            )}
          </div>
        </div>
          </TabsContent>

          <TabsContent value="analytics" className="mt-2 focus-visible:ring-0 focus-visible:ring-offset-0">
        {/* ── Visual Analytics Charts ── */}
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-foreground">Visual Analytics</h3>
          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="bg-muted text-xs border-none rounded-md px-2 py-1 outline-none cursor-pointer"
          >
            <option value="ALL">All Subjects</option>
            {availableSubjects.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div className="grid md:grid-cols-2 gap-6 mb-8">
          {/* Subject Mastery Radar */}
          <div className="border border-border rounded-xl p-5 bg-card shadow-sm">
            <h3 className="text-sm font-semibold text-foreground mb-4">Subject Mastery</h3>
            <div className="h-64 w-full">
              {stats.subjectStats.length > 2 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart cx="50%" cy="50%" outerRadius="70%" data={stats.subjectStats}>
                    <PolarGrid stroke="hsl(var(--border))" />
                    <PolarAngleAxis dataKey="name" tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 10 }} />
                    <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                    <Radar name="Accuracy" dataKey="accuracy" stroke="hsl(var(--primary))" fill="hsl(var(--primary))" fillOpacity={0.3} />
                    <RechartsTooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))', borderRadius: '8px', color: 'hsl(var(--foreground))' }} itemStyle={{ color: 'hsl(var(--foreground))' }} />
                  </RadarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-sm text-muted-foreground text-center">
                  Attempt at least 3 different subjects to unlock the mastery radar chart.
                </div>
              )}
            </div>
          </div>

          {/* Difficulty Analysis Stacked Bar */}
          <div className="border border-border rounded-xl p-5 bg-card shadow-sm">
            <h3 className="text-sm font-semibold text-foreground mb-1">Difficulty Analysis</h3>
            <p className="text-xs text-muted-foreground mb-4">Easy missed vs Hard attempted.</p>
            <div className="h-64 w-full">
              {chartStats && chartStats.difficultyStats.length > 0 && chartStats.totalAttempted > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartStats!.difficultyStats} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="name" tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <RechartsTooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))', borderRadius: '8px', color: 'hsl(var(--foreground))' }} itemStyle={{ color: 'hsl(var(--foreground))' }} cursor={{ fill: 'hsl(var(--muted))', opacity: 0.4 }} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="correct" name="Correct" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="unattempted" name="Unattempted" stackId="a" fill="#eab308" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="wrong" name="Wrong" stackId="a" fill="#ef4444" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-sm text-muted-foreground text-center">
                  No difficulty data available yet.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── Weakest & Strongest Topics Charts ── */}
        {chartStats && (chartStats.weakest5Topics.length > 0 || chartStats.strongest5Topics.length > 0) && (
          <div className="grid md:grid-cols-2 gap-6 mb-8">
            {/* Weakest 5 */}
            {chartStats.weakest5Topics.length > 0 && (
              <div className="border border-border rounded-xl p-5 bg-card shadow-sm">
                <div className="flex items-center justify-between mb-1">
                  <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5 text-destructive" /> Top 5 Weakest Topics</h3>
                  <span className="text-xs text-muted-foreground">Min. 3 att.</span>
                </div>
                <p className="text-xs text-muted-foreground mb-3">Focus your revision here first.</p>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart layout="vertical" data={chartStats!.weakest5Topics} margin={{ top: 0, right: 40, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
                      <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 10 }} axisLine={false} tickLine={false} />
                      <YAxis type="category" dataKey="name" width={100} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 10 }} axisLine={false} tickLine={false} />
                      <RechartsTooltip
                        contentStyle={{ backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))', borderRadius: '8px', fontSize: '12px', color: 'hsl(var(--foreground))' }}
                        itemStyle={{ color: 'hsl(var(--foreground))' }}
                        cursor={{ fill: 'hsl(var(--muted))', opacity: 0.4 }}
                        formatter={(value, _name, props) => [`${value}% (${props.payload.correct}/${props.payload.attempted})`, 'Accuracy']}
                        labelFormatter={(label) => `Topic: ${label}`}
                      />
                      <Bar dataKey="accuracy" name="Accuracy" radius={[0, 4, 4, 0]}>
                        {chartStats!.weakest5Topics.map((entry, index) => (
                          <Cell key={`w-cell-${index}`} fill={entry.accuracy < 40 ? '#ef4444' : '#eab308'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Strongest 5 */}
            {chartStats.strongest5Topics.length > 0 && (
              <div className="border border-border rounded-xl p-5 bg-card shadow-sm">
                <div className="flex items-center justify-between mb-1">
                  <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5"><Target className="w-3.5 h-3.5 text-success" /> Top 5 Strongest Topics</h3>
                  <span className="text-xs text-muted-foreground">Min. 3 att.</span>
                </div>
                <p className="text-xs text-muted-foreground mb-3">Your most reliable areas.</p>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart layout="vertical" data={chartStats!.strongest5Topics} margin={{ top: 0, right: 40, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
                      <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 10 }} axisLine={false} tickLine={false} />
                      <YAxis type="category" dataKey="name" width={100} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 10 }} axisLine={false} tickLine={false} />
                      <RechartsTooltip
                        contentStyle={{ backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))', borderRadius: '8px', fontSize: '12px', color: 'hsl(var(--foreground))' }}
                        itemStyle={{ color: 'hsl(var(--foreground))' }}
                        cursor={{ fill: 'hsl(var(--muted))', opacity: 0.4 }}
                        formatter={(value, _name, props) => [`${value}% (${props.payload.correct}/${props.payload.attempted})`, 'Accuracy']}
                        labelFormatter={(label) => `Topic: ${label}`}
                      />
                      <Bar dataKey="accuracy" name="Accuracy" radius={[0, 4, 4, 0]}>
                        {chartStats!.strongest5Topics.map((entry, index) => (
                          <Cell key={`s-cell-${index}`} fill={entry.accuracy >= 80 ? '#10b981' : '#3b82f6'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Top 5 Weakest / Strongest Subtopics (subject filter only) ── */}
        {chartStats && subjectFilter !== 'ALL' && (() => {
          type SubRow = { name: string; fullName: string; topic: string; accuracy: number; attempted: number; correct: number };
          const flat: SubRow[] = [];
          for (const subj of chartStats.hierarchicalStats) {
            for (const top of subj.topics) {
              for (const sub of top.subtopics) {
                if (sub.name === 'General') continue;
                if (sub.attempted < 3) continue;
                flat.push({
                  name: sub.name,
                  fullName: `${top.name} — ${sub.name}`,
                  topic: top.name,
                  accuracy: sub.accuracy,
                  attempted: sub.attempted,
                  correct: sub.correct,
                });
              }
            }
          }
          if (flat.length === 0) return null;
          const weakest5Sub = [...flat].sort((a, b) => a.accuracy - b.accuracy).slice(0, 5);
          const strongest5Sub = [...flat].sort((a, b) => b.accuracy - a.accuracy).slice(0, 5);
          return (
            <div className="grid md:grid-cols-2 gap-6 mb-8">
              {/* Weakest 5 subtopics */}
              <div className="border border-border rounded-xl p-5 bg-card shadow-sm">
                <div className="flex items-center justify-between mb-1">
                  <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5 text-destructive" /> Top 5 Weakest Subtopics</h3>
                  <span className="text-xs text-muted-foreground">Min. 3 att.</span>
                </div>
                <p className="text-xs text-muted-foreground mb-3">Drill down further than topics.</p>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart layout="vertical" data={weakest5Sub} margin={{ top: 0, right: 40, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
                      <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 10 }} axisLine={false} tickLine={false} />
                      <YAxis type="category" dataKey="name" width={100} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 10 }} axisLine={false} tickLine={false} />
                      <RechartsTooltip
                        contentStyle={{ backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))', borderRadius: '8px', fontSize: '12px', color: 'hsl(var(--foreground))' }}
                        itemStyle={{ color: 'hsl(var(--foreground))' }}
                        cursor={{ fill: 'hsl(var(--muted))', opacity: 0.4 }}
                        formatter={(value, _name, props) => [`${value}% (${props.payload.correct}/${props.payload.attempted})`, 'Accuracy']}
                        labelFormatter={(_label, payload) => {
                          const p = payload && payload[0] && (payload[0].payload as SubRow);
                          return p ? `${p.topic} — ${p.name}` : '';
                        }}
                      />
                      <Bar dataKey="accuracy" name="Accuracy" radius={[0, 4, 4, 0]}>
                        {weakest5Sub.map((entry, index) => (
                          <Cell key={`ws-cell-${index}`} fill={entry.accuracy < 40 ? '#ef4444' : '#eab308'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Strongest 5 subtopics */}
              <div className="border border-border rounded-xl p-5 bg-card shadow-sm">
                <div className="flex items-center justify-between mb-1">
                  <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5"><Target className="w-3.5 h-3.5 text-success" /> Top 5 Strongest Subtopics</h3>
                  <span className="text-xs text-muted-foreground">Min. 3 att.</span>
                </div>
                <p className="text-xs text-muted-foreground mb-3">The bits you've locked in.</p>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart layout="vertical" data={strongest5Sub} margin={{ top: 0, right: 40, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
                      <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 10 }} axisLine={false} tickLine={false} />
                      <YAxis type="category" dataKey="name" width={100} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 10 }} axisLine={false} tickLine={false} />
                      <RechartsTooltip
                        contentStyle={{ backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))', borderRadius: '8px', fontSize: '12px', color: 'hsl(var(--foreground))' }}
                        itemStyle={{ color: 'hsl(var(--foreground))' }}
                        cursor={{ fill: 'hsl(var(--muted))', opacity: 0.4 }}
                        formatter={(value, _name, props) => [`${value}% (${props.payload.correct}/${props.payload.attempted})`, 'Accuracy']}
                        labelFormatter={(_label, payload) => {
                          const p = payload && payload[0] && (payload[0].payload as SubRow);
                          return p ? `${p.topic} — ${p.name}` : '';
                        }}
                      />
                      <Bar dataKey="accuracy" name="Accuracy" radius={[0, 4, 4, 0]}>
                        {strongest5Sub.map((entry, index) => (
                          <Cell key={`ss-cell-${index}`} fill={entry.accuracy >= 80 ? '#10b981' : '#3b82f6'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          );
        })()}

        {/* ── Topic Heatmap ── */}
        {(() => {
          const heatmapTopics = subjectFilter === 'ALL'
            ? stats.topicHeatmap
            : stats.topicHeatmap.filter(t => t.subject === subjectFilter);
          if (heatmapTopics.length === 0) return null;
          return (
          <div className="mb-8 border border-border rounded-xl p-5 bg-card shadow-sm">
            <div className="flex items-center justify-between mb-1">
              <div className="flex items-baseline gap-3">
                <h3 className="text-sm font-semibold text-foreground">Topic Accuracy Heatmap</h3>
                {subjectFilter !== 'ALL' && (
                  <span className="text-[11px] text-muted-foreground">Filter: {subjectFilter}</span>
                )}
              </div>
              <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm inline-block bg-red-500/80" /> &lt;40%</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm inline-block bg-yellow-500/80" /> 40–69%</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm inline-block bg-blue-500/80" /> 70–79%</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm inline-block bg-emerald-500/80" /> 80%+</span>
              </div>
            </div>
            <p className="text-xs text-muted-foreground mb-4">Each cell is a topic. Hover for details. Grouped by subject.</p>
            {/* Group by subject */}
            {Object.entries(
              heatmapTopics.reduce<Record<string, typeof stats.topicHeatmap>>((acc, t) => {
                if (!acc[t.subject]) acc[t.subject] = [];
                acc[t.subject].push(t);
                return acc;
              }, {})
            ).map(([subject, topics]) => (
              <div key={subject} className="mb-4">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">{subject}</p>
                <div className="flex flex-wrap gap-1.5">
                  {topics.map((t, i) => {
                    const color =
                      t.accuracy < 40 ? 'bg-red-500/75 hover:bg-red-500' :
                      t.accuracy < 70 ? 'bg-yellow-500/75 hover:bg-yellow-500' :
                      t.accuracy < 80 ? 'bg-blue-500/75 hover:bg-blue-500' :
                      'bg-emerald-500/75 hover:bg-emerald-500';
                    return (
                      <div
                        key={i}
                        title={`${t.name}\n${t.accuracy}% accuracy (${t.correct}/${t.attempted})`}
                        className={`group relative cursor-default rounded px-2 py-1 text-[10px] font-medium text-white transition-all ${color}`}
                      >
                        {t.name.length > 16 ? t.name.slice(0, 15) + '…' : t.name}
                        <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 whitespace-nowrap rounded bg-popover border border-border px-2 py-1 text-[10px] text-foreground opacity-0 group-hover:opacity-100 transition-opacity z-10 shadow-md">
                          {t.name} · {t.accuracy}% ({t.correct}/{t.attempted})
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          );
        })()}
          </TabsContent>

          <TabsContent value="deep" className="mt-2 focus-visible:ring-0 focus-visible:ring-offset-0">
        {/* ── Grouped Hierarchical Performance ── */}
        <div className="mb-8 border border-border rounded-xl p-5 bg-card shadow-sm">
          <h2 className="text-lg font-semibold text-foreground mb-4">Deep Performance Analysis</h2>
          {stats.hierarchicalStats.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">No performance data yet.</p>
          ) : (
            <Accordion type="multiple" className="w-full space-y-4">
              {stats.hierarchicalStats.map(subj => (
                <AccordionItem value={`subj-${subj.name}`} key={`subj-${subj.name}`} className="border rounded-lg bg-muted/30 px-4">
                  <AccordionTrigger className="hover:no-underline py-3">
                    <div className="flex items-center justify-between w-full gap-2 min-w-0">
                      <span className="text-base font-semibold text-foreground flex-1 min-w-0 truncate text-left" title={subj.name}>{subj.name}</span>
                      <div className="flex items-center gap-2 sm:gap-4 shrink-0">
                        <span className="text-xs text-muted-foreground font-normal hidden sm:inline">
                          {subj.correct}/{subj.attempted} of {subj.overall} Qs
                          {subj.skipped > 0 && <span className="text-warning ml-1">· {subj.skipped} skipped</span>}
                        </span>
                        <span className="text-sm font-bold text-right">{subj.accuracy}%</span>
                        <div className="hidden sm:block sm:w-16"><TierBadge accuracy={subj.accuracy} /></div>
                      </div>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="pt-2 pb-4">
                    <AccuracyBar accuracy={subj.accuracy} />
                    <div className="mt-4 space-y-3 pl-4 border-l-2 border-border">
                      {subj.topics.map(top => (
                        <Accordion type="single" collapsible key={`top-${top.name}`} className="w-full">
                          <AccordionItem value={`top-${top.name}`} className="border-none">
                            <AccordionTrigger className="hover:no-underline py-2">
                              <div className="flex items-center justify-between w-full gap-2 min-w-0">
                                <span className="text-sm font-medium text-foreground flex-1 min-w-0 truncate text-left" title={top.name}>{top.name}</span>
                                <div className="flex items-center gap-2 sm:gap-4 shrink-0">
                                  <span className="text-xs text-muted-foreground font-normal hidden sm:inline">
                                    {top.correct}/{top.attempted} of {top.overall} Qs
                                    {top.skipped > 0 && <span className="text-warning ml-1">· {top.skipped} skipped</span>}
                                  </span>
                                  <span className="text-sm font-semibold text-right">{top.accuracy}%</span>
                                  <div className="hidden sm:block sm:w-16"><TierBadge accuracy={top.accuracy} /></div>
                                </div>
                              </div>
                            </AccordionTrigger>
                            <AccordionContent className="pt-1 pb-2">
                              <AccuracyBar accuracy={top.accuracy} />
                              {top.subtopics.length > 0 && top.subtopics.some(s => s.name !== 'General') && (
                                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 pl-4">
                                  {top.subtopics.filter(s => s.name !== 'General').map(sub => (
                                    <div key={sub.name} className="flex items-center justify-between bg-background border border-border p-2 rounded-md">
                                      <span className="text-xs text-muted-foreground font-medium truncate" title={sub.name}>{sub.name}</span>
                                      <div className="flex items-center gap-2">
                                        <span className="text-[10px] text-muted-foreground">
                                          {sub.correct}/{sub.attempted} of {sub.overall}
                                          {sub.skipped > 0 && <span className="text-warning ml-1">· {sub.skipped} skipped</span>}
                                        </span>
                                        <span className={`text-xs font-bold ${sub.accuracy >= 70 ? 'text-success' : sub.accuracy >= 40 ? 'text-warning' : 'text-destructive'}`}>
                                          {sub.accuracy}%
                                        </span>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </AccordionContent>
                          </AccordionItem>
                        </Accordion>
                      ))}
                    </div>
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          )}
        </div>

        {/* ── New Insight Sections ── */}
        <div className="mb-8">
          <MasteryTimeline allQuizzes={stats.allQuizzes} subjectFilter={subjectFilter} />
        </div>

        <div className="mb-8">
          <ModePerformance allQuizzes={stats.allQuizzes} />
        </div>

        <div className="mb-8">
          <TimeEfficiency allQuizzes={stats.allQuizzes} />
        </div>

        <div className="mb-8">
          <ImprovementHotspots allQuizzes={stats.allQuizzes} />
        </div>
          </TabsContent>

          <TabsContent value="history" className="mt-2 focus-visible:ring-0 focus-visible:ring-offset-0">
        {/* ── Attempt History (Paginated) ── */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-semibold text-foreground">Attempt History</h2>
            <span className="text-xs text-muted-foreground">{stats.allQuizzes.length} attempts</span>
          </div>
          <div className="space-y-4 mb-4">
            {stats.allQuizzes.slice(attemptPage * PAGE_SIZE, (attemptPage + 1) * PAGE_SIZE).map((r, index) => {
              const acc = r.accuracy;
              const isPyq = r.config.mode === 'pyq';
              const topicLabel = r.config.topics?.length
                ? r.config.topics.join(', ')
                : isPyq
                  ? [
                    r.config.pyqYear ? `PYQ ${r.config.pyqYear}` : 'PYQ',
                    r.config.pyqSession ? `S${r.config.pyqSession}` : '',
                    r.config.pyqPaper ? `Paper ${r.config.pyqPaper}` : '',
                  ].filter(Boolean).join(' / ')
                  : r.config.topic;
              const tierCls =
                acc < 50 ? 'text-destructive' :
                  acc < 70 ? 'text-warning' :
                    acc < 80 ? 'text-blue-500' :
                      'text-success';
              return (
                <div key={r.id ? `${r.id}-${index}` : `quiz-${attemptPage}-${index}`} className="flex flex-col sm:flex-row sm:items-center justify-between border border-border rounded-md p-4 bg-card hover:bg-muted/30 transition-colors gap-4">
                  <div className="flex-1">
                    <p className="text-base font-medium text-foreground mb-1">
                      {(r.config.subject === 'GAT' ? 'General Ability Test' : r.config.subject) || 'Mixed'}{r.config.part ? ` (Part ${r.config.part})` : ''}{topicLabel ? ` — ${topicLabel}` : ''}{isPyq ? ' PYQ' : ' Mock'}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {new Date(r.date).toLocaleDateString()} · {r.questions.length} questions
                      {(() => {
                        const maxM = getMaxMarks(r.config.exam || '', r.config.subject || '', r.questions.length);
                        return maxM !== null ? <span className="ml-1">· Max {maxM} marks</span> : null;
                      })()}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-3 sm:gap-6 shrink-0">
                    <div className="text-right">
                      <p className={`text-lg font-bold ${tierCls}`}>{acc}% <span className="text-xs text-muted-foreground font-normal ml-1">Accuracy</span></p>
                      <p className="text-sm font-semibold text-emerald-500">{r.score} <span className="text-xs text-muted-foreground font-normal">Score</span></p>
                    </div>
                    <div className="flex items-center gap-2">
                      {r.id && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => navigate(`/results/${r.id}`)}
                        >
                          View Result
                        </Button>
                      )}
                      <Button
                        size="sm"
                        className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm"
                        onClick={() => {
                           const urlConfig = encodeQuizConfig(r.config);
                           window.location.href = `/quiz?c=${urlConfig}`;
                        }}
                      >
                        Attempt Again
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pagination controls for Attempts */}
          {Math.ceil(stats.allQuizzes.length / PAGE_SIZE) > 1 && (
            <div className="flex items-center justify-between mt-3">
              <Button
                variant="outline"
                size="sm"
                disabled={attemptPage === 0}
                onClick={() => setAttemptPage(p => p - 1)}
                className="h-8 px-2"
              >
                <ChevronLeft className="w-4 h-4" /> Prev
              </Button>
              <span className="text-xs text-muted-foreground">
                Page {attemptPage + 1} of {Math.ceil(stats.allQuizzes.length / PAGE_SIZE)}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={attemptPage === Math.ceil(stats.allQuizzes.length / PAGE_SIZE) - 1}
                onClick={() => setAttemptPage(p => p + 1)}
                className="h-8 px-2"
              >
                Next <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          )}
        </div>

        <Button asChild>
          <Link to="/exams">Take Another Test</Link>
        </Button>
          </TabsContent>
        </Tabs>
        )}
      </div>
    </div>
  );
}
