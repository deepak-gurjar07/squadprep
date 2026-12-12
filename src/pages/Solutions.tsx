import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Question, QuizResult } from '@/types/exam';
import {
  Clock, ChevronLeft, ChevronRight, AlertTriangle, Sun, Moon, Minus, Plus,
  ChevronsLeft, ChevronsRight, User as UserIcon, CheckCircle, XCircle,
  Link2, ArrowLeft, Loader2, Lightbulb,
} from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import LatexRenderer from '@/components/LatexRenderer';
import ReportModal from '@/components/ReportModal';
import BookmarkButton from '@/components/BookmarkButton';
import AskAiQuestionButton from '@/components/ai/AskAiQuestionButton';
import AskAiChatPanel from '@/components/ai/AskAiChatPanel';
import { getStemImageUrls, getOptionImageUrl, getTransformedImageUrl, onTransformError, preloadQuestionsDiagrams } from '@/lib/question-images';
import { getResultByIdAsync } from '@/lib/quiz-utils';
import { refreshResultContent } from '@/lib/refresh-result-content';
import { QUIZ_FONT_SIZES, MAX_QUIZ_FONT_IDX, loadQuizFontIdx, saveQuizFontIdx } from '@/lib/quiz-font-size';
import { GAT_SUBJECT_LABEL } from '@/lib/nda-utils';
import { useAuth } from '@/context/AuthContext';
import { useQuestionBookmarks } from '@/hooks/useQuestionBookmarks';
import SEO from '@/components/SEO';
import { formatPyqQuestionSource } from '@/lib/practice/pyqPaperLabel';
import { PUBLIC_QUESTION_PERMALINKS_TEMPORARILY_DISABLED } from '@/config/availability';

/** Outcome of a single question in a finished attempt. */
type Status = 'correct' | 'incorrect' | 'unattempted';

/** Which questions the palette is restricted to. Mirrors the Result page's
 *  review filters so "View Solutions" from a filtered list stays filtered. */
type Filter = 'all' | 'correct' | 'incorrect' | 'unattempted';

const FILTERS: Filter[] = ['all', 'correct', 'incorrect', 'unattempted'];

function isFilter(v: string | null): v is Filter {
  return v !== null && (FILTERS as string[]).includes(v);
}

function formatSubjectLabel(subject: string): string {
  return subject === 'GAT' ? GAT_SUBJECT_LABEL : subject;
}

function formatClock(s: number): string {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
}

/** Palette shape per outcome. Deliberately reuses the live exam's shape classes
 *  so the console reads identically — only the meaning of each shape changes
 *  (answered→correct, not-answered→incorrect, not-visited→unattempted), which
 *  is why the legend is relabelled alongside it. */
function statusShape(status: Status): string {
  if (status === 'correct') return 'exam-shape-answered';
  if (status === 'incorrect') return 'exam-shape-notans';
  return 'exam-shape-notvisit';
}

// Legend row for the palette sidebar: a shape-coded count chip + its label.
// Clicking one filters the palette to that outcome.
function LegendButton({
  shape, count, label, active, onClick,
}: { shape: string; count: number; label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      title={`Show only ${label.toLowerCase()} questions`}
      className={`flex items-start gap-1.5 text-left rounded px-1 py-0.5 transition-colors ${
        active ? 'bg-muted ring-1 ring-primary/40' : 'hover:bg-muted/60'
      }`}
    >
      <span className={`shrink-0 w-6 h-6 text-[11px] font-semibold flex items-center justify-center ${shape}`}>
        {count}
      </span>
      <span className="text-muted-foreground pt-0.5">{label}</span>
    </button>
  );
}

