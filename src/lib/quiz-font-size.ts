/**
 * Reader text size for the exam console and the solutions console.
 *
 * Index 0 is the floor and is deliberately unchanged from the original
 * three-step scale — shrinking further hurts legibility on the dense
 * question stems these screens carry. The steps above it extend upward for
 * candidates who need real magnification (long GK passages on a laptop, or
 * reading at arm's length on a tablet).
 *
 * Steps are ~11-13% apart so a single tap is a visible but not jarring jump.
 * Both consoles share this scale and the same persisted index, so the size a
 * candidate picks during a test carries into their solutions review.
 */
export const QUIZ_FONT_SIZES = [
  '0.875rem', // 14px — floor, unchanged
  '1rem',     // 16px — default
  '1.125rem', // 18px
  '1.25rem',  // 20px
  '1.375rem', // 22px
  '1.5rem',   // 24px
  '1.75rem',  // 28px
] as const;

/** Index used when nothing is stored yet: 1rem, the browser default. */
export const DEFAULT_QUIZ_FONT_IDX = 1;

export const MAX_QUIZ_FONT_IDX = QUIZ_FONT_SIZES.length - 1;

const STORAGE_KEY = 'quiz-font-size';

/**
 * Read the persisted step, clamping into range.
 *
 * Clamping (rather than rejecting) matters because this scale grew from 3
 * steps to 7: an index written by an older build is always valid here, and if
 * the scale is ever trimmed, a now-too-large stored index degrades to the
 * largest available size instead of silently snapping back to default.
 */
export function loadQuizFontIdx(): number {
  if (typeof window === 'undefined') return DEFAULT_QUIZ_FONT_IDX;
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return DEFAULT_QUIZ_FONT_IDX; // storage blocked (private mode / denied)
  }
  if (stored === null) return DEFAULT_QUIZ_FONT_IDX;
  const n = parseInt(stored, 10);
  if (!Number.isFinite(n)) return DEFAULT_QUIZ_FONT_IDX;
  return Math.min(MAX_QUIZ_FONT_IDX, Math.max(0, n));
}

export function saveQuizFontIdx(idx: number): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(idx));
  } catch {
    /* ignore — a non-persisted preference is not worth breaking the exam over */
  }
}
