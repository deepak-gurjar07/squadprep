import { createContext } from 'react';
import type { StreakData } from '@/hooks/useStreak';

export interface StreakContextValue extends StreakData {
  recordActivity: () => void;
  refresh: () => Promise<void>;
}

export const StreakContext = createContext<StreakContextValue | null>(null);
