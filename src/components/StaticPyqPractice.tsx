import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, ArrowLeft, BookOpenCheck, CheckCircle2, ChevronLeft, ChevronRight,
  Clock3, Flag, Loader2, Moon, RotateCcw, ShieldCheck, Sun, Trophy, XCircle,
} from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import LatexRenderer from '@/components/LatexRenderer';
import type { Question } from '@/types/exam';
import '@/static-pyq.css';
import {
  chooseStaticQuestions,
  loadStaticPyqManifest,
  loadStaticPyqPaper,
  loadStaticPyqSubject,
  type StaticPyqManifest,
  type StaticPyqPaper,
} from '@/lib/static-pyq';
import { preloadQuestionsDiagrams } from '@/lib/question-images';

type Stage = 'choose' | 'quiz' | 'result' | 'review';
type PracticeMode = 'paper' | 'topic';
const STATIC_PYQ_HISTORY_KEY = 'squadprepStaticPyqStage';

function isStaticPyqStage(value: unknown): value is Stage {
  return value === 'choose' || value === 'quiz' || value === 'result' || value === 'review';
}

function paperLabel(paper: StaticPyqPaper): string {
  const subject = paper.subjects.join(' / ');
  return `${paper.year} · Session ${paper.session} · ${subject} (${paper.count})`;
}

function formatElapsed(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return hours > 0
    ? `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${remainder.toString().padStart(2, '0')}`
    : `${minutes.toString().padStart(2, '0')}:${remainder.toString().padStart(2, '0')}`;
}

function QuestionImages({ question }: { question: Question }) {
  const images = question.question_image_urls?.length
    ? question.question_image_urls
    : question.image_url ? [question.image_url] : [];
  if (!images.length) return null;
  return (
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      {images.map((url, index) => (
        <img key={`${url}-${index}`} src={url} alt={`Question figure ${index + 1}`} decoding="async" fetchPriority={index === 0 ? 'high' : 'auto'} className="max-h-80 w-full rounded-md border border-border bg-white object-contain" />
      ))}
    </div>
  );
}

