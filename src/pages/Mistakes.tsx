import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Filter,
  HelpCircle,
  Layers,
  Play,
  Search,
  Sparkles,
  Timer,
  XCircle,
} from 'lucide-react';
import SEO from '@/components/SEO';
import LatexRenderer from '@/components/LatexRenderer';
import MistakesToRecallDialog from '@/components/recall/MistakesToRecallDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAttemptHistory } from '@/hooks/useAttemptHistory';
import { getStemImageUrls, getTransformedImageUrl, onTransformError } from '@/lib/question-images';
import {
  buildMistakeVault,
  filterMistakeVault,
  formatDurationShort,
  getVaultCounts,
  hydrateVaultItems,
  isQuestionHydrated,
  type MistakeCategory,
  type MistakeSort,
  type VaultItem,
} from '@/lib/mistakes/mistakeVault';
import type { ExamType, QuizConfig } from '@/types/exam';
import { toast } from 'sonner';

const PAGE_SIZE = 20;
const TIME_THRESHOLDS = [60, 90, 120, 180] as const;
const BATCH_OPTIONS = [10, 20, 30, 50] as const;

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

function parseInitialCategory(raw: string | null): MistakeCategory {
  if (raw === 'wrong' || raw === 'skipped' || raw === 'slow' || raw === 'all') return raw;
  return 'wrong';
}

