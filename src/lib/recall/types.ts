/**
 * Recall data model — mirrors the shapes the static page persisted to
 * localStorage (`recall:cards`, `recall:decks`, `recall:log`,
 * `recall:settings`) so existing users' data loads unchanged.
 *
 * Scheduling fields are optional because legacy stored cards may predate
 * them; all consumers use the same defensive access the original page did
 * (`c.due ?? 0`, `c.reps || 0`, `card.S == null`).
 */

export type Grade = 1 | 2 | 3 | 4;
export type GradeKey = 'again' | 'hard' | 'good' | 'easy';
export type CardState = 'new' | 'learning' | 'relearning' | 'review';

export interface RecallCard {
  id: string;
  deckId: string;
  question: string;
  answer: string;
  explanation: string;
  category: string;
  difficulty: number;
  addedAt: number;
  state?: CardState;
  interval?: number;
  reps?: number;
  lapses?: number;
  due?: number;
  lastReview?: number | null;
  S?: number | null;
  D?: number | null;
}

export interface RecallDeck {
  id: string;
  name: string;
}

export interface ReviewLogEntry {
  id: string;
  ts: number;
  g: Grade;
  /** Days since the previous review of this card, null on first review. */
  dt: number | null;
}

export interface RecallSettings {
  retention: number;
  currentDeck: string;
  weights: number[] | null;
  /** Legacy field written by the static page; preserved on round-trip. */
  theme?: string;
}

export interface RecallData {
  cards: RecallCard[];
  decks: RecallDeck[];
  log: ReviewLogEntry[];
  settings: RecallSettings;
}
