import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  BellOff,
  Brain,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  Edit3,
  Flame,
  ListChecks,
  Plus,
  Sparkles,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import SEO from '@/components/SEO';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';
import { useAttemptHistory } from '@/hooks/useAttemptHistory';
import { useStreak } from '@/hooks/useStreak';
import { useRecallDueCount } from '@/hooks/useRecallDue';
import { loadRecallState } from '@/lib/recall/store';
import { examTypeToSlug } from '@/lib/exam-routing';
import {
  computeDailyGoalSnapshot,
  getCachedStudyGoals,
  getStudyGoals,
  getUpcomingExamPresets,
  GOALS_UPDATED_EVENT,
  saveStudyGoals,
  type ExamTarget,
  type StudyGoalsConfig,
} from '@/lib/goals/studyGoals';
import type { ExamType } from '@/types/exam';

const EXAM_LIST: ExamType[] = ['CDS', 'NDA', 'AFCAT', 'CAPF'];

const STARTER_CHECKLIST = [
  'Finish last 5 years of PYQs for my primary exam',
  'Clear all wrong & slow questions in Mistake Vault',
  'Review due Recall flashcards daily without skipping',
  'Take at least 2 full-length timed mocks every week',
];

function formatReadableDate(dateStr: string): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatWeeksDays(days: number): string {
  if (days <= 0) return '';
  const weeks = Math.floor(days / 7);
  const rem = days % 7;
  if (weeks === 0) return `${days} day${days === 1 ? '' : 's'} remaining`;
  if (rem === 0) return `${weeks} week${weeks === 1 ? '' : 's'} remaining`;
  return `${weeks}w ${rem}d remaining`;
}