export default function StaticPyqPractice() {
  const { theme, setTheme } = useTheme();
  const isDark = theme === 'dark';
  const [manifest, setManifest] = useState<StaticPyqManifest | null>(null);
  const [loadError, setLoadError] = useState('');
  const [mode, setMode] = useState<PracticeMode>('paper');
  const [exam, setExam] = useState<'CDS' | 'NDA' | 'AFCAT'>('CDS');
  const [paperId, setPaperId] = useState('');
  const [paperSubject, setPaperSubject] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [topic, setTopic] = useState('');
  const [subtopic, setSubtopic] = useState('');
  const [year, setYear] = useState('all');
  const [count, setCount] = useState(20);
  const [customCount, setCustomCount] = useState('30');
  const [customCountOpen, setCustomCountOpen] = useState(false);
  const [customCountActive, setCustomCountActive] = useState(false);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [current, setCurrent] = useState(0);
  const [stage, setStage] = useState<Stage>('choose');
  const [loadingPaper, setLoadingPaper] = useState(false);
  const [marked, setMarked] = useState<Set<string>>(new Set());
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    let active = true;
    loadStaticPyqManifest()
      .then((data) => { if (active) setManifest(data); })
      .catch((error: Error) => { if (active) setLoadError(error.message); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    window.history.replaceState(
      { ...(window.history.state ?? {}), [STATIC_PYQ_HISTORY_KEY]: 'choose' },
      '',
      '/pyq-practice',
    );
    const handleHistoryChange = (event: PopStateEvent) => {
      const previousStage = event.state?.[STATIC_PYQ_HISTORY_KEY];
      if (isStaticPyqStage(previousStage)) setStage(previousStage);
    };
    window.addEventListener('popstate', handleHistoryChange);
    return () => window.removeEventListener('popstate', handleHistoryChange);
  }, []);

  const papers = useMemo(
    () => manifest?.papers.filter((paper) => paper.exam === exam) ?? [],
    [manifest, exam],
  );
  const subjects = useMemo(
    () => manifest?.subjects.filter((subject) => subject.exam === exam) ?? [],
    [manifest, exam],
  );

  useEffect(() => {
    if (!papers.some((paper) => paper.id === paperId)) setPaperId(papers[0]?.id ?? '');
  }, [papers, paperId]);

  useEffect(() => {
    if (!subjects.some((subject) => subject.id === subjectId)) setSubjectId(subjects[0]?.id ?? '');
  }, [subjects, subjectId]);

  useEffect(() => {
    if (!subjects.some((subject) => subject.subject === paperSubject)) {
      setPaperSubject(subjects[0]?.subject ?? '');
    }
  }, [subjects, paperSubject]);

  useEffect(() => {
    setTopic('');
    setSubtopic('');
    setYear('all');
  }, [exam, subjectId]);

  useEffect(() => {
    if (stage !== 'quiz') return;
    const timer = window.setInterval(() => setElapsedSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [stage]);

  const selectedPaper = papers.find((paper) => paper.id === paperId);
  const visiblePapers = papers.filter((paper) => !paperSubject || paper.subjects.includes(paperSubject));
  const selectedSubject = subjects.find((subject) => subject.id === subjectId);
  const selectedTopic = selectedSubject?.topics.find((item) => item.name === topic);
  const practiceLabel = mode === 'paper'
    ? selectedPaper ? `${selectedPaper.year} · Session ${selectedPaper.session} · ${paperSubject || selectedPaper.subjects.join(' / ')}` : 'Previous-year paper'
    : `${exam} · ${selectedSubject?.subject ?? 'Topic practice'}${topic ? ` · ${topic}` : ''}${subtopic ? ` · ${subtopic}` : ''}${year !== 'all' ? ` · ${year}` : ''}`;
  const answeredCount = Object.keys(answers).length;
  const score = questions.reduce(
    (total, question) => total + (answers[question.id] === question.correctAnswer ? 1 : 0),
    0,
  );
  const incorrectCount = answeredCount - score;
  const skippedCount = questions.length - answeredCount;
  const accuracy = answeredCount > 0 ? Math.round((score / answeredCount) * 100) : 0;
  const topicPerformance = useMemo(() => {
    const breakdown = new Map<string, {
      subject: string;
      topic: string;
      total: number;
      attempted: number;
      correct: number;
      firstQuestionIndex: number;
    }>();
    questions.forEach((item, index) => {
      const topicName = item.topic || 'Uncategorised';
      const key = `${item.subject}\u0000${topicName}`;
      const stats = breakdown.get(key) ?? {
        subject: item.subject,
        topic: topicName,
        total: 0,
        attempted: 0,
        correct: 0,
        firstQuestionIndex: index,
      };
      stats.total += 1;
      const selected = answers[item.id];
      if (selected !== undefined) {
        stats.attempted += 1;
        if (selected === item.correctAnswer) stats.correct += 1;
      }
      breakdown.set(key, stats);
    });
    return [...breakdown.values()].map((stats) => ({
      ...stats,
      incorrect: stats.attempted - stats.correct,
      skipped: stats.total - stats.attempted,
      accuracy: stats.attempted > 0 ? Math.round((stats.correct / stats.attempted) * 100) : 0,
    }));
  }, [answers, questions]);

  useEffect(() => {
    if ((stage !== 'quiz' && stage !== 'review') || questions.length === 0) return;
    return preloadQuestionsDiagrams(questions.slice(current + 1, current + 3), {
      includeExplanation: stage === 'review',
    });
  }, [stage, questions, current]);

  function navigateToStage(nextStage: Stage, method: 'push' | 'replace' = 'push') {
    const nextUrl = nextStage === 'choose' ? '/pyq-practice' : `/pyq-practice#${nextStage}`;
    const nextState = { ...(window.history.state ?? {}), [STATIC_PYQ_HISTORY_KEY]: nextStage };
    if (method === 'replace') window.history.replaceState(nextState, '', nextUrl);
    else window.history.pushState(nextState, '', nextUrl);
    setStage(nextStage);
  }

  async function startQuiz(paperOverride?: StaticPyqPaper) {
    const paperToLoad = paperOverride ?? selectedPaper;
    if (mode === 'paper' && !paperToLoad) return;
    if (mode === 'topic' && !selectedSubject) return;
    if (paperOverride) setPaperId(paperOverride.id);
    setLoadingPaper(true);
    setLoadError('');
    try {
      const availableQuestions = mode === 'paper'
        ? (await loadStaticPyqPaper(paperToLoad!)).filter((item) => !paperSubject || item.subject === paperSubject)
        : (await loadStaticPyqSubject(selectedSubject!)).filter((item) => (
          (!topic || item.topic === topic)
          && (!subtopic || item.subtopic === subtopic)
          && (year === 'all' || item.pyqYear === Number(year))
        ));
      if (availableQuestions.length === 0) throw new Error('No questions match these filters. Try a different year or topic.');
      const selected = mode === 'paper' || count >= availableQuestions.length
        ? availableQuestions
        : chooseStaticQuestions(availableQuestions, count);
      setQuestions(selected);
      setAnswers({});
      setMarked(new Set());
      setElapsedSeconds(0);
      setCurrent(0);
      navigateToStage('quiz');
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not open this paper.');
    } finally {
      setLoadingPaper(false);
    }
  }

  function applyCustomCount() {
    const parsedCount = Number(customCount);
    const maximumCount = selectedTopic?.count ?? selectedSubject?.count ?? 1;
    if (!Number.isInteger(parsedCount) || parsedCount < 1) {
      setLoadError('Enter a whole number greater than zero.');
      return;
    }
    const safeCount = Math.min(parsedCount, maximumCount);
    setCount(safeCount);
    setCustomCount(String(safeCount));
    setCustomCountActive(true);
    setCustomCountOpen(false);
    setLoadError('');
  }

  const question = questions[current];
  const themeToggle = (
    <button type="button" onClick={() => setTheme(isDark ? 'light' : 'dark')} className="inline-flex min-h-10 items-center gap-2 rounded-md border border-white/25 px-3 text-sm font-semibold text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white" aria-label={`Switch to ${isDark ? 'light' : 'dark'} theme`}>
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      <span className="hidden sm:inline">{isDark ? 'Light' : 'Dark'}</span>
    </button>
  );

  if (stage === 'choose') {
    return (
      <main className="static-pyq-shell min-h-screen bg-[#f4f6fa] text-foreground">
        <header className="bg-[#082d69] text-white shadow-md">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
            <span className="font-heading text-xl font-bold">Squad<span className="text-[#ff7a1a]">Prep</span></span>
            <div className="flex items-center gap-2">
              {themeToggle}
              <a href="/" className="inline-flex items-center gap-2 rounded-md border border-white/25 px-3 py-2 text-sm font-semibold hover:bg-white/10"><ArrowLeft className="h-4 w-4" /> Service status</a>
            </div>
          </div>
        </header>

        <div className="border-b border-[#b8c6dc] bg-[#eaf0f9]">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-3 text-sm text-[#163d75]">
            <ShieldCheck className="h-5 w-5 shrink-0" />
            <p><strong>Independent practice mode:</strong> questions load from SquadPrep&rsquo;s static library without contacting the database.</p>
          </div>
        </div>

        <div className="mx-auto grid max-w-6xl gap-7 px-5 py-8 lg:grid-cols-[1fr_360px] lg:py-12">
          <section>
            <div className="flex items-center gap-3 text-primary"><BookOpenCheck className="h-8 w-8" /><span className="font-heading text-lg font-semibold">Previous-year papers</span></div>
            <h1 className="mt-4 max-w-3xl font-heading text-4xl font-bold leading-tight text-[#10213d] sm:text-5xl">Your preparation does not have to stop.</h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-[#53647d]">Practise CDS, NDA and AFCAT papers in the familiar exam format. Check your accuracy, answer key and detailed solutions immediately after submission.</p>

            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              <button type="button" onClick={() => setMode('paper')} className={`rounded-md border-2 px-5 py-4 text-left transition-colors ${mode === 'paper' ? 'border-[#0b4da2] bg-[#edf4ff] shadow-sm' : 'border-[#d1d8e2] bg-white hover:border-[#8aa4c6]'}`}>
                <span className="flex items-center gap-2 font-heading text-lg font-bold text-[#17345d]"><BookOpenCheck className="h-5 w-5" /> Full PYQ papers</span>
                <span className="mt-1 block text-sm text-[#607087]">Choose a year and session, then attempt the whole paper or a shorter set.</span>
              </button>
              <button type="button" onClick={() => setMode('topic')} className={`rounded-md border-2 px-5 py-4 text-left transition-colors ${mode === 'topic' ? 'border-[#0b4da2] bg-[#edf4ff] shadow-sm' : 'border-[#d1d8e2] bg-white hover:border-[#8aa4c6]'}`}>
                <span className="flex items-center gap-2 font-heading text-lg font-bold text-[#17345d]"><Trophy className="h-5 w-5" /> Topic-wise PYQs</span>
                <span className="mt-1 block text-sm text-[#607087]">Focus on one subject, topic or subtopic across previous years.</span>
              </button>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              {(['CDS', 'NDA', 'AFCAT'] as const).map((examName) => {
                const paperCount = manifest?.papers.filter((paper) => paper.exam === examName).length ?? 0;
                return (
                  <button key={examName} type="button" onClick={() => setExam(examName)} className={`relative overflow-hidden rounded-md border-2 px-5 py-5 text-left transition-colors ${exam === examName ? 'border-primary bg-primary text-white shadow-md' : 'border-[#cbd5e1] bg-white text-[#19345d] hover:border-primary/50'}`}>
                    <span className="font-heading text-2xl font-bold">{examName}</span>
                    <span className={`mt-1 block text-sm ${exam === examName ? 'text-white/75' : 'text-muted-foreground'}`}>{manifest ? `${paperCount} papers available` : 'Loading papers…'}</span>
                    {exam === examName && <span className="absolute bottom-0 left-0 h-1 w-full bg-[#ff7a1a]" />}
                  </button>
                );
              })}
            </div>

            <div className="mt-6 rounded-md border border-[#cad4e2] bg-white p-5 shadow-[0_10px_30px_rgba(15,45,85,0.08)] sm:p-6">
              {mode === 'paper' ? (
                <div>
                  <div>
                    <p className="text-sm font-semibold text-[#18345c]">Choose subject</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {subjects.map((subject) => (
                        <button key={subject.id} type="button" onClick={() => setPaperSubject(subject.subject)} className={`min-h-10 rounded-md border px-4 text-sm font-bold transition-colors ${paperSubject === subject.subject ? 'border-[#0b4da2] bg-[#0b4da2] text-white shadow-sm' : 'border-[#c5cfdb] bg-[#f8fafc] text-[#354a68] hover:border-[#6f8fb8] hover:bg-white'}`}>
                          {subject.subject}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-6 flex items-end justify-between gap-4 border-b border-[#dce2ea] pb-3">
                    <div>
                      <h2 className="font-heading text-xl font-bold text-[#102f5e]">Available PYQ papers</h2>
                      <p className="mt-1 text-xs text-muted-foreground">Newest papers are shown first. Each attempt opens the complete {paperSubject || 'selected'} section.</p>
                    </div>
                    <span className="shrink-0 rounded-full bg-[#edf3fb] px-3 py-1 text-xs font-bold text-[#315783]">{visiblePapers.length} papers</span>
                  </div>

                  <div className="mt-4 space-y-3">
                    {visiblePapers.map((paper) => {
                      const availableCount = paper.subjectCounts[paperSubject] ?? paper.count;
                      return (
                        <article key={paper.id} className="flex flex-col gap-4 rounded-md border border-[#ccd5e1] bg-[#fbfcfe] p-4 transition-colors hover:border-[#8ea5c2] hover:bg-white sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-heading text-lg font-bold text-[#17345d]">{paper.year} · Session {paper.session}</h3>
                              <span className="rounded-full border border-[#d6dde7] bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#65748a]">Paper {paper.paper}</span>
                            </div>
                            <p className="mt-1.5 text-sm text-[#5b6b81]">{availableCount} {paperSubject} questions with answer key and solutions</p>
                          </div>
                          <button type="button" onClick={() => startQuiz(paper)} disabled={loadingPaper} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-md bg-[#ff6500] px-5 text-sm font-bold text-white shadow-[0_3px_0_#bd4b00] active:translate-y-0.5 active:shadow-[0_1px_0_#bd4b00] disabled:opacity-50">
                            {loadingPaper && paperId === paper.id && <Loader2 className="h-4 w-4 animate-spin" />}
                            Attempt paper
                          </button>
                        </article>
                      );
                    })}
                    {manifest && visiblePapers.length === 0 && <p className="rounded-md bg-[#f3f5f8] p-5 text-center text-sm text-muted-foreground">No paper is available for this subject yet.</p>}
                  </div>
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="text-sm font-semibold text-[#18345c]">Subject
                    <select value={subjectId} onChange={(event) => setSubjectId(event.target.value)} disabled={!manifest} className="mt-2 min-h-12 w-full rounded-md border border-[#b9c5d6] bg-white px-3 text-sm font-medium outline-none focus:border-primary focus:ring-2 focus:ring-primary/15">
                      {!manifest && <option>Loading subjects…</option>}
                      {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.subject} ({subject.count})</option>)}
                    </select>
                  </label>
                  <label className="text-sm font-semibold text-[#18345c]">Year
                    <select value={year} onChange={(event) => setYear(event.target.value)} className="mt-2 min-h-12 w-full rounded-md border border-[#b9c5d6] bg-white px-3 text-sm font-medium outline-none focus:border-primary focus:ring-2 focus:ring-primary/15">
                      <option value="all">All available years</option>
                      {selectedSubject?.years.map((availableYear) => <option key={availableYear} value={availableYear}>{availableYear}</option>)}
                    </select>
                  </label>
                  <label className="text-sm font-semibold text-[#18345c]">Topic
                    <select value={topic} onChange={(event) => { setTopic(event.target.value); setSubtopic(''); }} className="mt-2 min-h-12 w-full rounded-md border border-[#b9c5d6] bg-white px-3 text-sm font-medium outline-none focus:border-primary focus:ring-2 focus:ring-primary/15">
                      <option value="">All topics</option>
                      {selectedSubject?.topics.map((item) => <option key={item.name} value={item.name}>{item.name} ({item.count})</option>)}
                    </select>
                  </label>
                  <label className="text-sm font-semibold text-[#18345c]">Subtopic
                    <select value={subtopic} onChange={(event) => setSubtopic(event.target.value)} disabled={!topic || !selectedTopic?.subtopics.length} className="mt-2 min-h-12 w-full rounded-md border border-[#b9c5d6] bg-white px-3 text-sm font-medium outline-none disabled:bg-[#f1f3f6] disabled:text-[#8a96a6] focus:border-primary focus:ring-2 focus:ring-primary/15">
                      <option value="">All subtopics</option>
                      {selectedTopic?.subtopics.map((item) => <option key={item} value={item}>{item}</option>)}
                    </select>
                  </label>
                </div>
              )}

              {mode === 'topic' && <fieldset className="mt-6">
                <legend className="text-sm font-semibold text-[#18345c]">Practice length</legend>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {[10, 20, 50, selectedTopic?.count ?? selectedSubject?.count ?? 100].filter((value, index, values) => values.indexOf(value) === index).map((value) => {
                    const finalChoice = value === (selectedTopic?.count ?? selectedSubject?.count);
                    const active = !customCountActive && (count === value || (finalChoice && count >= value));
                    return <button key={value} type="button" onClick={() => { setCount(value); setCustomCountActive(false); setCustomCountOpen(false); }} className={`min-h-11 rounded-md border px-3 text-sm font-semibold ${active ? 'border-[#ff6b00] bg-[#fff2e8] text-[#a94300] ring-1 ring-[#ff6b00]' : 'border-[#cbd5e1] bg-[#f8fafc] text-[#42536a] hover:bg-white'}`}>{finalChoice ? `All matching · ${value}` : `${value} questions`}</button>;
                  })}
                  <button type="button" onClick={() => setCustomCountOpen((open) => !open)} className={`min-h-11 rounded-md border px-3 text-sm font-semibold ${customCountActive ? 'border-[#ff6b00] bg-[#fff2e8] text-[#a94300] ring-1 ring-[#ff6b00]' : 'border-[#cbd5e1] bg-[#f8fafc] text-[#42536a] hover:bg-white'}`}>
                    {customCountActive ? `Custom · ${count}` : 'Custom count'}
                  </button>
                </div>
                {customCountOpen && (
                  <div className="mt-3 flex flex-col gap-2 rounded-md border border-[#d6dee9] bg-[#f8fafc] p-3 sm:flex-row sm:items-center">
                    <label htmlFor="custom-question-count" className="text-sm font-semibold text-[#354a68]">Number of questions</label>
                    <input id="custom-question-count" type="number" min="1" max={selectedTopic?.count ?? selectedSubject?.count ?? undefined} inputMode="numeric" value={customCount} onChange={(event) => setCustomCount(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') applyCustomCount(); }} className="min-h-10 w-full rounded-md border border-[#b9c5d6] bg-white px-3 text-sm font-semibold outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 sm:ml-auto sm:w-28" />
                    <button type="button" onClick={applyCustomCount} className="min-h-10 rounded-md bg-[#0b4da2] px-4 text-sm font-bold text-white hover:bg-[#083f87]">Apply</button>
                  </div>
                )}
              </fieldset>}
              {loadError && <p role="alert" className="mt-5 rounded-md border border-destructive/25 bg-destructive/10 p-3 text-sm text-destructive">{loadError}</p>}
              {mode === 'topic' && <button type="button" onClick={() => startQuiz()} disabled={!selectedSubject || loadingPaper} className="mt-7 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-[#ff6500] px-5 text-base font-bold text-white shadow-[0_6px_0_#bd4b00] transition-transform active:translate-y-1 active:shadow-[0_2px_0_#bd4b00] disabled:opacity-50">
                {loadingPaper && <Loader2 className="h-4 w-4 animate-spin" />}{loadingPaper ? 'Preparing your paper…' : 'Begin practice'}
              </button>}
            </div>
          </section>

          <aside className="h-fit overflow-hidden rounded-md border border-amber-300 bg-white shadow-[0_18px_45px_rgba(15,45,85,0.10)]">
            <div className="bg-[#78350f] px-6 py-5 text-white">
              <AlertTriangle className="h-7 w-7 text-amber-300" />
              <h2 className="mt-3 font-heading text-2xl font-bold text-white">Temporary practice access</h2>
              <p className="mt-2 text-sm leading-6 text-amber-100">This database-free version is available so your PYQ preparation can continue while the main service recovers.</p>
            </div>
            <div className="space-y-4 px-6 py-5 text-sm leading-6 text-[#4b5563]">
              <div><p className="font-bold text-[#7c2d12]">Offline snapshot mode</p><p>This lightweight practice view reads directly from the static JSON question bank. Use the main Exams page for full Dashboard Analytics, Bookmarks, and History tracking.</p></div>
              <div><p className="font-bold text-[#7c2d12]">Images &amp; diagrams</p><p>Any question diagrams stored locally inside the repository load offline automatically.</p></div>
              <div><p className="font-bold text-[#7c2d12]">Quick scratch practice</p><p>Sessions started from this standalone view are ephemeral; use the main Exams view to record attempts to your local Dashboard.</p></div>
            </div>
            <div className="border-t border-amber-200 bg-amber-50 px-6 py-4 text-xs font-semibold leading-5 text-amber-950">Spot a typo or key error? Propose a fix directly via the built-in Question Editor at /contribute.</div>
          </aside>
        </div>
      </main>
    );
  }

  if (stage === 'result') {
    return (
      <main className="static-pyq-shell min-h-screen bg-[#eef2f7] text-foreground">
        <header className="bg-[#082d69] text-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4"><span className="font-heading text-xl font-bold">Squad<span className="text-[#ff7a1a]">Prep</span></span><div className="flex items-center gap-2">{themeToggle}<span className="hidden rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold sm:inline">Static PYQ mode</span></div></div>
        </header>
        <div className="mx-auto max-w-6xl px-5 py-7 sm:py-10">
          <a href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-primary"><ArrowLeft className="h-4 w-4" /> Service status</a>

          <section className="mt-5 overflow-hidden rounded-md bg-[#102f5e] text-white shadow-[0_20px_50px_rgba(7,35,75,0.18)]">
            <div className="grid items-center gap-7 px-6 py-7 sm:px-9 lg:grid-cols-[1fr_auto]">
              <div><p className="text-sm font-semibold text-[#b9cbe4]">Practice completed</p><h1 className="mt-2 font-heading text-3xl font-bold text-white sm:text-4xl">{accuracy >= 75 ? 'Strong work. Keep the momentum.' : accuracy >= 50 ? 'Good attempt. Review the gaps.' : 'Every review makes the next attempt better.'}</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-[#d4dfed]">{practiceLabel} · Completed in {formatElapsed(elapsedSeconds)}</p></div>
              <div className="flex items-center gap-5">
                <div className="relative grid h-32 w-32 place-items-center rounded-full" style={{ background: `conic-gradient(#ff7a1a ${accuracy * 3.6}deg, rgba(255,255,255,.14) 0deg)` }}>
                  <div className="grid h-24 w-24 place-items-center rounded-full bg-[#102f5e] text-center"><span><strong className="block text-3xl text-white">{accuracy}%</strong><span className="text-xs text-[#c3d2e5]">accuracy</span></span></div>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 border-t border-white/15 sm:grid-cols-4">
              {[['Score', `${score}/${questions.length}`, 'text-white'], ['Correct', String(score), 'text-[#73e09a]'], ['Incorrect', String(incorrectCount), 'text-[#ff9c9c]'], ['Skipped', String(skippedCount), 'text-[#d1d9e5]']].map(([label, value, colour]) => <div key={label} className="border-r border-white/10 px-5 py-4 last:border-r-0"><p className="text-xs text-[#afc1d9]">{label}</p><p className={`mt-1 text-2xl font-bold ${colour}`}>{value}</p></div>)}
            </div>
          </section>

          <section className="mt-6 grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
            <div className="rounded-md border border-[#c9d3e1] bg-white p-5 shadow-sm sm:p-6">
              <h2 className="font-heading text-xl font-bold text-[#10213d]">Score distribution</h2>
              <p className="mt-1 text-sm text-muted-foreground">How your {questions.length} questions were distributed.</p>
              <div className="mt-6 flex h-4 overflow-hidden rounded-full bg-[#e7ebf0]" role="img" aria-label={`${score} correct, ${incorrectCount} incorrect and ${skippedCount} skipped`}>
                <div className="bg-[#22a75a]" style={{ width: `${questions.length ? (score / questions.length) * 100 : 0}%` }} />
                <div className="bg-[#dc4444]" style={{ width: `${questions.length ? (incorrectCount / questions.length) * 100 : 0}%` }} />
                <div className="bg-[#a8b2c0]" style={{ width: `${questions.length ? (skippedCount / questions.length) * 100 : 0}%` }} />
              </div>
              <div className="mt-6 space-y-3">
                {[
                  ['Correct', score, '#22a75a'],
                  ['Incorrect', incorrectCount, '#dc4444'],
                  ['Skipped', skippedCount, '#94a3b8'],
                ].map(([label, value, colour]) => (
                  <div key={String(label)} className="flex items-center justify-between border-b border-[#e5e9ef] pb-3 last:border-0 last:pb-0">
                    <span className="flex items-center gap-2 text-sm font-semibold text-[#42536a]"><i className="h-3 w-3 rounded-sm" style={{ backgroundColor: String(colour) }} />{label}</span>
                    <span className="font-mono text-lg font-bold text-[#17345d]">{value}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-md border border-[#c9d3e1] bg-white p-5 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div><h2 className="font-heading text-xl font-bold text-[#10213d]">Topic-wise performance</h2><p className="mt-1 text-sm text-muted-foreground">Accuracy uses attempted questions; skipped questions are shown separately.</p></div>
                <span className="rounded-full bg-[#edf3fb] px-3 py-1 text-xs font-bold text-[#315783]">{topicPerformance.length} topics</span>
              </div>
              <div className="mt-5 max-h-[420px] space-y-3 overflow-y-auto overscroll-contain pr-1">
                {topicPerformance.map((stats) => {
                  const barColour = stats.attempted === 0 ? '#94a3b8' : stats.accuracy >= 70 ? '#22a75a' : stats.accuracy >= 40 ? '#e59a18' : '#dc4444';
                  return (
                    <button key={`${stats.subject}-${stats.topic}`} type="button" onClick={() => { setCurrent(stats.firstQuestionIndex); navigateToStage('review'); }} className="block w-full rounded-md border border-[#d5dce6] bg-[#fbfcfe] p-4 text-left transition-colors hover:border-[#8ea5c2] hover:bg-white">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0"><p className="truncate text-sm font-bold text-[#203958]">{stats.topic}</p><p className="mt-1 text-xs text-muted-foreground">{stats.subject}</p></div>
                        <span className="shrink-0 text-lg font-bold" style={{ color: barColour }}>{stats.attempted === 0 ? '—' : `${stats.accuracy}%`}</span>
                      </div>
                      <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#e4e9ef]"><div className="h-full rounded-full" style={{ width: `${stats.attempted === 0 ? 0 : stats.accuracy}%`, backgroundColor: barColour }} /></div>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-medium text-[#66758a]"><span>{stats.correct}/{stats.attempted} correct</span><span>{stats.incorrect} incorrect</span><span>{stats.skipped} skipped</span><span className="ml-auto text-[#315783]">Review topic →</span></div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="mt-6 rounded-md border border-[#c9d3e1] bg-white p-5 shadow-sm sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="font-heading text-2xl font-semibold text-[#10213d]">Answer key</h2><p className="mt-1 text-sm text-muted-foreground">Select any question to open the detailed solution.</p></div>
              <div className="flex flex-wrap gap-3 text-xs font-medium"><span className="text-success">● Correct</span><span className="text-destructive">● Incorrect</span><span className="text-muted-foreground">● Skipped</span></div>
            </div>
            <div className="mt-6 grid grid-cols-5 gap-2 sm:grid-cols-10 lg:grid-cols-[repeat(15,minmax(0,1fr))]">
              {questions.map((item, index) => {
                const selected = answers[item.id];
                const statusStyle = selected === undefined
                  ? 'border-[#cbd5e1] bg-[#f1f5f9] text-[#64748b]'
                  : selected === item.correctAnswer
                    ? 'border-success bg-success text-white'
                    : 'border-destructive bg-destructive text-white';
                return (
                  <button key={item.id} type="button" onClick={() => { setCurrent(index); navigateToStage('review'); }} className={`min-h-12 rounded-md border text-xs font-bold shadow-sm transition-transform hover:-translate-y-0.5 ${statusStyle}`} title={`Question ${index + 1}: ${selected === undefined ? 'skipped' : selected === item.correctAnswer ? 'correct' : 'incorrect'}`}>
                    {index + 1}<span className="block text-[10px] font-medium opacity-80">{selected === undefined ? '—' : String.fromCharCode(65 + selected)}</span>
                  </button>
                );
              })}
            </div>
          </section>
          <div className="mt-5 flex flex-wrap gap-3 pb-8">
            <button type="button" onClick={() => { setCurrent(0); navigateToStage('review'); }} className="inline-flex min-h-12 items-center gap-2 rounded-md bg-primary px-6 font-bold text-primary-foreground shadow-md"><BookOpenCheck className="h-5 w-5" /> View solutions</button>
            <button type="button" onClick={() => window.history.back()} className="inline-flex min-h-12 items-center gap-2 rounded-md border border-[#b8c4d4] bg-white px-6 font-semibold text-[#18345c]"><RotateCcw className="h-4 w-4" /> Try another paper</button>
          </div>
        </div>
      </main>
    );
  }

  const selectedAnswer = question ? answers[question.id] : undefined;
  const isReview = stage === 'review';
  const selectedIsCorrect = selectedAnswer === question.correctAnswer;

  function toggleMarked() {
    if (!question || isReview) return;
    setMarked((previous) => {
      const next = new Set(previous);
      if (next.has(question.id)) next.delete(question.id);
      else next.add(question.id);
      return next;
    });
  }

  return (
    <main className="static-pyq-shell min-h-screen bg-[#e9edf3] text-foreground">
      <header className="sticky top-0 z-20 shadow-md">
        <div className="bg-[#082d69] text-white">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <div className="min-w-0">
              <span className="font-heading text-lg font-bold">Squad<span className="text-[#ff7a1a]">Prep</span></span>
              <span className="ml-3 hidden border-l border-white/20 pl-3 text-xs font-medium text-[#c7d5e8] sm:inline">{practiceLabel}</span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {themeToggle}
              <span className="inline-flex items-center gap-2 rounded-md bg-white/10 px-3 py-1.5 font-mono text-sm font-semibold"><Clock3 className="h-4 w-4 text-[#ffb36b]" /> {formatElapsed(elapsedSeconds)}</span>
              {isReview && <button type="button" onClick={() => window.history.back()} className="rounded-md border border-white/25 px-3 py-1.5 text-xs font-semibold hover:bg-white/10">Result</button>}
            </div>
          </div>
        </div>
        <div className="border-b border-[#c8d1dd] bg-white">
          <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-2.5 sm:px-6">
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-4 text-xs font-semibold text-[#42536a]"><span>{question.subject}{question.topic ? ` / ${question.topic}` : ''}</span><span>{current + 1} of {questions.length}</span></div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#e1e7ef]"><div className="h-full rounded-full bg-[#ff6b00] transition-[width]" style={{ width: `${((current + 1) / questions.length) * 100}%` }} /></div>
            </div>
            <span className="hidden text-xs font-medium text-muted-foreground sm:block">{isReview ? 'Solution review' : `${answeredCount} answered · ${marked.size} marked`}</span>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-5 px-4 py-5 sm:px-6 lg:h-[calc(100vh-102px)] lg:grid-cols-[minmax(0,1fr)_280px] lg:overflow-hidden">
        <section className="overflow-hidden rounded-md border border-[#c7d0dc] bg-[#fffdfa] shadow-[0_8px_28px_rgba(20,43,75,0.08)] lg:h-full lg:overflow-y-auto lg:overscroll-contain">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ddd8cf] bg-[#f8f5ef] px-5 py-3.5 sm:px-7">
            <div className="flex items-center gap-3">
              <h1 className="font-heading text-xl font-bold text-[#10213d]">Question No. {current + 1}</h1>
              {question.questionCode && <span className="rounded border border-[#cbd5e1] bg-white px-2 py-1 font-mono text-[10px] text-[#64748b]">{question.questionCode}</span>}
            </div>
            {isReview ? (
              selectedAnswer === undefined
                ? <span className="rounded-full bg-[#e7ebf0] px-3 py-1 text-xs font-bold text-[#64748b]">Skipped</span>
                : selectedIsCorrect
                  ? <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ddf7e7] px-3 py-1 text-xs font-bold text-[#14783c]"><CheckCircle2 className="h-4 w-4" /> Correct</span>
                  : <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fee2e2] px-3 py-1 text-xs font-bold text-[#b42323]"><XCircle className="h-4 w-4" /> Incorrect</span>
            ) : (
              <button type="button" onClick={toggleMarked} className={`inline-flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-bold ${marked.has(question.id) ? 'border-[#7c3aed] bg-[#f1eafe] text-[#6d28d9]' : 'border-[#c5cfdb] bg-white text-[#475569] hover:border-[#7c3aed]'}`}><Flag className="h-4 w-4" /> {marked.has(question.id) ? 'Marked for review' : 'Mark for review'}</button>
            )}
          </div>

          <div className="px-5 py-6 sm:px-8 sm:py-8">
            {question.passage && <div className="mb-7 border-l-4 border-[#7894bb] bg-[#eef3f9] px-5 py-4 text-sm leading-7 text-[#263b59]"><p className="mb-2 text-xs font-bold uppercase tracking-wider text-[#536d93]">Passage</p><LatexRenderer content={question.passage} /></div>}
            {question.passage_image_url && <img src={question.passage_image_url} alt="Passage" decoding="async" fetchPriority="high" className="mb-6 max-h-96 w-full rounded border border-[#d8dee7] bg-white object-contain" />}
            <LatexRenderer content={question.question} className="exam-text text-[17px] font-semibold leading-8 text-[#17243a] sm:text-lg" />
            <QuestionImages question={question} />
            <div className="mt-7 space-y-3">
            {question.options.map((option, index) => {
              const isCorrect = index === question.correctAnswer;
              const isWrongSelection = isReview && selectedAnswer === index && !isCorrect;
              const optionStyle = isReview && isCorrect
                ? 'border-[#22a75a] bg-[#ecf9f1] ring-1 ring-[#22a75a]'
                : isWrongSelection ? 'border-[#dc4444] bg-[#fff0f0] ring-1 ring-[#dc4444]'
                  : selectedAnswer === index ? 'border-[#0b4da2] bg-[#edf4ff] ring-1 ring-[#0b4da2]' : 'border-[#c9d1dc] bg-white hover:border-[#6f8fb8] hover:bg-[#f8fafc]';
              const letterStyle = isReview && isCorrect
                ? 'border-[#22a75a] bg-[#22a75a] text-white'
                : isWrongSelection ? 'border-[#dc4444] bg-[#dc4444] text-white'
                  : selectedAnswer === index ? 'border-[#0b4da2] bg-[#0b4da2] text-white' : 'border-[#9eabbc] bg-[#f7f8fa] text-[#334155]';
              return (
                <button key={index} type="button" disabled={isReview} onClick={() => setAnswers((previous) => ({ ...previous, [question.id]: index }))} className={`flex min-h-14 w-full items-start gap-4 rounded-md border px-4 py-3.5 text-left transition-colors disabled:cursor-default disabled:opacity-100 ${optionStyle}`}>
                  <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border text-sm font-bold ${letterStyle}`}>{String.fromCharCode(65 + index)}</span><LatexRenderer content={option} className="exam-text min-w-0 flex-1 pt-0.5 leading-6 text-[#24334a]" />
                  {question.option_image_urls?.[index] && <img src={question.option_image_urls[index]!} alt={`Option ${String.fromCharCode(65 + index)}`} decoding="async" className="max-h-32 max-w-40 object-contain" />}
                </button>
              );
            })}
            </div>
            {isReview && (
            <div className="mt-7 overflow-hidden rounded-md border border-[#d2dbe7] bg-white">
              <div className="border-l-4 border-[#ff6b00] bg-[#f7f9fc] px-5 py-3"><p className="font-heading text-base font-bold text-[#17345d]">Explanation</p></div>
              <LatexRenderer content={question.explanation || 'No explanation is available for this question.'} className="exam-text px-5 py-4 text-sm leading-7 text-[#334155]" />
              {question.explanation_image_url && <img src={question.explanation_image_url} alt="Explanation" loading="lazy" decoding="async" className="mt-3 max-h-80 w-full object-contain" />}
            </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-[#d4dbe4] bg-[#f7f8fa] px-5 py-4 sm:px-7">
            <button type="button" disabled={current === 0} onClick={() => setCurrent((value) => value - 1)} className="inline-flex min-h-11 items-center gap-2 rounded-md border border-[#b8c4d4] bg-white px-4 font-semibold text-[#24446f] disabled:opacity-40"><ChevronLeft className="h-4 w-4" /> Previous</button>
            {current + 1 === questions.length
              ? <button type="button" onClick={() => { if (isReview) window.history.back(); else navigateToStage('result', 'replace'); }} className="inline-flex min-h-11 items-center gap-2 rounded-md bg-[#ff6500] px-5 font-bold text-white shadow-sm">{isReview ? 'Back to result' : 'Finish practice'} <ChevronRight className="h-4 w-4" /></button>
              : <button type="button" onClick={() => setCurrent((value) => value + 1)} className="inline-flex min-h-11 items-center gap-2 rounded-md bg-[#0b4da2] px-5 font-bold text-white shadow-sm">Next <ChevronRight className="h-4 w-4" /></button>}
          </div>
        </section>

        <aside className="h-fit overflow-hidden rounded-md border border-[#c4cedb] bg-white shadow-[0_8px_24px_rgba(20,43,75,0.08)] lg:max-h-full lg:overflow-y-auto lg:overscroll-contain">
          <div className="bg-[#183b6a] px-5 py-4 text-white"><h2 className="font-heading text-lg font-bold text-white">Question palette</h2><p className="mt-1 text-xs text-[#c7d5e8]">Jump directly to any question</p></div>
          <div className="p-4">
            <div className="grid grid-cols-7 gap-2 sm:grid-cols-10 lg:grid-cols-5">
              {questions.map((item, index) => {
                const itemAnswer = answers[item.id];
                const stateClass = isReview
                  ? itemAnswer === undefined ? 'border-[#cbd5e1] bg-[#eef1f5] text-[#64748b]' : itemAnswer === item.correctAnswer ? 'border-[#1d944d] bg-[#22a75a] text-white' : 'border-[#c83737] bg-[#dc4444] text-white'
                  : marked.has(item.id) ? 'border-[#6d28d9] bg-[#7c3aed] text-white' : itemAnswer !== undefined ? 'border-[#187f45] bg-[#22a75a] text-white' : 'border-[#c4cdd8] bg-[#eef1f5] text-[#526175]';
                return <button key={item.id} type="button" onClick={() => setCurrent(index)} className={`aspect-square min-h-9 rounded-sm border text-xs font-bold transition-transform hover:-translate-y-0.5 ${stateClass} ${index === current ? 'ring-2 ring-[#ff6b00] ring-offset-2' : ''}`}>{index + 1}</button>;
              })}
            </div>
            <div className="mt-5 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-[#e1e5ea] pt-4 text-[11px] text-[#526175]">
              {isReview ? <><span><i className="mr-2 inline-block h-2.5 w-2.5 rounded-sm bg-[#22a75a]" />Correct</span><span><i className="mr-2 inline-block h-2.5 w-2.5 rounded-sm bg-[#dc4444]" />Incorrect</span><span><i className="mr-2 inline-block h-2.5 w-2.5 rounded-sm bg-[#d8dee7]" />Skipped</span></> : <><span><i className="mr-2 inline-block h-2.5 w-2.5 rounded-sm bg-[#22a75a]" />Answered</span><span><i className="mr-2 inline-block h-2.5 w-2.5 rounded-sm bg-[#7c3aed]" />Marked</span><span><i className="mr-2 inline-block h-2.5 w-2.5 rounded-sm bg-[#d8dee7]" />Not answered</span></>}
            </div>
            <button type="button" onClick={() => { if (isReview) window.history.back(); else navigateToStage('result', 'replace'); }} className={`mt-5 min-h-11 w-full rounded-md text-sm font-bold ${isReview ? 'border border-[#0b4da2] bg-white text-[#0b4da2]' : 'bg-[#ff6500] text-white shadow-sm'}`}>{isReview ? 'Back to result' : 'Finish practice'}</button>
          </div>
        </aside>
      </div>
    </main>
  );
}
