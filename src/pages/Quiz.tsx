import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { generateQuiz, calculateResult, saveResult, getQuizTimeLimit, getQuestionMarks } from '@/lib/quiz-utils';
import { Question, QuizAnswer, QuizConfig } from '@/types/exam';
import { Clock, ChevronLeft, ChevronRight, Flag, Eraser, AlertTriangle, Pause, Sun, Moon, Minus, Plus, Info, ChevronsLeft, ChevronsRight, Grid3X3, User as UserIcon, CheckCircle2, XCircle } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import LatexRenderer from '@/components/LatexRenderer';
import ReportModal from '@/components/ReportModal';
import ExamInstructions from '@/components/ExamInstructions';
import BookmarkButton from '@/components/BookmarkButton';
import AskAiQuestionButton from '@/components/ai/AskAiQuestionButton';
import AskAiChatPanel from '@/components/ai/AskAiChatPanel';
import { getStemImageUrls, getOptionImageUrl, getTransformedImageUrl, onTransformError, preloadQuestionsDiagrams } from '@/lib/question-images';
import { useAuth } from '@/context/AuthContext';
import { useStreak } from '@/hooks/useStreak';
import { useQuestionBookmarks } from '@/hooks/useQuestionBookmarks';
import { decodeQuizConfig } from '@/lib/quiz-url-state';
import { getQuizDisplayTitle } from '@/lib/quiz-display-title';
import { formatPyqQuestionSource } from '@/lib/practice/pyqPaperLabel';
import { getExamSectionLabel, isExamSectionSlug } from '@/lib/exam-routing';
import { QUIZ_FONT_SIZES, MAX_QUIZ_FONT_IDX, loadQuizFontIdx, saveQuizFontIdx } from '@/lib/quiz-font-size';
import { deleteSession, getSessionKey, loadSession, saveSession } from '@/lib/quiz-session';
import SEO from '@/components/SEO';
import { getOfflineQuiz } from '@/lib/offline-storage';
import { db } from '@/lib/offline/db';
import { ensurePaperQuestions, ensureQuestionsForExamSubject } from '@/lib/offline/githubSync';
import { requestPersistentStorage } from '@/lib/offline/storageHealth';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

// Legend row for the palette sidebar: a shape-coded count chip + its label.
// The chip reuses the same .exam-shape-* classes as the palette cells so the
// legend and grid always read identically.
function LegendItem({ shape, count, label, tick }: { shape: string; count: number; label: string; tick?: boolean }) {
  return (
    <div className="flex items-start gap-1.5">
      <span className={`relative shrink-0 w-6 h-6 text-[11px] font-semibold flex items-center justify-center ${shape}`}>
        {count}
        {tick && (
          <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-success border border-card flex items-center justify-center">
            <svg viewBox="0 0 8 8" className="w-2 h-2 text-white" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M1 4l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </span>
        )}
      </span>
      <span className="text-muted-foreground pt-0.5">{label}</span>
    </div>
  );
}

