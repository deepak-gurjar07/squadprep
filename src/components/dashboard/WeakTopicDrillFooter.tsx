import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  buildWeakTopicDrill,
  countAvailableWeakTopicQuestions,
  type WeakTopicAvailability,
  type WeakTopicTarget,
} from '@/lib/practice/weakTopicDrill';
import type { ExamType, QuizResult } from '@/types/exam';

interface WeakTopicDrillFooterProps {
  exam?: ExamType;
  fallbackExam: ExamType;
  subjectFilter: string;
  weakTopics: WeakTopicTarget[];
  results: QuizResult[];
}

const DRILL_COUNTS = [15, 25, 40] as const;

export default function WeakTopicDrillFooter({
  exam,
  fallbackExam,
  subjectFilter,
  weakTopics,
  results,
}: WeakTopicDrillFooterProps) {
  const navigate = useNavigate();
  const [count, setCount] = useState<15 | 25 | 40>(25);
  const [mode, setMode] = useState<'learn' | 'timed'>('learn');
  const [launching, setLaunching] = useState(false);
  const [availability, setAvailability] = useState<WeakTopicAvailability | null>(null);

  const topicSignature = weakTopics.map((t) => `${t.name}:${t.accuracy}`).join('|');

  useEffect(() => {
    let active = true;
    countAvailableWeakTopicQuestions({
      exam,
      subjectFilter,
      weakTopics,
      results,
    })
      .then((info) => {
        if (active) setAvailability(info);
      })
      .catch(() => {
        if (active) setAvailability(null);
      });
    return () => {
      active = false;
    };
  }, [exam, subjectFilter, topicSignature, results]);

  const handleLaunch = async () => {
    if (launching || weakTopics.length === 0) return;
    setLaunching(true);
    try {
      const drill = await buildWeakTopicDrill({
        exam,
        fallbackExam,
        subjectFilter,
        weakTopics,
        results,
        count,
        mode,
      });

      if (drill.questions.length === 0) {
        toast.info('No local questions found for these topics yet. Sync packs in Offline Library to unlock drills.');
        return;
      }

      if (drill.reviewCount > 0 && drill.freshCount > 0) {
        toast.info(
          `Loaded ${drill.freshCount} fresh unseen + ${drill.reviewCount} oldest review questions across your weakest topics.`,
        );
      } else if (drill.freshCount === 0) {
        toast.info(
          `You have seen all local questions in these topics — loaded ${drill.reviewCount} oldest missed/review questions.`,
        );
      } else if (drill.questions.length < count) {
        toast.info(`Loaded all ${drill.questions.length} available fresh questions for these topics.`);
      }

      navigate('/quiz?fresh=true', {
        state: {
          config: drill.config,
          customQuestions: drill.questions,
          customTitle: drill.customTitle,
          returnTo: '/dashboard?tab=analytics',
        },
      });
    } catch (err) {
      console.error('Failed to build weak-topic drill:', err);
      toast.error('Could not prepare drill right now. Please try again.');
    } finally {
      setLaunching(false);
    }
  };

  const topicCount = Math.min(5, weakTopics.length);

  return (
    <div className="mt-4 pt-3.5 border-t border-border space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Question count segmented control */}
          <div
            className="inline-flex items-center p-0.5 rounded-md bg-muted border border-border/60"
            role="group"
            aria-label="Drill question count"
          >
            {DRILL_COUNTS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setCount(n)}
                className={`px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  count === n
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {n} Qs
              </button>
            ))}
          </div>

          {/* Mode segmented control (Learn default, Timed optional) */}
          <div
            className="inline-flex items-center p-0.5 rounded-md bg-muted border border-border/60"
            role="group"
            aria-label="Drill practice mode"
          >
            {(['learn', 'timed'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  mode === m
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {m === 'learn' ? 'Learn' : 'Timed'}
              </button>
            ))}
          </div>
        </div>

        <Button
          type="button"
          size="sm"
          onClick={handleLaunch}
          disabled={launching}
          className="h-8 px-3 text-xs font-semibold gap-1.5 whitespace-nowrap shrink-0 bg-cta text-cta-foreground hover:bg-cta/90"
        >
          {launching ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Preparing...
            </>
          ) : (
            <>
              Drill Weakest Topics
              <ArrowRight className="w-3.5 h-3.5" />
            </>
          )}
        </Button>
      </div>

      {/* Quiet unboxed metadata caption */}
      <p className="text-[11px] text-muted-foreground leading-relaxed tabular-nums">
        {availability === null ? (
          <>Pulls fresh unseen questions across these {topicCount} {topicCount === 1 ? 'topic' : 'topics'}.</>
        ) : availability.unseenCount > 0 ? (
          <>
            Fresh unseen questions across these {topicCount} {topicCount === 1 ? 'topic' : 'topics'}
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span className="text-foreground font-medium">{availability.unseenCount}</span> available offline
          </>
        ) : availability.totalLocal > 0 ? (
          <>
            All {availability.totalLocal} local questions seen
            <span className="mx-1.5" aria-hidden="true">·</span>
            Will pull your oldest missed questions first
          </>
        ) : (
          <>
            No local packs cached for these topics yet
            <span className="mx-1.5" aria-hidden="true">·</span>
            Will load from offline library on start
          </>
        )}
      </p>
    </div>
  );
}