export default function GoalsPage() {
  const { profile } = useAuth();
  const { results: attempts, loading: attemptsLoading } = useAttemptHistory();
  const { currentStreak } = useStreak();
  const recallDue = useRecallDueCount();

  const [goals, setGoals] = useState<StudyGoalsConfig>(() =>
    getCachedStudyGoals(profile?.target_exam),
  );
  const [recallState, setRecallState] = useState(() => loadRecallState());

  // Exam countdown edit state
  const [editingExams, setEditingExams] = useState(false);
  const [draftPrimary, setDraftPrimary] = useState<ExamTarget>(goals.primaryExam);
  const [hasSecondary, setHasSecondary] = useState<boolean>(Boolean(goals.secondaryExam));
  const [draftSecondary, setDraftSecondary] = useState<ExamTarget>(() => {
    if (goals.secondaryExam) return goals.secondaryExam;
    const altExam: ExamType = goals.primaryExam.exam === 'AFCAT' ? 'CDS' : 'AFCAT';
    const preset = getUpcomingExamPresets(altExam)[0];
    return {
      exam: altExam,
      label: preset?.label || `${altExam} Target`,
      examDate: preset?.examDate || goals.primaryExam.examDate,
    };
  });

  // Daily targets edit state
  const [editingTargets, setEditingTargets] = useState(false);
  const [draftDailyQ, setDraftDailyQ] = useState(goals.dailyQuestionsTarget);
  const [draftDailyRecall, setDraftDailyRecall] = useState(goals.dailyRecallTarget);
  const [draftWeeklyMocks, setDraftWeeklyMocks] = useState(goals.weeklyMocksTarget);

  // Personal checklist input
  const [newTaskText, setNewTaskText] = useState('');

  // Load authoritative goals from Dexie & listen for updates/restores
  useEffect(() => {
    let active = true;
    const load = async () => {
      const fresh = await getStudyGoals(profile?.target_exam);
      if (active) setGoals(fresh);
    };
    void load();

    const onGoalsChange = () => void load();
    const onRecallChange = () => setRecallState(loadRecallState());

    window.addEventListener(GOALS_UPDATED_EVENT, onGoalsChange);
    window.addEventListener('squadprep:data-restored', onGoalsChange);
    window.addEventListener('recall:changed', onRecallChange);
    window.addEventListener('squadprep:data-restored', onRecallChange);

    return () => {
      active = false;
      window.removeEventListener(GOALS_UPDATED_EVENT, onGoalsChange);
      window.removeEventListener('squadprep:data-restored', onGoalsChange);
      window.removeEventListener('recall:changed', onRecallChange);
      window.removeEventListener('squadprep:data-restored', onRecallChange);
    };
  }, [profile?.target_exam]);

  const snapshot = useMemo(
    () =>
      computeDailyGoalSnapshot(
        goals,
        attempts,
        recallState.log,
        recallState.cards.length > 0,
      ),
    [goals, attempts, recallState.log, recallState.cards.length],
  );

  const openExamEditor = () => {
    setDraftPrimary({ ...goals.primaryExam });
    setHasSecondary(Boolean(goals.secondaryExam));
    if (goals.secondaryExam) {
      setDraftSecondary({ ...goals.secondaryExam });
    } else {
      const altExam: ExamType = goals.primaryExam.exam === 'AFCAT' ? 'CDS' : 'AFCAT';
      const preset = getUpcomingExamPresets(altExam)[0];
      setDraftSecondary({
        exam: altExam,
        label: preset?.label || `${altExam} Target`,
        examDate: preset?.examDate || goals.primaryExam.examDate,
      });
    }
    setEditingExams(true);
  };

  const handleSaveExams = async (e: FormEvent) => {
    e.preventDefault();
    const updated = await saveStudyGoals({
      ...goals,
      primaryExam: draftPrimary,
      secondaryExam: hasSecondary ? draftSecondary : null,
    });
    setGoals(updated);
    setEditingExams(false);
    toast.success('Exam countdown updated.');
  };

  const openTargetEditor = () => {
    setDraftDailyQ(goals.dailyQuestionsTarget);
    setDraftDailyRecall(goals.dailyRecallTarget);
    setDraftWeeklyMocks(goals.weeklyMocksTarget);
    setEditingTargets(true);
  };

  const handleSaveTargets = async (e: FormEvent) => {
    e.preventDefault();
    const updated = await saveStudyGoals({
      ...goals,
      dailyQuestionsTarget: draftDailyQ,
      dailyRecallTarget: draftDailyRecall,
      weeklyMocksTarget: draftWeeklyMocks,
    });
    setGoals(updated);
    setEditingTargets(false);
    toast.success('Daily study targets saved.');
  };

  const handleToggleBellReminder = async () => {
    const nextVal = !goals.bellRemindersEnabled;
    const updated = await saveStudyGoals({
      ...goals,
      bellRemindersEnabled: nextVal,
    });
    setGoals(updated);
    toast.success(
      nextVal
        ? 'Daily goal reminders enabled in the notification bell.'
        : 'Daily goal reminders paused in the notification bell.',
    );
  };

  const handleAddChecklistItem = async (textOverride?: string) => {
    const clean = (textOverride ?? newTaskText).trim();
    if (!clean) return;
    if (goals.checklist.some((i) => i.text.toLowerCase() === clean.toLowerCase())) {
      toast.info('That milestone is already on your checklist.');
      return;
    }
    const nextItem = {
      id: `chk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text: clean.slice(0, 160),
      done: false,
      createdAt: new Date().toISOString(),
    };
    const updated = await saveStudyGoals({
      ...goals,
      checklist: [...goals.checklist, nextItem],
    });
    setGoals(updated);
    if (!textOverride) setNewTaskText('');
  };

  const handleToggleChecklistItem = async (id: string) => {
    const updated = await saveStudyGoals({
      ...goals,
      checklist: goals.checklist.map((item) =>
        item.id === id ? { ...item, done: !item.done } : item,
      ),
    });
    setGoals(updated);
  };

  const handleDeleteChecklistItem = async (id: string) => {
    const updated = await saveStudyGoals({
      ...goals,
      checklist: goals.checklist.filter((item) => item.id !== id),
    });
    setGoals(updated);
  };

  const primaryPresets = useMemo(
    () => getUpcomingExamPresets(draftPrimary.exam),
    [draftPrimary.exam],
  );
  const secondaryPresets = useMemo(
    () => getUpcomingExamPresets(draftSecondary.exam),
    [draftSecondary.exam],
  );

  const checklistDoneCount = goals.checklist.filter((i) => i.done).length;
  const primaryExamPath = `/exams/${examTypeToSlug(goals.primaryExam.exam)}`;

  return (
    <div className="min-h-[calc(100vh-3.5rem)] py-8">
      <SEO
        title="Goals & Exam Countdown"
        description="Track days left to CDS, NDA, AFCAT, or CAPF, hit your daily question and Recall targets automatically, and stay consistent."
        noIndex
      />

      <div className="container mx-auto px-4 max-w-4xl space-y-6">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Goals &amp; Exam Countdown</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Your local exam timer, auto-tracked daily targets, and prep checklist—included in your JSON backups.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button asChild variant="outline" size="sm">
              <Link to="/dashboard">Dashboard</Link>
            </Button>
            <Button asChild size="sm" className="bg-cta text-cta-foreground hover:bg-cta/90 gap-1.5">
              <Link to={primaryExamPath}>
                Practice {goals.primaryExam.exam}
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </Button>
          </div>
        </div>

        {/* ─── 1. EXAM COUNTDOWN CARD ──────────────────────────────────────── */}
        <section className="rounded-xl border border-border bg-card p-5 sm:p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <CalendarClock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-foreground">Exam Countdown</h2>
                <p className="text-xs text-muted-foreground">
                  Set your official cycle date or any custom milestone date.
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => (editingExams ? setEditingExams(false) : openExamEditor())}
              className="gap-1.5 h-8 text-xs"
            >
              {editingExams ? <X className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
              {editingExams ? 'Cancel' : 'Edit Exam Date'}
            </Button>
          </div>

          {!editingExams ? (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
              {/* Primary Countdown Display */}
              <div
                className={`${
                  goals.secondaryExam ? 'md:col-span-7' : 'md:col-span-12'
                } rounded-xl border border-primary/25 bg-primary/5 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4`}
              >
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
                    <Target className="w-3.5 h-3.5" />
                    Primary Target · {goals.primaryExam.exam}
                  </div>
                  <h3 className="text-xl font-bold text-foreground">{goals.primaryExam.label}</h3>
                  <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    Exam Date: <span className="font-medium text-foreground">{formatReadableDate(goals.primaryExam.examDate)}</span>
                  </p>
                </div>

                <div className="sm:text-right shrink-0">
                  {snapshot.primaryDaysLeft === null ? (
                    <span className="text-sm font-medium text-muted-foreground">Set date</span>
                  ) : snapshot.primaryDaysLeft > 0 ? (
                    <>
                      <div className="flex items-baseline sm:justify-end gap-1.5">
                        <span className="text-4xl sm:text-5xl font-extrabold tracking-tight text-primary tabular-nums">
                          {snapshot.primaryDaysLeft}
                        </span>
                        <span className="text-sm font-semibold text-foreground">
                          day{snapshot.primaryDaysLeft === 1 ? '' : 's'}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {formatWeeksDays(snapshot.primaryDaysLeft)}
                      </p>
                    </>
                  ) : snapshot.primaryDaysLeft === 0 ? (
                    <div className="inline-flex items-center gap-1.5 rounded-lg bg-success/15 text-success px-3 py-1.5 text-sm font-bold">
                      Exam Day! Give it your best.
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-muted-foreground">
                        Passed {Math.abs(snapshot.primaryDaysLeft)} day{Math.abs(snapshot.primaryDaysLeft) === 1 ? '' : 's'} ago
                      </p>
                      <button
                        type="button"
                        onClick={openExamEditor}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        Pick next cycle →
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Optional Secondary Exam Display */}
              {goals.secondaryExam && (
                <div className="md:col-span-5 rounded-xl border border-border bg-muted/25 p-5 flex flex-col justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Secondary Exam · {goals.secondaryExam.exam}
                    </span>
                    <h3 className="text-base font-bold text-foreground mt-0.5">
                      {goals.secondaryExam.label}
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {formatReadableDate(goals.secondaryExam.examDate)}
                    </p>
                  </div>
                  <div className="flex items-baseline justify-between pt-2 border-t border-border/60">
                    {snapshot.secondaryDaysLeft !== null && snapshot.secondaryDaysLeft > 0 ? (
                      <>
                        <span className="text-2xl font-bold text-foreground tabular-nums">
                          {snapshot.secondaryDaysLeft} <span className="text-xs font-medium text-muted-foreground">days left</span>
                        </span>
                        <Link
                          to={`/exams/${examTypeToSlug(goals.secondaryExam.exam)}`}
                          className="text-xs font-medium text-primary hover:underline"
                        >
                          Practice →
                        </Link>
                      </>
                    ) : snapshot.secondaryDaysLeft === 0 ? (
                      <span className="text-xs font-semibold text-success">Exam day today!</span>
                    ) : (
                      <span className="text-xs text-muted-foreground">Date passed</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleSaveExams} className="space-y-5 pt-1">
              {/* Primary Exam Editor */}
              <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-3.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-foreground">Primary Exam</p>

                <div className="grid grid-cols-4 gap-2">
                  {EXAM_LIST.map((ex) => (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => {
                        const firstPreset = getUpcomingExamPresets(ex)[0];
                        setDraftPrimary({
                          exam: ex,
                          label: firstPreset?.label || `${ex} Target`,
                          examDate: firstPreset?.examDate || draftPrimary.examDate,
                        });
                      }}
                      className={`rounded-md border py-2 text-xs font-semibold transition-colors ${
                        draftPrimary.exam === ex
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border bg-background text-foreground hover:bg-muted'
                      }`}
                    >
                      {ex}
                    </button>
                  ))}
                </div>

                {/* Quick upcoming cycle presets */}
                <div>
                  <p className="text-[11px] font-medium text-muted-foreground mb-1.5">
                    Quick cycle presets (approximate official window — adjust date anytime):
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {primaryPresets.map((p) => {
                      const active =
                        draftPrimary.examDate === p.examDate && draftPrimary.label === p.label;
                      return (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() =>
                            setDraftPrimary({ exam: p.exam, label: p.label, examDate: p.examDate })
                          }
                          className={`rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                            active
                              ? 'border-primary bg-primary/10 text-primary font-semibold'
                              : 'border-border bg-background text-foreground hover:bg-muted'
                          }`}
                        >
                          {p.label} · {formatReadableDate(p.examDate)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="primary-exam-label" className="block text-xs font-medium text-foreground mb-1">
                      Label
                    </label>
                    <Input
                      id="primary-exam-label"
                      value={draftPrimary.label}
                      onChange={(e) => setDraftPrimary((p) => ({ ...p, label: e.target.value }))}
                      placeholder="e.g. CDS I 2027"
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="primary-exam-date" className="block text-xs font-medium text-foreground mb-1">
                      Exact Exam Date
                    </label>
                    <Input
                      id="primary-exam-date"
                      type="date"
                      value={draftPrimary.examDate}
                      onChange={(e) => setDraftPrimary((p) => ({ ...p, examDate: e.target.value }))}
                      className="h-9 text-xs"
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Optional Secondary Exam */}
              <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-foreground">
                      Secondary Exam (Optional)
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Handy if you&apos;re preparing for two defence exams together (e.g. CDS + AFCAT).
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant={hasSecondary ? 'outline' : 'secondary'}
                    onClick={() => setHasSecondary((v) => !v)}
                    className="h-7 text-xs"
                  >
                    {hasSecondary ? 'Remove' : '+ Add Secondary'}
                  </Button>
                </div>

                {hasSecondary && (
                  <div className="space-y-3 pt-1">
                    <div className="grid grid-cols-4 gap-2">
                      {EXAM_LIST.map((ex) => (
                        <button
                          key={ex}
                          type="button"
                          onClick={() => {
                            const firstPreset = getUpcomingExamPresets(ex)[0];
                            setDraftSecondary({
                              exam: ex,
                              label: firstPreset?.label || `${ex} Target`,
                              examDate: firstPreset?.examDate || draftSecondary.examDate,
                            });
                          }}
                          className={`rounded-md border py-1.5 text-xs font-semibold transition-colors ${
                            draftSecondary.exam === ex
                              ? 'border-primary bg-primary/10 text-primary'
                              : 'border-border bg-background text-foreground hover:bg-muted'
                          }`}
                        >
                          {ex}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {secondaryPresets.map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() =>
                            setDraftSecondary({ exam: p.exam, label: p.label, examDate: p.examDate })
                          }
                          className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                            draftSecondary.examDate === p.examDate && draftSecondary.label === p.label
                              ? 'border-primary bg-primary/10 text-primary font-semibold'
                              : 'border-border bg-background text-foreground hover:bg-muted'
                          }`}
                        >
                          {p.label} · {formatReadableDate(p.examDate)}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="secondary-exam-label" className="block text-xs font-medium text-foreground mb-1">
                          Label
                        </label>
                        <Input
                          id="secondary-exam-label"
                          value={draftSecondary.label}
                          onChange={(e) => setDraftSecondary((s) => ({ ...s, label: e.target.value }))}
                          className="h-9 text-xs"
                        />
                      </div>
                      <div>
                        <label htmlFor="secondary-exam-date" className="block text-xs font-medium text-foreground mb-1">
                          Exam Date
                        </label>
                        <Input
                          id="secondary-exam-date"
                          type="date"
                          value={draftSecondary.examDate}
                          onChange={(e) => setDraftSecondary((s) => ({ ...s, examDate: e.target.value }))}
                          className="h-9 text-xs"
                          required
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setEditingExams(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm">
                  Save Countdown
                </Button>
              </div>
            </form>
          )}
        </section>

        {/* ─── 2. TODAY'S AUTO-TRACKED DAILY TARGETS ───────────────────────── */}
        <section className="rounded-xl border border-border bg-card p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-foreground">Today&apos;s Study Targets</h2>
                {snapshot.allDailyTargetsMet && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-success/30 bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success">
                    <CheckCircle2 className="w-3 h-3" />
                    Goal complete!
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Tracked automatically from your completed tests and Recall flashcard reviews—no manual logging needed.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleToggleBellReminder}
                className="gap-1.5 h-8 text-xs"
                title="Toggle daily goal reminder inside the header notification bell"
              >
                {goals.bellRemindersEnabled ? (
                  <>
                    <Bell className="w-3.5 h-3.5 text-primary" />
                    Bell Reminder On
                  </>
                ) : (
                  <>
                    <BellOff className="w-3.5 h-3.5 text-muted-foreground" />
                    Bell Reminder Off
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => (editingTargets ? setEditingTargets(false) : openTargetEditor())}
                className="gap-1.5 h-8 text-xs"
              >
                {editingTargets ? <X className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
                {editingTargets ? 'Cancel' : 'Edit Targets'}
              </Button>
            </div>
          </div>

          {editingTargets && (
            <form
              onSubmit={handleSaveTargets}
              className="rounded-lg border border-border bg-muted/25 p-4 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="target-daily-q" className="block text-xs font-medium text-foreground mb-1">
                    Questions / Day
                  </label>
                  <Input
                    id="target-daily-q"
                    type="number"
                    min={5}
                    max={300}
                    value={draftDailyQ}
                    onChange={(e) => setDraftDailyQ(Number(e.target.value) || 0)}
                    className="h-9 text-xs"
                  />
                  <div className="flex gap-1.5 mt-1.5">
                    {[20, 30, 50, 100].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setDraftDailyQ(v)}
                        className={`px-2 py-0.5 rounded border text-[11px] ${
                          draftDailyQ === v
                            ? 'border-primary bg-primary/10 text-primary font-semibold'
                            : 'border-border bg-background text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="target-daily-recall" className="block text-xs font-medium text-foreground mb-1">
                    Recall Cards / Day
                  </label>
                  <Input
                    id="target-daily-recall"
                    type="number"
                    min={0}
                    max={200}
                    value={draftDailyRecall}
                    onChange={(e) => setDraftDailyRecall(Number(e.target.value) || 0)}
                    className="h-9 text-xs"
                  />
                  <div className="flex gap-1.5 mt-1.5">
                    {[0, 10, 20, 40].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setDraftDailyRecall(v)}
                        className={`px-2 py-0.5 rounded border text-[11px] ${
                          draftDailyRecall === v
                            ? 'border-primary bg-primary/10 text-primary font-semibold'
                            : 'border-border bg-background text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {v === 0 ? 'Off' : v}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="target-weekly-mocks" className="block text-xs font-medium text-foreground mb-1">
                    Tests / Week
                  </label>
                  <Input
                    id="target-weekly-mocks"
                    type="number"
                    min={0}
                    max={14}
                    value={draftWeeklyMocks}
                    onChange={(e) => setDraftWeeklyMocks(Number(e.target.value) || 0)}
                    className="h-9 text-xs"
                  />
                  <div className="flex gap-1.5 mt-1.5">
                    {[1, 2, 3, 5].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setDraftWeeklyMocks(v)}
                        className={`px-2 py-0.5 rounded border text-[11px] ${
                          draftWeeklyMocks === v
                            ? 'border-primary bg-primary/10 text-primary font-semibold'
                            : 'border-border bg-background text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {v}/wk
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setEditingTargets(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm">
                  Save Targets
                </Button>
              </div>
            </form>
          )}

          {/* Live Progress Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {/* Questions Solved Today */}
            <div className="rounded-lg border border-border bg-background p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
                  <span className="font-medium">Questions Solved Today</span>
                  <span className="font-semibold text-foreground">{snapshot.questionsPct}%</span>
                </div>
                <div className="text-2xl font-bold text-foreground tabular-nums">
                  {attemptsLoading ? '…' : snapshot.todayQuestions}
                  <span className="text-sm font-normal text-muted-foreground">
                    {' '}
                    / {goals.dailyQuestionsTarget}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-muted overflow-hidden mt-2.5">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      snapshot.questionsRemaining === 0 ? 'bg-success' : 'bg-primary'
                    }`}
                    style={{ width: `${snapshot.questionsPct}%` }}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground mt-2">
                  {snapshot.questionsRemaining === 0
                    ? 'Daily question target reached!'
                    : `${snapshot.questionsRemaining} more question${snapshot.questionsRemaining === 1 ? '' : 's'} to go today`}
                </p>
              </div>
              <Button asChild size="sm" variant="outline" className="w-full justify-between text-xs h-8">
                <Link to={primaryExamPath}>
                  <span>Solve Questions</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </Button>
            </div>

            {/* Recall Cards Reviewed Today */}
            <div className="rounded-lg border border-border bg-background p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
                  <span className="font-medium">Recall Cards Today</span>
                  <span className="font-semibold text-foreground">
                    {goals.dailyRecallTarget > 0 ? `${snapshot.recallPct}%` : 'Optional'}
                  </span>
                </div>
                <div className="text-2xl font-bold text-foreground tabular-nums">
                  {snapshot.todayRecall}
                  {goals.dailyRecallTarget > 0 && (
                    <span className="text-sm font-normal text-muted-foreground">
                      {' '}
                      / {goals.dailyRecallTarget}
                    </span>
                  )}
                </div>
                <div className="w-full h-2 rounded-full bg-muted overflow-hidden mt-2.5">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      snapshot.recallRemaining === 0 ? 'bg-success' : 'bg-indigo-500'
                    }`}
                    style={{ width: `${goals.dailyRecallTarget > 0 ? snapshot.recallPct : 0}%` }}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground mt-2">
                  {recallState.cards.length === 0
                    ? 'No cards in Recall yet — convert mistakes after a test.'
                    : recallDue > 0
                      ? `${recallDue} card${recallDue === 1 ? '' : 's'} currently due for review`
                      : snapshot.recallRemaining === 0
                        ? 'Daily Recall review complete!'
                        : `${snapshot.recallRemaining} more review${snapshot.recallRemaining === 1 ? '' : 's'} to go today`}
                </p>
              </div>
              <Button asChild size="sm" variant="outline" className="w-full justify-between text-xs h-8">
                <Link to="/recall">
                  <span className="inline-flex items-center gap-1.5">
                    <Brain className="w-3.5 h-3.5" />
                    Open Recall
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </Button>
            </div>

            {/* Weekly Tests & Streak */}
            <div className="rounded-lg border border-border bg-background p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
                  <span className="font-medium">Tests (Last 7 Days)</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400">
                    <Flame className="w-3.5 h-3.5 fill-current" />
                    {currentStreak}d streak
                  </span>
                </div>
                <div className="text-2xl font-bold text-foreground tabular-nums">
                  {attemptsLoading ? '…' : snapshot.weeklyTests}
                  {goals.weeklyMocksTarget > 0 && (
                    <span className="text-sm font-normal text-muted-foreground">
                      {' '}
                      / {goals.weeklyMocksTarget}
                    </span>
                  )}
                </div>
                <div className="w-full h-2 rounded-full bg-muted overflow-hidden mt-2.5">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      snapshot.weeklyTestsPct >= 100 ? 'bg-success' : 'bg-amber-500'
                    }`}
                    style={{ width: `${snapshot.weeklyTestsPct}%` }}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground mt-2">
                  {goals.weeklyMocksTarget === 0
                    ? 'Weekly test target disabled.'
                    : snapshot.weeklyTests >= goals.weeklyMocksTarget
                      ? 'Weekly test target hit!'
                      : `${goals.weeklyMocksTarget - snapshot.weeklyTests} more test${
                          goals.weeklyMocksTarget - snapshot.weeklyTests === 1 ? '' : 's'
                        } this week`}
                </p>
              </div>
              <Button asChild size="sm" variant="outline" className="w-full justify-between text-xs h-8">
                <Link to="/mistakes">
                  <span>Review Mistake Vault</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </Button>
            </div>
          </div>
        </section>

        {/* ─── 3. 30-DAY CONSISTENCY & PACING STRIP ────────────────────────── */}
        <section className="rounded-xl border border-border bg-card p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-foreground">Last 30 Days Consistency</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {snapshot.goalHitDaysLast30} full goal day{snapshot.goalHitDaysLast30 === 1 ? '' : 's'} ·{' '}
                {snapshot.activeDaysLast30} active study day{snapshot.activeDaysLast30 === 1 ? '' : 's'} in the past 30 days.
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-success inline-block" />
                Goal hit
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-primary/45 inline-block" />
                Partial
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-muted inline-block border border-border" />
                Rest
              </span>
            </div>
          </div>

          <div className="grid grid-cols-10 sm:grid-cols-[repeat(15,minmax(0,1fr))] gap-1.5">
            {snapshot.last30Days.map((day) => {
              const dateLabel = day.date.toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
              });
              const statusText = day.fullHit
                ? 'Goal hit'
                : day.anyActivity
                  ? 'Partial activity'
                  : 'No activity';
              return (
                <div
                  key={day.dateKey}
                  title={`${dateLabel}: ${day.questionsSolved} Qs · ${day.recallReviewed} Recall (${statusText})`}
                  className={`h-8 rounded-md flex items-center justify-center text-[10px] font-medium transition-transform hover:scale-105 ${
                    day.fullHit
                      ? 'bg-success text-white'
                      : day.anyActivity
                        ? 'bg-primary/25 text-primary border border-primary/30'
                        : 'bg-muted/60 text-muted-foreground/60 border border-border/60'
                  } ${day.isToday ? 'ring-2 ring-primary ring-offset-1 ring-offset-card font-bold' : ''}`}
                >
                  {day.date.getDate()}
                </div>
              );
            })}
          </div>

          {/* Realistic Exam-Day Pacing Projection */}
          {snapshot.projectedQuestionsBeforeExam !== null && snapshot.primaryDaysLeft !== null && (
            <div className="rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 flex items-start gap-2.5 text-xs text-foreground">
              <Sparkles className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                <strong>Pacing check:</strong> At{' '}
                <strong>{goals.dailyQuestionsTarget} questions/day</strong>, you will solve approximately{' '}
                <strong>{snapshot.projectedQuestionsBeforeExam.toLocaleString('en-IN')} questions</strong>{' '}
                in the next <strong>{snapshot.primaryDaysLeft} days</strong> before{' '}
                <strong>{goals.primaryExam.label}</strong>.
              </p>
            </div>
          )}
        </section>

        {/* ─── 4. PERSONAL PREP CHECKLIST ──────────────────────────────────── */}
        <section className="rounded-xl border border-border bg-card p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ListChecks className="w-5 h-5 text-primary" />
              <div>
                <h2 className="text-base font-semibold text-foreground">Personal Prep Checklist</h2>
                <p className="text-xs text-muted-foreground">
                  Track syllabus milestones, PYQ years, or revision chapters—saved on your device and included in backups.
                </p>
              </div>
            </div>
            {goals.checklist.length > 0 && (
              <span className="text-xs font-semibold text-muted-foreground">
                {checklistDoneCount} / {goals.checklist.length} done
              </span>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAddChecklistItem();
            }}
            className="flex gap-2"
          >
            <Input
              value={newTaskText}
              onChange={(e) => setNewTaskText(e.target.value)}
              placeholder="Add a prep milestone (e.g. Complete CDS 2022–2025 English PYQs)"
              className="h-9 text-xs"
            />
            <Button type="submit" size="sm" disabled={!newTaskText.trim()} className="gap-1 shrink-0">
              <Plus className="w-3.5 h-3.5" />
              Add
            </Button>
          </form>

          {goals.checklist.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-muted/20 p-4 space-y-2.5">
              <p className="text-xs font-medium text-muted-foreground">
                No milestones yet. Tap any starter goal below to add it:
              </p>
              <div className="flex flex-wrap gap-2">
                {STARTER_CHECKLIST.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => void handleAddChecklistItem(suggestion)}
                    className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground hover:bg-muted transition-colors text-left"
                  >
                    <Plus className="w-3 h-3 text-primary shrink-0" />
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border overflow-hidden">
              {goals.checklist.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-background hover:bg-muted/30 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => void handleToggleChecklistItem(item.id)}
                    className="flex items-center gap-2.5 text-left flex-1 min-w-0"
                  >
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                        item.done
                          ? 'bg-success border-success text-white'
                          : 'border-muted-foreground/40 bg-background'
                      }`}
                    >
                      {item.done && <Check className="w-3 h-3" />}
                    </span>
                    <span
                      className={`text-sm break-words ${
                        item.done ? 'line-through text-muted-foreground' : 'text-foreground'
                      }`}
                    >
                      {item.text}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteChecklistItem(item.id)}
                    aria-label={`Remove "${item.text}"`}
                    className="p-1 text-muted-foreground hover:text-destructive rounded shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
