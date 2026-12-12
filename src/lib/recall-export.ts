import type { Question, QuizAnswer, QuizResult } from '@/types/exam';
import { PROMPT } from '@/lib/recall/prompt';

/**
 * Collects the questions a user got wrong or left unattempted in a mock and
 * emits them as a plain JSON array — one object per question with the raw
 * fields needed for revision: question, options, correctAnswer, and
 * explanation.
 */

export interface RecallQuestion {
  question: string;
  options: string[];
  /** Index into `options` of the correct choice (mirrors Question.correctAnswer). */
  correctAnswer: number;
  /** Readable text of the correct option for unambiguous AI context. */
  correctOptionText?: string;
  /** Whether the user answered wrongly or left the question unattempted. */
  status?: 'wrong' | 'skipped';
  /** The exact wrong option text the user picked (when status === 'wrong'). */
  userSelectedAnswer?: string;
  explanation: string;
  exam?: string;
  subject?: string;
  topic?: string;
}

export interface DraftRecallCard {
  id: string;
  question: string;
  answer: string;
  explanation: string;
  category: string;
  difficulty: number;
}

export interface BuildRecallOptions {
  /** Which questions to include. Default 'wrong+skipped' (mistakes = wrong or unattempted). */
  include?: 'wrong' | 'wrong+skipped';
}

function buildItem(
  q: Question,
  missContext?: { status: 'wrong' | 'skipped'; selectedIndex?: number | null },
): RecallQuestion {
  const options = Array.isArray(q.options) ? q.options : [];
  const item: RecallQuestion = {
    question: q.question,
    options,
    correctAnswer: q.correctAnswer,
    explanation: q.explanation || '',
  };
  if (options[q.correctAnswer] != null) {
    item.correctOptionText = options[q.correctAnswer];
  }
  if (missContext) {
    item.status = missContext.status;
    if (
      missContext.status === 'wrong' &&
      missContext.selectedIndex != null &&
      options[missContext.selectedIndex] != null
    ) {
      item.userSelectedAnswer = options[missContext.selectedIndex];
    }
  }
  if (q.exam) item.exam = q.exam;
  if (q.subject) item.subject = q.subject;
  if (q.topic) item.topic = q.topic;
  return item;
}

export function buildRecallItemsFromQuestions(questions: Question[]): {
  items: RecallQuestion[];
  json: string;
  count: number;
} {
  const items = questions.map((q) => buildItem(q));
  return {
    items,
    json: JSON.stringify(items, null, 2),
    count: items.length,
  };
}

export function buildRecallExport(
  result: QuizResult,
  opts: BuildRecallOptions = {},
): { items: RecallQuestion[]; json: string; count: number; wrongCount: number; skippedCount: number } {
  const include = opts.include ?? 'wrong+skipped';

  const questions: Question[] = result.questions ?? [];
  const answers: QuizAnswer[] = result.answers ?? [];
  const byId: Record<string, QuizAnswer> = {};
  answers.forEach((a) => {
    byId[a.questionId] = a;
  });

  const items: RecallQuestion[] = [];
  let wrongCount = 0;
  let skippedCount = 0;

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const a = byId[q.id] ?? answers[i];
    const attempted = !!a && a.selectedAnswer != null;
    const correct = attempted && a.selectedAnswer === q.correctAnswer;
    const wrong = attempted && !correct;
    const skipped = !attempted;

    if (wrong) wrongCount++;
    if (skipped) skippedCount++;

    if (!(wrong || (include === 'wrong+skipped' && skipped))) continue;

    items.push(
      buildItem(q, {
        status: wrong ? 'wrong' : 'skipped',
        selectedIndex: wrong ? a?.selectedAnswer : null,
      }),
    );
  }

  const json = JSON.stringify(items, null, 2);
  return { items, json, count: items.length, wrongCount, skippedCount };
}

/**
 * Bundles Recall's master flashcard prompt together with the raw mistakes JSON
 * so a student can copy once and paste straight into any external AI chat.
 */
export function buildCombinedRecallPrompt(items: RecallQuestion[]): string {
  return `${PROMPT.trim()}\n\n${JSON.stringify(items, null, 2)}`;
}

/**
 * Strips markdown code fences and surrounding prose from an LLM's JSON response
 * and normalizes valid Recall cards into DraftRecallCard objects.
 */
export function parseRecallCardsJson(rawText: string): {
  cards: DraftRecallCard[];
  error?: string;
} {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    return { cards: [], error: 'Paste the JSON array returned by your AI first.' };
  }

  // Strip ```json ... ``` fences if present
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates: string[] = [];
  if (fenceMatch && fenceMatch[1]) {
    candidates.push(fenceMatch[1].trim());
  }
  candidates.push(trimmed);

  // Also try extracting between the first '[' and last ']' in case of prose wrappers
  const firstBracket = trimmed.indexOf('[');
  const lastBracket = trimmed.lastIndexOf(']');
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    candidates.push(trimmed.slice(firstBracket, lastBracket + 1).trim());
  }

  let parsed: unknown = null;
  let parseSucceeded = false;
  for (const candidate of candidates) {
    try {
      parsed = JSON.parse(candidate);
      parseSucceeded = true;
      break;
    } catch {
      // try next candidate
    }
  }

  if (!parseSucceeded) {
    return {
      cards: [],
      error: "Couldn't read valid JSON. Make sure you copied the full JSON array ([ ... ]) from the AI response.",
    };
  }

  const rawArray = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { cards?: unknown[] }).cards)
      ? (parsed as { cards: unknown[] }).cards
      : [parsed];

  const cards: DraftRecallCard[] = [];
  rawArray.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const obj = entry as Record<string, unknown>;
    const q = typeof obj.question === 'string' ? obj.question.trim() : '';
    const a = typeof obj.answer === 'string' ? obj.answer.trim() : '';
    if (!q || !a) return;

    const rawDiff = Number(obj.difficulty);
    const difficulty = Number.isFinite(rawDiff) ? Math.min(5, Math.max(1, Math.round(rawDiff))) : 3;

    cards.push({
      id: `draft_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
      question: q,
      answer: a,
      explanation: typeof obj.explanation === 'string' ? obj.explanation.trim() : '',
      category: typeof obj.category === 'string' && obj.category.trim() ? obj.category.trim() : 'General',
      difficulty,
    });
  });

  if (cards.length === 0) {
    return {
      cards: [],
      error: 'No valid flashcards found — each card needs at least a "question" and "answer" field.',
    };
  }

  return { cards };
}
