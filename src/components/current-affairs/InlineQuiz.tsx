import { useState } from 'react';
import { CheckCircle2, XCircle, RotateCcw, ChevronLeft, ChevronRight, Trophy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import LatexRenderer from '@/components/LatexRenderer';
import type { CADifficulty, PublicQuestion } from '@/lib/currentAffairsPublic';

type Props = {
  questions: PublicQuestion[];
};

const DIFFICULTY_CLASS: Record<CADifficulty, string> = {
  easy: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  medium: 'bg-amber-500/10 text-amber-700 dark:text-amber-500',
  hard: 'bg-destructive/10 text-destructive',
};

function DifficultyBadge({ difficulty }: { difficulty: CADifficulty | null }) {
  if (!difficulty) return null;
  return (
    <span
      className={`text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded-sm ${DIFFICULTY_CLASS[difficulty]}`}
    >
      {difficulty}
    </span>
  );
}

export default function InlineQuiz({ questions }: Props) {
  const [current, setCurrent] = useState(0);
  // null = unanswered, 0..3 = chosen option
  const [answers, setAnswers] = useState<(number | null)[]>(() => questions.map(() => null));
  const [submitted, setSubmitted] = useState(false);
  // After submission the user can step through to review the explanations.
  const [reviewIndex, setReviewIndex] = useState(0);

  if (questions.length === 0) {
    return (
      <p className="text-sm text-muted-foreground py-6 text-center border border-dashed border-border rounded-md">
        No quiz for this week yet.
      </p>
    );
  }

  function selectOption(idx: number) {
    if (submitted) return;
    setAnswers((prev) => prev.map((a, i) => (i === current ? idx : a)));
  }

  function goNext() {
    if (current < questions.length - 1) setCurrent((c) => c + 1);
  }
  function goPrev() {
    if (current > 0) setCurrent((c) => c - 1);
  }

  function submit() {
    setSubmitted(true);
    setReviewIndex(0);
  }

  function reset() {
    setAnswers(questions.map(() => null));
    setCurrent(0);
    setSubmitted(false);
    setReviewIndex(0);
  }

  // ────────────────────────────────────────────────────────────
  // Pre-submission: answer the questions, see no feedback
  // ────────────────────────────────────────────────────────────
  if (!submitted) {
    const q = questions[current];
    const userAnswer = answers[current];
    const answeredCount = answers.filter((a) => a !== null).length;
    const isLast = current === questions.length - 1;

    return (
      <div className="border border-border rounded-xl p-5 bg-card">
        <div className="flex items-center justify-between mb-4">
          <p className="text-xs text-muted-foreground">
            Question {current + 1} of {questions.length} · {answeredCount} answered
          </p>
          <Button onClick={reset} variant="ghost" size="sm" className="text-xs h-7">
            <RotateCcw className="w-3 h-3 mr-1" /> Reset
          </Button>
        </div>

        <p className="text-base font-medium text-foreground leading-relaxed mb-4">{q.question}</p>

        <ul className="space-y-2 mb-5">
          {q.options.map((opt, idx) => {
            const isSelected = userAnswer === idx;
            const cls = isSelected
              ? 'border-primary/40 bg-primary/5'
              : 'border-border bg-background hover:bg-muted/40';
            return (
              <li key={idx}>
                <button
                  onClick={() => selectOption(idx)}
                  className={`w-full text-left border rounded-md px-3 py-2.5 text-sm flex items-start gap-2 transition-colors ${cls}`}
                >
                  <span className="text-xs font-semibold text-muted-foreground w-4 shrink-0 mt-0.5">
                    {String.fromCharCode(65 + idx)}.
                  </span>
                  <span className="flex-1">{opt}</span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <Button onClick={goPrev} variant="outline" size="sm" disabled={current === 0}>
            <ChevronLeft className="w-3.5 h-3.5 mr-1" /> Prev
          </Button>
          <div className="flex items-center gap-2">
            {!isLast && answeredCount > 0 && (
              <Button
                onClick={submit}
                variant="outline"
                size="sm"
                title="Submit now — any unanswered questions count as skipped."
              >
                Submit ({answeredCount} of {questions.length})
              </Button>
            )}
            {isLast ? (
              <Button onClick={submit} size="sm" disabled={answeredCount === 0}>
                Submit ({answeredCount} of {questions.length})
              </Button>
            ) : (
              <Button onClick={goNext} size="sm">
                Next <ChevronRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            )}
          </div>
        </div>

      </div>
    );
  }

  // ────────────────────────────────────────────────────────────
  // Submitted: show score summary + review
  // ────────────────────────────────────────────────────────────
  const correctCount = answers.filter((a, i) => a !== null && a === questions[i].correct_answer).length;
  const wrongCount = answers.filter((a, i) => a !== null && a !== questions[i].correct_answer).length;
  const skipped = questions.length - correctCount - wrongCount;
  const total = questions.length;
  const pct = Math.round((correctCount / total) * 100);

  const rq = questions[reviewIndex];
  const userAns = answers[reviewIndex];

  return (
    <div className="space-y-4">
      <div className="border border-border rounded-xl p-6 bg-card text-center">
        <Trophy className="w-8 h-8 mx-auto mb-3 text-primary" />
        <p className="text-2xl font-bold text-foreground mb-1">
          {correctCount} / {total}
        </p>
        <p className="text-sm text-muted-foreground mb-4">{pct}% accuracy</p>
        <div className="flex flex-wrap gap-2 justify-center text-xs">
          <span className="px-2 py-1 rounded bg-emerald-500/10 text-emerald-600 font-medium">
            {correctCount} correct
          </span>
          <span className="px-2 py-1 rounded bg-destructive/10 text-destructive font-medium">
            {wrongCount} wrong
          </span>
          {skipped > 0 && (
            <span className="px-2 py-1 rounded bg-muted text-muted-foreground font-medium">
              {skipped} skipped
            </span>
          )}
        </div>
        <Button onClick={reset} variant="outline" size="sm" className="mt-5">
          <RotateCcw className="w-3.5 h-3.5 mr-1" /> Retake quiz
        </Button>
      </div>

      <div className="border border-border rounded-xl p-5 bg-card">
        <div className="flex items-center justify-between gap-2 mb-3">
          <p className="text-sm font-semibold text-foreground">
            Review · Question {reviewIndex + 1} of {total}
          </p>
          <DifficultyBadge difficulty={rq.difficulty} />
        </div>

        <p className="text-base font-medium text-foreground leading-relaxed mb-3">{rq.question}</p>

        <ul className="space-y-2 mb-4">
          {rq.options.map((opt, idx) => {
            const isCorrect = idx === rq.correct_answer;
            const isUserChoice = userAns === idx;
            let cls = 'border-border bg-background opacity-70';
            if (isCorrect) cls = 'border-emerald-500/40 bg-emerald-500/5';
            else if (isUserChoice) cls = 'border-destructive/40 bg-destructive/5';
            return (
              <li
                key={idx}
                className={`border rounded-md px-3 py-2.5 text-sm flex items-start gap-2 ${cls}`}
              >
                <span className="text-xs font-semibold text-muted-foreground w-4 shrink-0 mt-0.5">
                  {String.fromCharCode(65 + idx)}.
                </span>
                <span className="flex-1">{opt}</span>
                {isCorrect && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                {isUserChoice && !isCorrect && (
                  <XCircle className="w-4 h-4 text-destructive shrink-0" />
                )}
              </li>
            );
          })}
        </ul>

        <div className="text-sm border border-border bg-muted/30 rounded-md p-3 mb-4">
          <p className="font-semibold text-foreground mb-1">
            {userAns === null
              ? 'Not answered'
              : userAns === rq.correct_answer
                ? 'You got this right.'
                : 'You picked the wrong option.'}
          </p>
          <LatexRenderer content={rq.explanation} className="text-foreground/85" />
        </div>

        <div className="flex items-center justify-between">
          <Button
            onClick={() => setReviewIndex((i) => Math.max(0, i - 1))}
            variant="outline"
            size="sm"
            disabled={reviewIndex === 0}
          >
            <ChevronLeft className="w-3.5 h-3.5 mr-1" /> Prev
          </Button>
          <Button
            onClick={() => setReviewIndex((i) => Math.min(total - 1, i + 1))}
            variant="outline"
            size="sm"
            disabled={reviewIndex === total - 1}
          >
            Next <ChevronRight className="w-3.5 h-3.5 ml-1" />
          </Button>
        </div>
      </div>
    </div>
  );
}
