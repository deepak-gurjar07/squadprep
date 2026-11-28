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

type TopicWiseMocksSectionProps = {
  selectedExam: ExamType;
  subject: Subject | '';
  part: GatPart | '';
  isTimed: boolean;
  setIsTimed: (next: boolean) => void;
  loading: boolean;
  openTestInterface: (config: QuizConfig, forceAction?: 'resume' | 'fresh') => void;
};

export default function TopicWiseMocksSection({
  selectedExam,
  subject,
  part,
  isTimed,
  setIsTimed,
  loading,
  openTestInterface,
}: TopicWiseMocksSectionProps) {
  const filterKey = `practice-filters:${selectedExam}:topic-wise-mocks`;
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

  const subjectKeyRef = useRef<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    async function loadPool() {
      if (!subject) {
        setSubjectPool([]);
        setTopicsLoading(false);
        return;
      }
      setTopicsLoading(true);
      try {
        const rows = await ensureQuestionsForExamSubject(selectedExam, subject);
        if (cancelled) return;
        const partFiltered = rows.filter((q) => {
          if (part && isGatSubject(subject) && q.part !== part) return false;
          return true;
        });
        // Prefer dedicated mock pool if available; otherwise draw from the local question bank so topic practice always works offline.
        const mockOnly = partFiltered.filter((q) => q.pool === 'mock');
        setSubjectPool(mockOnly.length > 0 ? mockOnly : partFiltered);
      } catch (err) {
        console.error('Failed to hydrate topic-wise pool:', err);
        if (!cancelled) setSubjectPool([]);
      } finally {
        if (!cancelled) setTopicsLoading(false);
      }
    }
    loadPool();

    const nextKey = `${selectedExam}|${subject}|${part}`;
    if (subjectKeyRef.current !== null && subjectKeyRef.current !== nextKey) {
      setSelectedTopics([]);
      setSelectedSubtopics([]);
    }
    subjectKeyRef.current = nextKey;

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, part, selectedExam]);

  const availableTopics = useMemo(() => {
    return Array.from(new Set(subjectPool.map((q) => q.topic).filter(Boolean))).sort();
  }, [subjectPool]);

  const availableSubtopics = useMemo(() => {
    if (selectedTopics.length === 0) return [];
    const set = new Set<string>();
    subjectPool.forEach((q) => {
      if (selectedTopics.includes(q.topic) && q.subtopic) {
        set.add(q.subtopic);
      }
    });
    return Array.from(set).sort();
  }, [subjectPool, selectedTopics]);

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
    return subjectPool.filter((q) => {
      if (selectedTopics.length > 0 && !selectedTopics.includes(q.topic)) return false;
      if (selectedSubtopics.length > 0 && (!q.subtopic || !selectedSubtopics.includes(q.subtopic))) return false;
      if (difficulty && q.difficulty !== difficulty) return false;
      return true;
    }).length;
  }, [subject, topicsLoading, subjectPool, selectedTopics, selectedSubtopics, difficulty]);

  const countLoading = topicsLoading;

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
    const config: QuizConfig = {
      exam: selectedExam,
      count: effectiveCount,
      subject: subject || undefined,
      part: part && isGatSubject(subject) ? part : undefined,
      topic: selectedTopics.length === 1 ? selectedTopics[0] : undefined,
      subtopic: selectedSubtopics.length === 1 ? selectedSubtopics[0] : undefined,
      topics: selectedTopics.length > 0 ? selectedTopics : undefined,
      subtopics: selectedSubtopics.length > 0 ? selectedSubtopics : undefined,
      difficulty: difficulty || undefined,
      mode: selectedTopics.length > 0 ? 'topic' : subject ? 'subject' : 'mixed',
      isTimed,
      order,
    };
    openTestInterface(config);
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
      <div>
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

        {/* Subtopic Selector (Only when topic is selected) */}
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
              : 'Start Practice'}
        </Button>
      </div>
    </div>
  );
}
