import { createContext } from 'react';
import type { QuizResult } from '@/types/exam';

export interface AttemptHistoryContextValue {
  results: QuizResult[];
  loading: boolean;
  load: () => Promise<void>;
  refresh: () => Promise<void>;
}

export const AttemptHistoryContext = createContext<AttemptHistoryContextValue | null>(null);
