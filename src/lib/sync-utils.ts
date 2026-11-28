import { db } from './offline/db';
import type { QuizResult } from '@/types/exam';

/**
 * Migrates any legacy localStorage quiz results into Dexie.js once on load.
 * No cloud infrastructure is contacted.
 */
export async function syncLocalQuizzesToCloud(_userId?: string): Promise<number> {
  try {
    const legacyRaw = localStorage.getItem('quiz_results');
    const syncedRaw = localStorage.getItem('quiz_results_synced');
    const combined: QuizResult[] = [
      ...(legacyRaw ? (JSON.parse(legacyRaw) as QuizResult[]) : []),
      ...(syncedRaw ? (JSON.parse(syncedRaw) as QuizResult[]) : []),
    ].filter((r): r is QuizResult => Boolean(r && r.id));

    if (combined.length === 0) return 0;

    const existingIds = new Set((await db.attempts.toArray()).map((a) => a.id));
    const missing = combined.filter((r) => !existingIds.has(r.id));
    if (missing.length > 0) {
      await db.attempts.bulkPut(missing);
    }
    return missing.length;
  } catch {
    return 0;
  }
}