export default function MistakesPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { results, loading } = useAttemptHistory();

  const [category, setCategoryState] = useState<MistakeCategory>(() =>
    parseInitialCategory(searchParams.get('tab')),
  );
  const [timeThresholdSec, setTimeThresholdSec] = useState<number>(90);
  const [examFilter, setExamFilter] = useState<'ALL' | ExamType>('ALL');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');
  const [topicFilter, setTopicFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [hideFixed, setHideFixed] = useState(false);
  const [repeatedOnly, setRepeatedOnly] = useState(false);
  const [sort, setSort] = useState<MistakeSort>('recent');
  const [page, setPage] = useState(0);

  // Practice launcher controls
  const [practiceMode, setPracticeMode] = useState<'learn' | 'timed'>('learn');
  const [batchSize, setBatchSize] = useState<number>(20);

  // Expandable question details + Recall modal
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [recallDialogOpen, setRecallDialogOpen] = useState(false);

  const setCategory = (next: MistakeCategory) => {
    setCategoryState(next);
    setPage(0);
    const params = new URLSearchParams(searchParams);
    params.set('tab', next);
    setSearchParams(params, { replace: true });
    if (next === 'slow' && sort === 'most-missed') {
      setSort('slowest');
    }
  };

  // Build deduplicated vault across all local attempts, then rehydrate slimmed
  // question snapshots from Dexie so full stems, options, and explanations load.
  const rawVaultItems = useMemo(() => buildMistakeVault(results), [results]);
  const [allVaultItems, setAllVaultItems] = useState<VaultItem[]>([]);
  const [hydrating, setHydrating] = useState(false);

  useEffect(() => {
    let active = true;
    if (rawVaultItems.length === 0) {
      setAllVaultItems([]);
      setHydrating(false);
      return;
    }
    setHydrating(true);
    hydrateVaultItems(rawVaultItems)
      .then((hydrated) => {
        if (active) setAllVaultItems(hydrated);
      })
      .finally(() => {
        if (active) setHydrating(false);
      });
    return () => {
      active = false;
    };
  }, [rawVaultItems]);

  // Scoped by exam first so tab badges reflect the active exam selection
  const examScopedItems = useMemo(
    () => (examFilter === 'ALL' ? allVaultItems : allVaultItems.filter((i) => i.question.exam === examFilter)),
    [allVaultItems, examFilter],
  );

  const counts = useMemo(
    () => getVaultCounts(examScopedItems, timeThresholdSec, hideFixed),
    [examScopedItems, timeThresholdSec, hideFixed],
  );

  // Available subjects and topics based on active exam
  const availableSubjects = useMemo(() => {
    const set = new Set<string>();
    examScopedItems.forEach((i) => {
      if (i.question.subject) set.add(i.question.subject);
    });
    return Array.from(set).sort();
  }, [examScopedItems]);

  const availableTopics = useMemo(() => {
    const set = new Set<string>();
    examScopedItems.forEach((i) => {
      if (subjectFilter !== 'ALL' && i.question.subject !== subjectFilter) return;
      if (i.question.topic) set.add(i.question.topic);
    });
    return Array.from(set).sort();
  }, [examScopedItems, subjectFilter]);

  const filteredItems = useMemo(
    () =>
      filterMistakeVault(allVaultItems, {
        category,
        timeThresholdSec,
        exam: examFilter,
        subject: subjectFilter,
        topic: topicFilter,
        search,
        hideFixed,
        repeatedOnly,
        sort,
      }),
    [
      allVaultItems,
      category,
      timeThresholdSec,
      examFilter,
      subjectFilter,
      topicFilter,
      search,
      hideFixed,
      repeatedOnly,
      sort,
    ],
  );

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = filteredItems.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleStartPractice = () => {
    if (filteredItems.length === 0) {
      toast.info('No questions match your current filter.');
      return;
    }
    const maxCap = Math.min(filteredItems.length, batchSize === 0 ? 100 : batchSize);
    const chosenQuestions = filteredItems
      .filter((item) => isQuestionHydrated(item.question))
      .slice(0, maxCap)
      .map((item) => item.question);

    if (chosenQuestions.length === 0) {
      toast.error('Question text is not synced on this device yet. Sync packs in Offline Library and try again.');
      return;
    }

    const primaryExam: ExamType =
      examFilter !== 'ALL' ? examFilter : (chosenQuestions[0]?.exam || 'CDS');

    const config: QuizConfig = {
      exam: primaryExam,
      count: chosenQuestions.length,
      subject: subjectFilter !== 'ALL' ? (subjectFilter as QuizConfig['subject']) : undefined,
      topic: topicFilter !== 'ALL' ? topicFilter : undefined,
      mode: 'mixed',
      isTimed: practiceMode === 'timed',
      timeLimit: practiceMode === 'timed' ? Math.max(60, chosenQuestions.length * 60) : undefined,
      order: 'sequential',
    };

    const categoryLabel =
      category === 'wrong'
        ? 'Wrong Questions'
        : category === 'skipped'
          ? 'Skipped Questions'
          : category === 'slow'
            ? `Slow Questions (>${timeThresholdSec}s)`
            : 'Mistake Vault Drill';

    navigate('/quiz?fresh=true', {
      state: {
        config,
        customQuestions: chosenQuestions,
        customTitle: `${primaryExam} · ${categoryLabel}`,
        returnTo: `/mistakes?tab=${category}`,
      },
    });
  };

  const recallDeckSuggestion = useMemo(() => {
    const prefix = examFilter === 'ALL' ? 'SquadPrep' : examFilter;
    const subj = subjectFilter !== 'ALL' ? ` · ${subjectFilter}` : '';
    const cat =
      category === 'wrong'
        ? 'Wrong'
        : category === 'skipped'
          ? 'Skipped'
          : category === 'slow'
            ? 'Slow'
            : 'Mistakes';
    return `${prefix}${subj} · ${cat}`;
  }, [examFilter, subjectFilter, category]);

  const recallQuestions = useMemo(
    () =>
      filteredItems
        .filter((i) => isQuestionHydrated(i.question))
        .slice(0, 60)
        .map((i) => i.question),
    [filteredItems],
  );

  if (loading || hydrating) {
    return (
      <div className="min-h-[calc(100vh-3.5rem)] py-12 flex flex-col items-center justify-center">
        <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-sm text-muted-foreground">
          {hydrating ? 'Loading full question details…' : 'Scanning your past tests…'}
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-3.5rem)] py-8">
      <SEO
        title="Mistake & Speed Vault"
        description="Review and re-practice your wrong, skipped, and time-consuming questions across CDS, NDA, AFCAT, and CAPF mock tests."
        noIndex
      />
      <div className="container mx-auto px-4 max-w-4xl">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Mistake &amp; Speed Vault</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Every wrong, skipped, and time-consuming question from your local tests—filtered for rapid revision.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button asChild variant="outline" size="sm">
              <Link to="/dashboard">Dashboard</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/recall">Open Recall</Link>
            </Button>
          </div>
        </div>

        {results.length === 0 ? (
          <div className="border border-border rounded-xl bg-card p-10 text-center space-y-3">
            <Layers className="w-10 h-10 text-muted-foreground/60 mx-auto" />
            <h2 className="text-lg font-semibold text-foreground">No tests taken yet</h2>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Finish any mock test or PYQ session and your wrong, skipped, and time-consuming questions will automatically appear here.
            </p>
            <div className="pt-2">
              <Button asChild>
                <Link to="/exams">Take a Test</Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {/* 4 Primary Category Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => setCategory('wrong')}
                className={`text-left rounded-xl border p-4 transition-all ${
                  category === 'wrong'
                    ? 'border-destructive bg-destructive/5 ring-1 ring-destructive/30'
                    : 'border-border bg-card hover:bg-muted/40'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold uppercase tracking-wide text-destructive">Wrong</span>
                  <XCircle className="w-4 h-4 text-destructive" />
                </div>
                <div className="text-2xl font-bold text-foreground">{counts.wrong}</div>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {counts.repeatedWrong > 0
                    ? `${counts.repeatedWrong} missed 2+ times`
                    : 'Answered incorrectly'}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setCategory('skipped')}
                className={`text-left rounded-xl border p-4 transition-all ${
                  category === 'skipped'
                    ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                    : 'border-border bg-card hover:bg-muted/40'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Skipped</span>
                  <HelpCircle className="w-4 h-4 text-muted-foreground" />
                </div>
                <div className="text-2xl font-bold text-foreground">{counts.skipped}</div>
                <p className="text-[11px] text-muted-foreground mt-0.5">Left unattempted</p>
              </button>

              <button
                type="button"
                onClick={() => setCategory('slow')}
                className={`text-left rounded-xl border p-4 transition-all ${
                  category === 'slow'
                    ? 'border-amber-500 bg-amber-500/10 ring-1 ring-amber-500/30'
                    : 'border-border bg-card hover:bg-muted/40'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">
                    Time-Consuming
                  </span>
                  <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                </div>
                <div className="text-2xl font-bold text-foreground">{counts.slow}</div>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  &gt;{timeThresholdSec}s ({counts.slowCorrect} slow-but-right)
                </p>
              </button>

              <button
                type="button"
                onClick={() => setCategory('all')}
                className={`text-left rounded-xl border p-4 transition-all ${
                  category === 'all'
                    ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                    : 'border-border bg-card hover:bg-muted/40'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold uppercase tracking-wide text-primary">All Flagged</span>
                  <AlertCircle className="w-4 h-4 text-primary" />
                </div>
                <div className="text-2xl font-bold text-foreground">{counts.all}</div>
                <p className="text-[11px] text-muted-foreground mt-0.5">Wrong, skipped, or slow</p>
              </button>
            </div>

            {/* Filters Panel */}
            <div className="rounded-xl border border-border bg-card p-4 space-y-3.5">
              {/* Contextual sub-controls (Time threshold or Wrong sub-toggles) */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/60">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                    <Filter className="w-3.5 h-3.5" />
                    Exam:
                  </span>
                  <div className="flex items-center gap-1 bg-muted rounded-lg p-0.5">
                    {(['ALL', 'CDS', 'NDA', 'AFCAT', 'CAPF'] as const).map((ex) => (
                      <button
                        key={ex}
                        type="button"
                        onClick={() => {
                          setExamFilter(ex);
                          setSubjectFilter('ALL');
                          setTopicFilter('ALL');
                          setPage(0);
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                          examFilter === ex
                            ? 'bg-background text-foreground shadow-sm'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {ex}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Contextual filter toggles */}
                <div className="flex flex-wrap items-center gap-2">
                  {(category === 'slow' || category === 'all') && (
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <Timer className="w-3.5 h-3.5" />
                        Slow threshold:
                      </span>
                      <div className="flex items-center gap-1 bg-muted rounded-lg p-0.5">
                        {TIME_THRESHOLDS.map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() => {
                              setTimeThresholdSec(sec);
                              setPage(0);
                            }}
                            className={`px-2 py-1 rounded-md text-xs font-semibold transition-all ${
                              timeThresholdSec === sec
                                ? 'bg-background text-foreground shadow-sm'
                                : 'text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            &gt;{sec}s
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {category === 'wrong' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRepeatedOnly((v) => !v);
                          setPage(0);
                        }}
                        className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-colors ${
                          repeatedOnly
                            ? 'border-destructive bg-destructive/10 text-destructive'
                            : 'border-border bg-background text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        Missed 2+ times ({counts.repeatedWrong})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setHideFixed((v) => !v);
                          setPage(0);
                        }}
                        className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-colors ${
                          hideFixed
                            ? 'border-success bg-success/10 text-success'
                            : 'border-border bg-background text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {hideFixed ? 'Hiding fixed later' : 'Hide fixed later'}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Subject / Topic / Sort / Search row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <select
                  aria-label="Filter by subject"
                  value={subjectFilter}
                  onChange={(e) => {
                    setSubjectFilter(e.target.value);
                    setTopicFilter('ALL');
                    setPage(0);
                  }}
                  className="h-9 rounded-md border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="ALL">All Subjects</option>
                  {availableSubjects.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by topic"
                  value={topicFilter}
                  onChange={(e) => {
                    setTopicFilter(e.target.value);
                    setPage(0);
                  }}
                  className="h-9 rounded-md border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="ALL">All Topics</option>
                  {availableTopics.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Sort questions"
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value as MistakeSort);
                    setPage(0);
                  }}
                  className="h-9 rounded-md border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="recent">Sort: Most Recent</option>
                  <option value="slowest">Sort: Slowest First</option>
                  <option value="most-missed">Sort: Most Missed</option>
                </select>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(0);
                    }}
                    placeholder="Search text or topic…"
                    className="h-9 pl-8 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Action Bar: Practice Filtered OR Send to Recall */}
            <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  {filteredItems.length} question{filteredItems.length === 1 ? '' : 's'} ready to revise
                </p>
                <p className="text-xs text-muted-foreground">
                  Launch a targeted re-test or convert these directly into Recall spaced-repetition flashcards.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 bg-background border border-border rounded-md p-0.5">
                  <button
                    type="button"
                    onClick={() => setPracticeMode('learn')}
                    className={`px-2 py-1 rounded text-xs font-medium transition-colors ${
                      practiceMode === 'learn'
                        ? 'bg-primary/10 text-primary'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Learn
                  </button>
                  <button
                    type="button"
                    onClick={() => setPracticeMode('timed')}
                    className={`px-2 py-1 rounded text-xs font-medium transition-colors ${
                      practiceMode === 'timed'
                        ? 'bg-primary/10 text-primary'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Timed
                  </button>
                </div>

                <select
                  aria-label="Practice batch size"
                  value={batchSize}
                  onChange={(e) => setBatchSize(Number(e.target.value))}
                  className="h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground"
                >
                  {BATCH_OPTIONS.map((n) => (
                    <option key={n} value={n}>
                      Up to {n} Qs
                    </option>
                  ))}
                  <option value={0}>All (max 100)</option>
                </select>

                <Button
                  type="button"
                  size="sm"
                  disabled={filteredItems.length === 0}
                  onClick={handleStartPractice}
                  className="bg-cta text-cta-foreground hover:bg-cta/90 gap-1.5"
                >
                  <Play className="w-3.5 h-3.5" />
                  Practice Filtered
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={filteredItems.length === 0}
                  onClick={() => setRecallDialogOpen(true)}
                  className="gap-1.5 bg-background"
                >
                  <Sparkles className="w-3.5 h-3.5 text-primary" />
                  Recall Cards ({Math.min(filteredItems.length, 60)})
                </Button>
              </div>
            </div>

            {/* Question List */}
            {filteredItems.length === 0 ? (
              <div className="rounded-xl border border-border bg-card p-8 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-success mx-auto" />
                <p className="text-sm font-semibold text-foreground">No questions in this view</p>
                <p className="text-xs text-muted-foreground">
                  {category === 'slow'
                    ? `None of your attempted questions took more than ${timeThresholdSec} seconds. Try lowering the slow threshold above.`
                    : 'Try switching tabs or clearing one of your subject/topic filters.'}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {pageItems.map((item) => (
                  <VaultQuestionCard
                    key={item.questionId}
                    item={item}
                    timeThresholdSec={timeThresholdSec}
                    expanded={expandedIds.has(item.questionId)}
                    onToggle={() => toggleExpand(item.questionId)}
                  />
                ))}

                {/* Pagination */}
                {totalPages > 1 && (
                  <div className="flex items-center justify-between pt-2">
                    <span className="text-xs text-muted-foreground">
                      Showing {safePage * PAGE_SIZE + 1}–{Math.min((safePage + 1) * PAGE_SIZE, filteredItems.length)} of{' '}
                      {filteredItems.length}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={safePage === 0}
                        onClick={() => setPage((p) => Math.max(0, p - 1))}
                        className="gap-1"
                      >
                        <ChevronLeft className="w-4 h-4" />
                        Prev
                      </Button>
                      <span className="text-xs font-medium text-foreground">
                        {safePage + 1} / {totalPages}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={safePage >= totalPages - 1}
                        onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                        className="gap-1"
                      >
                        Next
                        <ChevronRight className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Reusable Phase 3.1 Recall Converter Dialog */}
      <MistakesToRecallDialog
        open={recallDialogOpen}
        onOpenChange={setRecallDialogOpen}
        questions={recallQuestions}
        defaultDeckName={recallDeckSuggestion}
      />
    </div>
  );
}

interface VaultQuestionCardProps {
  item: VaultItem;
  timeThresholdSec: number;
  expanded: boolean;
  onToggle: () => void;
}

function VaultQuestionCard({ item, timeThresholdSec, expanded, onToggle }: VaultQuestionCardProps) {
  const q = item.question;
  const stemImages = getStemImageUrls(q);
  const isSlow = item.maxTimeTaken >= timeThresholdSec;

  return (
    <div className="rounded-xl border border-border bg-card overflow-hidden">
      <div className="p-4 space-y-2.5">
        {/* Top Metadata + Badges */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-semibold text-foreground">{q.exam}</span>
            <span className="text-muted-foreground">·</span>
            <span className="text-muted-foreground">{q.subject}</span>
            {q.topic && (
              <>
                <span className="text-muted-foreground">·</span>
                <span className="text-muted-foreground">{q.topic}</span>
              </>
            )}
            {q.pyqYear && (
              <span className="text-[11px] font-mono text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                PYQ {q.pyqYear}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {item.wrongCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-md border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-[11px] font-semibold text-destructive">
                <XCircle className="w-3 h-3" />
                Wrong{item.wrongCount > 1 ? ` ×${item.wrongCount}` : ''}
              </span>
            )}
            {item.skippedCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                <HelpCircle className="w-3 h-3" />
                Skipped{item.skippedCount > 1 ? ` ×${item.skippedCount}` : ''}
              </span>
            )}
            {isSlow && (
              <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                <Clock className="w-3 h-3" />
                Slow · {formatDurationShort(item.maxTimeTaken)}
              </span>
            )}
            {item.hasRecovered && (
              <span className="inline-flex items-center gap-1 rounded-md border border-success/30 bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success">
                <CheckCircle2 className="w-3 h-3" />
                Fixed later
              </span>
            )}
          </div>
        </div>

        {/* Question stem */}
        <div className="text-sm text-foreground leading-relaxed">
          <LatexRenderer content={q.question || ''} />
        </div>

        {/* Expand footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="text-[11px] text-muted-foreground flex items-center gap-3">
            {item.avgTimeTaken > 0 && <span>Avg time: {formatDurationShort(item.avgTimeTaken)}</span>}
            <span>
              Last seen:{' '}
              {new Date(item.lastAttemptDate).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
              })}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggle}
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            <BookOpen className="w-3.5 h-3.5" />
            {expanded ? 'Hide solution' : 'Show answer & explanation'}
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Expanded Options & Worked Explanation */}
      {expanded && (
        <div className="border-t border-border bg-muted/20 p-4 space-y-3">
          {q.passage && (
            <div className="rounded-lg border border-border bg-background p-3 text-xs text-muted-foreground leading-relaxed">
              <p className="font-semibold text-foreground mb-1">Passage</p>
              <LatexRenderer content={q.passage} />
            </div>
          )}

          {stemImages.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {stemImages.map((src, i) => (
                <img
                  key={i}
                  src={getTransformedImageUrl(src, 800)}
                  onError={onTransformError}
                  alt={`Question figure ${i + 1}`}
                  className="max-h-56 rounded-md border border-border bg-white object-contain"
                />
              ))}
            </div>
          )}

          <div className="space-y-1.5">
            {(Array.isArray(q.options) ? q.options : []).map((opt, idx) => {
              const isCorrect = idx === q.correctAnswer;
              const wasPickedWrong =
                item.lastOutcome === 'wrong' && item.lastSelectedAnswer === idx && !isCorrect;
              return (
                <div
                  key={idx}
                  className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 text-xs ${
                    isCorrect
                      ? 'border-success/40 bg-success/10 text-foreground font-medium'
                      : wasPickedWrong
                        ? 'border-destructive/40 bg-destructive/10 text-foreground'
                        : 'border-border bg-background text-muted-foreground'
                  }`}
                >
                  <span className="font-bold shrink-0">{OPTION_LETTERS[idx] || idx + 1}.</span>
                  <div className="flex-1 min-w-0">
                    <LatexRenderer content={opt || ''} />
                  </div>
                  {isCorrect && (
                    <span className="text-[10px] font-semibold text-success shrink-0">Correct</span>
                  )}
                  {wasPickedWrong && (
                    <span className="text-[10px] font-semibold text-destructive shrink-0">Your pick</span>
                  )}
                </div>
              );
            })}
          </div>

          {q.explanation && (
            <div className="rounded-lg border border-border bg-background p-3 text-xs leading-relaxed">
              <p className="font-semibold text-foreground mb-1">Explanation</p>
              <div className="text-muted-foreground">
                <LatexRenderer content={q.explanation} />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
