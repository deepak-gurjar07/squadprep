import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Difficulty, ExamType, GatPart, QuizConfig, Subject } from '@/types/exam';
import { DIFFICULTIES } from '@/types/exam';
import { isGatSubject } from '@/lib/nda-utils';
import { usePersistedState } from '@/hooks/usePersistedState';
import TimerToggle from '@/components/practice/chrome/TimerToggle';
import CountSelector from '@/components/practice/chrome/CountSelector';
import TopicFilter from '@/components/practice/filters/TopicFilter';
import SubtopicFilter from '@/components/practice/filters/SubtopicFilter';
import { ensureQuestionsForExamSubject } from '@/lib/offline/githubSync';
import type { StoredQuestion } from '@/lib/offline/db';

type PyqTopicWiseSectionProps = {
  selectedExam: ExamType;
  subject: Subject | '';
  part: GatPart | '';
  isTimed: boolean;
  setIsTimed: (next: boolean) => void;
  loading: boolean;
  openTestInterface: (config: QuizConfig, forceAction?: 'resume' | 'fresh') => void;
};

export default function PyqTopicWiseSection({
  selectedExam,
  subject,
  part,
  isTimed,
  setIsTimed,
  loading,
  openTestInterface,
}: PyqTopicWiseSectionProps) {
  const filterKey = `practice-filters:${selectedExam}:pyq-topic-wise`;
  const [selectedYears, setSelectedYears] = usePersistedState<number[]>(`${filterKey}:years`, []);
  const [isYearMultiSelect, setIsYearMultiSelect] = usePersistedState<boolean>(`${filterKey}:yearMultiSelect`, false);
  const [pyqSession, setPyqSession] = usePersistedState<string>(`${filterKey}:session`, '');
  const [selectedTopics, setSelectedTopics] = usePersistedState<string[]>(`${filterKey}:topics`, []);
  const [selectedSubtopics, setSelectedSubtopics] = usePersistedState<string[]>(`${filterKey}:subtopics`, []);
  const [topicSearch, setTopicSearch] = useState('');
  const [isTopicMultiSelect, setIsTopicMultiSelect] = usePersistedState<boolean>(`${filterKey}:topicMultiSelect`, false);
  const [isSubtopicMultiSelect, setIsSubtopicMultiSelect] = usePersistedState<boolean>(`${filterKey}:subtopicMultiSelect`, false);
  const [difficulty, setDifficulty] = usePersistedState<Difficulty | ''>(`${filterKey}:difficulty`, '');
  const [count, setCount] = usePersistedState<number>(`${filterKey}:count`, 10);
  const [useAll, setUseAll] = usePersistedState<boolean>(`${filterKey}:useAll`, false);
  const [order, setOrder] = usePersistedState<'sequential' | 'shuffled'>(`${filterKey}:order`, 'sequential');

  const [subjectPool, setSubjectPool] = useState<StoredQuestion[]>([]);
  const [topicsLoading, setTopicsLoading] = useState(false);

  // Hydrate questions for the selected exam+subject into Dexie once, then filter instantaneously in memory.
  const subjectKeyRef = useRef<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    async function loadSubjectPool() {
      if (!subject) {
        setSubjectPool([]);
        setTopicsLoading(false);
        return;
      }
      setTopicsLoading(true);
      try {
        const rows = await ensureQuestionsForExamSubject(selectedExam, subject);
        if (cancelled) return;
        const pyqRows = rows.filter((q) => {
          if (q.pool !== 'pyq') return false;
          if (part && isGatSubject(subject) && q.part !== part) return false;
          return true;
        });
        setSubjectPool(pyqRows);
      } catch (err) {
        console.error('Failed to hydrate PYQ subject pool:', err);
        if (!cancelled) setSubjectPool([]);
      } finally {
        if (!cancelled) setTopicsLoading(false);
      }
    }
    loadSubjectPool();

    const nextKey = `${selectedExam}|${subject}|${part}`;
    if (subjectKeyRef.current !== null && subjectKeyRef.current !== nextKey) {
      setSelectedYears([]);
      setPyqSession('');
    }
    subjectKeyRef.current = nextKey;

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, part, selectedExam]);

  const pyqAvailableYears = useMemo(() => {
    const years = Array.from(
      new Set(subjectPool.map((q) => q.pyqYear).filter((y): y is number => typeof y === 'number' && y > 0)),
    ).sort((a, b) => a - b);
    return years;
  }, [subjectPool]);

  const pyqAvailableSessions = useMemo(() => {
    return Array.from(new Set(subjectPool.map((q) => q.pyqSession ?? null)));
  }, [subjectPool]);

  // Filter by year/session
  const yearSessionFiltered = useMemo(() => {
    return subjectPool.filter((q) => {
      if (selectedYears.length > 0 && (!q.pyqYear || !selectedYears.includes(q.pyqYear))) {
        return false;
      }
      if (pyqSession) {
        if (pyqSession === 'null') {
          if (q.pyqSession != null) return false;
        } else if (q.pyqSession !== parseInt(pyqSession, 10)) {
          return false;
        }
      }
      return true;
    });
  }, [subjectPool, selectedYears, pyqSession]);

  // Reset topic/subtopic selections when subject/part/years/session changes after mount
  const topicKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const nextKey = `${selectedExam}|${subject}|${part}|${selectedYears.join(',')}|${pyqSession}`;
    if (topicKeyRef.current !== null && topicKeyRef.current !== nextKey) {
      setSelectedTopics([]);
      setSelectedSubtopics([]);
    }
    topicKeyRef.current = nextKey;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, part, selectedExam, selectedYears, pyqSession]);

  const availableTopics = useMemo(() => {
    return Array.from(new Set(yearSessionFiltered.map((q) => q.topic).filter(Boolean))).sort();
  }, [yearSessionFiltered]);

  const availableSubtopics = useMemo(() => {
    if (selectedTopics.length === 0) return [];
    const set = new Set<string>();
    yearSessionFiltered.forEach((q) => {
      if (selectedTopics.includes(q.topic) && q.subtopic) {
        set.add(q.subtopic);
      }
    });
    return Array.from(set).sort();
  }, [yearSessionFiltered, selectedTopics]);

  // Keep selectedSubtopics pruned to availableSubtopics
  useEffect(() => {
    if (selectedTopics.length === 0) {
      if (selectedSubtopics.length > 0) setSelectedSubtopics([]);
      return;
    }
    setSelectedSubtopics((prev) => prev.filter((st) => availableSubtopics.includes(st)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availableSubtopics, selectedTopics]);

  const poolCount = useMemo(() => {
    if (!subject) return null;
    if (topicsLoading) return null;
    return yearSessionFiltered.filter((q) => {
      if (selectedTopics.length > 0 && !selectedTopics.includes(q.topic)) return false;
      if (selectedSubtopics.length > 0 && (!q.subtopic || !selectedSubtopics.includes(q.subtopic))) return false;
      if (difficulty && q.difficulty !== difficulty) return false;
      return true;
    }).length;
  }, [subject, topicsLoading, yearSessionFiltered, selectedTopics, selectedSubtopics, difficulty]);

  const countLoading = topicsLoading;

  const toggleYear = (year: number) => {
    setSelectedYears((prev) => {
      if (!isYearMultiSelect) {
        return prev.length === 1 && prev[0] === year ? [] : [year];
      }
      return prev.includes(year) ? prev.filter((y) => y !== year) : [...prev, year].sort((a, b) => a - b);
    });
  };

  const toggleTopic = (value: string) => {
    setSelectedTopics((prev) => {
      if (!isTopicMultiSelect) {
        return prev.includes(value) ? [] : [value];
      }
      return prev.includes(value) ? prev.filter((t) => t !== value) : [...prev, value];
    });
  };

  const toggleSubtopic = (value: string) => {
    setSelectedSubtopics((prev) => {
      if (!isSubtopicMultiSelect) {
        return prev.includes(value) ? [] : [value];
      }
      return prev.includes(value) ? prev.filter((st) => st !== value) : [...prev, value];
    });
  };

  const effectiveCount = useAll && poolCount ? poolCount : count;

  const startQuiz = () => {
    const partForConfig = part && isGatSubject(subject) ? part : undefined;
    const config: QuizConfig = {
      exam: selectedExam,
      count: effectiveCount,
      subject: subject || undefined,
      part: partForConfig,
      pyqYear: selectedYears.length === 1 ? selectedYears[0] : undefined,
      pyqYears: selectedYears.length > 0 ? selectedYears : undefined,
      pyqSession: pyqSession === 'null' ? null : pyqSession ? parseInt(pyqSession, 10) : undefined,
      topic: selectedTopics.length === 1 ? selectedTopics[0] : undefined,
      subtopic: selectedSubtopics.length === 1 ? selectedSubtopics[0] : undefined,
      topics: selectedTopics.length > 0 ? selectedTopics : undefined,
      subtopics: selectedSubtopics.length > 0 ? selectedSubtopics : undefined,
      difficulty: difficulty || undefined,
      pyqVariant: 'custom',
      mode: 'pyq',
      isTimed,
      order,
    };
    openTestInterface(config);
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
      <div className="space-y-6">
        <div>
          <div className="flex items-center justify-between mb-3">
            <label className="block text-sm font-medium text-foreground">Select Year(s) (Optional)</label>
            <button
              type="button"
              onClick={() => setIsYearMultiSelect(!isYearMultiSelect)}
              aria-pressed={isYearMultiSelect}
              className={`text-xs px-2 py-1 rounded border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${isYearMultiSelect ? 'bg-primary text-primary-foreground border-primary' : 'bg-muted text-foreground/75 border-border hover:bg-muted/80 hover:text-foreground'}`}
            >
              {isYearMultiSelect ? 'Multi-Select: ON' : 'Multi-Select: OFF'}
            </button>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <button
              type="button"
              onClick={() => setSelectedYears([])}
              aria-pressed={selectedYears.length === 0}
              className={`px-3 py-1.5 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${selectedYears.length === 0 ? 'bg-primary text-primary-foreground border-primary' : 'bg-background border-border text-foreground/80 hover:text-foreground hover:border-primary/50'}`}
            >
              All Years
            </button>
            {pyqAvailableYears.map((year) => {
              const isSelected = selectedYears.includes(year);
              return (
                <button
                  type="button"
                  key={year}
                  onClick={() => toggleYear(year)}
                  aria-pressed={isSelected}
                  className={`px-3 py-1.5 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${isSelected ? 'bg-primary text-primary-foreground border-primary' : 'bg-background border-border text-foreground/80 hover:text-foreground hover:border-primary/50'}`}
                >
                  {year}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-foreground mb-3">Select Session (Optional)</label>
          <div className="flex flex-wrap gap-2 text-sm">
            <button
              type="button"
              onClick={() => setPyqSession('')}
              aria-pressed={!pyqSession}
              className={`px-3 py-1.5 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${!pyqSession ? 'bg-primary text-primary-foreground border-primary' : 'bg-background border-border text-foreground/80 hover:text-foreground hover:border-primary/50'}`}
            >
              All Sessions
            </button>
            {pyqAvailableSessions
              .filter((session): session is number => session !== null)
              .sort((a, b) => a - b)
              .map((session) => (
                <button
                  type="button"
                  key={session}
                  onClick={() => setPyqSession(String(session))}
                  aria-pressed={pyqSession === String(session)}
                  className={`px-3 py-1.5 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${pyqSession === String(session) ? 'bg-primary text-primary-foreground border-primary' : 'bg-background border-border text-foreground/80 hover:text-foreground hover:border-primary/50'}`}
                >
                  {session}
                </button>
              ))}
          </div>
        </div>
      </div>

      {/* Topic Selector */}
      {subject && (
        <TopicFilter
          availableTopics={availableTopics}
          selectedTopics={selectedTopics}
          topicSearch={topicSearch}
          setTopicSearch={setTopicSearch}
          isMultiSelect={isTopicMultiSelect}
          setIsMultiSelect={setIsTopicMultiSelect}
          topicsLoading={topicsLoading}
          onToggleTopic={toggleTopic}
          onClearAll={() => {
            setSelectedTopics([]);
            setSelectedSubtopics([]);
          }}
        />
      )}

      {/* Subtopic Selector */}
      {selectedTopics.length > 0 && availableSubtopics.length > 0 && (
        <SubtopicFilter
          availableSubtopics={availableSubtopics}
          selectedSubtopics={selectedSubtopics}
          isMultiSelect={isSubtopicMultiSelect}
          setIsMultiSelect={setIsSubtopicMultiSelect}
          onToggleSubtopic={toggleSubtopic}
          onClearAll={() => setSelectedSubtopics([])}
        />
      )}

      <fieldset className="mb-6 min-w-0 rounded-lg border border-border/70 bg-card px-4 pb-5 pt-2 shadow-sm sm:px-5">
        <legend className="bg-card px-2 text-sm font-semibold text-heading">Test settings</legend>

        {/* Difficulty */}
        <div className="mb-6 pt-2">
          <label className="block text-sm font-medium text-foreground mb-3">Difficulty</label>
          <div className="flex flex-wrap gap-2 text-sm">
            <button
              type="button"
              onClick={() => setDifficulty('')}
              aria-pressed={!difficulty}
              className={`px-3 py-1.5 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                !difficulty
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-background border-border text-foreground/80 hover:text-foreground hover:border-primary/50'
              }`}
            >
              All Levels
            </button>
            {DIFFICULTIES.filter((d) => d.value !== 'exam-level').map((d) => (
              <button
                type="button"
                key={d.value}
                onClick={() => setDifficulty(d.value)}
                aria-pressed={difficulty === d.value}
                className={`px-3 py-1.5 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                  difficulty === d.value
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background border-border text-foreground/80 hover:text-foreground hover:border-primary/50'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        {/* Question Count */}
        <div>
          <label className="block text-sm font-medium text-foreground mb-3">Count</label>
          <CountSelector
            count={count}
            setCount={setCount}
            useAll={useAll}
            setUseAll={setUseAll}
            poolCount={poolCount}
          />

          {/* Order */}
          <div className="mt-6">
            <label className="block text-sm font-medium text-foreground mb-3">Order</label>
            <div className="flex flex-wrap gap-2 text-sm">
              <button
                type="button"
                onClick={() => setOrder('sequential')}
                aria-pressed={order === 'sequential'}
                className={`px-3 py-1.5 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                  order === 'sequential'
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background border-border text-foreground/80 hover:text-foreground hover:border-primary/50'
                }`}
              >
                Sequential
              </button>
              <button
                type="button"
                onClick={() => setOrder('shuffled')}
                aria-pressed={order === 'shuffled'}
                className={`px-3 py-1.5 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                  order === 'shuffled'
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background border-border text-foreground/80 hover:text-foreground hover:border-primary/50'
                }`}
              >
                Shuffled
              </button>
            </div>
          </div>

          {/* Practice Mode */}
          <div className="mt-6">
            <label className="block text-sm font-medium text-foreground mb-3">Practice Mode</label>
            <div className="flex flex-col sm:flex-row gap-2 text-sm">
              <TimerToggle value={isTimed} onChange={setIsTimed} />
            </div>
          </div>
        </div>
      </fieldset>

      {/* Final Confirmation Banner */}
      <div className="border border-border/50 rounded-md p-4 mb-6 bg-muted/30" role="status" aria-live="polite">
        <p className="text-sm text-muted-foreground flex items-center justify-between gap-4">
          {!countLoading && poolCount !== null ? (
            <>
              <span>
                Available: <strong className="text-foreground">{poolCount}</strong>
              </span>
              <span>
                In test: <strong className="text-foreground">{Math.min(effectiveCount, poolCount)}</strong>
              </span>
            </>
          ) : (
            <span className="inline-flex items-center gap-2">
              <span
                className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary border-t-transparent"
                aria-hidden="true"
              />
              Calculating available questions...
            </span>
          )}
        </p>
      </div>

      <Button
        onClick={startQuiz}
        size="lg"
        className="w-full"
        disabled={!subject || countLoading || poolCount === null || poolCount === 0 || loading || topicsLoading}
      >
        {!subject
          ? 'Select a subject'
          : countLoading || poolCount === null || loading || topicsLoading
            ? 'Preparing test...'
            : 'Start PYQ'}
      </Button>
    </div>
  );
}
