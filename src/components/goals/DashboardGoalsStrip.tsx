import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, CheckCircle2, Flame } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useAttemptHistory } from '@/hooks/useAttemptHistory';
import { useStreak } from '@/hooks/useStreak';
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
 * Calm 1-line Dashboard study strip: combines exam countdown, today's live
 * progress, active streak, and quiet inline links to Goals & Revision Vault
 * without stacking multiple banners above the workspace.
 */
export default function DashboardGoalsStrip({ className = '' }: DashboardGoalsStripProps) {
  const { profile } = useAuth();
  const { results: attempts } = useAttemptHistory();
  const { currentStreak, longestStreak } = useStreak();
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
          ? `${goals.primaryExam.label} is today`
          : `${goals.primaryExam.label}`;

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border/80 bg-muted/25 px-3.5 py-2.5 text-xs ${className}`}
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0 tabular-nums">
        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
          <CalendarClock className="w-3.5 h-3.5 text-primary shrink-0" />
          {countdownLabel}
        </span>
        <span className="text-muted-foreground/60" aria-hidden="true">·</span>
        <span className="text-muted-foreground">
          Today:{' '}
          <strong className={snap.questionsRemaining === 0 ? 'text-success' : 'text-foreground'}>
            {snap.todayQuestions}/{goals.dailyQuestionsTarget} Qs
          </strong>
          {goals.dailyRecallTarget > 0 && recallState.cards.length > 0 && (
            <>
              {' · '}
              <strong className={snap.recallRemaining === 0 ? 'text-success' : 'text-foreground'}>
                {snap.todayRecall}/{goals.dailyRecallTarget} Recall
              </strong>
            </>
          )}
        </span>
        {snap.allDailyTargetsMet && (
          <span className="inline-flex items-center gap-1 text-success font-medium">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Done
          </span>
        )}
        {currentStreak > 0 && (
          <>
            <span className="text-muted-foreground/60" aria-hidden="true">·</span>
            <span
              className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400"
              title={`Longest streak: ${longestStreak} day${longestStreak !== 1 ? 's' : ''}`}
            >
              <Flame className="w-3.5 h-3.5 fill-current shrink-0" />
              {currentStreak}d streak
            </span>
          </>
        )}
      </div>

      <div className="flex items-center gap-2.5 text-xs font-medium shrink-0">
        <Link to="/goals" className="text-primary hover:underline whitespace-nowrap">
          Goals
        </Link>
        <span className="text-muted-foreground/50" aria-hidden="true">·</span>
        <Link to="/mistakes" className="text-primary hover:underline whitespace-nowrap">
          Revision Vault
        </Link>
      </div>
    </div>
  );
}