export default function SolutionsPage() {
  const { resultId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();
  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark');

  // Navigating from the Result page hands the result over directly; a direct
  // hit on the URL re-resolves it (localStorage first, then the user's cloud
  // attempts) exactly as the Result page does.
  const stateResult = (location.state as { result?: QuizResult } | null)?.result;
  const [result, setResult] = useState<QuizResult | null>(stateResult ?? null);
  const [loading, setLoading] = useState(!stateResult);
  const [rehydrating, setRehydrating] = useState(() =>
    Boolean(
      stateResult &&
        Array.isArray(stateResult.questions) &&
        stateResult.questions.some((item) => !item || !Array.isArray(item.options)),
    ),
  );
  const questions = useMemo(
    () => (Array.isArray(result?.questions) ? result.questions : []),
    [result],
  );
  const answers = useMemo(
    () => (Array.isArray(result?.answers) ? result.answers : []),
    [result],
  );
  const bookmarkQuestionIds = useMemo(
    () => questions.map(question => question.id),
    [questions],
  );
  const bookmarkExam = result?.config?.exam ?? 'CDS';
  const bookmarkSource = result
    ? (result.config?.mode === 'pyq' ? `pyq_${bookmarkExam.toLowerCase()}` : `mock_${bookmarkExam.toLowerCase()}`)
    : '';
  const questionBookmarks = useQuestionBookmarks(user?.id, bookmarkSource, bookmarkQuestionIds);

  const [current, setCurrent] = useState(0);
  const [rightPanel, setRightPanel] = useState<'none' | 'palette' | 'ai'>('none');
  const [reportingQuestion, setReportingQuestion] = useState<Question | null>(null);
  const [passageExpanded, setPassageExpanded] = useState(false);
  const [showExplanation, setShowExplanation] = useState(true);
  const [fontSizeIdx, setFontSizeIdx] = useState<number>(loadQuizFontIdx);
  useEffect(() => { saveQuizFontIdx(fontSizeIdx); }, [fontSizeIdx]);
  useEffect(() => { setPassageExpanded(false); }, [current]);

  const filter: Filter = isFilter(searchParams.get('filter')) ? (searchParams.get('filter') as Filter) : 'all';
  const setFilter = (f: Filter) => {
    const next = new URLSearchParams(searchParams);
    if (f === 'all') next.delete('filter');
    else next.set('filter', f);
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    if (stateResult) return;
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

  // The attempt stores a copy of every question, so a later fix to an
  // explanation, option or answer key would otherwise never reach a result
  // already taken. Overlay current content once the result is in hand — the
  // candidate's answers and the stored score are left alone. Best-effort: on
  // any failure the snapshot renders unchanged.
  const refreshedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!result || refreshedFor.current === result.id) return;
    refreshedFor.current = result.id;
    let cancelled = false;
    const isSlimmed = questions.some((item) => !item || !Array.isArray(item.options));
    if (isSlimmed) setRehydrating(true);
    (async () => {
      try {
        let base: QuizResult = result;
        if (isSlimmed && resultId) {
          const fullStored = await getResultByIdAsync(resultId, user?.id);
          if (fullStored && Array.isArray(fullStored.questions) && fullStored.questions.length > 0) {
            base = fullStored;
          }
        }
        const fresh = await refreshResultContent(base);
        const resolved = fresh ?? base;
        if (!cancelled && resolved !== result) setResult(resolved);
      } finally {
        if (!cancelled) setRehydrating(false);
      }
    })();
    return () => { cancelled = true; };
  }, [result, questions, resultId, user?.id]);

  // Per-question outcome, computed once per result.
  const statuses = useMemo<Status[]>(() => {
    if (questions.length === 0) return [];
    return questions.map((q, i) => {
      const sel = answers[i]?.selectedAnswer ?? null;
      if (sel === null) return 'unattempted';
      return sel === q?.correctAnswer ? 'correct' : 'incorrect';
    });
  }, [questions, answers]);

  const counts = useMemo(() => ({
    all: statuses.length,
    correct: statuses.filter(s => s === 'correct').length,
    incorrect: statuses.filter(s => s === 'incorrect').length,
    unattempted: statuses.filter(s => s === 'unattempted').length,
  }), [statuses]);

  // Indices the palette and prev/next walk over, in original question order.
  const visibleIdx = useMemo(
    () => statuses.map((s, i) => ({ s, i })).filter(({ s }) => filter === 'all' || s === filter).map(({ i }) => i),
    [statuses, filter],
  );

  // Land on the requested question when arriving from the Result page's
  // per-question links (?q=12 is 1-based, matching the visible numbering).
  useEffect(() => {
    const raw = searchParams.get('q');
    if (raw === null || questions.length === 0) return;
    const n = parseInt(raw, 10);
    if (Number.isFinite(n) && n >= 1 && n <= questions.length) setCurrent(n - 1);
    // Consume it so later palette clicks aren't yanked back to this question.
    const next = new URLSearchParams(searchParams);
    next.delete('q');
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [questions.length]);

  // Keep `current` inside the active filter. When the filter excludes it, snap
  // to the nearest following match (or the last one) rather than jumping home,
  // so switching filters keeps the reader roughly where they were.
  useEffect(() => {
    if (visibleIdx.length === 0 || visibleIdx.includes(current)) return;
    const after = visibleIdx.find(i => i > current);
    setCurrent(after ?? visibleIdx[visibleIdx.length - 1]);
  }, [visibleIdx, current]);

  const posInFilter = visibleIdx.indexOf(current);
  const goPrev = useCallback(() => {
    if (posInFilter > 0) setCurrent(visibleIdx[posInFilter - 1]);
  }, [posInFilter, visibleIdx]);
  const goNext = useCallback(() => {
    if (posInFilter >= 0 && posInFilter < visibleIdx.length - 1) setCurrent(visibleIdx[posInFilter + 1]);
  }, [posInFilter, visibleIdx]);

  // Arrow-key navigation, matching the live exam console. No 1–4 option keys —
  // answers are locked here.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (reportingQuestion || document.querySelector('[role="dialog"]')) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight') { e.preventDefault(); goNext(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); goPrev(); }
      else if (e.key === 'e' || e.key === 'E') setShowExplanation(v => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goNext, goPrev, reportingQuestion]);

  // Quietly preload and decode diagrams for the next 2 filtered solutions
  useEffect(() => {
    if (questions.length === 0 || posInFilter < 0) return;
    const upcoming = visibleIdx
      .slice(posInFilter + 1, posInFilter + 3)
      .map((idx) => questions[idx]);
    return preloadQuestionsDiagrams(upcoming, { includeExplanation: true });
  }, [questions, visibleIdx, posInFilter]);

  if (loading || rehydrating) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!result || questions.length === 0) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4">
        <div className="text-center">
          <p className="text-muted-foreground mb-4">No result found for these solutions.</p>
          <Button asChild><Link to="/exams">Go to Exams</Link></Button>
        </div>
      </div>
    );
  }

  const safeCurrent = Math.min(Math.max(0, current), questions.length - 1);
  const q = questions[safeCurrent];
  const a = answers[safeCurrent];
  const status = statuses[safeCurrent] ?? 'unattempted';
  const selected = a?.selectedAnswer ?? null;
  const timeTaken = a?.timeTaken || 0;
  const hasTimeData = answers.some(x => (x?.timeTaken || 0) > 0);
  const fontSizeRem = QUIZ_FONT_SIZES[fontSizeIdx];
  const safeOptions = Array.isArray(q?.options) ? q.options : [];
  const optionCount = Math.max(
    safeOptions.length,
    Array.isArray(q?.option_image_urls) ? q.option_image_urls.length : 0,
  );

  const exam = result.config?.exam ?? 'CDS';
  const sectionLabel = `${exam} ${result.config?.mode === 'pyq' ? 'PYQ' : 'Mock'}`;
  const isFullMode =
    result.config?.mode === 'full-length' ||
    result.config?.mode === 'full-length-dynamic' ||
    (result.config?.mode === 'pyq' && result.config?.pyqVariant !== 'custom');

  const candidateName =
    (user?.user_metadata?.full_name as string | undefined)?.trim() ||
    user?.email?.split('@')[0] ||
    'Candidate';

  // Per-question marking scheme. Mirrors calculateNetScore() so the marks shown
  // against each question match how the attempt was actually scored.
  const marks = (() => {
    if (exam === 'AFCAT') return { pos: 3, neg: 1 };
    if (exam === 'NDA') {
      return q.subject === 'Mathematics' ? { pos: 2.5, neg: 0.83 } : { pos: 4, neg: 1.33 };
    }
    if (exam === 'CDS') {
      return q.subject === 'Elementary Mathematics' ? { pos: 1, neg: 0.33 } : { pos: 0.83, neg: 0.28 };
    }
    return { pos: 1, neg: 0.33 };
  })();
  const marksGained = status === 'correct' ? marks.pos : status === 'incorrect' ? -marks.neg : 0;

  const backToResult = () => navigate(`/results/${result.id}`, { state: { result } });

  return (
    <div className="h-screen bg-background flex flex-col overflow-hidden">
      <SEO
        title={`Solutions — Question ${current + 1}`}
        description="Review the correct answers and explanations for your attempt on SquadPrep."
        noIndex
      />

      {/* ── Header strip: title · actions · back ── */}
      <header className="shrink-0 bg-card border-b border-border text-foreground">
        <div className="flex items-stretch justify-between gap-2">
          <div className="flex items-center gap-4 px-4 py-2 min-w-0">
            <span className="font-heading text-base sm:text-lg font-semibold tracking-tight text-heading truncate">
              {sectionLabel} — Solutions
            </span>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 px-3 shrink-0">
            <button
              onClick={toggleTheme}
              title="Toggle theme"
              className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <Button variant="outline" size="sm" onClick={backToResult} className="gap-1">
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Back to Result</span>
              <span className="sm:hidden">Result</span>
            </Button>
          </div>
        </div>
      </header>

      {/* ── Section bar: section pill · score summary ── */}
      <div className="shrink-0 bg-muted/40 border-b border-border">
        <div className="flex items-center justify-between gap-3 px-4 py-1.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-medium text-muted-foreground shrink-0 hidden sm:inline">Sections</span>
            <span className="inline-flex items-center max-w-[40vw] gap-1.5 rounded-full bg-primary/10 text-primary border border-primary/25 text-xs font-medium px-3 py-1 truncate">
              {formatSubjectLabel(q.subject)}
            </span>
            {(() => {
              const pyqSource = formatPyqQuestionSource(q) ||
                (result.config?.pyqYears?.length
                  ? `${result.config.pyqYears.join(', ')}${result.config.pyqSession ? ` S${result.config.pyqSession}` : ''} PYQ`
                  : result.config?.pyqYear
                    ? `${result.config.pyqYear}${result.config.pyqSession ? ` S${result.config.pyqSession}` : ''} PYQ`
                    : result.config?.mode === 'pyq'
                      ? 'PYQ'
                      : null);
              if (pyqSource) {
                return (
                  <span className="inline-flex items-center max-w-[40vw] gap-1.5 rounded-full bg-muted text-foreground/85 border border-border text-xs font-medium px-3 py-1 truncate">
                    {pyqSource}
                  </span>
                );
              }
              return null;
            })()}
          </div>
          <div className="flex items-center gap-3 shrink-0 text-xs">
            <span className="text-success font-medium tabular-nums">{counts.correct} correct</span>
            <span className="text-destructive font-medium tabular-nums">{counts.incorrect} wrong</span>
            <span className="text-muted-foreground font-medium tabular-nums hidden sm:inline">{counts.unattempted} skipped</span>
          </div>
        </div>
      </div>

      {/* ── Body: question area (left) + palette sidebar (right) ── */}
      <div className="flex-1 flex min-h-0 relative">
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Marks bar — what this question actually earned */}
          <div className="shrink-0 px-4 py-1.5 border-b border-border flex items-center justify-between gap-2">
            <span className="text-[11px] sm:text-xs text-muted-foreground truncate">
              {formatSubjectLabel(q.subject)}
              {q.part ? ` • Part ${q.part}` : ''} — {q.topic}{q.subtopic ? ` / ${q.subtopic}` : ''}
            </span>
            <span
              className={`text-[11px] sm:text-xs font-medium shrink-0 tabular-nums ${
                status === 'correct' ? 'text-success' : status === 'incorrect' ? 'text-destructive' : 'text-muted-foreground'
              }`}
            >
              {status === 'correct' ? `+${marks.pos} marks` : status === 'incorrect' ? `${marksGained} marks` : '0 marks · skipped'}
            </span>
          </div>

          {/* Scrollable question + options + explanation */}
          <div className="flex-1 overflow-y-auto px-4 py-3">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                <h2 className="font-heading text-lg font-semibold text-heading">
                  Question No. {current + 1}
                </h2>
                {(() => {
                  const pyqSource = formatPyqQuestionSource(q);
                  if (pyqSource) {
                    return (
                      <span className="inline-flex items-center rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary shrink-0" title={`Paper source: ${pyqSource}`}>
                        {pyqSource}
                      </span>
                    );
                  }
                  return null;
                })()}
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium shrink-0 ${
                    status === 'correct'
                      ? 'bg-success/10 text-success border-success/30'
                      : status === 'incorrect'
                        ? 'bg-destructive/10 text-destructive border-destructive/30'
                        : 'bg-muted text-muted-foreground border-border'
                  }`}
                >
                  {status === 'correct' ? <CheckCircle className="w-3 h-3" /> : status === 'incorrect' ? <XCircle className="w-3 h-3" /> : null}
                  {status === 'correct' ? 'Correct' : status === 'incorrect' ? 'Incorrect' : 'Unattempted'}
                </span>
                {hasTimeData && (
                  <span
                    title="Time you spent on this question"
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-mono tabular-nums text-muted-foreground shrink-0"
                  >
                    <Clock className="w-3 h-3" />
                    {formatClock(timeTaken)}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="flex items-center gap-0.5">
                  <button
                    onClick={() => setFontSizeIdx(i => Math.max(0, i - 1))}
                    disabled={fontSizeIdx === 0}
                    title="Decrease text size"
                    aria-label="Decrease text size"
                    className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span
                    title={`Text size ${fontSizeIdx + 1} of ${QUIZ_FONT_SIZES.length}`}
                    className="text-[10px] text-muted-foreground tabular-nums w-8 text-center select-none"
                  >
                    A{fontSizeIdx + 1}
                  </span>
                  <button
                    onClick={() => setFontSizeIdx(i => Math.min(MAX_QUIZ_FONT_IDX, i + 1))}
                    disabled={fontSizeIdx === MAX_QUIZ_FONT_IDX}
                    title="Increase text size"
                    aria-label="Increase text size"
                    className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                <BookmarkButton
                  questionId={q.id}
                  source={bookmarkSource}
                  exam={exam}
                  subject={q.subject}
                  topic={q.topic}
                  subtopic={q.subtopic ?? undefined}
                  bookmarkState={questionBookmarks.managed ? {
                    bookmark: questionBookmarks.bookmarks.get(q.id) || null,
                    loading: questionBookmarks.loading,
                    onChange: bookmark => questionBookmarks.setBookmark(q.id, bookmark),
                  } : undefined}
                />
                {!PUBLIC_QUESTION_PERMALINKS_TEMPORARILY_DISABLED && result.config?.mode === 'pyq' && q.questionCode && (
                  <Button
                    asChild
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs text-muted-foreground hover:text-foreground gap-1 px-2"
                    title="Open question permalink"
                  >
                    <Link to={`/questions/${q.questionCode.toLowerCase()}`} target="_blank" rel="noopener">
                      <Link2 className="w-3 h-3" />
                      <span className="hidden sm:inline">Permalink</span>
                    </Link>
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs text-muted-foreground hover:text-destructive gap-1 px-2"
                  onClick={() => setReportingQuestion(q)}
                >
                  <AlertTriangle className="w-3 h-3" />
                  <span className="hidden sm:inline">Report</span>
                </Button>
              </div>
            </div>

            <div style={{ fontSize: fontSizeRem }}>
              {q.passage_image_url && (
                <img src={getTransformedImageUrl(q.passage_image_url, 800)} onError={onTransformError} alt="Passage diagram" decoding="async" fetchPriority="high" className="max-w-full lg:max-w-2xl rounded-md border border-border mb-4 bg-white" />
              )}
              {q.passage && (() => {
                const isLong = q.passage.length > 280 || q.passage.split('\n').length > 4;
                return (
                  <div className="mb-4">
                    <LatexRenderer
                      content={q.passage}
                      className={`bg-muted/50 p-4 rounded-md text-foreground border-l-4 border-primary/50 leading-relaxed italic ${isLong && !passageExpanded ? 'line-clamp-4' : ''}`}
                    />
                    {isLong && (
                      <button
                        type="button"
                        onClick={() => setPassageExpanded(v => !v)}
                        className="mt-1 text-xs text-primary hover:underline font-medium"
                      >
                        {passageExpanded ? 'See less' : 'See more'}
                      </button>
                    )}
                  </div>
                );
              })()}
              <LatexRenderer content={q.question || ''} className="text-foreground leading-relaxed" />
              {getStemImageUrls(q).map((url, i) => (
                <img
                  key={i}
                  src={getTransformedImageUrl(url, 800)}
                  onError={onTransformError}
                  alt={`Question diagram ${i + 1}`}
                  decoding="async"
                  fetchPriority={i === 0 ? 'high' : 'auto'}
                  className="max-w-full lg:max-w-2xl rounded-md border border-border mt-4 bg-white"
                />
              ))}
            </div>

            {/* Options — same rows as the exam console, but locked and marked
                up with the outcome: correct answer always green; the
                candidate's wrong pick red. */}
            <div className="mt-5 space-y-1" style={{ fontSize: fontSizeRem }}>
              {Array.from({ length: optionCount }).map((_, i) => {
                const opt = safeOptions[i] ?? '';
                const optImg = getOptionImageUrl(q, i);
                const isCorrect = i === q.correctAnswer;
                const isChosen = i === selected;
                const isWrongChoice = isChosen && !isCorrect;
                const rowCls = isCorrect
                  ? 'border-success/50 bg-success/10'
                  : isWrongChoice
                    ? 'border-destructive/50 bg-destructive/10'
                    : 'border-transparent';
                const letter = String.fromCharCode(65 + i);
                return (
                  <div key={i} className={`exam-text flex items-start gap-3 px-3 py-2.5 rounded-md border ${rowCls}`}>
                    <span className="mt-0.5 w-4 h-4 shrink-0 flex items-center justify-center" aria-hidden>
                      {isCorrect ? (
                        <CheckCircle className="w-4 h-4 text-success" />
                      ) : isWrongChoice ? (
                        <XCircle className="w-4 h-4 text-destructive" />
                      ) : (
                        <span className="w-4 h-4 rounded-full border-2 border-muted-foreground/40 inline-block" />
                      )}
                    </span>
                    <span className="flex-1 min-w-0 text-foreground">
                      <span className="font-medium text-muted-foreground mr-1.5">{letter}.</span>
                      {optImg && (
                        <img
                          src={getTransformedImageUrl(optImg, 600)}
                          onError={onTransformError}
                          alt={`Option ${letter}`}
                          loading="lazy"
                          decoding="async"
                          className="inline-block max-h-32 max-w-full rounded border border-border bg-white align-middle"
                        />
                      )}
                      {opt && <LatexRenderer content={opt} className="inline-block" as="span" />}
                      {(isCorrect || isChosen) && (
                        <span
                          className={`ml-2 align-middle inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                            isCorrect ? 'bg-success/15 text-success' : 'bg-destructive/15 text-destructive'
                          }`}
                        >
                          {isCorrect && isChosen ? 'Your answer · Correct' : isCorrect ? 'Correct answer' : 'Your answer'}
                        </span>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>

            {status === 'unattempted' && (
              <p className="mt-3 text-xs text-muted-foreground italic">You did not attempt this question.</p>
            )}

            {/* Explanation — collapsible so the question can be re-attempted
                mentally before the answer is read. */}
            <div className="mt-6 mb-2 border border-border rounded-md overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-3 py-2 bg-muted/60">
                <button
                  type="button"
                  onClick={() => setShowExplanation(v => !v)}
                  className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left hover:opacity-80 transition-opacity"
                >
                  <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <Lightbulb className="w-4 h-4 text-primary shrink-0" />
                    Explanation
                  </span>
                  <span className="text-xs text-muted-foreground">{showExplanation ? 'Hide' : 'Show'}</span>
                </button>
                <AskAiQuestionButton
                  question={{ ...q, exam: q.exam || exam }}
                  selectedAnswer={selected}
                  questionNumber={current + 1}
                  isChatOpen={rightPanel === 'ai'}
                  onOpenChat={() => setRightPanel(p => (p === 'ai' ? 'none' : 'ai'))}
                />
              </div>
              {showExplanation && (
                <div className="p-3 flex flex-col gap-3" style={{ fontSize: fontSizeRem }}>
                  {q.explanation_image_url && (
                    <img
                      src={getTransformedImageUrl(q.explanation_image_url, 800)}
                      onError={onTransformError}
                      alt="Explanation diagram"
                      loading="lazy"
                      decoding="async"
                      className="max-w-full lg:max-w-2xl rounded-md border border-border bg-white"
                    />
                  )}
                  {q.explanation ? (
                    <LatexRenderer content={q.explanation} className="text-foreground leading-relaxed" />
                  ) : !q.explanation_image_url ? (
                    <p className="text-sm text-muted-foreground italic">No explanation available for this question yet.</p>
                  ) : null}
                </div>
              )}
            </div>
          </div>

          {/* Bottom action bar */}
          <div className="shrink-0 border-t border-border bg-background px-3 py-2.5 flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground tabular-nums">
              {posInFilter >= 0 ? posInFilter + 1 : 0} of {visibleIdx.length}
              {filter !== 'all' && <span className="ml-1">({filter})</span>}
            </span>
            <div className="flex-1" />
            <Button variant="outline" size="sm" onClick={goPrev} disabled={posInFilter <= 0}>
              <ChevronLeft className="w-4 h-4 mr-1" /> Previous
            </Button>
            <Button size="sm" onClick={goNext} disabled={posInFilter < 0 || posInFilter >= visibleIdx.length - 1} className="min-w-[6rem]">
              Next <ChevronRight className="w-4 h-4 ml-1" />
            </Button>
          </div>
        </div>

        {/* Opener tab — shown only when the right sidebar is CLOSED. */}
        {rightPanel === 'none' && (
          <button
            onClick={() => setRightPanel('palette')}
            title="Show question palette"
            className="absolute top-1/2 right-0 -translate-y-1/2 z-30 w-6 h-14 rounded-l-md bg-foreground text-background flex items-center justify-center shadow-md"
          >
            <ChevronsLeft className="w-4 h-4" />
          </button>
        )}

        {/* Palette sidebar — same behaviour as the exam console (pushes on
            desktop, overlays on mobile), but colour-coded by outcome. */}
        {rightPanel === 'palette' && (
          <>
            <div
              className="lg:hidden fixed inset-0 bg-foreground/30 z-20"
              onClick={() => setRightPanel('none')}
            />
            <aside className="fixed lg:relative inset-y-0 right-0 z-20 w-[18rem] sm:w-[19rem] shrink-0 bg-card border-l border-border flex flex-col min-h-0">
              <button
                onClick={() => setRightPanel('none')}
                title="Hide question palette"
                className="absolute top-1/2 -left-6 -translate-y-1/2 z-30 w-6 h-14 rounded-l-md bg-foreground text-background flex items-center justify-center shadow-md"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>

              <div className="shrink-0 flex items-center gap-3 p-3 border-b border-border">
                <div className="w-11 h-11 rounded bg-muted border border-border flex items-center justify-center shrink-0">
                  <UserIcon className="w-6 h-6 text-muted-foreground" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Candidate</div>
                  <div className="text-sm font-semibold text-foreground truncate">{candidateName}</div>
                </div>
              </div>

              {/* Legend doubles as the filter control */}
              <div className="shrink-0 p-3 border-b border-border grid grid-cols-2 gap-x-2 gap-y-2 text-[11px] leading-tight">
                <LegendButton
                  shape="exam-shape-answered" count={counts.correct} label="Correct"
                  active={filter === 'correct'}
                  onClick={() => setFilter(filter === 'correct' ? 'all' : 'correct')}
                />
                <LegendButton
                  shape="exam-shape-notans" count={counts.incorrect} label="Incorrect"
                  active={filter === 'incorrect'}
                  onClick={() => setFilter(filter === 'incorrect' ? 'all' : 'incorrect')}
                />
                <LegendButton
                  shape="exam-shape-notvisit" count={counts.unattempted} label="Unattempted"
                  active={filter === 'unattempted'}
                  onClick={() => setFilter(filter === 'unattempted' ? 'all' : 'unattempted')}
                />
                <LegendButton
                  shape="exam-shape-marked" count={counts.all} label="All questions"
                  active={filter === 'all'}
                  onClick={() => setFilter('all')}
                />
              </div>

              <div className="shrink-0 bg-primary text-primary-foreground px-3 py-2 text-sm font-medium truncate">
                {isFullMode ? formatSubjectLabel(q.subject) : sectionLabel}
              </div>
              <div className="shrink-0 px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                Choose a Question
              </div>

              <div className="flex-1 overflow-y-auto px-3 pb-3">
                {visibleIdx.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-4 text-center">
                    No {filter} questions in this attempt.
                  </p>
                ) : (
                  <div className="grid grid-cols-4 gap-2">
                    {visibleIdx.map(i => (
                      <button
                        key={i}
                        onClick={() => { setCurrent(i); if (window.innerWidth < 1024) setRightPanel('none'); }}
                        title={`Question ${i + 1} — ${statuses[i]}`}
                        className={`relative h-9 w-full text-xs font-semibold flex items-center justify-center transition-all ${statusShape(statuses[i])} ${i === current ? 'ring-2 ring-primary ring-offset-1 ring-offset-card' : ''}`}
                      >
                        {i + 1}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="shrink-0 p-3 border-t border-border">
                <Button onClick={backToResult} variant="outline" className="w-full gap-1">
                  <ArrowLeft className="w-4 h-4" />
                  Back to Result
                </Button>
              </div>
            </aside>
          </>
        )}

        {/* Ask AI sidebar — bottom sheet on mobile, slide-over drawer on tablet,
            and docked right-hand sidebar (matching Question Palette) on desktop. */}
        {rightPanel === 'ai' && (
          <>
            <div
              className="lg:hidden fixed inset-0 bg-foreground/25 backdrop-blur-[2px] z-20"
              onClick={() => setRightPanel('none')}
            />
            <aside className="fixed inset-x-0 bottom-0 h-[82dvh] max-h-[86dvh] rounded-t-2xl border-t border-border shadow-2xl z-30 bg-card flex flex-col min-h-0 overflow-hidden md:overflow-visible md:inset-y-0 md:left-auto md:right-0 md:h-auto md:max-h-none md:w-[26rem] md:max-w-[88vw] md:rounded-none md:border-t-0 md:border-l lg:relative lg:inset-auto lg:z-20 lg:w-[24rem] xl:w-[27rem] 2xl:w-[29rem] lg:shadow-none shrink-0">
              <button
                type="button"
                onClick={() => setRightPanel('none')}
                title="Hide Ask AI sidebar"
                className="hidden md:flex absolute top-1/2 -left-6 -translate-y-1/2 z-30 w-6 h-14 rounded-l-md bg-foreground text-background items-center justify-center shadow-md"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
              <AskAiChatPanel
                question={{ ...q, exam: q.exam || exam }}
                selectedAnswer={selected}
                questionNumber={current + 1}
                onClose={() => setRightPanel('none')}
                onSwitchToPalette={() => setRightPanel('palette')}
                mobileBottomSheet
              />
            </aside>
          </>
        )}
      </div>

      {reportingQuestion && (
        <ReportModal
          question={reportingQuestion}
          onClose={() => setReportingQuestion(null)}
        />
      )}
    </div>
  );
}
