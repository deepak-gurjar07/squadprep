import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarClock, CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useAttemptHistory } from '@/hooks/useAttemptHistory';
import { loadRecallState } from '@/lib/recall/store';
import {
  computeDailyGoalSnapshot,
  getCachedStudyGoals,
  getStudyGoals,
  GOALS_UPDATED_EVENT,
  type StudyGoalsConfig,
} from '@/lib/goals/studyGoals';

interface DashboardGoalsStripProps {
  className?: string;
}

/**
 * Slim 1-line exam countdown & daily target summary bar for the Dashboard
 * that links straight to the dedicated /goals page without adding clutter.
 */
export default function DashboardGoalsStrip({ className = '' }: DashboardGoalsStripProps) {
  const { profile } = useAuth();
  const { results: attempts } = useAttemptHistory();
  const [goals, setGoals] = useState<StudyGoalsConfig>(() =>
    getCachedStudyGoals(profile?.target_exam),
  );
  const [recallState, setRecallState] = useState(() => loadRecallState());

  useEffect(() => {
    let active = true;
    const load = async () => {
      const fresh = await getStudyGoals(profile?.target_exam);
      if (active) setGoals(fresh);
    };
    void load();

    const onGoals = () => void load();
    const onRecall = () => setRecallState(loadRecallState());
    window.addEventListener(GOALS_UPDATED_EVENT, onGoals);
    window.addEventListener('squadprep:data-restored', onGoals);
    window.addEventListener('recall:changed', onRecall);
    return () => {
      active = false;
      window.removeEventListener(GOALS_UPDATED_EVENT, onGoals);
      window.removeEventListener('squadprep:data-restored', onGoals);
      window.removeEventListener('recall:changed', onRecall);
    };
  }, [profile?.target_exam]);

  const snap = useMemo(
    () =>
      computeDailyGoalSnapshot(
        goals,
        attempts,
        recallState.log,
        recallState.cards.length > 0,
      ),
    [goals, attempts, recallState.log, recallState.cards.length],
  );

  const countdownLabel =
    snap.primaryDaysLeft === null
      ? goals.primaryExam.label
      : snap.primaryDaysLeft > 0
        ? `${snap.primaryDaysLeft}d to ${goals.primaryExam.label}`
        : snap.primaryDaysLeft === 0
          ? `${goals.primaryExam.label} is today!`
          : `${goals.primaryExam.label} (update date)`;

  return (
    <Link
      to="/goals"
      className={`group flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border bg-card px-4 py-3 text-xs transition-colors hover:border-primary/40 hover:bg-muted/30 ${className}`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
          <CalendarClock className="w-4 h-4 text-primary shrink-0" />
          {countdownLabel}
        </span>
        <span className="text-muted-foreground hidden sm:inline">·</span>
        <span className="text-muted-foreground">
          Today:{' '}
          <strong className={snap.questionsRemaining === 0 ? 'text-success' : 'text-foreground'}>
            {snap.todayQuestions}/{goals.dailyQuestionsTarget} Qs
          </strong>
          {goals.dailyRecallTarget > 0 && recallState.cards.length > 0 && (
            <>
              {' '}
              ·{' '}
              <strong className={snap.recallRemaining === 0 ? 'text-success' : 'text-foreground'}>
                {snap.todayRecall}/{goals.dailyRecallTarget} Recall
              </strong>
            </>
          )}
        </span>
        {snap.allDailyTargetsMet && (
          <span className="inline-flex items-center gap-1 text-success font-semibold">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Target met
          </span>
        )}
      </div>

      <span className="inline-flex items-center gap-1 font-semibold text-primary group-hover:translate-x-0.5 transition-transform shrink-0">
        Goals &amp; Countdown
        <ArrowRight className="w-3.5 h-3.5" />
      </span>
    </Link>
  );
}
