import { db } from '@/lib/offline/db';
import type { Question, QuizResult } from '@/types/exam';

export function tableForResult(result: QuizResult): string | null {
  const cfg = result.config;
  if (!cfg?.exam) return null;
  return `${cfg.mode === 'pyq' ? 'pyq' : 'mock'}_${cfg.exam.toLowerCase()}`;
}

function mergeQuestion(snapshot: Question, live: Question): Question {
  return {
    ...snapshot,
    question: live.question ?? snapshot.question,
    options: Array.isArray(live.options) && live.options.length > 0 ? live.options : snapshot.options,
    correctAnswer: typeof live.correctAnswer === 'number' ? live.correctAnswer : snapshot.correctAnswer,
    explanation: live.explanation ?? snapshot.explanation,
    passage: live.passage ?? snapshot.passage,
    subject: live.subject ?? snapshot.subject,
    difficulty: live.difficulty ?? snapshot.difficulty,
    topic: live.topic ?? snapshot.topic,
    subtopic: live.subtopic ?? snapshot.subtopic,
    image_url: live.image_url ?? snapshot.image_url,
    passage_image_url: live.passage_image_url ?? snapshot.passage_image_url,
    explanation_image_url: live.explanation_image_url ?? snapshot.explanation_image_url,
    question_image_urls: live.question_image_urls ?? snapshot.question_image_urls,
    option_image_urls: live.option_image_urls ?? snapshot.option_image_urls,
  };
}

export function applyLiveRows(result: QuizResult, rows: Question[]): QuizResult {
  if (rows.length === 0) return result;
  const byId = new Map(rows.map((r) => [r.id, r]));
  let changed = false;

  const questions = result.questions.map((q) => {
    const live = byId.get(q.id);
    if (!live) return q;
    const merged = mergeQuestion(q, live);
    if (
      merged.question === q.question &&
      merged.explanation === q.explanation &&
      merged.correctAnswer === q.correctAnswer &&
      merged.subject === q.subject &&
      merged.difficulty === q.difficulty &&
      merged.topic === q.topic &&
      merged.subtopic === q.subtopic &&
      (merged.options || []).join('') === (q.options || []).join('')
    ) {
      return q;
    }
    changed = true;
    return merged;
  });

  return changed ? { ...result, questions } : result;
}

/**
 * Rehydrates slimmed or older result snapshots from the local Dexie question
 * cache so updated packs or slim results always show full question text offline.
 */
export async function refreshResultContent(result: QuizResult | null): Promise<QuizResult | null> {
  if (!result || !Array.isArray(result.questions) || result.questions.length === 0) return result;
  const ids = result.questions
    .map((q) => q.id)
    .filter((id): id is string => typeof id === 'string' && id.length > 0);
  if (ids.length === 0) return result;

  try {
    const found = await db.questions.bulkGet(ids);
    const liveRows = found.filter((row): row is NonNullable<typeof row> => Boolean(row));
    return applyLiveRows(result, liveRows);
  } catch {
    return result;
  }
}