export default function QuizPage() {
  const { user } = useAuth();
  const { recordActivity } = useStreak();
  const { examSlug, sectionSlug } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { theme, setTheme } = useTheme();
  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark');

  const navState = location.state as {
    config?: QuizConfig;
    customQuestions?: Question[];
    customTitle?: string;
    returnTo?: string;
  } | null;
  const stateConfig = navState?.config;
  const stateCustomQuestions = navState?.customQuestions;
  const stateCustomTitle = navState?.customTitle;
  const stateReturnTo = navState?.returnTo;
  const configParam = searchParams.get('c');
  const config = useMemo(() => stateConfig ?? decodeQuizConfig(configParam), [stateConfig, configParam]);
  const isLearnMode = config?.isTimed === false;

  const fallbackPath = stateReturnTo || (examSlug && sectionSlug ? `/exams/${examSlug}/${sectionSlug}` : '/exams');
  const returnDestination = stateReturnTo === '/mistakes' || stateReturnTo?.startsWith('/mistakes')
    ? 'Mistake Vault'
    : stateReturnTo === '/dashboard'
      ? 'Dashboard'
      : isExamSectionSlug(sectionSlug)
        ? getExamSectionLabel(sectionSlug)
        : 'Exams';

  const [questions, setQuestions] = useState<Question[]>([]);
  const bookmarkQuestionIds = useMemo(() => questions.map(question => question.id), [questions]);
  const bookmarkSource = config
    ? (config.mode === 'pyq' ? `pyq_${config.exam.toLowerCase()}` : `mock_${config.exam.toLowerCase()}`)
    : '';
  const questionBookmarks = useQuestionBookmarks(user?.id, bookmarkSource, bookmarkQuestionIds);
  const [answers, setAnswers] = useState<QuizAnswer[]>([]);
  const [current, setCurrent] = useState(0);
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const [totalTimeLimit, setTotalTimeLimit] = useState(0);
  // Live seconds spent on the current question (carried time from earlier
  // visits + the ongoing visit). Display only — the source of truth stays in
  // answers[i].timeTaken via commitTimeSpent().
  const [questionSeconds, setQuestionSeconds] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  // Proctoring: how many times the candidate left the exam screen (tab-switch,
  // fullscreen-exit, or reload attempt). Recorded and shown, but never forces a
  // submit. `exitWasViolation` distinguishes an involuntary leave (warn) from
  // the candidate tapping Pause themselves (neutral copy).
  const [violations, setViolations] = useState(0);
  const [exitWasViolation, setExitWasViolation] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Pre-test instructions gate. Shown only for a fresh attempt; resuming a
  // paused session skips straight in. `started` holds the timer until the
  // candidate clicks "I am ready to begin".
  const [showInstructions, setShowInstructions] = useState(false);
  const [started, setStarted] = useState(false);
  // Palette (question panel) collapsed by default; the candidate opens it via
  // the edge tab. On desktop it pushes the question area (doesn't overlay).
  const [showQuestionPanel, setShowQuestionPanel] = useState(false);
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [visited, setVisited] = useState<Set<number>>(new Set([0]));
  const [checkedQuestions, setCheckedQuestions] = useState<Set<number>>(new Set());
  const [fontSizeIdx, setFontSizeIdx] = useState<number>(loadQuizFontIdx);
  const [passageExpanded, setPassageExpanded] = useState(false);
  const [showShortcutHint, setShowShortcutHint] = useState(false);
  useEffect(() => { saveQuizFontIdx(fontSizeIdx); }, [fontSizeIdx]);
  // Reset passage expansion and close AI sidebar if moving to an unchecked question.
  useEffect(() => {
    setPassageExpanded(false);
    if (!checkedQuestions.has(current)) {
      setShowAiPanel(false);
    }
  }, [current, checkedQuestions]);
  const fontSizeRem = QUIZ_FONT_SIZES[fontSizeIdx];
  const timeSpentRef = useRef<number>(Date.now());
  const exitingRef = useRef(false);
  // Points at the latest handleSubmit closure. The wall-clock timer effect is
  // set up once (stable deps), so it must call submit through this ref to reach
  // the current answers/timeLeft rather than a stale snapshot from setup time.
  const handleSubmitRef = useRef<(() => void) | null>(null);
  // Tracks whether we were actually in fullscreen, so the proctor guard fires
  // only on a genuine EXIT. A failed re-enter (e.g. sandboxed iframe) can emit
  // a fullscreenchange with no element — without this it would reopen the card
  // the instant the candidate dismisses it.
  const wasFullscreenRef = useRef(false);
  // True while the pause/warning card is up. Per-question time is frozen for
  // this whole span so "away" time never lands in question analytics.
  const awayRef = useRef(false);
  // Latest commitTimeSpent, so the leave handlers can bank per-question time at
  // the exact instant of leaving (an effect could be deferred by a backgrounded
  // tab and over-count the away time).
  const commitTimeSpentRef = useRef<() => void>(() => {});

  const commitTimeSpent = () => {
    const now = Date.now();
    if (isLearnMode && checkedQuestions.has(current)) {
      timeSpentRef.current = now;
      return;
    }
    const elapsedSeconds = Math.round((now - timeSpentRef.current) / 1000);
    if (elapsedSeconds > 0 && answers.length > current) {
      setAnswers(prev => prev.map((a, i) => i === current ? { ...a, timeTaken: (a.timeTaken || 0) + elapsedSeconds } : a));
    }
    timeSpentRef.current = now;
  };
  commitTimeSpentRef.current = commitTimeSpent;

  // Pause the quiz: freeze per-question time at this instant and raise the card.
  // `reason` is 'violation' for an involuntary leave (counts a strike) or
  // 'manual' when the candidate taps Pause. Guarded so the duplicate signals a
  // single tab-switch emits (visibilitychange + fullscreenchange) count once.
  const pauseQuiz = (reason: 'violation' | 'manual') => {
    if (awayRef.current) return;
    awayRef.current = true;
    commitTimeSpentRef.current();
    setExitWasViolation(reason === 'violation');
    if (reason === 'violation') setViolations(v => v + 1);
    setShowExitConfirm(true);
  };

  // Resume after a pause: drop the paused span from the per-question stopwatch
  // (reset the anchor to now) and re-lock fullscreen. Idempotent via awayRef so
  // it's safe to call from both the button and the dialog's onOpenChange.
  const resumeQuiz = () => {
    setShowExitConfirm(false);
    if (!awayRef.current) return;
    awayRef.current = false;
    timeSpentRef.current = Date.now();
    if (!isLearnMode) enterFullscreen();
  };

  useEffect(() => {
    if (!config) { navigate(fallbackPath); return; }
    const activeConfig = config;
    
    async function loadQuiz() {
      try {
        setLoading(true);

        const freshRequested = searchParams.get('fresh') === 'true';

        if (freshRequested) {
          await startFresh();
          return;
        }

        const session = loadSession(getSessionKey(activeConfig));
        if (session) {
          const mergeWithLiveRows = (items: Question[], rows: Array<Question | undefined>) => {
            const liveMap = new Map<string, Question>();
            rows.forEach((row) => {
              if (row) liveMap.set(row.id, row);
            });
            return items.map((item) => {
              const live = liveMap.get(item.id);
              if (!live) return item;
              return {
                ...item,
                question: live.question ?? item.question,
                options: Array.isArray(live.options) && live.options.length > 0 ? live.options : item.options,
                explanation: live.explanation ?? item.explanation,
                passage: live.passage ?? item.passage,
                image_url: live.image_url ?? item.image_url,
                passage_image_url: live.passage_image_url ?? item.passage_image_url,
                explanation_image_url: live.explanation_image_url ?? item.explanation_image_url,
                question_image_urls: live.question_image_urls ?? item.question_image_urls,
                option_image_urls: live.option_image_urls ?? item.option_image_urls,
              };
            });
          };

          const liveRows = await db.questions.bulkGet(session.questions.map((item) => item.id));
          const refreshedQuestions = mergeWithLiveRows(session.questions, liveRows);
          setQuestions(refreshedQuestions);
          setAnswers(session.answers);
          setCurrent(session.current);
          setTimeLeft(session.timeLeft);
          setTotalTimeLimit(session.totalTimeLimit);
          setVisited(new Set(session.visited));
          setCheckedQuestions(new Set(session.checkedQuestions ?? []));
          // Resuming a paused test: skip instructions, timer resumes.
          setStarted(true);
          setLoading(false);

          // Non-blocking check for newly updated pack content (e.g. newly added explanation images)
          void (async () => {
            try {
              if (activeConfig.mode === 'pyq' && activeConfig.pyqYear && activeConfig.pyqVariant !== 'custom') {
                await ensurePaperQuestions({
                  exam: activeConfig.exam,
                  pyqYear: activeConfig.pyqYear,
                  pyqSession: activeConfig.pyqSession,
                  pyqPaper: activeConfig.pyqPaper,
                  subject: activeConfig.subject,
                });
              } else {
                await ensureQuestionsForExamSubject(activeConfig.exam, activeConfig.subject);
              }
              const updatedRows = await db.questions.bulkGet(session.questions.map((item) => item.id));
              setQuestions((prev) => mergeWithLiveRows(prev, updatedRows));
            } catch {
              // Offline or unchanged — keep cached session questions
            }
          })();
          return;
        }

        await startFresh();
      } catch (err: any) {
        console.error(err);
        toast.error(err.message || 'Failed to generate mock test.');
        navigate(fallbackPath);
      }
    }

    loadQuiz();
  }, [config, navigate, fallbackPath]);

  const startFresh = async () => {
    try {
      setLoading(true);
      deleteSession(getSessionKey(config!));

      // Custom question set (e.g. from Mistake & Speed Vault or Weak-Topic Drill)
      let qs: Question[] = [];
      if (stateCustomQuestions && stateCustomQuestions.length > 0) {
        const allIds = stateCustomQuestions.map((item) => item.id);
        let hydratedMap = new Map<string, Question>();
        if (allIds.length > 0) {
          const rows = await db.questions.bulkGet(allIds);
          rows.forEach((row) => {
            if (row) hydratedMap.set(row.id, row);
          });
        }
        qs = stateCustomQuestions
          .map((item) => {
            const live = hydratedMap.get(item.id);
            return live
              ? {
                  ...item,
                  question: live.question ?? item.question,
                  options: Array.isArray(live.options) && live.options.length > 0 ? live.options : item.options,
                  explanation: live.explanation ?? item.explanation,
                  passage: live.passage ?? item.passage,
                  image_url: live.image_url ?? item.image_url,
                  passage_image_url: live.passage_image_url ?? item.passage_image_url,
                  explanation_image_url: live.explanation_image_url ?? item.explanation_image_url,
                  question_image_urls: live.question_image_urls ?? item.question_image_urls,
                  option_image_urls: live.option_image_urls ?? item.option_image_urls,
                }
              : item;
          })
          .filter((item) => typeof item.question === 'string' && Array.isArray(item.options) && item.options.length > 0);
        if (qs.length === 0) {
          toast.error('Could not load full question options for this practice set.');
        }
      } else {
        // Try loading from offline storage first
        const offlineQuiz = await getOfflineQuiz(config!);
        if (offlineQuiz) {
          const liveRows = await db.questions.bulkGet(offlineQuiz.questions.map((item) => item.id));
          const liveMap = new Map<string, Question>();
          liveRows.forEach((row) => {
            if (row) liveMap.set(row.id, row);
          });
          qs = offlineQuiz.questions.map((item) => {
            const live = liveMap.get(item.id);
            if (!live) return item;
            return {
              ...item,
              explanation: live.explanation ?? item.explanation,
              passage_image_url: live.passage_image_url ?? item.passage_image_url,
              explanation_image_url: live.explanation_image_url ?? item.explanation_image_url,
              image_url: live.image_url ?? item.image_url,
              question_image_urls: live.question_image_urls ?? item.question_image_urls,
              option_image_urls: live.option_image_urls ?? item.option_image_urls,
            };
          });
          toast.success('Loaded test from offline download.');
        } else {
          qs = await generateQuiz(config!);
        }
      }

      if (qs.length === 0) { 
        navigate(fallbackPath);
        return; 
      }
      setQuestions(qs);
      setAnswers(qs.map(q => ({ questionId: q.id, selectedAnswer: null, markedForReview: false, timeTaken: 0 })));
      setCheckedQuestions(new Set());
      
      const limit = getQuizTimeLimit({ ...config!, count: qs.length });
      setTotalTimeLimit(limit);
      
      const shouldBeTimed = config!.isTimed !== false;

      setTimeLeft(shouldBeTimed ? limit : 0);
      // Fresh attempt: gate behind the instructions screen. The timer stays
      // paused (`started` is false) until "I am ready to begin".
      setShowInstructions(true);
      setStarted(false);
      setLoading(false);
    } catch (err: any) {
      toast.error(err.message || 'Failed to start fresh quiz.');
      navigate(fallbackPath);
    }
  };

  // Always return to the setup route encoded by the quiz URL. History-based
  // exits can land on an unrelated page when a session was opened directly or
  // revisited from results.
  const abandonAndExit = () => {
    exitingRef.current = true;
    navigate(fallbackPath, { replace: true });
  };

  // ── Fullscreen (exam lockdown) ──────────────────────────────────────────
  // Requesting fullscreen needs a user gesture, so this is only ever called
  // from click handlers (begin / dialog Cancel). Unsupported or denied → we
  // proceed windowed; the proctoring guards still apply.
  const enterFullscreen = () => {
    try {
      // Avoid triggering native OS/browser fullscreen popup banners on mobile screens,
      // which linger for several seconds and obscure bottom navigation controls.
      const isMobileDevice = window.innerWidth < 768 || ('ontouchstart' in window && window.innerWidth < 1024);
      if (isMobileDevice) return;

      const el = document.documentElement;
      if (!document.fullscreenElement && el.requestFullscreen) {
        el.requestFullscreen().catch(() => { /* denied — continue windowed */ });
      }
    } catch { /* not supported — continue windowed */ }
  };
  const exitFullscreen = () => {
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => { /* ignore */ });
      }
    } catch { /* ignore */ }
  };

  // Navigation Guard: Prevent accidental exit. Only armed once the test has
  // actually begun — reading the instructions isn't progress worth guarding,
  // and Cancel there navigates away cleanly on its own.
  useEffect(() => {
    if (submitted || loading || !started) return;

    // 1. Browser-level warning (refresh/close)
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = ''; // Required for Chrome
    };

    // 2. Back button/gesture handling
    // Push a guard state while preserving React Router's `usr` state so returning
    // to this quiz from another route (e.g. /contribute) doesn't lose `config`.
    const currentHistoryState =
      window.history.state && typeof window.history.state === 'object'
        ? window.history.state
        : {};
    // Clear `?fresh=true` once the quiz is active so navigating back resumes
    // this saved session instead of restarting from Q1.
    let activeUrl = window.location.href;
    try {
      const parsedUrl = new URL(window.location.href);
      if (parsedUrl.searchParams.has('fresh')) {
        parsedUrl.searchParams.delete('fresh');
        activeUrl = parsedUrl.toString();
        window.history.replaceState(currentHistoryState, '', activeUrl);
      }
    } catch {
      // ignore malformed URL
    }
    window.history.pushState({ ...currentHistoryState, noBack: true }, '', activeUrl);

    const handlePopState = (e: PopStateEvent) => {
      // If we're in the middle of an intentional exit, let the navigation through.
      if (exitingRef.current) return;
      // Re-push to prevent the actual navigation while keeping React Router state
      const latestState =
        window.history.state && typeof window.history.state === 'object'
          ? window.history.state
          : currentHistoryState;
      window.history.pushState({ ...latestState, noBack: true }, '', activeUrl);
      pauseQuiz('manual');
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [submitted, loading, started]);

  // 3. Save session to local storage whenever state changes. Only once the
  //    exam has actually begun — while the instructions screen is up (started
  //    === false) there is nothing to resume, and persisting then would make a
  //    cancelled-at-instructions attempt look like a resumable session and skip
  //    the instructions on the next start.
  useEffect(() => {
    if (started && questions.length > 0 && !submitted && config) {
      saveSession(getSessionKey(config), {
        config,
        questions,
        answers,
        current,
        timeLeft,
        totalTimeLimit,
        visited: Array.from(visited),
        checkedQuestions: Array.from(checkedQuestions),
      });
    }
  }, [started, config, questions, answers, current, timeLeft, totalTimeLimit, visited, checkedQuestions, submitted]);

  const isManuallyPaused = showExitConfirm && !exitWasViolation;

  // Wall-clock anchored timer. Browsers throttle setInterval in backgrounded
  // tabs, so a decrement-per-tick clock silently loses real time (and could be
  // gamed by tab-switching in a timed exam). Instead we anchor to Date.now()
  // once and derive every value from elapsed wall time — the interval only
  // samples the clock, it never accumulates. Manual pause freezes the clock and
  // re-anchors to `timeLeft` on resume; proctor violation cards keep the exam
  // clock running as disclosed.
  useEffect(() => {
    if (submitted || !questions.length || timeLeft === null || !started || !config || isManuallyPaused) return;

    const isTimed = config.isTimed !== false;
    const base = timeLeft;
    const anchorMs = Date.now();

    // Returns true when the clock has run out and submission was triggered.
    const tick = (): boolean => {
      const elapsed = Math.floor((Date.now() - anchorMs) / 1000);
      if (isTimed) {
        const remaining = base - elapsed;
        if (remaining <= 0) {
          setTimeLeft(0);
          handleSubmitRef.current?.();
          return true;
        }
        setTimeLeft(remaining);
      } else {
        setTimeLeft(base + elapsed);
      }
      return false;
    };

    if (tick()) return;

    // 250ms cadence keeps the foreground display crisp; setTimeLeft is a no-op
    // re-render on the ~3 of 4 ticks that land on the same whole second.
    const interval = setInterval(() => { if (tick()) clearInterval(interval); }, 250);
    // Correct the display the instant the tab regains focus, rather than
    // waiting for the next (throttled) tick to catch up.
    const onVisible = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [submitted, questions.length, config?.isTimed, config?.mode, started, isManuallyPaused]);

  // Proctoring guard: once the exam is live, leaving the tab, exiting
  // fullscreen, or attempting a reload surfaces the same pause/exit card rather
  // than silently letting the candidate out. We can't *prevent* a tab switch
  // (no API), but we detect it and make the candidate choose Pause / Discard /
  // resume. Not armed during instructions, loading, or after submit.
  useEffect(() => {
    if (submitted || loading || !started || isLearnMode) return;

    const trigger = () => {
      // An intentional exit or an in-flight submit is already tearing the quiz
      // down — its own fullscreen/navigation changes must not reopen the card.
      if (exitingRef.current || isSubmittingRef.current) return;
      pauseQuiz('violation');
    };

    const onVisibility = () => { if (document.hidden) trigger(); };
    const onFullscreenChange = () => {
      const isFs = !!document.fullscreenElement;
      // Only a real transition out of fullscreen is a leave signal; entering
      // (or a failed enter that never became fullscreen) is not.
      if (wasFullscreenRef.current && !isFs) trigger();
      wasFullscreenRef.current = isFs;
    };
    const onReloadKey = (e: KeyboardEvent) => {
      const isReload = e.key === 'F5' || ((e.ctrlKey || e.metaKey) && (e.key === 'r' || e.key === 'R'));
      if (isReload) { e.preventDefault(); trigger(); }
    };

    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('keydown', onReloadKey);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('keydown', onReloadKey);
    };
  }, [submitted, loading, started, isLearnMode]);

  // Deterrent hardening while the exam is live: block the right-click menu and
  // copy/cut so questions can't be trivially lifted out. Not a security control
  // (a determined user has other routes) — just raises the bar and signals a
  // real exam. Lifted the moment the test ends.
  useEffect(() => {
    if (!started || submitted || isLearnMode) return;
    const block = (e: Event) => e.preventDefault();
    document.addEventListener('contextmenu', block);
    document.addEventListener('copy', block);
    document.addEventListener('cut', block);
    return () => {
      document.removeEventListener('contextmenu', block);
      document.removeEventListener('copy', block);
      document.removeEventListener('cut', block);
    };
  }, [started, submitted, isLearnMode]);

  useEffect(() => {
    setVisited(prev => {
      if (prev.has(current)) return prev;
      const next = new Set(prev);
      next.add(current);
      return next;
    });
    // Reset timer on load or when question changes (after commitTimeSpent is called)
    timeSpentRef.current = Date.now();
  }, [current]);

  // Tick the visible per-question timer once a second. Declared after the
  // reset effect above so on a question change this recomputes against the
  // freshly reset timeSpentRef.
  useEffect(() => {
    if (!started || submitted || !questions.length) return;
    const tick = () => {
      const carried = answers[current]?.timeTaken || 0;
      // While paused (pause/warning card up), the time is already banked into
      // `carried` — show it frozen rather than adding the live delta.
      if (showExitConfirm || (isLearnMode && checkedQuestions.has(current))) {
        setQuestionSeconds(carried);
        return;
      }
      setQuestionSeconds(carried + Math.max(0, Math.floor((Date.now() - timeSpentRef.current) / 1000)));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [started, submitted, questions.length, current, answers, showExitConfirm, isLearnMode, checkedQuestions]);

  const formatTime = (s: number | null) => {
    if (s === null) return "--:--";
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
  };

  const selectAnswer = (optionIndex: number) => {
    if (isLearnMode && checkedQuestions.has(current)) return;
    setAnswers(prev => prev.map((a, i) => i === current ? { ...a, selectedAnswer: optionIndex } : a));
  };

  const toggleReview = () => {
    if (isLearnMode) return;
    setAnswers(prev => prev.map((a, i) => i === current ? { ...a, markedForReview: !a.markedForReview } : a));
  };

  const clearAnswer = () => {
    if (isLearnMode && checkedQuestions.has(current)) return;
    setAnswers(prev => prev.map((a, i) => i === current ? { ...a, selectedAnswer: null } : a));
  };

  // ── Keyboard Shortcuts ──────────────────────────────────────────────────
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    // Skip if any dialog is open, quiz is done, or still loading
    if (submitted || loading || showConfirm || showExitConfirm || showReport || document.querySelector('[role="dialog"]')) return;
    // Skip if user is typing in an input/textarea
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    switch (e.key) {
      case '1': case '2': case '3': case '4': {
        const idx = parseInt(e.key, 10) - 1;
        if (idx < (questions[current]?.options.length ?? 0) && !(isLearnMode && checkedQuestions.has(current))) {
          setAnswers(prev => prev.map((a, i) => i === current ? { ...a, selectedAnswer: idx } : a));
        }
        break;
      }
      case 'ArrowRight': {
        e.preventDefault();
        if (current < questions.length - 1) {
          commitTimeSpentRef.current();
          setCurrent(c => c + 1);
        }
        break;
      }
      case 'ArrowLeft': {
        e.preventDefault();
        if (current > 0) {
          commitTimeSpentRef.current();
          setCurrent(c => c - 1);
        }
        break;
      }
      case 'm': case 'M':
        if (!isLearnMode) {
          setAnswers(prev => prev.map((a, i) => i === current ? { ...a, markedForReview: !a.markedForReview } : a));
        }
        break;
      case 'c': case 'C': case 'Backspace':
        if (!(isLearnMode && checkedQuestions.has(current))) {
          setAnswers(prev => prev.map((a, i) => i === current ? { ...a, selectedAnswer: null } : a));
        }
        break;
    }
  }, [submitted, loading, showConfirm, showExitConfirm, showReport, current, questions, isLearnMode, checkedQuestions]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const isSubmittingRef = useRef(false);

  const handleSubmit = async () => {
    if (!config) return;
    if (isSubmittingRef.current || isSubmitting) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setSubmitted(true);
    // Fold the current question's in-progress time into a local copy before
    // computing the result — commitTimeSpent()'s setAnswers wouldn't land
    // until the next render, so the stale `answers` would drop it. If we're
    // submitting while paused (e.g. the exam clock ran out while the candidate
    // was off-screen), the active time is already banked and the away span must
    // not be counted.
    const now = Date.now();
    const wasPaused = awayRef.current;
    awayRef.current = false;
    const currentQuestionIsFrozen = isLearnMode && checkedQuestions.has(current);
    const extraSeconds = wasPaused || currentQuestionIsFrozen ? 0 : Math.round((now - timeSpentRef.current) / 1000);
    timeSpentRef.current = now;
    const finalAnswers = extraSeconds > 0 && answers.length > current
      ? answers.map((a, i) => i === current ? { ...a, timeTaken: (a.timeTaken || 0) + extraSeconds } : a)
      : answers;
    setAnswers(finalAnswers);

    const isTimed = config.isTimed !== false;
    const elapsed = isTimed ? (totalTimeLimit - (timeLeft || 0)) : (timeLeft || 0);
    const result = calculateResult(questions, finalAnswers, elapsed, config);
    if (!isLearnMode) result.proctorViolations = violations;
    const outcome = await saveResult(result, user?.id);
    window.dispatchEvent(new CustomEvent('squadprep:attempt-saved'));
    void requestPersistentStorage();
    // Never block the results screen on a failed save — after a full-length
    // sitting that would be the worst possible moment to trap the candidate.
    // The attempt is queued and retried in the background; just be honest that
    // it hasn't landed yet.
    if (outcome?.saved === 'pending') {
      toast.warning("Couldn't save this attempt to your device", {
        description: 'Your browser storage may be full or restricted (such as Private/Incognito mode). You can still review your results now.',
        duration: 10000,
      });
    }
    recordActivity();
    deleteSession(getSessionKey(config));
    exitFullscreen();
    navigate(`/results/${result.id}`, { state: { result } });
  };
  // Keep the ref pointed at the current closure so the wall-clock timer's
  // auto-submit reaches the latest answers/timeLeft, not a stale snapshot.
  handleSubmitRef.current = handleSubmit;

  // Candidate finished the instructions and is ready. Start the clock now so
  // reading time doesn't count against the exam, and reset the per-question
  // timer so the first question's time starts from this moment.
  // Quietly preload and decode diagrams for the next 2 questions during idle time
  useEffect(() => {
    if (questions.length === 0) return;
    const upcoming = questions.slice(current + 1, current + 3);
    const targets = isLearnMode && questions[current]
      ? [questions[current], ...upcoming]
      : upcoming;
    return preloadQuestionsDiagrams(targets, { includeExplanation: isLearnMode });
  }, [questions, current, isLearnMode]);

  const beginTest = () => {
    setShowInstructions(false);
    setStarted(true);
    timeSpentRef.current = Date.now();
    // Lock the candidate into an exam-style fullscreen view. Requested here
    // because the "I am ready to begin" click is the required user gesture.
    if (!isLearnMode) enterFullscreen();
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-muted-foreground animate-pulse">
            Setting up your {config?.mode === 'pyq' ? 'PYQ attempt' : 'mock test'}...
          </p>
        </div>
      </div>
    );
  }


  if (questions.length === 0 || !config) return null;
  const q = questions[current];
  const a = answers[current];
  const isCurrentChecked = checkedQuestions.has(current);
  const allQuestionsChecked = checkedQuestions.size === questions.length;
  const attempted = answers.filter(a => a.selectedAnswer !== null).length;

  const countLearned = checkedQuestions.size;
  const countAnswered = answers.filter(a => a.selectedAnswer !== null && !a.markedForReview).length;
  const countNotAnswered = answers.filter((a, i) => a.selectedAnswer === null && !a.markedForReview && visited.has(i)).length;
  const countNotVisited = questions.length - visited.size;
  const countMarked = answers.filter(a => a.selectedAnswer === null && a.markedForReview).length;
  const countAnsweredMarked = answers.filter(a => a.selectedAnswer !== null && a.markedForReview).length;

  // Candidate name for the header photo box (signed-in user, else generic).
  const candidateName =
    (user?.user_metadata?.full_name as string | undefined)?.trim() ||
    user?.email?.split('@')[0] ||
    'Candidate';

  // Per-question marking scheme shown on the marks bar. Mirrors the values
  // used in calculateNetScore() so what the candidate sees matches scoring.
  const questionMarks = getQuestionMarks(config?.exam ?? 'CDS', q.subject);
  const marks = { pos: questionMarks.posLabel, neg: questionMarks.negLabel };

  // Status of a single question, used to pick its palette shape.
  const paletteClass = (i: number) => {
    const ans = answers[i];
    if (!ans) return 'exam-shape-notvisit';
    if (ans.selectedAnswer !== null && ans.markedForReview) return 'exam-shape-marked';
    if (ans.selectedAnswer === null && ans.markedForReview) return 'exam-shape-marked';
    if (ans.selectedAnswer !== null) return 'exam-shape-answered';
    if (visited.has(i)) return 'exam-shape-notans';
    return 'exam-shape-notvisit';
  };

  // Advance to next question (used by Save & Next / Mark & Next). Answers
  // already persist on selection, so "save" is simply an advance.
  const goNext = () => {
    if (current < questions.length - 1) { commitTimeSpent(); setCurrent(c => c + 1); }
  };
  const saveAndNext = () => { goNext(); };
  const markAndNext = () => {
    setAnswers(prev => prev.map((a, i) => i === current ? { ...a, markedForReview: true } : a));
    goNext();
  };

  const checkCurrentAnswer = () => {
    if (!isLearnMode || a.selectedAnswer === null || isCurrentChecked) return;
    commitTimeSpent();
    setCheckedQuestions(prev => {
      const next = new Set(prev);
      next.add(current);
      return next;
    });
  };

  const goToNextUnchecked = () => {
    const afterCurrent = questions.findIndex((_, i) => i > current && !checkedQuestions.has(i));
    const nextIndex = afterCurrent >= 0
      ? afterCurrent
      : questions.findIndex((_, i) => !checkedQuestions.has(i));
    if (nextIndex >= 0) {
      commitTimeSpent();
      setCurrent(nextIndex);
    }
  };

  const sectionLabel = `${config?.exam ?? 'CDS'} ${config?.mode === 'pyq' ? 'PYQ' : 'Mock'}`;
  const testTitle = stateCustomTitle || getQuizDisplayTitle(config, q.topic);

  const isFullMode =
    config?.mode === 'full-length' ||
    config?.mode === 'full-length-dynamic' ||
    (config?.mode === 'pyq' && config?.pyqVariant !== 'custom');

  // ── Pre-test instructions gate (two-step, EdCIL/DigiALM style) ──────────
  if (showInstructions) {
    const isTimed = config.isTimed !== false;
    const durationMin = isTimed ? Math.round(totalTimeLimit / 60) : null;
    return (
      <ExamInstructions
        examLabel={sectionLabel}
        testTitle={testTitle}
        candidateName={candidateName}
        questionCount={questions.length}
        durationMin={durationMin}
        learnMode={isLearnMode}
        marks={marks}
        theme={theme}
        onToggleTheme={toggleTheme}
        onBegin={beginTest}
        onCancel={() => {
          // Cancelling at the instructions discards the attempt entirely — drop
          // any session so the next start shows the instructions fresh.
          if (config) deleteSession(getSessionKey(config));
          exitingRef.current = true;
          navigate(fallbackPath, { replace: true });
        }}
        cancelLabel={`Back to ${returnDestination}`}
      />
    );
  }

  return (
    <div className="fixed inset-0 min-h-0 w-full bg-background flex flex-col overflow-hidden">
      <SEO
        title={`${config?.exam ?? 'CDS'} ${config?.mode === 'pyq' ? 'PYQ' : 'Mock'} - Question ${current + 1}`}
        description="Live testing session on SquadPrep. Stay focused and achieve your goals."
        noIndex
      />

      {/* ── Header strip: exam title · actions · candidate ──
          Theme-aware surface (light in light mode, dark in dark mode) — no
          fixed blue. Pause + Submit live here so they're always reachable
          regardless of the palette's open/closed state. */}
      <header className="shrink-0 bg-card border-b border-border text-foreground">
        <div className="flex items-stretch justify-between gap-2">
          <div className="flex items-center gap-4 px-4 py-2 min-w-0">
            <span className="font-heading text-base sm:text-lg font-semibold tracking-tight text-heading truncate">
              {testTitle}
            </span>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 px-3 shrink-0">
            <button
              onClick={() => setShowShortcutHint(true)}
              className="flex items-center justify-center gap-1 rounded-md p-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:p-0 md:hover:bg-transparent"
              title="Keyboard shortcuts"
              aria-label="Show keyboard shortcuts"
            >
              <Info className="w-4 h-4" />
              <span className="hidden md:inline">Shortcuts</span>
            </button>
            <button
              onClick={toggleTheme}
              title="Toggle theme"
              aria-label="Toggle color theme"
              className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => pauseQuiz('manual')}
              className="text-muted-foreground hover:text-foreground gap-1"
              title="Pause test"
            >
              <Pause className="w-4 h-4" />
              <span className="hidden sm:inline">Pause</span>
            </Button>
            {isLearnMode ? (
              <Button
                size="sm"
                variant={allQuestionsChecked ? 'default' : 'outline'}
                onClick={() => setShowConfirm(true)}
                title="Finish learning"
              >
                Finish
              </Button>
            ) : (
              <Button size="sm" onClick={() => setShowConfirm(true)} title="Submit test">
                Submit
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* ── Section bar: section pill · time left ── */}
      <div className="shrink-0 bg-muted/40 border-b border-border">
        <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-1.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-medium text-muted-foreground shrink-0 hidden sm:inline">Sections</span>
            <span className="inline-flex items-center max-w-[40vw] gap-1.5 rounded-full bg-primary/10 text-primary border border-primary/25 text-xs font-medium px-3 py-1 truncate">
              {q.subject || config?.subject || config?.exam}
            </span>
            {(() => {
              const pyqSource = formatPyqQuestionSource(q) ||
                (config?.pyqYears?.length
                  ? `${config.pyqYears.join(', ')}${config.pyqSession ? ` S${config.pyqSession}` : ''} PYQ`
                  : config?.pyqYear
                    ? `${config.pyqYear}${config.pyqSession ? ` S${config.pyqSession}` : ''} PYQ`
                    : config?.mode === 'pyq'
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
          <div className="flex items-center gap-1.5 shrink-0">
            {(() => {
              const isTimed = config.isTimed !== false;
              const isLowTime = isTimed && (timeLeft || 0) < 60;
              return (
                <div className={`flex items-center gap-1.5 text-sm font-mono shrink-0 ${isLowTime ? 'text-destructive animate-pulse font-semibold' : 'text-foreground'}`}>
                  <Clock className="w-4 h-4 text-muted-foreground" />
                  <span className="tabular-nums">{isLearnMode ? 'Time Spent' : 'Time Left'} : {formatTime(timeLeft)}</span>
                </div>
              );
            })()}
            {!showQuestionPanel && !showAiPanel && (
              <button
                type="button"
                onClick={() => { setShowAiPanel(false); setShowQuestionPanel(true); }}
                title="Show question palette"
                aria-label="Show question palette"
                className="inline-flex lg:hidden h-8 w-8 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              >
                <Grid3X3 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Body: question area (left) + palette sidebar (right) ── */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Question area */}
        <div className="flex-1 min-h-0 min-w-0 flex flex-col">
          {/* Marks bar */}
          <div className="shrink-0 px-4 py-1.5 border-b border-border flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-[11px] text-muted-foreground sm:text-xs">
              {q.subject}
            </span>
            <span className="text-[11px] sm:text-xs text-primary font-medium shrink-0">
              <span className="sm:hidden">+{marks.pos} <span className="text-muted-foreground">/</span> −{marks.neg}</span>
              <span className="hidden sm:inline">
                Marks for correct answer: {marks.pos} <span className="text-muted-foreground">|</span> Negative Marks: {marks.neg}
              </span>
            </span>
          </div>

          {/* Scrollable question + options */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y px-4 py-3">
            <div className="flex items-center justify-between gap-1 sm:gap-2 mb-3">
              <div className="flex items-center gap-1 sm:gap-2 min-w-0 flex-wrap">
                <h2 className="shrink-0 whitespace-nowrap font-heading text-base font-semibold text-heading sm:text-lg">
                  <span className="sm:hidden">Q. {current + 1}</span>
                  <span className="hidden sm:inline">Question No. {current + 1}</span>
                </h2>
                {(() => {
                  const badge = formatPyqQuestionSource(q) ||
                    (config?.pyqYears?.length
                      ? `${config.pyqYears.join(', ')}${config.pyqSession ? ` S${config.pyqSession}` : ''} PYQ`
                      : config?.pyqYear
                        ? `${config.pyqYear}${config.pyqSession ? ` S${config.pyqSession}` : ''} PYQ`
                        : config?.mode === 'pyq'
                          ? 'PYQ'
                          : null);
                  if (badge) {
                    return (
                      <span className="shrink-0 rounded border border-primary/20 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                        {badge}
                      </span>
                    );
                  }
                  return null;
                })()}
                <span
                  title="Time spent on this question"
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-mono tabular-nums font-medium shrink-0 ${
                    questionSeconds >= 120
                      ? 'bg-destructive/10 text-destructive border-destructive/30'
                      : questionSeconds >= 60
                        ? 'bg-warning/10 text-warning border-warning/30'
                        : 'bg-primary/10 text-primary border-primary/25'
                  }`}
                >
                  <Clock className="w-3 h-3" />
                  {formatTime(questionSeconds)}
                </span>
              </div>
              <div className="flex items-center gap-1 sm:gap-2 shrink-0">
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
                  {/* Step indicator — with 7 steps a static "A" gives no sense
                      of position, so show which one is active. */}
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
                  exam={config?.exam ?? 'CDS'}
                  subject={q.subject}
                  topic={q.topic}
                  subtopic={q.subtopic ?? undefined}
                  bookmarkState={questionBookmarks.managed ? {
                    bookmark: questionBookmarks.bookmarks.get(q.id) || null,
                    loading: questionBookmarks.loading,
                    onChange: bookmark => questionBookmarks.setBookmark(q.id, bookmark),
                  } : undefined}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs text-muted-foreground hover:text-destructive gap-1 px-2"
                  onClick={() => setShowReport(true)}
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
              <LatexRenderer content={q.question} className="text-foreground leading-relaxed" />
              {getStemImageUrls(q).map((url, i) => (
                <img
                  key={`${q.id}-stem-${i}`}
                  src={getTransformedImageUrl(url, 800)}
                  onError={onTransformError}
                  alt={`Question diagram ${i + 1}`}
                  decoding="async"
                  fetchPriority={i === 0 ? 'high' : 'auto'}
                  className="max-w-full lg:max-w-2xl rounded-md border border-border mt-4 bg-white p-1"
                />
              ))}
            </div>

            {/* Options — radio-button rows like the real console */}
            <div className="mt-5 space-y-1" style={{ fontSize: fontSizeRem }}>
              {(Array.isArray(q.options) ? q.options : []).map((opt, i) => {
                const optImg = getOptionImageUrl(q, i);
                const selected = a.selectedAnswer === i;
                const correctOption = isCurrentChecked && i === q.correctAnswer;
                const wrongSelection = isCurrentChecked && selected && i !== q.correctAnswer;
                return (
                  <label
                    key={i}
                    className={`exam-text relative flex items-start gap-3 px-3 py-2.5 rounded-md border transition-colors ${
                      correctOption
                        ? 'border-success/50 bg-success/10'
                        : wrongSelection
                          ? 'border-destructive/50 bg-destructive/10'
                          : selected
                            ? 'border-primary/50 bg-accent'
                            : isCurrentChecked
                              ? 'border-transparent cursor-default opacity-70'
                              : 'border-transparent cursor-pointer hover:bg-muted/60'
                    }`}
                  >
                    <span
                      className={`relative mt-0.5 w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center transition-colors focus-within:ring-2 focus-within:ring-primary/40 focus-within:ring-offset-2 focus-within:ring-offset-background ${selected ? 'border-primary' : 'border-muted-foreground/50'}`}
                    >
                      {selected && <span className="w-2 h-2 rounded-full bg-primary" />}
                      <input
                        type="radio"
                        name={`q-${current}`}
                        className="absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0"
                        checked={selected}
                        disabled={isCurrentChecked}
                        onChange={() => selectAnswer(i)}
                        onKeyDown={(e) => {
                          // Left/Right must change the QUESTION, not the option —
                          // override the browser's native radio-group arrow move
                          // (which would otherwise change the selected option when
                          // a radio is focused). Up/Down keep native behaviour and
                          // move the option within this question.
                          if (e.key === 'ArrowRight') {
                            e.preventDefault();
                            if (current < questions.length - 1) { commitTimeSpent(); setCurrent(c => c + 1); }
                          } else if (e.key === 'ArrowLeft') {
                            e.preventDefault();
                            if (current > 0) { commitTimeSpent(); setCurrent(c => c - 1); }
                          }
                        }}
                      />
                    </span>
                    <span className="flex-1 min-w-0 text-foreground flex flex-wrap items-center gap-2">
                      <span className="font-medium text-muted-foreground">{String.fromCharCode(65 + i)}.</span>
                      {optImg && (
                        <img
                          key={`${q.id}-opt-${i}`}
                          src={getTransformedImageUrl(optImg, 600)}
                          onError={onTransformError}
                          alt={`Option ${String.fromCharCode(65 + i)}`}
                          decoding="async"
                          className="max-h-36 max-w-full w-auto object-contain rounded border border-border bg-white p-1"
                        />
                      )}
                      {opt && opt.trim().length > 0 ? (
                        <LatexRenderer content={opt} className="inline-block" as="span" />
                      ) : !optImg ? (
                        <span className="text-xs italic text-muted-foreground">Diagram unavailable in source paper</span>
                      ) : null}
                    </span>
                    {correctOption && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-label="Correct answer" />}
                    {wrongSelection && <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-label="Your incorrect answer" />}
                  </label>
                );
              })}
            </div>

            {isLearnMode && isCurrentChecked && (
              <section className="mt-5 border-t border-border pt-4" aria-live="polite">
                <div className={`flex items-start gap-2 rounded-md border px-3 py-2.5 ${
                  a.selectedAnswer === q.correctAnswer
                    ? 'border-success/40 bg-success/10 text-success'
                    : 'border-destructive/40 bg-destructive/10 text-destructive'
                }`}>
                  {a.selectedAnswer === q.correctAnswer
                    ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                    : <XCircle className="mt-0.5 h-5 w-5 shrink-0" />}
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {a.selectedAnswer === q.correctAnswer ? 'Correct' : 'Not quite'}
                    </p>
                    <div className="text-sm text-foreground flex flex-wrap items-center gap-2 mt-0.5">
                      <span>
                        Correct answer: <strong>{String.fromCharCode(65 + q.correctAnswer)}.</strong>
                      </span>
                      {getOptionImageUrl(q, q.correctAnswer) && (
                        <img
                          src={getTransformedImageUrl(getOptionImageUrl(q, q.correctAnswer), 600)}
                          onError={onTransformError}
                          alt={`Correct option ${String.fromCharCode(65 + q.correctAnswer)}`}
                          decoding="async"
                          className="max-h-24 w-auto object-contain rounded border border-border bg-white p-1"
                        />
                      )}
                      {q.options[q.correctAnswer] && (
                        <LatexRenderer content={q.options[q.correctAnswer]} className="inline" as="span" />
                      )}
                    </div>
                  </div>
                </div>

                <div className="mt-4">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-foreground">Explanation</h3>
                    <AskAiQuestionButton
                      question={{ ...q, exam: q.exam || config.exam }}
                      selectedAnswer={a.selectedAnswer}
                      questionNumber={current + 1}
                      isChatOpen={showAiPanel}
                      onOpenChat={() => {
                        setShowQuestionPanel(false);
                        setShowAiPanel(v => !v);
                      }}
                    />
                  </div>
                  {q.explanation_image_url && (
                    <img
                      src={getTransformedImageUrl(q.explanation_image_url, 800)}
                      onError={onTransformError}
                      alt="Explanation diagram"
                      loading="lazy"
                      decoding="async"
                      className="mb-3 max-w-full lg:max-w-2xl rounded-md border border-border bg-white p-1"
                    />
                  )}
                  {q.explanation ? (
                    <LatexRenderer content={q.explanation} className="text-foreground leading-relaxed" />
                  ) : !q.explanation_image_url ? (
                    <p className="text-sm italic text-muted-foreground">No explanation is available for this question yet.</p>
                  ) : null}
                </div>
              </section>
            )}
          </div>

          {/* Bottom action bar */}
          {isLearnMode ? (
            <div className="relative z-10 shrink-0 border-t border-border bg-background px-3 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] flex items-center gap-2 sm:pb-2.5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => { commitTimeSpent(); setCurrent(Math.max(0, current - 1)); }}
                disabled={current === 0}
                aria-label="Go to previous question"
                title="Go to previous question"
                className="h-11 w-11 px-0 sm:h-9 sm:w-auto sm:px-3"
              >
                <ChevronLeft className="h-4 w-4 sm:mr-1" /> <span className="hidden sm:inline">Previous</span>
              </Button>
              <div className="flex-1" />
              {!isCurrentChecked ? (
                <>
                  {a.selectedAnswer !== null && (
                    <Button variant="outline" size="sm" onClick={clearAnswer} aria-label="Clear response" title="Clear response" className="h-11 w-11 px-0 sm:h-9 sm:w-auto sm:px-3">
                      <Eraser className="h-4 w-4 sm:mr-1" /> <span className="hidden sm:inline">Clear</span>
                    </Button>
                  )}
                  {a.selectedAnswer !== null && (
                    <Button size="sm" onClick={checkCurrentAnswer} className="h-11 min-w-[8rem] px-3 sm:h-9">
                      Check Answer
                    </Button>
                  )}
                </>
              ) : allQuestionsChecked ? (
                <Button size="sm" onClick={() => setShowConfirm(true)} className="h-11 min-w-[8rem] px-3 sm:h-9">
                  Finish Learning
                </Button>
              ) : (
                <Button size="sm" onClick={goToNextUnchecked} className="h-11 min-w-[8rem] px-3 sm:h-9">
                  Next Question <ChevronRight className="ml-1 h-4 w-4" />
                </Button>
              )}
            </div>
          ) : (
          <div className="relative z-10 shrink-0 border-t border-border bg-background px-3 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] grid grid-cols-4 items-center gap-2 sm:flex sm:pb-2.5">
            <Button
              variant="outline"
              size="sm"
              onClick={markAndNext}
              aria-label="Mark for review and go to next question"
              title="Mark for review and go to next question"
              className="h-11 w-full px-0 sm:h-9 sm:w-auto sm:px-3"
            >
              <Flag className={`w-4 h-4 sm:mr-1 ${a.markedForReview ? 'text-[hsl(271_76%_53%)]' : ''}`} />
              <span className="hidden sm:inline">Mark for Review &amp; Next</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={clearAnswer}
              aria-label="Clear response"
              title="Clear response"
              className="h-11 w-full px-0 sm:h-9 sm:w-auto sm:px-3"
            >
              <Eraser className="w-4 h-4 sm:mr-1" />
              <span className="hidden sm:inline">Clear Response</span>
            </Button>
            <div className="hidden flex-1 sm:block" />
            <Button
              variant="outline"
              size="sm"
              onClick={() => { commitTimeSpent(); setCurrent(Math.max(0, current - 1)); }}
              disabled={current === 0}
              aria-label="Go to previous question"
              title="Go to previous question"
              className="h-11 w-full px-0 sm:h-9 sm:w-auto sm:px-3"
            >
              <ChevronLeft className="w-4 h-4 sm:mr-1" />
              <span className="hidden sm:inline">Previous</span>
            </Button>
            <Button
              size="sm"
              onClick={saveAndNext}
              disabled={current === questions.length - 1}
              aria-label="Save response and go to next question"
              title="Save response and go to next question"
              className="h-11 w-full min-w-0 px-0 sm:h-9 sm:w-auto sm:min-w-[7rem] sm:px-3"
            >
              <span className="hidden sm:inline">Save &amp; Next</span>
              <ChevronRight className="w-4 h-4 sm:ml-1" />
            </Button>
          </div>
          )}
        </div>

        {/* Opener tab — shown only when the right sidebar is CLOSED, flush to the
            right edge of the quiz area. Clicking it reveals the palette. */}
        {!showQuestionPanel && !showAiPanel && (
          <button
            onClick={() => { setShowAiPanel(false); setShowQuestionPanel(true); }}
            title="Show question palette"
            className="absolute top-1/2 right-0 -translate-y-1/2 z-30 hidden h-14 w-6 items-center justify-center rounded-l-md bg-foreground text-background shadow-md lg:flex"
          >
            <ChevronsLeft className="w-4 h-4" />
          </button>
        )}

        {/* Palette sidebar. On desktop it's part of the flex row, so opening it
            pushes/shrinks the question area (it does not overlay). On mobile it
            slides in as an overlay with a backdrop. */}
        {showQuestionPanel && (
          <>
            {/* Mobile backdrop */}
            <div
              className="lg:hidden fixed inset-0 bg-foreground/30 z-20"
              onClick={() => setShowQuestionPanel(false)}
            />
            <aside className="fixed lg:relative inset-y-0 right-0 z-20 w-[18rem] sm:w-[19rem] shrink-0 bg-card border-l border-border flex flex-col min-h-0">
              {/* Close tab — rides on the palette's own left edge (anchored to
                  this relatively-positioned aside), so it always sits just left
                  of the panel regardless of width or static/fixed layout. */}
              <button
                onClick={() => setShowQuestionPanel(false)}
                title="Hide question palette"
                className="absolute top-1/2 -left-6 -translate-y-1/2 z-30 w-6 h-14 rounded-l-md bg-foreground text-background flex items-center justify-center shadow-md"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>

              {/* Candidate box — name + avatar at the top of the palette,
                  mirroring the real console. Only visible while the palette is
                  open. */}
              <div className="shrink-0 flex items-center gap-3 p-3 border-b border-border">
                <div className="w-11 h-11 rounded bg-muted border border-border flex items-center justify-center shrink-0">
                  <UserIcon className="w-6 h-6 text-muted-foreground" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Candidate</div>
                  <div className="text-sm font-semibold text-foreground truncate">{candidateName}</div>
                </div>
              </div>

              {/* Legend */}
              <div className="shrink-0 p-3 border-b border-border grid grid-cols-2 gap-x-3 gap-y-2 text-[11px] leading-tight">
                {isLearnMode && <LegendItem shape="exam-shape-answered" count={countLearned} label="Learned" tick />}
                <LegendItem shape="exam-shape-answered" count={countAnswered} label="Answered" />
                <LegendItem shape="exam-shape-notans" count={countNotAnswered} label="Not Answered" />
                <LegendItem shape="exam-shape-notvisit" count={countNotVisited} label="Not Visited" />
                <LegendItem shape="exam-shape-marked" count={countMarked} label="Marked for Review" />
                <div className="col-span-2">
                  <LegendItem
                    shape="exam-shape-marked"
                    count={countAnsweredMarked}
                    label="Answered & Marked for Review (will also be evaluated)"
                    tick
                  />
                </div>
              </div>

              {/* Section title */}
              <div className="shrink-0 bg-primary text-primary-foreground px-3 py-2 text-sm font-medium truncate">
                {isFullMode ? q.subject : sectionLabel}
              </div>
              <div className="shrink-0 px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                Choose a Question
              </div>

              {/* Grid */}
              <div className="flex-1 overflow-y-auto px-3 pb-3">
                <div className="grid grid-cols-4 gap-2">
                  {questions.map((_, i) => (
                    <button
                      key={i}
                      onClick={() => { commitTimeSpent(); setCurrent(i); if (window.innerWidth < 1024) setShowQuestionPanel(false); }}
                      title={`Question ${i + 1}`}
                      className={`relative h-9 w-full text-xs font-semibold flex items-center justify-center transition-all ${paletteClass(i)} ${i === current ? 'ring-2 ring-primary ring-offset-1 ring-offset-card' : ''}`}
                    >
                      {i + 1}
                      {(isLearnMode ? checkedQuestions.has(i) : answers[i].selectedAnswer !== null && answers[i].markedForReview) && (
                        <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-success border border-card flex items-center justify-center">
                          <svg viewBox="0 0 8 8" className="w-2 h-2 text-white" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M1 4l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" /></svg>
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Submit — also always available in the header; kept here for
                  reach when the palette is open. */}
              {!isLearnMode || allQuestionsChecked ? (
                <div className="shrink-0 p-3 border-t border-border">
                  <Button onClick={() => setShowConfirm(true)} className="w-full">
                    {isLearnMode ? 'Finish Learning' : 'Submit Test'}
                  </Button>
                </div>
              ) : null}
            </aside>
          </>
        )}

        {/* Ask AI sidebar — Learn Mode only (after checking the question),
            bottom sheet on mobile, right drawer on tablet, docked sidebar on desktop. */}
        {showAiPanel && isLearnMode && isCurrentChecked && (
          <>
            <div
              className="lg:hidden fixed inset-0 bg-foreground/25 backdrop-blur-[2px] z-20"
              onClick={() => setShowAiPanel(false)}
            />
            <aside className="fixed inset-x-0 bottom-0 h-[82dvh] max-h-[86dvh] rounded-t-2xl border-t border-border shadow-2xl z-30 bg-card flex flex-col min-h-0 overflow-hidden md:overflow-visible md:inset-y-0 md:left-auto md:right-0 md:h-auto md:max-h-none md:w-[26rem] md:max-w-[88vw] md:rounded-none md:border-t-0 md:border-l lg:relative lg:inset-auto lg:z-20 lg:w-[24rem] xl:w-[27rem] 2xl:w-[29rem] lg:shadow-none shrink-0">
              <button
                type="button"
                onClick={() => setShowAiPanel(false)}
                title="Hide Ask AI sidebar"
                className="hidden md:flex absolute top-1/2 -left-6 -translate-y-1/2 z-30 w-6 h-14 rounded-l-md bg-foreground text-background items-center justify-center shadow-md"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
              <AskAiChatPanel
                question={{ ...q, exam: q.exam || config.exam }}
                selectedAnswer={a.selectedAnswer}
                questionNumber={current + 1}
                onClose={() => setShowAiPanel(false)}
                onSwitchToPalette={() => {
                  setShowAiPanel(false);
                  setShowQuestionPanel(true);
                }}
                mobileBottomSheet
              />
            </aside>
          </>
        )}
      </div>

      {/* Keyboard shortcut hint — floating, dismissible */}
      {showShortcutHint && (
        <div className="fixed bottom-16 left-1/2 z-50 w-max max-w-[calc(100vw-1.5rem)] -translate-x-1/2" role="status">
          <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 shadow-lg sm:gap-3 sm:px-4">
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              ⌨&nbsp; <span className="font-medium">Shortcuts:</span> 1–4 select &nbsp;·&nbsp; ←/→ navigate{!isLearnMode && <> &nbsp;·&nbsp; M mark &nbsp;·&nbsp; C clear</>}
            </p>
            <button
              onClick={() => setShowShortcutHint(false)}
              className="text-[11px] font-medium text-primary hover:underline shrink-0"
              aria-label="Dismiss shortcut hint"
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* Submit confirmation */}
      <Dialog
        open={showConfirm}
        onOpenChange={(open) => {
          if (!open && !isSubmitting) setShowConfirm(false);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{isLearnMode ? 'Finish Learning?' : 'Submit Test?'}</DialogTitle>
            <DialogDescription asChild>
              <div className="space-y-1 pt-1 text-sm text-muted-foreground">
                <p>
                  {isLearnMode ? 'Learned' : 'Answered'}: {isLearnMode ? checkedQuestions.size : attempted}/{questions.length}
                </p>
                <p>
                  {isLearnMode ? 'Remaining' : 'Unanswered'}: {questions.length - (isLearnMode ? checkedQuestions.size : attempted)}
                </p>
              </div>
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2 mt-2">
            <Button variant="outline" onClick={() => setShowConfirm(false)} className="flex-1" disabled={isSubmitting}>
              Cancel
            </Button>
            <Button onClick={handleSubmit} className="flex-1" disabled={isSubmitting}>
              {isSubmitting ? 'Saving...' : isLearnMode ? 'Finish' : 'Submit'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {/* Report Modal */}
      {showReport && (
        <ReportModal 
          question={q} 
          onClose={() => setShowReport(false)} 
        />
      )}
      {/* Pause / Leave Quiz Modal — also the proctoring warning when the
          candidate leaves the exam screen. */}
      <Dialog open={showExitConfirm} onOpenChange={(open) => { if (!open) resumeQuiz(); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {exitWasViolation
                ? 'You left the exam screen'
                : `Leave ${isLearnMode ? 'Learn session' : 'test'} and return to ${returnDestination}?`}
            </DialogTitle>
            <DialogDescription>
              {exitWasViolation ? (
                <>
                  Leaving the test — switching tabs, exiting fullscreen, or reloading — is
                  discouraged and recorded. The exam timer kept running; time on this
                  question was paused.
                  {violations > 0 && (
                    <span className="block mt-1 font-medium text-destructive">
                      You have left the exam screen {violations} {violations === 1 ? 'time' : 'times'}.
                    </span>
                  )}
                </>
              ) : (
                <>Your progress and time are saved. You can resume from {returnDestination} anytime.</>
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 mt-4">
            {exitWasViolation && (
              <Button variant="default" onClick={resumeQuiz}>
                Resume Test
              </Button>
            )}
            <Button variant={exitWasViolation ? 'outline' : 'default'} onClick={() => {
              exitingRef.current = true;
              exitFullscreen();
              setShowExitConfirm(false);
              abandonAndExit();
            }}>
              {isLearnMode ? 'Save & Return' : 'Pause & Return'}
            </Button>
            <Button variant="destructive" onClick={() => {
              exitingRef.current = true;
              setSubmitted(true);
              if (config) deleteSession(getSessionKey(config));
              exitFullscreen();
              setShowExitConfirm(false);
              abandonAndExit();
            }}>
              Discard &amp; Return
            </Button>
            {!exitWasViolation && (
              <Button variant="outline" onClick={resumeQuiz}>
                Cancel
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
