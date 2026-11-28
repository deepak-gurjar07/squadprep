import { useCallback } from 'react';
import type { MergeResult } from './merge';
import type { RecallData } from './types';

export type { MergeResult };
export type SyncStatus = 'off' | 'syncing' | 'synced' | 'offline';

/**
 * Local-first Recall persistence hook.
 * Recall cards, decks, and review logs persist locally on-device and are
 * included automatically in SquadPrep's Smart-Merge JSON backup export/import.
 */
export function useRecallSync(
  _userId: string | undefined,
  _getDoc: () => RecallData,
  _applyMerged: (m: MergeResult) => void,
): { status: SyncStatus; loading: boolean; onSave: () => void } {
  const onSave = useCallback(() => {
    // Saved synchronously via persistRecallState() in store.ts
  }, []);

  return { status: 'off', loading: false, onSave };
}
