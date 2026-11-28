import type { QuizConfig } from '@/types/exam';

export function encodeQuizConfig(config: QuizConfig): string {
  const raw = JSON.stringify(config);
  return btoa(encodeURIComponent(raw));
}

export function decodeQuizConfig(value: string | null): QuizConfig | null {
  if (!value) return null;
  try {
    const raw = decodeURIComponent(atob(value));
    return JSON.parse(raw) as QuizConfig;
  } catch {
    return null;
  }
}
