import type { Question, QuizAnswer, QuizResult } from '@/types/exam';

/**
 * Collects the questions a user got wrong or left unattempted in a mock and
 * emits them as a plain JSON array — one object per question with the raw
 * fields needed for revision: question, options, correctAnswer, and
 * explanation.
 *
 * This is a straight data export of your own mistakes: paste the JSON wherever
 * you keep your revision material. No flashcard framing (deck / front / back) —
 * just the questions themselves.
 *
 * Field names follow SquadPrep's real Question shape (see @/types/exam):
 * `question` is the stem, `options` is a string[], `correctAnswer` is the index
 * into that array, and `explanation` is the worked solution.
 */

export interface RecallQuestion {
  question: string;
  options: string[];
  /** Index into `options` of the correct choice (mirrors Question.correctAnswer). */
  correctAnswer: number;
  explanation: string;
}

export interface BuildRecallOptions {
  /** Which questions to include. Default 'wrong+skipped' (mistakes = wrong or unattempted). */
  include?: 'wrong' | 'wrong+skipped';
}

function buildItem(q: Question): RecallQuestion {
  return {
    question: q.question,
    options: Array.isArray(q.options) ? q.options : [],
    correctAnswer: q.correctAnswer,
    explanation: q.explanation,
  };
}

export function buildRecallExport(
  result: QuizResult,
  opts: BuildRecallOptions = {},
): { items: RecallQuestion[]; json: string; count: number } {
  const include = opts.include ?? 'wrong+skipped';

  const questions: Question[] = result.questions ?? [];
  const answers: QuizAnswer[] = result.answers ?? [];
  const byId: Record<string, QuizAnswer> = {};
  answers.forEach((a) => { byId[a.questionId] = a; });

  const items: RecallQuestion[] = [];

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const a = byId[q.id] ?? answers[i];
    const attempted = !!a && a.selectedAnswer != null;
    const correct = attempted && a.selectedAnswer === q.correctAnswer;
    const wrong = attempted && !correct;
    const skipped = !attempted;

    if (!(wrong || (include === 'wrong+skipped' && skipped))) continue;

    items.push(buildItem(q));
  }

  const json = JSON.stringify(items, null, 2);
  return { items, json, count: items.length };
}
