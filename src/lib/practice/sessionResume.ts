import type { QuizConfig } from '@/types/exam';
import { getSessionKey, type StoredSession } from '@/lib/quiz-session';

export function getIsResumable(
  config: QuizConfig,
  activeSessions: Record<string, StoredSession>,
): boolean {
  return !!activeSessions[getSessionKey(config)];
}
